import type { Page } from 'tesseract.js';
import type { OcrOptions, OcrResult } from '../components/OcrView';
import { rereadLocally } from './ocrRereader';
import { locateTransaction, receiptToken, type TransactionReading } from './transactionReading';
import { loadImageFile } from './imageProcessor';
import languageList from '../../ocr-languages.json';

type Reading = { text: string; confidence: number | null };
// Some screenshots contain a narrow column of document icons. Tesseract can
// group it as one long vertical "word", then insert that noise among the good
// rows. Only remove a likely icon gutter when a substantial, horizontally
// aligned numbered list is actually present to its right.
type Rect = { x0: number; x1: number; y0: number; y1: number };
type NumberedRow = { text: string; confidence: number; bodyBounds?: Rect };
type PageReading = Reading & { numbered?: Map<number, NumberedRow>; aiReviewed?: number[] };
const reviewRows = (page: PageReading) => page.numbered && [...page.numbered].filter(([, row]) => row.confidence < 40).map(([number]) => number);
function withoutIconGutter(page: Page): PageReading {
  // Tesseract fast can emit a spurious glyph at exactly 0 confidence
  // on a blank image. Treat that as no reading, not a review candidate.
  const raw = page.confidence === 0 ? '' : page.text.trim();
  const original = { text: raw, confidence: raw && Number.isFinite(page.confidence) ? page.confidence : null };
  if (!page.blocks || !raw) return original;
  const lines = page.blocks.flatMap(block => block.paragraphs.flatMap(p => p.lines));
  const numbered = lines.flatMap(line => {
    const match = /^(\d{1,3})([.),])\s+\S/u.exec(line.text.trim());
    return match ? [{ ...line, number: Number(match[1]), delimiter: match[2] }] : [];
  }).sort((a, b) => a.bbox.y0 - b.bbox.y0);
  if (numbered.length < 5) return original;
  const tallest = Math.max(...numbered.map(line => line.bbox.y1 - line.bbox.y0));
  const left = Math.min(...numbered.map(line => line.bbox.x0));
  if (numbered.some((line, i) => (i > 0 && line.number !== numbered[i - 1].number + 1) ||
    line.bbox.x0 - left > tallest)) return original;
  const top = numbered[0].bbox.y0, bottom = numbered[numbered.length - 1].bbox.y1;
  const stray = new Set(lines.filter(line => {
    const { x0, x1, y0, y1 } = line.bbox;
    const overlap = Math.min(bottom, y1) - Math.max(top, y0);
    return x1 <= left && y1 - y0 > Math.max(4 * tallest, 4 * (x1 - x0)) &&
      overlap > 0.6 * (y1 - y0) && line.words.length > 0 &&
      line.confidence < 56 && line.text.trim();
  }).map(line => line.text.trim()));
  if (!stray.size) return original;
  const rows = raw.split('\n');
  const frequencies = new Map<string, number>();
  for (const row of rows) {
    const text = row.trim();
    frequencies.set(text, (frequencies.get(text) ?? 0) + 1);
  }
  const remaining = rows.filter(row => !stray.has(row.trim()) || frequencies.get(row.trim()) !== 1);
  if (remaining.length === rows.length) return original;
  const normalized = new Map<string, string>();
  const periodCount = numbered.filter(line => line.delimiter === '.').length;
  const candidates = new Map(numbered.map((line, index) => {
    const rawLine = line.text.trim();
    // A single comma between period-numbered neighbors in this already
    // verified list is usually a period misread. Don't change comma lists.
    const text = line.delimiter === ',' && periodCount === numbered.length - 1 &&
      numbered[index - 1]?.delimiter === '.' && numbered[index + 1]?.delimiter === '.' &&
      frequencies.get(rawLine) === 1 ? rawLine.replace(/^(\d{1,3}),/u, '$1.') : rawLine;
    if (text !== rawLine) normalized.set(rawLine, text);
    // The item number is usually clear even when the file name isn't.
    const words = line.words.slice(1);
    return [line.number, {
      text,
      bodyBounds: words.length ? {
        x0: Math.min(...words.map(word => word.bbox.x0)), y0: Math.min(...words.map(word => word.bbox.y0)),
        x1: Math.max(...words.map(word => word.bbox.x1)), y1: Math.max(...words.map(word => word.bbox.y1)),
      } : undefined,
      confidence: words.length ? words.reduce((total, word) => total + word.confidence, 0) / words.length : line.confidence,
    }];
  }));
  return { ...original, numbered: candidates, text: remaining.map(row => normalized.get(row.trim()) ?? row).join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}

