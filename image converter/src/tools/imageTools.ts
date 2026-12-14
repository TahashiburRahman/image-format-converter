import { canvasToBlob } from '../utils/encoders';
import { loadImageFile } from '../utils/imageProcessor';
import ScanWorker from './scanCodes.worker.ts?worker&inline';

type Context = { files: File[]; text: string; signal: AbortSignal };
type Result = { name: string; blob: Blob; text?: string };
const maxFile = 16 * 1024 * 1024;
const imageTypes = /^(?:image\/(?:png|jpeg|webp|avif|bmp|gif|tiff|heic|heif|x-icon))$/i;
const imageExtensions = /\.(?:png|jpe?g|webp|avif|bmp|gif|tiff?|heic|heif|ico)$/i;

function validateFiles(files: File[], limit: number) {
  if (!files.length || files.length > limit) throw new Error(limit === 1 ? 'Choose one image.' : `Choose 1–${limit} images.`);
  for (const file of files) {
    if (file.size === 0 || file.size > maxFile) throw new Error('Each image must be non-empty and at most 16 MiB.');
    if (!imageTypes.test(file.type) && !imageExtensions.test(file.name)) throw new Error('Choose a raster image such as PNG, JPEG, WebP or HEIC.');
  }
}

function canvasAt(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This browser could not create an image canvas.');
  return { canvas, ctx };
}

async function raster(file: File, signal: AbortSignal, scan: boolean) {
  signal.throwIfAborted();
  const source = await loadImageFile(file);
  try {
    signal.throwIfAborted();
    const maxPixels = scan ? 2_400_000 : 16_000_000;
    const ratio = scan ? Math.min(1, 1800 / Math.max(source.width, source.height), Math.sqrt(maxPixels / (source.width * source.height))) : 1;
    if (!scan && (source.width * source.height > maxPixels || Math.max(source.width, source.height) > 6000)) {
      throw new Error('Invert supports images up to 16 megapixels and 6,000 px per side. Resize the image first.');
    }
    const img = new Image();
    img.src = source.previewUrl;
    await img.decode();
    signal.throwIfAborted();
    const { canvas, ctx } = canvasAt(Math.max(1, Math.floor(source.width * ratio)), Math.max(1, Math.floor(source.height * ratio)));
    if (scan) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { canvas, ctx };
  } finally {
    URL.revokeObjectURL(source.previewUrl);
  }
}

function baseName(name: string) {
  return name.replace(/\.[^.]*$/, '').replace(/[\\/]+/g, '_').slice(0, 120) || 'image';
}
function limitText(text: string, chars: number) {
  const normalized = text.replace(/\r\n?/g, '\n');
  if (!normalized.trim()) throw new Error('Enter some text first.');
  if (normalized.length > chars) throw new Error(`Use up to ${chars.toLocaleString()} characters.`);
  return normalized;
}

function wrapLine(ctx: CanvasRenderingContext2D, line: string, width: number) {
  if (!line || ctx.measureText(line).width <= width) return [line];
  const result = [];
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  let current = '';
  for (const token of line.match(/\S+\s*|\s+/gu) ?? []) {
    if (ctx.measureText(current + token).width <= width) {
      current += token;
    } else {
      if (current) result.push(current.trimEnd());
      current = '';
      const part = token.trimStart();
      if (ctx.measureText(part).width <= width) current = part;
      else {
        const glyphs = segmenter ? Array.from(segmenter.segment(part), item => item.segment) : Array.from(part);
        for (const glyph of glyphs) {
          if (current && ctx.measureText(current + glyph).width > width) {
            result.push(current);
            current = '';
          }
          current += glyph;
        }
      }
    }
  }
  if (current) result.push(current.trimEnd());
  return result.length ? result : [''];
}

