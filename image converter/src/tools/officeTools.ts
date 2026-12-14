import { OFFICE_MAX_INPUT, makeDocx, makeXlsx, parseCsv, readDocx, readPptx, readXlsx, writeCsv } from './officeData';

type Context = {files:File[]; text:string; signal:AbortSignal};
type Output = {name:string; blob:Blob; text?:string};
const PAGE_W = 1000;
const PAGE_H = 1414;
const MARGIN = 74;
const LINE_H = 36;
const MAX_REPRINT_CHARS = 120_000;
const MAX_PRINT_PAGES = 20;
const safeStem = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_. -]+/gu,'-').replace(/^[-. ]+|[-. ]+$/g,'').slice(0, 80) || 'localconvert';
const textFile = (name: string, text: string, type = 'text/plain;charset=utf-8'): Output => ({name, blob:new Blob([text],{type}), text});

function oneFile(files: File[]) {
  if (files.length !== 1) throw new Error('Choose exactly one file for this tool.');
  if (!files[0].size || files[0].size > OFFICE_MAX_INPUT) throw new Error('Choose a nonempty file up to 20 MB.');
  return files[0];
}

async function readText(ctx: Context, extension: RegExp, max = 5_000_000) {
  if (!ctx.files.length) {
    if (!ctx.text.trim()) throw new Error('Enter some text or choose a file.');
    if (ctx.text.length > max) throw new Error('Input exceeds the local text limit.');
    return {name:'localconvert', text: ctx.text};
  }
  const source = oneFile(ctx.files);
  if (!extension.test(source.name) || source.size > max) throw new Error('Select a supported text file within the size limit.');
  const text = await source.text();
  ctx.signal.throwIfAborted();
  if (!text.trim()) throw new Error('No text was found.');
  return {name:safeStem(source.name),text};
}

const blocks = new Set('ADDRESS ARTICLE ASIDE BLOCKQUOTE CAPTION DD DETAILS DIV DL DT FIGCAPTION FIGURE FOOTER H1 H2 H3 H4 H5 H6 HEADER LI MAIN NAV OL P PRE SECTION SUMMARY TABLE TR UL'.split(' '));
const hidden = new Set('AUDIO BASE CANVAS EMBED FORM HEAD IFRAME INPUT LINK MATH META NOSCRIPT OBJECT SCRIPT SELECT STYLE SVG TEMPLATE TEXTAREA VIDEO'.split(' '));

function htmlToPrintableText(html: string) {
  // Template subtrees are inert. Do not append the template or parse active
  // resource-bearing HTML into a separate HTML Document.
  const template = document.createElement('template');
  template.innerHTML = html;
  for (const el of template.content.querySelectorAll('[hidden],[aria-hidden="true"]')) el.remove();
  const result: string[] = [];
  let visited = 0;
  const visit = (node: Node, depth: number) => {
    if (++visited > 50000 || depth > 128) throw new Error('HTML is too complex for local print.');
    if (node.nodeType === Node.TEXT_NODE) {
      result.push(node.textContent?.replace(/[\t\r\n ]+/g,' ') ?? '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    const name = (node as Element).tagName;
    if (hidden.has(name)) return;
    if (name === 'BR' || name === 'HR') { result.push('\n'); return; }
    if (blocks.has(name)) result.push('\n');
    if (name === 'LI') result.push('• ');
    for (const child of Array.from(node.childNodes)) visit(child, depth+1);
    if (blocks.has(name)) result.push('\n');
    if (name === 'TD' || name === 'TH') result.push('   |   ');
  };
  visit(template.content,0);
  return result.join('').split('\n').map(s => s.trim()).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}

function wrapText(ctx: CanvasRenderingContext2D, line: string, width: number) {
  if (ctx.measureText(line).width <= width) return [line];
  const result: string[] = [];
  let pending = '';
  const words = line.match(/\S+\s*|\s+/gu) ?? [line];
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined,{granularity:'grapheme'}) : null;
  for (const word of words) {
    if (ctx.measureText(pending + word).width <= width) { pending += word; continue; }
    if (pending.trim()) result.push(pending.trimEnd());
    pending = '';
    if (ctx.measureText(word).width <= width) {
      pending = word.trimStart();
      continue;
    }
    const characters = segmenter ? Array.from(segmenter.segment(word), s => s.segment) : Array.from(word);
    for (const c of characters) {
      if (pending && ctx.measureText(pending + c).width > width) { result.push(pending); pending = ''; }
      pending += c;
    }
  }
  return [...result,pending.trimEnd()];
}

async function makePrintout(sections: {heading:string; text:string}[], signal: AbortSignal, name: string, extension: 'pdf'|'jpg') {
  if (!sections.some(s => s.text.trim())) throw new Error('No readable text was found. Images and diagrams are not extracted by this basic preview.');
  if (sections.reduce((sum,s) => sum + s.text.length, 0) > MAX_REPRINT_CHARS)
    throw new Error('Basic print preview supports up to 120,000 characters.');
  await document.fonts.load('24px "LocalConvert Bangla"','বাংলা').catch(() => undefined);
  signal.throwIfAborted();
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas preview is unavailable.');
  let pdf: import('pdf-lib').PDFDocument | undefined;
  if (extension === 'pdf') pdf = await (await import('pdf-lib')).PDFDocument.create();
  const outputs: Output[] = [];
  let pageCount = 0;
  const font = '24px "LocalConvert Bangla", "Nirmala UI", Arial, sans-serif';
  const maxLines = Math.floor((PAGE_H-2*MARGIN-102)/LINE_H);
  try {
    for (const {heading,text} of sections) {
      const lines: string[] = [];
      ctx.font = font;
      for (const line of text.replace(/\r\n?/g,'\n').split('\n')) {
        signal.throwIfAborted();
        lines.push(...wrapText(ctx,line.replace(/\t/g,'    '),PAGE_W-2*MARGIN));
        if (lines.length > maxLines * MAX_PRINT_PAGES) throw new Error('Basic print preview supports up to 20 output pages.');
      }
      if (!lines.length) lines.push('');
      for (let start=0;start<lines.length;start+=maxLines) {
        signal.throwIfAborted();
        if (++pageCount > MAX_PRINT_PAGES) throw new Error('Basic print preview supports up to 20 output pages.');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0,0,PAGE_W,PAGE_H);
        ctx.direction = 'ltr';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#152238';
        ctx.font = '600 30px "LocalConvert Bangla", "Nirmala UI", Arial, sans-serif';
        ctx.fillText(heading, MARGIN, MARGIN, PAGE_W - 2*MARGIN);
        ctx.fillStyle = '#4c5f77';
        ctx.font = '16px Arial, sans-serif';
        ctx.fillText('LocalConvert Toolbox · Basic reflow preview', MARGIN, MARGIN+46);
        ctx.fillStyle = '#152238';
        ctx.font = font;
        lines.slice(start,start+maxLines).forEach((line,i) => {
          ctx.direction = /^[\s\p{P}]*[\u0590-\u08FF]/u.test(line) ? 'rtl' : 'ltr';
          ctx.textAlign = ctx.direction === 'rtl' ? 'right' : 'left';
          ctx.fillText(line, ctx.direction === 'rtl' ? PAGE_W-MARGIN : MARGIN, MARGIN+94+i*LINE_H);
        });
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#4c5f77';
        ctx.font = '16px Arial, sans-serif';
        ctx.fillText('Page ' + pageCount, MARGIN, PAGE_H-MARGIN+8);
        const jpeg = await new Promise<Blob>((resolve,reject) =>
          canvas.toBlob(b => b ? resolve(b) : reject(new Error('Could not create preview image.')), 'image/jpeg', .91)
        );
        signal.throwIfAborted();
        if (pdf) {
          const image = await pdf.embedJpg(await jpeg.arrayBuffer());
          const p = pdf.addPage([595.28,841.89]);
          p.drawImage(image,{x:0,y:0,width:p.getWidth(),height:p.getHeight()});
        } else outputs.push({name:`${name}-reflow-page-${String(pageCount).padStart(2,'0')}.jpg`,blob:jpeg});
      }
    }
    if (pdf) {
      pdf.setTitle(name + ' (basic reflow)');
      pdf.setProducer('LocalConvert Toolbox');
      signal.throwIfAborted();
      const bytes = await pdf.save();
      signal.throwIfAborted();
      return [{name:name+'-reflow.pdf',blob:new Blob([new Uint8Array(bytes)],{type:'application/pdf'})}];
    }
    return outputs;
  } finally {
    canvas.width = canvas.height = 1;
  }
}

