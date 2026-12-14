import type { OcrOptions, OcrResult } from '../components/OcrView';
import { loadImageFile } from './imageProcessor';
import languageList from '../../ocr-languages.json';

type Reading = { text: string; confidence: number | null };
const available = new Set(languageList.map(([code]) => code));
const offlinePacks = {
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
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Could not load a local OCR asset.');
  return response;
}

async function loadPacks(codes: string[], signal: AbortSignal) {
  return Promise.all(codes.map(async code => {
    if (!available.has(code)) throw new Error('This language is not in the OCR catalog.');
    const local = offlinePacks[code as keyof typeof offlinePacks];
    if (!local && window.location.protocol === 'file:') {
      throw new Error('The offline ZIP includes Bengali, English, and Hindi. Open the website for more OCR languages.');
    }
    const url = local ? (await local()).default : new URL(`./ocr/languages/${code}.traineddata.gz`, document.baseURI).href;
    const data = new Uint8Array(await (await readAsset(url, signal)).arrayBuffer());
    if (data.length < 256 || data.length > 10_000_000 || data[0] !== 0x1f || data[1] !== 0x8b) {
      throw new Error('Invalid OCR language pack.');
    }
    return { code, data };
  }));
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
  const timer = setTimeout(() => controller.abort(new Error('OCR timed out. Try cropping closer or selecting fewer languages.')), options.mode === 'assist' ? 90_000 : 55_000);
  const { signal } = controller;
  let canvas: HTMLCanvasElement | undefined;
  let workerUrl: string | undefined;
  let worker: Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>> | undefined;
  try {
    signal.throwIfAborted();
    progress(options, .04, 'Preparing the image and selected language packs…');
    const [tess, workerModule, coreModule, packs, input] = await Promise.all([
      import('tesseract.js'),
      import('tesseract.js/dist/worker.min.js?url'),
      import('tesseract.js-core/tesseract-core-lstm.wasm.js?url'),
      loadPacks(lang, signal),
      raster(file, options.mode === 'assist', signal, options.crop),
    ]);
    canvas = input;
    const [core, script] = await Promise.all([
      readAsset(coreModule.default, signal).then(r => r.text()),
      readAsset(workerModule.default, signal).then(r => r.text()),
    ]);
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
    const ready = tess.createWorker(packs, tess.OEM.LSTM_ONLY, {
      workerPath: workerUrl,
      workerBlobURL: false,
      cacheMethod: 'none',
      corePath: './ocr/core-unavailable.js',
      logger: ({ status, progress: fraction }) => {
        if (signal.aborted) return;
        if (status === 'recognizing text') {
          progress(options, (pass ? .63 : .18) + fraction * (options.mode === 'assist' ? .30 : .73),
            pass ? 'Checking a contrast-enhanced reading…' : 'Reading image…');
        }
      },
      errorHandler: () => undefined,
    }).then(w => {
      if (signal.aborted) { void w.terminate(); throw signal.reason; }
      worker = w;
      return w;
    });
    const engine = await withAbort(ready, signal);
    const run = async (): Promise<Reading> => {
      const { data } = await withAbort(engine.recognize(input), signal);
      return { text: data.text.trim(), confidence: Number.isFinite(data.confidence) && data.text.trim() ? data.confidence : null };
    };
    await withAbort(engine.setParameters({ tessedit_pageseg_mode: options.singleLine ? tess.PSM.SINGLE_LINE : tess.PSM.AUTO }), signal);
    const original = await run();
    if (options.mode !== 'assist') {
      if (original.text || options.singleLine) return { ...original, passes: 1 };
      // Small captions and CJK lines can be missed by automatic page segmentation.
      pass++;
      await withAbort(engine.setParameters({ tessedit_pageseg_mode: tess.PSM.SINGLE_LINE }), signal);
      const retry = await run();
      return { ...retry, passes: 2 };
    }
    pass++;
    progress(options, .60, 'Enhancing contrast and checking small text…');
    const { contrastSpan } = contrast(input, signal);
    if (contrastSpan < 3) return { ...original, passes: 1 };
    await withAbort(engine.setParameters({ tessedit_pageseg_mode: options.singleLine ? tess.PSM.RAW_LINE : tess.PSM.SPARSE_TEXT }), signal);
    const enhanced = await run();
    // Prefer the complete layout-aware reading unless the contrast pass is
    // materially more confident and does not discard most recognized content.
    const preferEnhanced = !original.text || ((enhanced.confidence ?? 0) >= (original.confidence ?? 0) + 8 &&
      enhanced.text.length >= original.text.length * .7);
    const primary = preferEnhanced ? enhanced : original;
    const alternate = preferEnhanced ? original : enhanced;
    return { ...primary, passes: 2, alternative: alternate.text && alternate.text !== primary.text ? alternate.text : undefined };
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener('abort', forward);
    if (worker) await worker.terminate().catch(() => undefined);
    if (workerUrl) URL.revokeObjectURL(workerUrl);
    releaseCanvas(canvas);
  }
}