async function textToImage(text: string, signal: AbortSignal): Promise<Result[]> {
  const value = limitText(text, 8000).replaceAll('\t', '    ');
  if (/[\u0980-\u09ff]/u.test(value)) {
    await document.fonts.load('30px "LocalConvert Bangla"', value);
  }
  signal.throwIfAborted();
  const width = 1200;
  const margin = 56;
  const lineHeight = 48;
  const font = '30px "LocalConvert Bangla", system-ui, sans-serif';
  const metric = canvasAt(1, 1);
  metric.ctx.font = font;
  const lines = value.split('\n').flatMap(line => wrapLine(metric.ctx, line, width - 2 * margin));
  if (lines.length > 120) throw new Error('The text is too tall for one image. Use up to 120 rendered lines.');
  const { canvas, ctx } = canvasAt(width, 2 * margin + Math.max(lines.length, 1) * lineHeight);
  try {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#101828';
    ctx.font = font;
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      const firstLetter = line.match(/\p{L}/u)?.[0] ?? '';
      const rtl = /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(firstLetter);
      ctx.direction = rtl ? 'rtl' : 'ltr';
      ctx.textAlign = 'start';
      ctx.fillText(line, rtl ? width - margin : margin, margin + (i + 0.5) * lineHeight);
    });
    const blob = await canvasToBlob(canvas, 'image/png');
    signal.throwIfAborted();
    return [{ name: 'text-image.png', blob }];
  } finally {
    canvas.width = canvas.height = 0;
  }
}

function decodeCode(data: ImageData, qr: boolean, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new ScanWorker();
    const finish = (error?: Error, text?: string) => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      worker.terminate();
      if (error) reject(error);
      else if (typeof text !== 'string' || !text.length) reject(new Error(qr ? 'No QR code could be read. Try a sharp, well-lit crop with a clear border.' : 'No supported 1D barcode could be read. Try a sharp image with the full barcode visible.'));
      else resolve(text);
    };
    const abort = () => finish(new DOMException('Cancelled.', 'AbortError'));
    const timeout = globalThis.setTimeout(() => finish(new Error('The image took too long to scan. Crop around the code and try again.')), 12_000);
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }) => finish(undefined, typeof data === 'string' ? data : undefined);
    worker.onerror = () => finish(new Error('The local code scanner could not start.'));
    try {
      worker.postMessage({ image: data, qr }, [data.data.buffer]);
    } catch {
      finish(new Error('The browser could not pass the image to the local scanner.'));
    }
  });
}