type LayoutEvidence = { words: string[]; smallGrid: boolean };
function layoutEvidence(page: Page): LayoutEvidence {
  const lines = page.blocks?.flatMap(block => block.paragraphs.flatMap(p => p.lines)) ?? [];
  const reliable = lines.flatMap(line => line.words.flatMap(word => {
    const text = word.text.normalize('NFKC').toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, '');
    return word.confidence >= 74 && /\p{L}/u.test(text) && text.length >= 2 ? [{ text, height: word.bbox.y1 - word.bbox.y0 }] : [];
  }));
  const words = reliable.map(item => item.text);
  if (reliable.length < 18) return { words, smallGrid: false };
  const sizes = reliable.map(item => item.height).sort((a, b) => a - b);
  const height = sizes[Math.floor(sizes.length / 2)];
  if (height < 5 || height > 17) return { words, smallGrid: false };
  const byRow = lines.filter(line => line.words.length > 1 && line.words.length <= 8 &&
    /\p{L}/u.test(line.text)).map(line => line.bbox).sort((a, b) => a.y1 - b.y1);
  const rows: { baseline: number; boxes: Rect[] }[] = [];
  for (const box of byRow) {
    const row = rows[rows.length - 1];
    if (!row || box.y1 - row.baseline > height * 0.7) rows.push({ baseline: box.y1, boxes: [box] });
    else row.boxes.push(box);
  }
  const columns = rows.filter(row => {
    const boxes = [...row.boxes].sort((a, b) => a.x0 - b.x0);
    return boxes.some((box, index) => index > 0 && box.x0 - boxes[index - 1].x1 >= height * 2);
  });
  // Isolated, repeated rows with wide horizontal gaps resemble grids of UI
  // labels. Dense paragraphs or ordinary lines should stay on the fast path.
  return { words, smallGrid: columns.filter((row, i) => i > 0 &&
    row.baseline - columns[i - 1].baseline >= height * 2).length >= 2 };
}

function substantiallyImproved(original: LayoutEvidence, retry: LayoutEvidence): boolean {
  if (retry.words.length < original.words.length + Math.max(2, original.words.length * .05)) return false;
  const available = new Map<string, number>();
  for (const text of retry.words) available.set(text, (available.get(text) ?? 0) + 1);
  let retained = 0;
  for (const text of original.words) {
    const count = available.get(text) ?? 0;
    if (count > 0) { available.set(text, count - 1); retained++; }
  }
  return retained >= original.words.length * .84;
}

function removeProvenGridIconPrefixes(page: Page, context: CanvasRenderingContext2D): PageReading {
  const reading = withoutIconGutter(page);
  if (reading.numbered || !page.blocks) return reading;
  const raw = reading.text.split('\n');
  const unique = new Map<string, number>();
  for (const line of raw) unique.set(line.trim(), (unique.get(line.trim()) ?? 0) + 1);
  const candidates: Array<{ original: string; cleaned: string }> = [];
  for (const line of page.blocks.flatMap(block => block.paragraphs.flatMap(p => p.lines))) {
    const [first, second] = line.words;
    if (!first || !second || first.confidence >= 67 || second.confidence < 38) continue;
    const a = first.bbox, b = second.bbox;
    const height = a.y1 - a.y0, width = a.x1 - a.x0;
    if (height < (b.y1 - b.y0) * 1.45 || width < 6 || height > 100 || width > height * 1.1 ||
      b.x0 - a.x1 < 2 || b.x0 - a.x1 > height ||
      Array.from(first.text.matchAll(/[\p{L}\p{N}]/gu)).length > 2 || /^\d+[.,:)]$/u.test(first.text)) continue;
    const original = line.text.trim();
    if (unique.get(original) !== 1 || !original.startsWith(first.text + ' ')) continue;
    // Strongly colored, icon-sized marks in front of dark UI labels. Avoid
    // removing any prefix based only on confidence or recognized characters.
    const pixels = context.getImageData(a.x0, a.y0, width, height).data;
    let colored = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const max = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
      const min = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
      if (max - min >= 50 && min < 190) colored++;
    }
    if (colored >= width * height * .08) candidates.push({ original, cleaned: original.slice(first.text.length).trimStart() });
  }
  if (candidates.length < 3) return reading;
  const normalized = new Map(candidates.map(({ original, cleaned }) => [original, cleaned]));
  return { ...reading, text: raw.map(line => normalized.get(line.trim()) ?? line).join('\n') };
}

