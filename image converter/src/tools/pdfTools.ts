import type { PDFDocument as PdfDocument } from 'pdf-lib';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

type Context = { files: File[]; text: string; signal: AbortSignal };
type Output = { name: string; blob: Blob; text?: string };

const MiB = 1024 * 1024;
const PDF_MAX_PAGES = 60;
const IMAGE_MAX_PAGES = 20;
const IMAGE_MAX_BYTES = 20 * MiB;
const PDF_MAX_BYTES = 32 * MiB;
const MAX_TOTAL_BYTES = 64 * MiB;
const MAX_RENDER_PIXELS = 4_000_000;
const MAX_EMBED_PIXELS = 6_000_000;
const MAX_EMBED_EDGE = 3400;
const A4: [number, number] = [595.28, 841.89];

function checkFiles(files: File[], maxCount: number, maxSize: number, pdf: boolean) {
  if (!files.length) throw new Error('Choose at least one file.');
  if (files.length > maxCount) throw new Error(`Choose at most ${maxCount} files at once.`);
  if (files.some(file => file.size === 0 || file.size > maxSize)) {
    throw new Error(`Each input must be nonempty and at most ${maxSize / MiB} MiB.`);
  }
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_BYTES) {
    throw new Error('The complete input batch exceeds 64 MiB.');
  }
  if (pdf && files.some(file => file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name))) {
    throw new Error('Choose PDF files only.');
  }
}

function makeBlob(value: Uint8Array | string, type: string) {
  // Copy into an ArrayBuffer-backed view for BlobPart's typed array contract.
  return new Blob([typeof value === 'string' ? value : new Uint8Array(value)], { type });
}
function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((ok, fail) => {
    canvas.toBlob(blob => blob ? ok(blob) : fail(new Error('The browser could not encode this page.')), type, quality);
  });
}
function clearCanvas(canvas: HTMLCanvasElement) {
  canvas.width = canvas.height = 0;
}
function cleanStem(name: string) {
  return name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 90) || 'document';
}
async function savePdf(document: PdfDocument, name: string, signal: AbortSignal): Promise<Output[]> {
  signal.throwIfAborted();
  const bytes = await document.save();
  signal.throwIfAborted();
  const { PDFDocument } = await import('pdf-lib');
  const check = await PDFDocument.load(bytes, { updateMetadata: false });
  if (check.getPageCount() !== document.getPageCount()) throw new Error('The output PDF did not pass a page count check.');
  return [{ name, blob: makeBlob(bytes, 'application/pdf') }];
}