function wifiResult(raw: string): Result[] {
  if (!raw.startsWith('WIFI:') || !raw.endsWith(';;')) throw new Error('This QR code does not contain Wi-Fi settings.');
  const fields = new Map<string, string>();
  let part = '', escaped = false;
  // WIFI: uses backslash-escaping. Split only on semicolons not escaped by
  // the payload, then distinguish the key from its possibly colon-bearing value.
  for (const char of raw.slice(5)) {
    if (escaped) { part += char; escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (char !== ';') { part += char; continue; }
    if (part) {
      const at = part.indexOf(':');
      if (at <= 0 || fields.has(part.slice(0, at))) throw new Error('The Wi-Fi QR payload is malformed.');
      fields.set(part.slice(0, at), part.slice(at + 1));
    }
    part = '';
  }
  const ssid = fields.get('S');
  if (part || escaped || !ssid) throw new Error('The Wi-Fi QR code is missing a network name.');
  // Encode terminal controls and directional controls visibly in output.
  const safe = (value: string) => value.replace(/[\p{Cc}\p{Cf}]/gu, c => '\\u' + c.codePointAt(0)!.toString(16).padStart(4,'0'));
  const security = fields.get('T') || 'nopass';
  const password = fields.get('P');
  const common = `Network: ${safe(ssid)}\nSecurity: ${safe(security)}\nHidden network: ${fields.get('H')?.toLowerCase() === 'true' ? 'Yes' : 'No'}`;
  const preview = common + (password ? '\nPassword: hidden in preview (included in the download).' : '\nPassword: none included.');
  const download = common + (password ? '\nPassword: ' + safe(password) : '\nPassword: none included.');
  return [{
    name: 'wifi-settings-password.txt',
    text: preview + '\nNo network was joined.',
    blob: new Blob([download + '\n'], { type: 'text/plain;charset=utf-8' }),
  }];
}

async function imageToHtml(file: File, signal: AbortSignal): Promise<Result[]> {
  const { canvas } = await raster(file, signal, false);
  try {
    // Only a newly encoded canvas is embedded. Source markup, scripts,
    // URLs, and metadata are not copied to the document.
    const png = await canvasToBlob(canvas, 'image/png');
    signal.throwIfAborted();
    if (png.size > 20 * 1024 * 1024) throw new Error('The embedded PNG is too large. Resize the image first.');
    const bytes = new Uint8Array(await png.arrayBuffer());
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 0x6000) chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 0x6000))));
    signal.throwIfAborted();
    const start = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>Embedded image</title><style>body{margin:0;display:grid;min-height:100vh;place-items:center;background:#f5f5f5}img{display:block;max-width:100%;height:auto}</style><body><img alt="Embedded image" width="${canvas.width}" height="${canvas.height}" src="data:image/png;base64,`;
    return [{ name: `${baseName(file.name)}-embedded.html`, blob: new Blob([start, ...chunks, '"></body></html>'], { type: 'text/html;charset=utf-8' }) }];
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function runImageTool(id: string, { files, text, signal }: Context): Promise<Result[]> {
  signal.throwIfAborted();
  switch (id) {
    case 'text-to-image':
      return textToImage(text, signal);
    case 'qr-generator': {
      const value = limitText(text, 1200);
      const { toCanvas } = await import('qrcode');
      const { canvas } = canvasAt(512, 512);
      try {
        const byteCount = new TextEncoder().encode(value).length;
        if (byteCount > 1200) throw new Error('Use up to 1,200 UTF-8 bytes. Bangla characters use multiple bytes each.');
        // Byte mode preserves the typed text without interpreting URLs or numeric runs.
        await toCanvas(canvas, [{ data: new TextEncoder().encode(value), mode: 'byte' }], {
          width: 512, margin: 4, errorCorrectionLevel: 'M',
          color: { dark: '#000000ff', light: '#ffffffff' },
        });
        const blob = await canvasToBlob(canvas, 'image/png');
        signal.throwIfAborted();
        return [{ name: 'qr-code.png', blob }];
      } finally {
        canvas.width = canvas.height = 0;
      }
    }
    case 'invert-image': {
      validateFiles(files, 8);
      const results: Result[] = [];
      for (const file of files) {
        const { canvas, ctx } = await raster(file, signal, false);
        try {
          const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
          for (let i = 0; i < image.data.length; i += 4) {
            image.data[i] = 255 - image.data[i];
            image.data[i + 1] = 255 - image.data[i + 1];
            image.data[i + 2] = 255 - image.data[i + 2];
          }
          ctx.putImageData(image, 0, 0);
          results.push({ name: `${baseName(file.name)}-inverted.png`, blob: await canvasToBlob(canvas, 'image/png') });
          signal.throwIfAborted();
        } finally {
          canvas.width = canvas.height = 0;
        }
      }
      return results;
    }
    case 'image-to-html':
      validateFiles(files, 1);
      return imageToHtml(files[0], signal);
    case 'wifi-qr-scanner':
    case 'qr-scanner':
    case 'barcode-scanner': {
      validateFiles(files, 1);
      const { canvas, ctx } = await raster(files[0], signal, true);
      try {
        const result = await decodeCode(ctx.getImageData(0, 0, canvas.width, canvas.height), id !== 'barcode-scanner', signal);
        if (id === 'wifi-qr-scanner') return wifiResult(result);
        return [{ name: `${baseName(files[0].name)}-code.txt`, blob: new Blob([result], { type: 'text/plain;charset=utf-8' }), text: result }];
      } finally {
        canvas.width = canvas.height = 0;
      }
    }
    default:
      throw new Error('Unknown image utility.');
  }
}