function closeTranscription(original: string, candidate: string) {
  if (!/^[ -~]+$/.test(candidate) || !/[A-Za-z]/.test(candidate) || candidate.length > 120) return false;
  if ((original.match(/\d+/g) ?? []).join('|') !== (candidate.match(/\d+/g) ?? []).join('|')) return false;
  const a = original.toLowerCase(), b = candidate.toLowerCase();
  const distance = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    let diagonal = distance[0]; distance[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = distance[j];
      distance[j] = Math.min(old+1, distance[j-1]+1, diagonal+(a[i-1] === b[j-1] ? 0 : 1));
      diagonal = old;
    }
  }
  return distance[b.length] <= Math.max(1, Math.min(3, Math.floor(original.length * .22)));
}
async function rereadUncertainLabels(page: PageReading, input: HTMLCanvasElement, signal: AbortSignal): Promise<PageReading> {
  if (!page.numbered || (import.meta.env.MODE === 'standalone' || location.protocol === 'file:')) return page;
  const ctx = input.getContext('2d');
  if (!ctx) return page;
  const rows: Array<{ number: number; row: NumberedRow; header: string; old: string }> = [];
  const crops: ImageData[] = [];
  for (const [number,row] of page.numbered) {
    const match = /^(\d{1,3}[.)]\s+)([ -~]{3,120})$/.exec(row.text);
    if (!match || row.confidence >= 40 || !row.bodyBounds) continue;
    const { x0, x1, y0, y1 } = row.bodyBounds;
    const left = Math.max(0,x0-3), top = Math.max(0,y0-4);
    const w = Math.min(x1+6,input.width)-left, h = Math.min(y1+4,input.height)-top;
    if (w < 12 || h < 12 || w > 1400 || h > 140 || w*h > 150_000) continue;
    rows.push({number,row,header:match[1],old:match[2]});
    crops.push(ctx.getImageData(left,top,w,h));
    if (crops.length === 4) break;
  }
  const result = await rereadLocally(crops, signal);
  signal.throwIfAborted();
  if (!result) return page;
  const changed = new Map<string,string>();
  const aiReviewed: number[] = [];
  rows.forEach(({number,row,header,old},i) => {
    const next = result[i];
    if (!next || next.text === old || !closeTranscription(old,next.text)) return;
    changed.set(row.text,header+next.text);
    page.numbered!.set(number,{...row,text:header+next.text,confidence:100*next.confidence});
    aiReviewed.push(number);
  });
  return { ...page, aiReviewed, text: page.text.split('\n').map(line => changed.get(line.trim()) ?? line).join('\n') };
}

const available = new Set(languageList.map(([code]) => code));
const offlinePacks: Record<string, (() => Promise<{ default: string }>) | undefined> = {
  eng: () => import('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'),
  ben: () => import('@tesseract.js-data/ben/4.0.0_best_int/ben.traineddata.gz?url'),
  hin: () => import('@tesseract.js-data/hin/4.0.0_best_int/hin.traineddata.gz?url'),
} as const;
const budgetPixels = 14_000_000;
const budgetSide = 4096;

const progress = (options: OcrOptions, fraction: number, message: string) =>
  options.onProgress(fraction, message);

function releaseCanvas(canvas?: HTMLCanvasElement) {
  if (canvas) { canvas.width = 0; canvas.height = 0; }
}

async function readAsset(url: string, signal: AbortSignal) {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`OCR request failed (${response.status})`);
    return response;
  } catch (error) {
    if (signal.aborted) throw signal.reason ?? error;
    throw new Error('Could not download the OCR files. Check your connection and retry, or use the Offline ZIP.');
  }
}

