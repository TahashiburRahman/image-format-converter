import JSZip from 'jszip';

export const OFFICE_MAX_INPUT = 20 * 1024 * 1024;
const MAX_XML = 10 * 1024 * 1024;
const MAX_EXPANDED = 80 * 1024 * 1024;
const MAX_CELLS = 140_000;
const MAX_ROWS = 20_000;
const MAX_COLUMNS = 256;
const MAX_FIELD = 32_767;

export const escapeXml = (s: string) => s.replace(/[&<>"']/g, c =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' })[c] ?? c
).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');

/** Reject oversized or ambiguous containers before JSZip sees the central directory. */
export function checkOfficeZip(bytes: ArrayBuffer) {
  if (bytes.byteLength < 22 || bytes.byteLength > OFFICE_MAX_INPUT) throw new Error('Choose an Office file up to 20 MB.');
  const view = new DataView(bytes);
  let end = bytes.byteLength - 22;
  const min = Math.max(0, end - 65535);
  for (; end >= min; end--) {
    if (view.getUint32(end, true) === 0x06054b50 && end + 22 + view.getUint16(end + 20, true) === bytes.byteLength) break;
  }
  if (end < min) throw new Error('Not a supported Office archive.');
  const entries = view.getUint16(end + 10, true);
  const start = view.getUint32(end + 16, true);
  const size = view.getUint32(end + 12, true);
  if (!entries || entries > 2048 || start + size !== end ||
      view.getUint16(end + 4, true) || view.getUint16(end + 6, true) || view.getUint16(end + 8, true) !== entries)
    throw new Error('Unsupported, oversized, or split Office archive.');
  let offset = start;
  let total = 0;
  const names = new Set<string>();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (let i = 0; i < entries; i++) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50) throw new Error('Damaged Office archive.');
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressed = view.getUint32(offset + 20, true);
    const expanded = view.getUint32(offset + 24, true);
    const nameLen = view.getUint16(offset + 28, true);
    const next = offset + 46 + nameLen + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    if (next > end || !nameLen || nameLen > 512 || local + 30 > start ||
        view.getUint32(local, true) !== 0x04034b50 || flags & 0x41 || (method !== 0 && method !== 8) ||
        view.getUint16(offset + 34, true) || expanded > MAX_EXPANDED || compressed > OFFICE_MAX_INPUT)
      throw new Error('Unsupported or damaged Office archive.');
    const localName = view.getUint16(local + 26, true);
    const headerEnd = local + 30 + localName + view.getUint16(local + 28, true);
    if (localName !== nameLen || headerEnd + compressed > start ||
        flags !== view.getUint16(local + 6, true) || method !== view.getUint16(local + 8, true))
      throw new Error('Damaged Office archive offsets.');
    const name = decoder.decode(new Uint8Array(bytes, offset + 46, nameLen));
    const localPath = decoder.decode(new Uint8Array(bytes, local + 30, localName));
    if (name !== localPath || /[\\\u0000-\u001f]/.test(name) || name.startsWith('/') ||
        name.split('/').some(s => s === '..' || s === '.') || names.has(name.toLowerCase()) ||
        /(?:vbaProject\.bin|^xl\/externalLinks\/)/i.test(name))
      throw new Error('Office archives with unsafe paths, macros, or external workbook links are not supported.');
    names.add(name.toLowerCase());
    offset = next;
    total += expanded;
    if (total > MAX_EXPANDED) throw new Error('This Office file expands beyond the local limit (80 MB).');
  }
  if (offset !== end) throw new Error('Damaged Office archive directory.');
}

export async function openOffice(file: File, extension: string, signal: AbortSignal) {
  if (!file.name.toLowerCase().endsWith('.' + extension)) throw new Error('Choose a .' + extension + ' file. Legacy and macro-enabled files are not supported.');
  if (!file.size || file.size > OFFICE_MAX_INPUT) throw new Error('Choose an Office file up to 20 MB.');
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  checkOfficeZip(data);
  const archive = await JSZip.loadAsync(data);
  signal.throwIfAborted();
  return archive;
}

export const elements = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS('*', name));
export const children = (root: Element, name: string) => Array.from(root.children).filter(e => e.localName === name);
const relationshipId = (e: Element) => Array.from(e.attributes).find(a => a.localName === 'id' && a.namespaceURI?.endsWith('/relationships'))?.value ?? '';
export const localAttr = (e: Element, n: string) => Array.from(e.attributes).find(a => a.localName === n)?.value ?? '';
export type Sheet = { name: string; rows: string[][] };