async function jpegForImage(file: File, signal: AbortSignal) {
  const { loadImageFile } = await import('../utils/imageProcessor');
  const source = await loadImageFile(file);
  const canvas = document.createElement('canvas');
  try {
    signal.throwIfAborted();
    const image = new Image();
    image.src = source.previewUrl;
    await image.decode();
    signal.throwIfAborted();
    const { width, height } = source;
    const scale = Math.min(1, MAX_EMBED_EDGE / Math.max(width, height), Math.sqrt(MAX_EMBED_PIXELS / (width * height)));
    canvas.width = Math.max(1, Math.floor(width * scale));
    canvas.height = Math.max(1, Math.floor(height * scale));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas is unavailable.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await (await canvasBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer();
  } finally {
    URL.revokeObjectURL(source.previewUrl);
    clearCanvas(canvas);
  }
}

async function imagesToPdf({ files, signal }: Context) {
  checkFiles(files, IMAGE_MAX_PAGES, IMAGE_MAX_BYTES, false);
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  let bytes = 0;
  for (const file of files) {
    signal.throwIfAborted();
    let jpeg: ArrayBuffer;
    try { jpeg = await jpegForImage(file, signal); }
    catch (error) {
      signal.throwIfAborted();
      throw new Error(`Could not read ${file.name}: ${error instanceof Error ? error.message : 'unsupported image'}`);
    }
    bytes += jpeg.byteLength;
    if (bytes > 36 * MiB) throw new Error('The combined image PDF is too large. Split the image batch.');
    const img = await pdf.embedJpg(jpeg);
    const dims: [number, number] = img.width > img.height ? [A4[1], A4[0]] : A4;
    const page = pdf.addPage(dims);
    const fit = img.scaleToFit(dims[0] - 36, dims[1] - 36);
    page.drawImage(img, { x: (dims[0] - fit.width) / 2, y: (dims[1] - fit.height) / 2, ...fit });
  }
  return savePdf(pdf, 'images.pdf', signal);
}
async function mergePdfs({ files, signal }: Context) {
  checkFiles(files, 12, PDF_MAX_BYTES, true);
  if (files.length < 2) throw new Error('Choose at least two PDFs to merge.');
  signal.throwIfAborted();
  if (typeof Worker !== 'function') throw new Error('This browser does not support the local PDF merge worker.');
  const { default: MergeWorker } = await import('./mergePdf.worker?worker&inline');
  signal.throwIfAborted();
  const worker = new MergeWorker();
  try {
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      let nextIndex = 0;
      let pending = false;
      let finished = false;
      const timer = window.setTimeout(() => fail('PDF merge timed out. Try smaller PDFs.'), 75_000);
      const cleanUp = () => {
        if (finished) return false;
        finished = true;
        window.clearTimeout(timer);
        signal.removeEventListener('abort', stop);
        return true;
      };
      const fail = (message: string) => { if (cleanUp()) reject(new Error(message)); };
      const stop = () => {
        if (cleanUp()) reject(signal.reason ?? new DOMException('Cancelled', 'AbortError'));
      };
      if (signal.aborted) { stop(); return; }
      signal.addEventListener('abort', stop, { once: true });
      worker.onmessage = async ({ data }) => {
        if (finished) return;
        if (data?.fileIndex !== undefined) {
          if (pending || data.fileIndex !== nextIndex || nextIndex >= files.length) {
            fail('The local PDF merge requested an invalid file.');
            return;
          }
          const index = nextIndex;
          const file = files[index];
          pending = true;
          try {
            // WebKit file:// cannot read a File's null-origin Blob from a
            // dedicated worker. Read here asynchronously and transfer bytes.
            const buffer = await file.arrayBuffer();
            if (finished) return;
            if (buffer.byteLength !== file.size) {
              fail('The selected PDF could not be read completely.');
              return;
            }
            pending = false;
            nextIndex++;
            worker.postMessage({ fileIndex: index, bytes: buffer }, [buffer]);
          } catch {
            fail('Could not read ' + file.name + ' for local PDF merge.');
          }
          return;
        }
        if (typeof data?.error === 'string') {
          fail(data.error);
        } else if (!pending && nextIndex === files.length &&
          data?.bytes instanceof ArrayBuffer && data.bytes.byteLength) {
          if (cleanUp()) resolve(data.bytes);
        } else {
          fail('The local PDF merge returned invalid data.');
        }
      };
      worker.onerror = () => fail('The local PDF merge worker could not start.');
      worker.onmessageerror = () => fail('The local PDF merge returned invalid data.');
      try { worker.postMessage({ files: files.map(({ name, size }) => ({ name, size })) }); }
      catch { fail('Could not start the local PDF merge.'); }
    });
    signal.throwIfAborted();
    return [{ name: 'merged.pdf', blob: new Blob([bytes], { type: 'application/pdf' }) }];
  } finally {
    worker.terminate();
  }
}

async function withPdf<T>(file: File, signal: AbortSignal, fn: (pdf: PDFDocumentProxy) => Promise<T>): Promise<T> {
  const [pdfjs, workerModule] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&inline'),
  ]);
  signal.throwIfAborted();
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  // Feed only local bytes to the explicitly bundled worker. No document URL,
  // remote fonts, CMaps, external decoder URLs, XFA or script execution.
  const port = new workerModule.default();
  const worker = pdfjs.PDFWorker.create({ port });
  const task = pdfjs.getDocument({
    data: bytes, worker, disableRange: true, disableStream: true, disableAutoFetch: true,
    isEvalSupported: false, stopAtErrors: true, enableXfa: false, useWasm: false,
    isOffscreenCanvasSupported: false, isImageDecoderSupported: false, maxImageSize: 16_000_000,
    useSystemFonts: true, useWorkerFetch: false,
  // PDF.js v6 retains a compatibility check for these options but no longer exposes isEvalSupported in its d.ts.
  } as Parameters<typeof pdfjs.getDocument>[0]);
  let timedOut = false;
  const stop = () => { void task.destroy().catch(() => undefined); };
  const timer = window.setTimeout(() => { timedOut = true; stop(); }, 75_000);
  signal.addEventListener('abort', stop, { once: true });
  try {
    const pdf = await task.promise;
    signal.throwIfAborted();
    if (pdf.numPages < 1 || pdf.numPages > PDF_MAX_PAGES) {
      throw new Error(`This tool supports PDFs with 1–${PDF_MAX_PAGES} pages.`);
    }
    return await fn(pdf);
  } catch (error) {
    signal.throwIfAborted();
    if (timedOut) throw new Error('PDF processing timed out. Try a smaller PDF.');
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    await task.destroy().catch(() => undefined);
    worker.destroy();
    port.terminate();
  }
}