type TrackBytes = (key: string, loaded: number, total: number) => void;

async function readBytes(url: string, key: string, signal: AbortSignal, track: TrackBytes, limit = 8_000_000) {
  const response = await readAsset(url,signal);
  const size = Number(response.headers.get('content-length')) || 0;
  if (size > limit) throw new Error('An OCR file exceeded its download limit.');
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > limit) throw new Error('An OCR file exceeded its download limit.');
    track(key,bytes.length,bytes.length);
    return bytes;
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      if (value) {
        loaded += value.byteLength;
        if (loaded > limit) throw new Error('An OCR file exceeded its download limit.');
        parts.push(value);
        track(key,loaded,size);
      }
    }
    track(key,loaded,loaded);
    const out = new Uint8Array(loaded);
    let offset=0;
    for (const part of parts) { out.set(part,offset); offset+=part.length; }
    return out;
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
}

async function loadPacks(codes: string[], signal: AbortSignal, track: TrackBytes, assist: boolean) {
  return Promise.all(codes.map(async code => {
    if (!available.has(code)) throw new Error('This language is not in the OCR catalog.');
    const local = offlinePacks[code as keyof typeof offlinePacks];
    const offline = (import.meta.env.MODE === 'standalone' || location.protocol === 'file:');
    if (!local && offline) throw new Error('The offline ZIP includes Bengali, English, and Hindi. Open the website for more OCR languages.');
    const keepMixedBanglaQuality = code === 'ben' && codes.includes('eng');
    const preferBundled = (offline || assist || keepMixedBanglaQuality) ? local : undefined;
    const url = preferBundled ? (await preferBundled()).default : new URL(`./ocr/languages/${code}.traineddata.gz`,document.baseURI).href;
    const data = await readBytes(url,code,signal,track);
    if (data.length < 256 || data[0] !== 0x1f || data[1] !== 0x8b) throw new Error('Invalid OCR language pack.');
    return { code, data };
  }));
}
async function loadCore(signal: AbortSignal, track: TrackBytes) {
  if ((import.meta.env.MODE !== 'standalone' && location.protocol !== 'file:') && typeof DecompressionStream === 'function') {
    const url = new URL('./ocr/languages/core-lstm-7.0.0.gzipbin',document.baseURI).href;
    const packed = await readBytes(url,'engine',signal,track,2_500_000);
    const buffer = new Uint8Array(packed);
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).text();
  }
  const module = await import('tesseract.js-core/tesseract-core-lstm.wasm.js?url');
  return new TextDecoder().decode(await readBytes(module.default,'engine',signal,track));
}
async function loadWorkerCode(signal: AbortSignal, track: TrackBytes) {
  const module = await import('tesseract.js/dist/worker.min.js?url');
  return new TextDecoder().decode(await readBytes(module.default,'worker',signal,track,750_000));
}