export async function runOfficeTool(id: string, ctx: Context): Promise<Output[]> {
  const { signal, files } = ctx;
  signal.throwIfAborted();
  if (id === 'text-to-word') {
    const source = await readText(ctx,/\.txt$/i,500_000);
    return [{name:source.name+'.docx',blob:await makeDocx(source.text)}];
  }
  if (id === 'csv-to-excel') {
    const source = await readText(ctx,/\.(csv|tsv)$/i);
    return [{name:source.name+'.xlsx',blob:await makeXlsx([{name:'Data',rows:parseCsv(source.text,/\.tsv$/i.test(files[0]?.name ?? '') ? '\t' : ',')}])}];
  }
  if (id === 'html-to-pdf') {
    const source = await readText(ctx,/\.html?$/i,500_000);
    return makePrintout([{heading:source.name,text:htmlToPrintableText(source.text)}],signal,source.name,'pdf');
  }
  const file = oneFile(files);
  const stem = safeStem(file.name);
  switch (id) {
    case 'word-to-text': {
      const {text} = await readDocx(file,signal);
      if (!text.trim()) throw new Error('No readable body text or table rows were found.');
      return [textFile(stem+'.txt',text)];
    }
    case 'word-to-excel': {
      const {tables} = await readDocx(file,signal);
      if (!tables.length) throw new Error('No top-level Word tables were found. Text outside tables is not exported.');
      return [{name:stem+'-tables.xlsx',blob:await makeXlsx(tables)}];
    }
    case 'excel-to-csv': {
      const sheets = await readXlsx(file,signal);
      return sheets.map((s,i) => textFile(`${stem}-${i+1}-${safeStem(s.name)}.csv`,'\uFEFF'+writeCsv(s.rows),'text/csv;charset=utf-8'));
    }
    case 'word-to-pdf':
    case 'word-to-jpg': {
      const word = await readDocx(file,signal);
      return makePrintout([{heading:stem,text:word.text}],signal,stem,id === 'word-to-pdf' ? 'pdf':'jpg');
    }
    case 'excel-to-pdf':
    case 'excel-to-jpg': {
      const sheets = await readXlsx(file,signal);
      return makePrintout(sheets.map(s => ({heading:s.name,text:s.rows.map(r => r.map(c => c.replace(/\r?\n/g,' ')).join('   |   ')).join('\n')})),
        signal,stem,id === 'excel-to-pdf' ? 'pdf':'jpg');
    }
    case 'ppt-to-pdf': {
      const slides = await readPptx(file,signal);
      return makePrintout(slides.map((text,i) => ({heading:'Slide ' + (i+1),text})),signal,stem,'pdf');
    }
    default:
      throw new Error('Unknown Office tool.');
  }
}
