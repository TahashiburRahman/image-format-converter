import { extractPdfPositioned } from './pdfTools';
import { makeDocx, makeXlsx, writeCsv } from './officeData';

export type ExtractToolContext = {files:File[];text:string;signal:AbortSignal};
type Out = { name:string;blob:Blob;text?:string };
type TextAtom = {str:string;x:number;y:number;w:number};
type PositionedPage = {lines:TextAtom[][];scanned:boolean};

const MAX_IMAGE = 20 * 1024 * 1024;
const MAX_PDF = 24 * 1024 * 1024;
const MAX_LINES = 5_000;
const MAX_CHARS = 220_000;
const PDF_TOOLS = new Set(['pdf-to-word','pdf-to-excel','pdf-to-csv','bank-statement']);
const IMAGE_TOOLS = new Set(['jpg-to-word','jpg-to-excel']);
const stem = (name:string) => (name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\u0000-\u001F]/g,'_').trim().slice(0,100) || 'document');
const nativeText = (line:TextAtom[])=>line.map(item=>item.str.trim()).filter(Boolean).join(' ');

function checkTextLimits(pages:string[][]) {
  let lines=0, count=0;
  for (const page of pages) for (const line of page) {
    if (++lines>MAX_LINES || line.length>8_000 || (count+=line.length)>MAX_CHARS) {
      throw new Error('This file contains too much text for a single export. Split it into smaller files.');
    }
  }
}

// Retain meaningful repeated spaces only when the source actually separated
// them. If OCR collapses the columns, keep that text as a literal single cell.
function imageCells(line:string) {
  const cells=line.trim().split(/(?:\s*\t\s*| {3,})/).filter(Boolean);
  return cells.length<=48?cells:[...cells.slice(0,47),cells.slice(47).join('   ')];
}

function geometryCells(line:TextAtom[]) {
  const parts=line.filter(x=>x.str.trim());
  if (!parts.length) return [];
  const charWidths=parts.filter(x=>x.w>0).map(x=>x.w/Math.max(1,[...x.str.trim()].length)).sort((a,b)=>a-b);
  const breakGap=Math.max(10, 2.4*(charWidths[Math.floor(charWidths.length/2)]??4));
  const result=[parts[0].str.trim()];
  for (let i=1;i<parts.length;i++) {
    const { str,x }=parts[i];
    const previous=parts[i-1];
    if (x-previous.x-previous.w>breakGap && result.length<48) result.push(str.trim());
    else result[result.length-1]+=' '+str.trim();
  }
  return result;
}

const dates=/^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})$/;
const amounts=/^(?:[($£€৳ +\-]*)(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}[)]?$/;

export function bankRows(pages:PositionedPage[]) {
  const rows:string[][]=[['Date','Description','Amount','Balance']];
  for (const [index,page] of pages.entries()) {
    const lines=page.lines.filter(line=>nativeText(line));
    const header=lines.findIndex(line=> {
      const headings=line.filter(x=>x.str.trim()).map(x=>x.str.trim().toLowerCase());
      return headings.length===4 && headings.join('|')==='date|description|amount|balance';
    });
    if (header<0) throw new Error(`Page ${index+1} must show separate Date, Description, Amount, and Balance columns. Other bank layouts are not supported.`);
    const columns=lines[header].filter(x=>x.str.trim()).map(item=>item.x);
    if (!columns.every((x,i)=>!i || x>columns[i-1]+10)) throw new Error('The statement’s columns could not be separated.');
    const bounds=columns.slice(1).map((x,i)=>(x+columns[i])/2);
    const pageStart=rows.length;
    for (const line of lines.slice(header+1)) {
      const combined=nativeText(line);
      // A known page-number footer carries no transaction content.
      if (/^page\s+\d+\s+(?:of|\/)\s+\d+$/i.test(combined)) continue;
      const cells:string[][]=[[],[],[],[]];
      for (const atom of line) {
        if (!atom.str.trim()) continue;
        const col=bounds.filter(x=>atom.x>=x).length;
        cells[col].push(atom.str.trim());
      }
      const row=cells.map(chunks=>chunks.join(' '));
      if (!dates.test(row[0]) || !row[1] || !amounts.test(row[2]) || !amounts.test(row[3])) {
        throw new Error(`Page ${index+1} contains a row that cannot be split safely. No partial bank export was created. Try PDF → CSV for manual review.`);
      }
      rows.push(row);
    }
    if (rows.length===pageStart) throw new Error(`Page ${index+1} has no supported transaction rows.`);
  }
  return rows;
}

export async function runExtractionTool(id:string,ctx:ExtractToolContext):Promise<Out[]> {
  if (!PDF_TOOLS.has(id) && !IMAGE_TOOLS.has(id)) throw new Error('Unknown extraction tool.');
  const {files,signal}=ctx;
  if (files.length!==1) throw new Error('Choose one file at a time.');
  const file=files[0];
  const name=stem(file.name);
  signal.throwIfAborted();
  const word = async (pages:string[][]) => {
    const blob=await makeDocx(pages.map(lines=>lines.join('\n')).join('\n\n'));
    signal.throwIfAborted();
    return blob;
  };
  const excel = async (rows:string[][]) => {
    const blob=await makeXlsx([{name:'Extracted text',rows}]);
    signal.throwIfAborted();
    return blob;
  };
  if (IMAGE_TOOLS.has(id)) {
    if (!/\.(?:jpe?g|png|webp)$/i.test(file.name) || file.size>MAX_IMAGE || !file.size) throw new Error('Choose one non-empty JPG, PNG, or WebP image up to 20 MiB.');
    const { recognizeImage }=await import('../utils/ocrEngine');
    const reading=await recognizeImage(file,{languages:['ben','eng'],mode:'standard',signal,onProgress:()=>{}});
    if (!reading.text.trim() || (reading.confidence!==null && reading.confidence<45)) throw new Error('No reliable text was found. Try Image to Text to review and manually correct its reading.');
    const lines=reading.text.split(/\r?\n/);
    checkTextLimits([lines]);
    if (id==='jpg-to-word') return [{name:name+'-ocr-text.docx',blob:await word([lines])}];
    return [{name:name+'-review-ocr.xlsx',blob:await excel(lines.filter(line=>line.trim()).map(imageCells))}];
  }
  if (!/\.pdf$/i.test(file.name) || file.size>MAX_PDF || !file.size) throw new Error('Choose one non-empty PDF up to 24 MiB.');
  const pages=await extractPdfPositioned(file,signal);
  const scanned=pages.flatMap((page,index)=>page.scanned ? [index+1] : []);
  if (scanned.length) {
    throw new Error(`No selectable text on page${scanned.length===1?'':'s'} ${scanned.slice(0,10).join(', ')}${scanned.length>10?'…':''}. No partial export was created. Render those pages as images and run Image to Text separately.`);
  }
  const plain=pages.map(page=>page.lines.map(nativeText));
  checkTextLimits(plain);
  if (!plain.some(page=>page.some(Boolean))) throw new Error('No text was found.');
  if (id==='pdf-to-word') return [{name:name+'-reflowed.docx',blob:await word(plain)}];
  const rows=id==='bank-statement'?bankRows(pages):pages.flatMap(page=>page.lines.map(geometryCells).filter(row=>row.length));
  if (id==='pdf-to-excel') return [{name:name+'-review.xlsx',blob:await excel(rows)}];
  const csv=writeCsv(rows)+'\r\n';
  return [{name:name+(id==='bank-statement'?'-review-transactions':'-review')+'.csv',blob:new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'})}];
}