async function raster(file: File, assist: boolean, signal: AbortSignal, crop: OcrOptions['crop']) {
  const image = await loadImageFile(file);
  try {
    signal.throwIfAborted();
    const element = new Image();
    element.src = image.previewUrl;
    await element.decode();
    signal.throwIfAborted();

    const width = Math.max(1, Math.floor(image.width * (crop?.width ?? 1)));
    const height = Math.max(1, Math.floor(image.height * (crop?.height ?? 1)));
    const x = Math.floor(image.width * (crop?.left ?? 0)), y = Math.floor(image.height * (crop?.top ?? 0));
    const tinyTextScale = assist ? Math.min(2.75, Math.max(1, 2000 / Math.max(width, height))) : 1;
    const scale = Math.min(tinyTextScale, budgetSide / Math.max(width, height), Math.sqrt(budgetPixels / (width * height)));
    const target = document.createElement('canvas');
    // A small white margin helps the recognizer segment tightly cropped text.
    const border = assist ? 8 : 0;
    target.width = Math.max(1, Math.floor(width * scale)) + border * 2;
    target.height = Math.max(1, Math.floor(height * scale)) + border * 2;
    const context = target.getContext('2d', { alpha: false });
    if (!context) throw new Error('Could not prepare the image for OCR.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, target.width, target.height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(element, x, y, width, height, border, border, target.width - border * 2, target.height - border * 2);
    return target;
  } finally {
    URL.revokeObjectURL(image.previewUrl);
  }
}

function contrast(canvas: HTMLCanvasElement, signal: AbortSignal) {
  signal.throwIfAborted();
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the alternate image.');
  const { width, height } = canvas;
  const pixels = context.getImageData(0, 0, width, height);
  const { data } = pixels;
  const histogram = new Uint32Array(256);
  const gray = (i: number) => (77 * data[i] + 150 * data[i + 1] + 29 * data[i + 2]) >> 8;
  let count = 0;
  for (let i = 0; i < data.length; i += 16) { histogram[gray(i)]++; count++; }
  const percentile = (n: number) => {
    let cumulative = 0;
    for (let i = 0; i < histogram.length; i++) {
      cumulative += histogram[i];
      if (cumulative >= count * n) return i;
    }
    return 255;
  };
  // Do not hard-threshold: fine Bengali marks can disappear with an aggressive threshold.
  const lo = percentile(.025), hi = percentile(.99);
  const gain = hi - lo >= 28 ? Math.min(3, 249 / (hi - lo)) : 1;
  for (let i = 0; i < data.length; i += 4) {
    const level = gain === 1 ? gray(i) : 5 + (gray(i) - lo) * gain;
    data[i] = data[i + 1] = data[i + 2] = level;
  }
  context.putImageData(pixels, 0, 0);
  return { contrastSpan: hi - lo };
}

// This is deliberately an alternate for light screenshots, never a primary
// transcription: bright colored text can disappear with decorative icons.
function maskLightScreenDecoration(canvas: HTMLCanvasElement, signal: AbortSignal): boolean {
  signal.throwIfAborted();
  if (canvas.width * canvas.height > 3_000_000) return false;
  const context = canvas.getContext('2d');
  if (!context) return false;
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  let sampled = 0, light = 0, dark = 0, colorful = 0;
  const level = (i: number) => (data[i] + data[i + 1] + data[i + 2]) / 3;
  const chroma = (i: number) => Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
  for (let i = 0; i < data.length; i += 28) {
    const luma = level(i);
    sampled++;
    if (luma >= 230) light++;
    if (luma < 100) dark++;
    if (luma > 90 && luma <= 216 && chroma(i) > 38) colorful++;
  }
  if (light < sampled * .80 || dark < sampled * .006 ||
    colorful < sampled * .001 || colorful > sampled * .04) return false;
  for (let i = 0; i < data.length; i += 4) {
    const luma = level(i);
    data[i] = data[i + 1] = data[i + 2] = luma > 216 || luma > 90 && chroma(i) > 38 ? 255 : luma;
  }
  signal.throwIfAborted();
  context.putImageData(image, 0, 0);
  return true;
}

// Bound initialization and recognition even when a library promise doesn't settle.
function withAbort<T>(promise: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const cancel = () => reject(signal.reason ?? new DOMException('Cancelled', 'AbortError'));
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
  });
}