async function renderPage(page: PDFPageProxy, signal: AbortSignal, maxPixels = MAX_RENDER_PIXELS) {
  signal.throwIfAborted();
  const view = page.getViewport({ scale: 1 });
  if (!Number.isFinite(view.width) || !Number.isFinite(view.height) || view.width < 1 || view.height < 1) {
    throw new Error('The PDF contains a page with invalid dimensions.');
  }
  const scale = Math.min(1.8, 3000 / Math.max(view.width, view.height), Math.sqrt(maxPixels / (view.width * view.height)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas is unavailable.');
  const rendering = page.render({ canvas, canvasContext: context, viewport, background: '#ffffff', annotationMode: 0 });
  const cancel = () => rendering.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await rendering.promise;
    signal.throwIfAborted();
    return canvas;
  } catch (error) {
    clearCanvas(canvas);
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

async function pdfToJpg({ files, signal }: Context) {
  checkFiles(files, 1, PDF_MAX_BYTES, true);
  const stem = cleanStem(files[0].name);
  return withPdf(files[0], signal, async pdf => {
    if (pdf.numPages > 24) throw new Error('PDF to JPG supports up to 24 pages per file.');
    const outputs: Output[] = [];
    let totalBytes = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(i);
      const canvas = await renderPage(page, signal);
      try {
        const blob = await canvasBlob(canvas, 'image/jpeg', 0.92);
        totalBytes += blob.size;
        if (totalBytes > 50 * MiB) throw new Error('The exported JPGs are too large. Split the PDF.');
        outputs.push({ name: `${stem}-page-${String(i).padStart(3, '0')}.jpg`, blob });
      } finally {
        clearCanvas(canvas);
        page.cleanup();
      }
    }
    return outputs;
  });
}

async function pageText(page: PDFPageProxy) {
  const content = await page.getTextContent();
  let text = '';
  for (const item of content.items) {
    if (!('str' in item)) continue;
    if (text && !/\s$/u.test(text) && !/^\s/u.test(item.str)) text += ' ';
    text += item.str + (item.hasEOL ? '\n' : '');
    if (text.length > 120_000) throw new Error('The text layer on a PDF page exceeds the extraction limit.');
  }
  return text.trim();
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char] ?? char));
const noText = '[No embedded text detected. This page may be a scan, illustration, or blank.]';