type BoundedStream = {
  on(event: 'data', callback: (part: Uint8Array) => void): BoundedStream;
  on(event: 'error', callback: (error: unknown) => void): BoundedStream;
  on(event: 'end', callback: () => void): BoundedStream;
  pause(): BoundedStream;
  resume(): BoundedStream;
};
export function readXml(archive: JSZip, name: string, signal: AbortSignal): Promise<Document>;
export function readXml(archive: JSZip, name: string, signal: AbortSignal, optional: true): Promise<Document | null>;
export async function readXml(archive: JSZip, name: string, signal: AbortSignal, optional = false): Promise<Document | null> {
  const xmlPart = archive.file(name);
  if (!xmlPart) {
    if (optional) return null;
    throw new Error('The Office file is missing a required document part.');
  }
  signal.throwIfAborted();
  const xml = await new Promise<string>((resolve, reject) => {
    // JSZip 3.10 documents this stream but its bundled types omit it.
    const worker = (xmlPart as typeof xmlPart & { internalStream(type: 'uint8array'): BoundedStream }).internalStream('uint8array');
    const parts: Uint8Array[] = [];
    let bytes = 0;
    let done = false;
    const fail = (error: unknown) => {
      if (done) return;
      done = true;
      worker.pause();
      signal.removeEventListener('abort', abort);
      reject(error);
    };
    const abort = () => fail(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    worker.on('data', part => {
      if (done) return;
      if ((bytes += part.byteLength) > MAX_XML) {
        fail(new Error('An internal Office XML part exceeds the local safety limit (10 MB).'));
        return;
      }
      parts.push(part);
    }).on('error', fail).on('end', () => {
      if (done) return;
      done = true;
      signal.removeEventListener('abort', abort);
      try {
        const buffer = new Uint8Array(bytes);
        let pos = 0;
        for (const part of parts) { buffer.set(part, pos); pos += part.byteLength; }
        const utf16 = buffer[0] === 255 && buffer[1] === 254 ? 'utf-16le' :
          buffer[0] === 254 && buffer[1] === 255 ? 'utf-16be' : 'utf-8';
        resolve(new TextDecoder(utf16, { fatal: true }).decode(buffer));
      } catch (error) { reject(error); }
    }).resume();
  });
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('DTD declarations are not supported in Office files.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.documentElement.localName === 'parsererror' || elements(doc, 'parsererror').length) throw new Error('Invalid Office document XML.');
  return doc;
}

export async function relationships(archive: JSZip, namespace: string, target: string, signal: AbortSignal) {
  const rel = await readXml(archive, namespace + '/_rels/' + target + '.rels', signal);
  const result = new Map<string, string>();
  for (const entry of elements(rel, 'Relationship')) {
    if (entry.getAttribute('TargetMode') === 'External') continue;
    const id = entry.getAttribute('Id');
    const to = entry.getAttribute('Target');
    // Office commonly uses either a relative path or a package-absolute path.
    if (!id || !to || /[:?#\\%]/.test(to)) continue;
    const path = to.startsWith('/') ? to.slice(1) : namespace + '/' + to;
    if (!path.startsWith(namespace + '/') || path.split('/').some(s => !s || s === '.' || s === '..')) continue;
    result.set(id, path);
  }
  return result;
}

export function parseCsv(input: string, separator: ',' | '\t' = ','): string[][] {
  if (!input.trim()) throw new Error('Enter or choose a nonempty CSV file.');
  if (input.length > 5_000_000) throw new Error('CSV text must be 5 million characters or less.');
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '', quoted = false, closed = false, count = 0;
  const push = () => {
    if (field.length > MAX_FIELD || ++count > MAX_CELLS || row.length === MAX_COLUMNS)
      throw new Error('CSV exceeds the local limit (140,000 cells, 256 columns, or 32,767 characters in a cell).');
    row.push(field);
    field = '';
    closed = false;
  };
  const endRow = () => {
    push(); rows.push(row); row = [];
    if (rows.length > MAX_ROWS) throw new Error('CSV exceeds 20,000 rows.');
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === separator) push();
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else if (c === '"' && !field && !closed) quoted = true;
    else if (c === '"' || closed) throw new Error('Malformed CSV quoting. Wrap fields with commas or line breaks in double quotes.');
    else field += c;
  }
  if (quoted) throw new Error('A quoted CSV field is missing its closing quote.');
  if (field || row.length || !/[\r\n]$/.test(text)) endRow();
  return rows;
}

export function writeCsv(rows: string[][]) {
  return rows.map(row => row.map(s => {
    // Spreadsheet applications can run leading operators as formulas when CSV is opened.
    const dangerous = /^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(s);
    const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s);
    const value = dangerous && !numeric ? "'" + s : s;
    return /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
  }).join(',')).join('\r\n');
}

const SHEET = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006';
const prefix = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const contentTypes = (overrides: string) => prefix + `<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${overrides}</Types>`;
const relationFile = (inside: string) => prefix + `<Relationships xmlns="${PKG}/relationships">${inside}</Relationships>`;
const REL_MAIN = (target: string) => `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="${target}"/>`;

function numberToColumn(i: number) {
  let name = '';
  for (let n = i + 1; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}
const MAX_XLSX_COLUMNS = 16_384;

function isXlsxTrue(part: Element, attribute: string) {
  const value = part.getAttribute(attribute);
  if (value === null || value === '0' || value === 'false') return false;
  if (value === '1' || value === 'true') return true;
  throw new Error('Unsupported Excel visibility settings. Save a copy with only the cells you want to export.');
}

function xlsxZeroDimension(part: Element, attribute: string) {
  const value = part.getAttribute(attribute);
  if (value === null) return false;
  if (!value.trim() || !Number.isFinite(Number(value)) || Number(value) < 0)
    throw new Error('Unsupported Excel row height or column width.');
  return Number(value) === 0;
}

function xlsxCellColumn(address: string | null, row: number, fallback: number) {
  if (address === null) return fallback;
  const match = /^([A-Z]{1,3})([1-9]\d*)$/i.exec(address);
  if (!match || Number(match[2]) !== row) throw new Error('Excel cell positions are invalid.');
  return Array.from(match[1].toUpperCase()).reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function hiddenXlsxColumns(sheet: Element) {
  const hidden = new Uint8Array(MAX_COLUMNS);
  for (const group of children(sheet, 'cols')) {
    for (const column of children(group, 'col')) {
      if (!isXlsxTrue(column, 'hidden') && !xlsxZeroDimension(column, 'width')) continue;
      const first = Number(column.getAttribute('min'));
      const last = Number(column.getAttribute('max'));
      if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) ||
          first < 1 || last < first || last > MAX_XLSX_COLUMNS)
        throw new Error('Unsupported hidden Excel column range.');
      if (first <= MAX_COLUMNS) hidden.fill(1, first - 1, Math.min(last, MAX_COLUMNS));
    }
  }
  return hidden;
}

function checkXlsxFormulaRanges(cell: Element) {
  const formulas = children(cell, 'f');
  for (const formula of formulas) {
    const kind = formula.getAttribute('t');
    // Spreadsheet engines can leave additional cached results in a range
    // without marking every dependent as a formula cell.
    if (kind === 'array' || kind === 'dataTable' || formula.getAttribute('ref')?.includes(':'))
      throw new Error('This workbook contains a multi-cell formula range. Export a copy with only the visible values you want to share.');
  }
  return formulas.length > 0;
}

export async function makeXlsx(sheets: Sheet[]) {
  if (!sheets.length || sheets.length > 32) throw new Error('Excel output supports 1–32 sheets.');
  const zip = new JSZip();
  const sheetsTags: string[] = [];
  const relationships: string[] = [];
  const types: string[] = [
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
  ];
  const used = new Set<string>();
  let cells = 0;
  sheets.forEach((sheet, i) => {
    const n = i + 1;
    const base = sheet.name.replace(/[\[\]:*?/\\]/g, '-').trim().replace(/^'+|'+$/g, '').slice(0, 31) || 'Sheet ' + n;
    let name = base, suffix = 2;
    while (used.has(name.toLowerCase())) { const append = ' ' + suffix++; name = base.slice(0,31-append.length) + append; }
    used.add(name.toLowerCase());
    if (sheet.rows.length > MAX_ROWS) throw new Error('A sheet exceeds the 20,000-row limit.');
    const data = sheet.rows.map((row, r) => {
      if (row.length > MAX_COLUMNS || (cells += row.length) > MAX_CELLS) throw new Error('Excel output exceeds the local limit (140,000 cells or 256 columns).');
      return `<row r="${r + 1}">` + row.map((cell, c) => {
        if (cell.length > MAX_FIELD) throw new Error('A cell exceeds the Excel text limit (32,767 characters).');
        // Always write literal text: preserve identifiers and never create executable formulas from CSV.
        return `<c r="${numberToColumn(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
      }).join('') + '</row>';
    }).join('');
    zip.file(`xl/worksheets/sheet${n}.xml`, prefix + `<worksheet xmlns="${SHEET}"><sheetData>${data}</sheetData></worksheet>`);
    sheetsTags.push(`<sheet name="${escapeXml(name)}" sheetId="${n}" r:id="rId${n}"/>`);
    types.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    relationships.push(`<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`);
  });
  zip.file('[Content_Types].xml', contentTypes(types.join('')));
  zip.file('_rels/.rels', relationFile(REL_MAIN('xl/workbook.xml')));
  zip.file('xl/workbook.xml', prefix + `<workbook xmlns="${SHEET}" xmlns:r="${REL}"><sheets>${sheetsTags.join('')}</sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', relationFile(relationships.join('')));
  const data = await zip.generateAsync({type:'arraybuffer', compression:'DEFLATE'});
  return new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}

export async function makeDocx(text: string) {
  if (!text.trim() || text.length > 500_000) throw new Error('Enter 1–500,000 characters to create a Word file.');
  const paragraphs = text.replace(/\r\n?/g,'\n').split('\n').map(s =>
    '<w:p><w:r><w:t xml:space="preserve">' + escapeXml(s) + '</w:t></w:r></w:p>'
  ).join('');
  const zip = new JSZip();
  zip.file('[Content_Types].xml',contentTypes('<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'));
  zip.file('_rels/.rels',relationFile(REL_MAIN('word/document.xml')));
  zip.file('word/document.xml',prefix + `<w:document xmlns:w="${WORD}"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return new Blob([await zip.generateAsync({type:'arraybuffer',compression:'DEFLATE'})],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}

const richText = (root: Document | Element) => elements(root,'t').filter(t => !t.closest('rPh')).map(t => t.textContent ?? '').join('');

export async function readXlsx(file: File, signal: AbortSignal): Promise<Sheet[]> {
  const archive = await openOffice(file, 'xlsx', signal);
  const workbook = await readXml(archive,'xl/workbook.xml',signal);
  const lookup = await relationships(archive,'xl','workbook.xml',signal);
  const sst = await readXml(archive,'xl/sharedStrings.xml',signal,true);
  const strings = sst ? elements(sst,'si').map(richText) : [];
  if (strings.length > MAX_CELLS) throw new Error('Workbook has too many shared strings.');
  const result: Sheet[] = [];
  const descriptors = elements(workbook,'sheet');
  if (!descriptors.length || descriptors.length > 32) throw new Error('This tool supports 1–32 XLSX sheets.');
  let count = 0;
  let totalText = 0;
  for (const sheet of descriptors) {
    signal.throwIfAborted();
    const state = sheet.getAttribute('state');
    if (state && state !== 'visible') continue;
    const path = lookup.get(relationshipId(sheet));
    if (!path || !/^xl\/worksheets\/.+\.xml$/.test(path)) throw new Error('Unsupported Excel sheet type or path.');
    const xml = await readXml(archive,path,signal);
    const root = xml.documentElement;
    if (root.localName !== 'worksheet') throw new Error('Unsupported Excel worksheet structure.');
    const formats = children(root,'sheetFormatPr');
    if (formats.some(format => isXlsxTrue(format,'zeroHeight') || xlsxZeroDimension(format,'defaultRowHeight') ||
      xlsxZeroDimension(format,'defaultColWidth'))) {
      throw new Error('This worksheet hides rows or columns by default. Export a copy containing only the visible values you want to share.');
    }
    const tables = children(root,'sheetData');
    if (tables.length > 1) throw new Error('Unsupported Excel worksheet structure.');
    const data = tables[0];
    const hidden = hiddenXlsxColumns(root);
    const projection = new Uint16Array(MAX_COLUMNS + 1);
    for (let c = 0; c < MAX_COLUMNS; c++) projection[c + 1] = projection[c] + (hidden[c] ? 0 : 1);
    const rows: string[][] = [];
    let previousRow = 0;
    for (const row of data ? children(data,'row') : []) {
      const r = Number(row.getAttribute('r') || previousRow + 1);
      if (!Number.isSafeInteger(r) || r <= previousRow || r > MAX_ROWS)
        throw new Error('Excel row position exceeds the local limit (20,000 rows), or positions are invalid.');
      for (let n = previousRow + 1; n < r; n++) rows.push([]);
      previousRow = r;
      const rowHidden = isXlsxTrue(row,'hidden') || xlsxZeroDimension(row,'ht');
      const values: string[] = [];
      const used = new Set<number>();
      let sourceWidth = 0;
      for (const cell of children(row,'c')) {
        const c = xlsxCellColumn(cell.getAttribute('r'),r,sourceWidth);
        if (c >= MAX_COLUMNS || c < 0 || used.has(c))
          throw new Error('Excel columns exceed the local limit (256 columns), or positions are invalid.');
        used.add(c);
        sourceWidth = Math.max(sourceWidth,c + 1);
        const formula = checkXlsxFormulaRanges(cell);
        if (rowHidden || hidden[c] || formula) continue;
        const type = cell.getAttribute('t');
        const v = children(cell,'v')[0]?.textContent ?? '';
        const value = type === 'inlineStr' ? richText(cell) : type === 's' && /^\d+$/.test(v) ? strings[Number(v)] ?? '' :
          type === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
        if ((totalText += value.length) > 5_000_000) throw new Error('Workbook exceeds the local text limit.');
        values[projection[c]] = value;
      }
      if ((count += sourceWidth) > MAX_CELLS) throw new Error('Workbook exceeds the local limit (140,000 cells).');
      // Only visible coordinates feed the downstream CSV and visual renderers.
      // A merged value stays at its source anchor; hidden anchors are not moved.
      if (!rowHidden) rows.push(Array.from({ length: projection[sourceWidth] }, (_, c) => values[c] ?? ''));
    }
    result.push({ name: sheet.getAttribute('name') || 'Sheet ' + (result.length + 1), rows });
  }
  if (!result.length) throw new Error('No visible worksheets could be read.');
  return result;
}

function paragraphText(p: Element) {
  return elements(p, '*').map(x => x.localName === 't' ? x.textContent ?? '' : x.localName === 'tab' ? '\t' :
    (x.localName === 'br' || x.localName === 'cr') ? '\n' : '').join('');
}

export async function readDocx(file: File, signal: AbortSignal) {
  const archive = await openOffice(file,'docx',signal);
  const xml = await readXml(archive,'word/document.xml',signal);
  const body = elements(xml,'body')[0];
  if (!body) throw new Error('Word document body could not be read.');
  const tables: Sheet[] = [];
  const lines: string[] = [];
  let count = 0;
  for (const part of Array.from(body.children)) {
    if (part.localName === 'p') lines.push(paragraphText(part));
    if (part.localName !== 'tbl') continue;
    if (tables.length >= 32) throw new Error('More than 32 tables were found.');
    const rows = children(part,'tr').map(tr => {
      const row = children(tr,'tc').flatMap(tc => {
        const value = children(tc,'p').map(paragraphText).join('\n');
        const width = Number(elements(tc, 'gridSpan')[0] ? localAttr(elements(tc, 'gridSpan')[0], 'val') : 1);
        if (!Number.isSafeInteger(width) || width < 1 || width > MAX_COLUMNS) throw new Error('Unsupported merged table cell.');
        if ((count += width) > MAX_CELLS) throw new Error('Word tables exceed the local cell limit.');
        return [value, ...Array<string>(width - 1).fill('')];
      });
      if (row.length > MAX_COLUMNS) throw new Error('Table exceeds 256 columns.');
      return row;
    });
    if (rows.length > MAX_ROWS) throw new Error('Table exceeds 20,000 rows.');
    if (!rows.length) continue;
    tables.push({name:'Table ' + (tables.length + 1),rows});
    lines.push(...rows.map(row => row.map(s => s.replace(/\n/g,' ')).join('   |   ')), '');
  }
  return {tables, text: lines.join('\n')};
}

export async function readPptx(file: File, signal: AbortSignal) {
  const archive = await openOffice(file,'pptx',signal);
  const xml = await readXml(archive,'ppt/presentation.xml',signal);
  const lookup = await relationships(archive,'ppt','presentation.xml',signal);
  const sequence = elements(xml,'sldId');
  if (!sequence.length || sequence.length > 30) throw new Error('Choose a presentation with 1–30 slides.');
  const result: string[] = [];
  let length = 0;
  for (const s of sequence) {
    const path = lookup.get(relationshipId(s));
    if (!path || !/^ppt\/slides\/.+\.xml$/.test(path)) throw new Error('Unsupported slide path.');
    const slide = await readXml(archive,path,signal);
    if (slide.documentElement.getAttribute('show') === '0') continue;
    const paragraphs = elements(slide,'p').map(richText).filter(Boolean);
    const text = paragraphs.join('\n\n');
    if ((length += text.length) > 250_000) throw new Error('Slide text exceeds the local limit.');
    result.push(text);
  }
  return result;
}