export async function recognizeImage(file: File, options: OcrOptions): Promise<OcrResult> {
  const lang = [...new Set(options.languages)].slice(0, 3);
  if (!lang.length) throw new Error('Choose at least one language.');
  const controller = new AbortController();
  const forward = () => controller.abort(options.signal.reason);
  options.signal.addEventListener('abort', forward, { once: true });
  if (options.signal.aborted) forward();
  let timer: ReturnType<typeof setTimeout>;
  const setDeadline = (delay: number, message: string) => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error(message)),delay);
  };
  setDeadline(150_000,'Opening the OCR model took too long. Try a stronger connection or use the Offline ZIP.');
  const { signal } = controller;
  let canvas: HTMLCanvasElement | undefined;
  let workerUrl: string | undefined;
  let worker: Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>> | undefined;
  let firstReading: OcrResult | undefined;
  const downloads = new Map<string,{loaded:number;total:number}>();
  let lastReport = -Infinity;
  const track: TrackBytes = (key,loaded,total) => {
    downloads.set(key,{loaded,total});
    if (performance.now()-lastReport<350 || signal.aborted) return;
    lastReport=performance.now();
    let received=0, expected=0;
    for (const part of downloads.values()) { received+=part.loaded; expected+=part.total; }
    const mb=(received/1024/1024).toFixed(1);
    progress(options, expected ? .04+.13*Math.min(1,received/expected) : .04, `Loading OCR files… ${mb} MB received`);
  };
  try {
    signal.throwIfAborted();
    progress(options, .04, 'Preparing image and loading OCR files…');
    const rasterTask=raster(file,options.mode==='assist',signal,options.crop).then(value=>{
      if (signal.aborted) { releaseCanvas(value); throw signal.reason; }
      canvas=value; return value;
    });
    const [tess, packs, input, core, script] = await withAbort(Promise.all([
      import('tesseract.js'),
      loadPacks(lang, signal, track, options.mode==='assist'),
      rasterTask,
      loadCore(signal,track),
      loadWorkerCode(signal,track),
    ]),signal);
    setDeadline(60_000,'OCR could not finish reading this image. Try one smaller, sharper image.');
    progress(options,.18,'Starting the local OCR engine…');
    signal.throwIfAborted();
    // The Blob contains only dependency-pinned script text. Image and language bytes
    // are transferred as data, never interpolated into worker code.
    // Tesseract.js v7 loads Lang objects by code but its initialize handler
    // reads .data as the name. Convert only that message to initialized codes.
    const normalizeInitialize = `
self.addEventListener('message', event => {
  const message = event.data;
  if (message?.action === 'initialize' && Array.isArray(message.payload?.langs)) {
    message.payload.langs = message.payload.langs.map(lang => typeof lang === 'string' ? lang : lang.code);
  }
});
`;
    workerUrl = URL.createObjectURL(new Blob([core, '\n;\n', normalizeInitialize, '\n;\n', script], { type: 'text/javascript' }));
    let pass = 0;
    let checkingGrid = false;
    const ready = tess.createWorker(packs, tess.OEM.LSTM_ONLY, {
      workerPath: workerUrl,
      workerBlobURL: false,
      cacheMethod: 'none',
      corePath: './ocr/core-unavailable.js',
      logger: ({ status, progress: fraction }) => {
        if (signal.aborted) return;
        if (status === 'recognizing text') {
          progress(options, (pass ? .63 : .18) + fraction * (options.mode === 'assist' ? .30 : .73),
            checkingGrid ? 'Checking small labels across the image…' : pass ? 'Checking a contrast-enhanced reading…' : 'Reading image…');
        }
      },
      errorHandler: () => undefined,
    }).then(w => {
      if (signal.aborted) { void w.terminate(); throw signal.reason; }
      worker = w;
      return w;
    });
    const engine = await withAbort(ready, signal);
    const readPage = async (image = input) => {
      const { data } = await withAbort(engine.recognize(image, {}, { blocks: true }), signal);
      return data;
    };
    const run = async (image = input) => withoutIconGutter(await readPage(image));
    await withAbort(engine.setParameters({ tessedit_pageseg_mode: tess.PSM.AUTO }), signal);
    const firstPage = await readPage();
    let original = withoutIconGutter(firstPage);
    let gridAlternative: string | undefined;
    // Keep the first full-page result literal. A receipt gets a narrowly scoped
    // second reading, never an automatic O/0 or I/l/1 substitution.
    const located = options.checkTransaction && lang.includes('eng') && original.text
      ? locateTransaction(firstPage.blocks?.flatMap(block => block.paragraphs.flatMap(p => p.lines.map(line => line.words))) ?? [])
      : null;
    let transaction: TransactionReading | undefined;
    let idCanvas: HTMLCanvasElement | undefined;
    if (located) {
      transaction = { kind: located.kind, original: located.original };
      const { x0, y0, x1, y1 } = located.box;
      const padding = Math.max(5, Math.round((y1 - y0) * .25));
      const left = Math.max(0, x0 - padding), top = Math.max(0, y0 - padding);
      const width = Math.min(input.width, x1 + padding) - left, height = Math.min(input.height, y1 + padding) - top;
      if (width > 5 && height > 3 && width / height >= 1.5 && width * height <= 210_000) {
        idCanvas = document.createElement('canvas');
        const scale = Math.min(4, 720 / width, 144 / height);
        idCanvas.width = Math.max(1, Math.round(width * scale));
        idCanvas.height = Math.max(1, Math.round(height * scale));
        const context = idCanvas.getContext('2d', { alpha: false, willReadFrequently: true });
        if (context) {
          context.imageSmoothingQuality = 'high';
          context.drawImage(input, left, top, width, height, 0, 0, idCanvas.width, idCanvas.height);
          transaction.zoom = idCanvas.toDataURL('image/png');
        }
      }
    }
    if (original.text) {
      firstReading = { text: original.text, confidence: original.confidence, passes: 1, reviewRows: reviewRows(original), transaction };
      try { options.onPreview?.(firstReading); } catch { /* Preview cannot interrupt recognition. */ }
      setDeadline(options.mode==='assist' ? 22_000 : 12_000,'Optional OCR checks reached their limit.');
    }
    if (transaction && idCanvas) {
      try {
        progress(options, .82, 'Checking the transaction ID area…');
        const english = packs.find(pack => pack.code === 'eng');
        if (english && lang.length > 1) {
          await withAbort(engine.reinitialize([english], tess.OEM.LSTM_ONLY, { load_system_dawg: '0', load_freq_dawg: '0' }), signal);
        }
        await withAbort(engine.setParameters({ tessedit_pageseg_mode: tess.PSM.SINGLE_LINE,
          tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789' }), signal);
        pass++;
        const second = (await withAbort(engine.recognize(idCanvas, {}, { text: true }), signal)).data;
        const value = second.confidence >= 35 ? receiptToken(second.text) : null;
        if (value && Math.abs(value.length - transaction.original.length) <= 2) {
          transaction = { ...transaction, alternate: value };
        }
        // Reuse the existing independent local reader only when the smaller
        // Tesseract reread doesn't agree, and only within its existing budget.
        if (value !== transaction.original) {
          const context = idCanvas.getContext('2d');
          if (context && idCanvas.width * idCanvas.height <= 100_000) {
            const [candidate] = (await rereadLocally([context.getImageData(0, 0, idCanvas.width, idCanvas.height)], signal)) ?? [];
            const independent = candidate && candidate.confidence >= .80 ? receiptToken(candidate.text) : null;
            if (independent && Math.abs(independent.length - transaction.original.length) <= 2) transaction = { ...transaction, independent };
          }
        }
        // Return before unrelated optional page layout adjustments. The user's
        // receipt transcript stays exactly as originally recognized.
        return { ...firstReading!, transaction, passes: pass + 1 };
      } finally { releaseCanvas(idCanvas); }
    }
    if (options.mode === 'standard' && lang.length === 1 && lang[0] === 'eng' && original.text && !original.numbered &&
      input.width * input.height <= 1_200_000 && Math.max(input.width, input.height) <= 1500) {
      const firstLayout = layoutEvidence(firstPage);
      const scale = Math.min(2, 2400 / Math.max(input.width, input.height), Math.sqrt(3_600_000 / (input.width * input.height)));
      if (firstLayout.smallGrid && scale >= 1.45) {
        const larger = document.createElement('canvas');
        try {
          larger.width = Math.round(input.width * scale);
          larger.height = Math.round(input.height * scale);
          const ctx = larger.getContext('2d', { alpha: false, willReadFrequently: true });
          if (ctx) {
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(input, 0, 0, larger.width, larger.height);
            pass++;
            checkingGrid = true;
            progress(options, .70, 'Checking small labels across the image…');
            const retry = await readPage(larger);
            if (substantiallyImproved(firstLayout, layoutEvidence(retry))) {
              const refined = removeProvenGridIconPrefixes(retry, ctx);
              if (refined.text && refined.text !== original.text) {
                gridAlternative = original.text;
                original = refined;
              }
            }
          }
        } finally { checkingGrid = false; releaseCanvas(larger); }
      }
    }
    if (original.numbered && [...original.numbered.values()].some(row => row.confidence < 40) && input.width * input.height <= 1_600_000) {
      // A local high-contrast retry for ambiguous labels in icon-based lists.
      // Update only a low-confidence row when the same number is found with
      // significantly stronger evidence. Keep all other rows in original order.
      const alternate = document.createElement('canvas');
      try {
        alternate.width = input.width * 2;
        alternate.height = input.height * 2;
        const ctx = alternate.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(input, 0, 0, alternate.width, alternate.height);
          const pixels = ctx.getImageData(0, 0, alternate.width, alternate.height);
          for (let i = 0; i < pixels.data.length; i += 4) {
            const luma = (77 * pixels.data[i] + 150 * pixels.data[i + 1] + 29 * pixels.data[i + 2]) >> 8;
            pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = luma > 106 ? 255 : 0;
          }
          ctx.putImageData(pixels, 0, 0);
          pass++;
          progress(options, .60, 'Rechecking unclear labels in the numbered list…');
          const stronger = await run(alternate);
          if (stronger.numbered) {
            const revised = new Map<string, string>();
            for (const [number, row] of original.numbered) {
              const candidate = stronger.numbered.get(number);
              if (row.confidence < 40 && candidate && candidate.confidence >= row.confidence + 12) {
                revised.set(row.text, candidate.text);
                original.numbered.set(number, candidate);
              }
            }
            original = { ...original, text: original.text.split('\n').map(row => revised.get(row.trim()) ?? row).join('\n') };
          }
        }
      } finally { releaseCanvas(alternate); }
    }
    if (lang.includes('eng') && reviewRows(original)?.length && (import.meta.env.MODE !== 'standalone' && location.protocol !== 'file:')) {
      progress(options, .78, 'Checking uncertain English labels with on-device AI…');
      original = await rereadUncertainLabels(original, input, signal);
    }
    if (options.mode !== 'assist') {
      if (original.text) return { text: original.text, confidence: original.confidence, alternative: gridAlternative, reviewRows: reviewRows(original), aiReviewed: original.aiReviewed, passes: pass + 1 };
      // Small captions and CJK lines can be missed by automatic page segmentation.
      pass++;
      await withAbort(engine.setParameters({ tessedit_pageseg_mode: tess.PSM.SINGLE_LINE }), signal);
      const retry = await run();
      return { text: retry.text, confidence: retry.confidence, passes: pass + 1 };
    }
    pass++;
    if (lang.length === 1 && lang[0] === 'eng' && original.text && !original.numbered && maskLightScreenDecoration(input, signal)) {
      progress(options, .60, 'Checking a reading without colored decoration…');
      const alternate = await run();
      return {
        text: original.text, confidence: original.confidence, passes: pass + 1,
        alternative: alternate.text && alternate.text !== original.text ? alternate.text : undefined,
      };
    }
    progress(options, .60, 'Enhancing contrast and checking small text…');
    const { contrastSpan } = contrast(input, signal);
    if (contrastSpan < 3) return { text: original.text, confidence: original.confidence, reviewRows: reviewRows(original), aiReviewed: original.aiReviewed, passes: pass + 1 };
    await withAbort(engine.setParameters({ tessedit_pageseg_mode: tess.PSM.SPARSE_TEXT }), signal);
    const enhanced = await run();
    // Prefer the complete layout-aware reading unless the contrast pass is
    // materially more confident and does not discard most recognized content.
    const preferEnhanced = !original.text || ((enhanced.confidence ?? 0) >= (original.confidence ?? 0) + 8 &&
      enhanced.text.length >= original.text.length * .7);
    const primary = preferEnhanced ? enhanced : original;
    const alternate = preferEnhanced ? original : enhanced;
    return { text: primary.text, confidence: primary.confidence, reviewRows: reviewRows(primary), aiReviewed: primary.aiReviewed, passes: pass + 1, alternative: alternate.text && alternate.text !== primary.text ? alternate.text : undefined };
  } catch (error) {
    // A failure in a slower optional pass must never discard a finished reading.
    if (firstReading && !options.signal.aborted) return firstReading;
    throw error;
  } finally {
    clearTimeout(timer!);
    options.signal.removeEventListener('abort', forward);
    if (!controller.signal.aborted) controller.abort();
    if (worker) await worker.terminate().catch(() => undefined);
    if (workerUrl) URL.revokeObjectURL(workerUrl);
    releaseCanvas(canvas);
  }
}