async function extractPdf({ files, signal }: Context, html: boolean) {
  checkFiles(files, 1, PDF_MAX_BYTES, true);
  const stem = cleanStem(files[0].name);
  return withPdf(files[0], signal, async pdf => {
    const pages: string[] = [];
    let total = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(i);
      try {
        const text = await pageText(page);
        total += text.length;
        if (total > 1_200_000) throw new Error('Extracted text exceeds the document limit. Try a shorter PDF.');
        pages.push(text || noText);
      } finally { page.cleanup(); }
    }
    signal.throwIfAborted();
    if (!html) {
      const text = pages.map((page, i) => `--- Page ${i + 1} ---\n${page}`).join('\n\n');
      return [{ name: `${stem}.txt`, blob: makeBlob(text, 'text/plain;charset=utf-8'), text }];
    }
    const sections = pages.map((page, i) =>
      `<section><h2>Page ${i + 1}</h2><pre dir="auto">${escapeHtml(page)}</pre></section>`).join('\n');
    const text = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(stem)}</title>
<style>body{max-width:56rem;margin:2rem auto;padding:0 1rem;font:16px system-ui,sans-serif;line-height:1.6}section{border-top:1px solid #999;margin-top:2rem}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}</style>
<h1>${escapeHtml(stem)}</h1><p>Extracted PDF text; original layout and images are not reproduced.</p>
${sections}
</html>`;
    return [{ name: `${stem}.html`, blob: makeBlob(text, 'text/html;charset=utf-8') }];
  });
}

function wrapLines(text: string, limit: number, measure: (line: string) => number) {
  const lines: string[] = [];
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.match(/\s+|\S+/gu) ?? []) {
      if (measure(line + word) <= limit) { line += word; continue; }
      if (line.trim()) lines.push(line.trimEnd());
      line = '';
      if (!word.trim()) continue;
      if (measure(word) <= limit) { line = word; continue; }
      const chars = segmenter ? Array.from(segmenter.segment(word), s => s.segment) : Array.from(word);
      for (const character of chars) {
        if (line && measure(line + character) > limit) { lines.push(line); line = ''; }
        line += character;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

async function textToPdf({ text, signal }: Context) {
  if (!text.trim() || text.length > 30_000) throw new Error('Enter 1–30,000 characters.');
  signal.throwIfAborted();
  text = text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  let native = true;
  try { font.encodeText(text.replace(/\n/g, '')); } catch { native = false; }
  const margin = 44, row = 18, perPage = Math.floor((A4[1] - margin * 2) / row);
  const canvas = document.createElement('canvas');
  try {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas is unavailable.');
    const fontSpec = '26px "LocalConvert Bangla", "Nirmala UI", system-ui, sans-serif';
    if (!native && /[\u0980-\u09ff]/.test(text)) await document.fonts.load('26px "LocalConvert Bangla"', 'বাংলা');
    context.font = fontSpec;
    const lines = wrapLines(text, A4[0] - 2 * margin, value => native ? font.widthOfTextAtSize(value, 12) : context.measureText(value).width / 2);
    if (lines.length > perPage * 25) throw new Error('The text exceeds 25 pages. Reduce the input.');
    for (let start = 0; start < lines.length; start += perPage) {
      signal.throwIfAborted();
      const chunk = lines.slice(start, start + perPage);
      const page = pdf.addPage(A4);
      if (native) {
        chunk.forEach((value, i) => page.drawText(value, { x: margin, y: A4[1] - margin - 12 - row * i, font, size: 12, color: rgb(.08, .11, .17) }));
      } else {
        canvas.width = Math.round(A4[0] * 2);
        canvas.height = Math.round(A4[1] * 2);
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.font = fontSpec;
        context.textBaseline = 'alphabetic';
        context.fillStyle = '#141c2b';
        chunk.forEach((value, i) => {
          const rtl = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(value);
          context.direction = rtl ? 'rtl' : 'ltr';
          context.textAlign = rtl ? 'right' : 'left';
          context.fillText(value, rtl ? canvas.width - margin * 2 : margin * 2, (margin + 13 + row * i) * 2);
        });
        const image = await pdf.embedPng(await (await canvasBlob(canvas, 'image/png')).arrayBuffer());
        page.drawImage(image, { x: 0, y: 0, width: A4[0], height: A4[1] });
      }
    }
    return savePdf(pdf, native ? 'text.pdf' : 'text-rasterized.pdf', signal);
  } finally { clearCanvas(canvas); }
}

export async function runPdfTool(id: string, ctx: Context): Promise<Output[]> {
  switch (id) {
    case 'image-to-pdf': return imagesToPdf(ctx);
    case 'merge-pdf': return mergePdfs(ctx);
    case 'pdf-to-jpg': return pdfToJpg(ctx);
    case 'pdf-to-text': return extractPdf(ctx, false);
    case 'pdf-to-html': return extractPdf(ctx, true);
    case 'text-to-pdf': return textToPdf(ctx);
    default: throw new Error('Unknown PDF tool.');
  }
}

export type PositionedPdfToken = { str: string; x: number; y: number; w: number };
export type PositionedPdfPage = { lines: PositionedPdfToken[][]; scanned: boolean };

/** Position text-layer tokens only; callers must not treat a no-text page as a successful scan. */
export async function extractPdfPositioned(file: File, signal: AbortSignal): Promise<PositionedPdfPage[]> {
  checkFiles([file], 1, PDF_MAX_BYTES, true);
  return withPdf(file, signal, async pdf => {
    const results: PositionedPdfPage[] = [];
    let total = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      try {
        const content = await page.getTextContent();
        const tokens: PositionedPdfToken[] = [];
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) continue;
          total += item.str.length;
          if (total > 500_000 || tokens.length > 18_000) throw new Error('PDF text spans exceed the extraction limit.');
          const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(item.width)) throw new Error('Unexpected PDF text positions.');
          tokens.push({ str: item.str, x, y, w: item.width });
        }
        const lines: PositionedPdfToken[][] = [];
        tokens.sort((a,b) => a.y - b.y || a.x - b.x).forEach(token => {
          const last = lines.at(-1);
          if (last && Math.abs(last[0].y - token.y) <= 2.4) last.push(token);
          else lines.push([token]);
        });
        lines.forEach(line => line.sort((a,b) => a.x - b.x));
        results.push({ lines, scanned: !tokens.length });
      } finally { page.cleanup(); }
    }
    return results;
  });
}
