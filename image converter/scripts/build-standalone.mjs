import { build } from 'vite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const rootDir = process.cwd();
const standaloneOutDir = path.join(rootDir, 'dist-standalone');
const publicDir = path.join(rootDir, 'public');
// Copy notices alongside both hosted and standalone codec distributions.
const heifPackage = path.join(rootDir, 'node_modules', '@ai-ecoverse', 'wasm-libheif');
const noticesDir = path.join(publicDir, 'third-party');
fs.mkdirSync(noticesDir, { recursive: true });
fs.copyFileSync(path.join(heifPackage, 'LICENSE'), path.join(noticesDir, 'HEIF-CODEC-LICENSE.txt'));
fs.copyFileSync(path.join(heifPackage, 'THIRD-PARTY-NOTICES.md'), path.join(noticesDir, 'HEIF-CODEC-NOTICES.md'));
fs.copyFileSync(path.join(rootDir, 'THIRD-PARTY.md'), path.join(noticesDir, 'SOURCE-AND-RELINK.md'));
const encoderLicences = path.join(rootDir, 'codecs/heif-avif/licenses');
for (const license of fs.readdirSync(encoderLicences)) {
  fs.copyFileSync(path.join(encoderLicences, license), path.join(noticesDir, 'ENCODER-' + license));
}
fs.copyFileSync(path.join(rootDir, 'node_modules/gifenc/LICENSE.md'), path.join(noticesDir, 'GIFENC-LICENSE.md'));
fs.copyFileSync(path.join(rootDir, 'src/assets/fonts/NotoSansBengali-OFL.txt'), path.join(noticesDir, 'NOTO-SANS-BENGALI-OFL.txt'));
for (const [component, filename] of [['tesseract.js', 'LICENSE.md'], ['tesseract.js-core', 'LICENSE']]) {
  const license = path.join(rootDir, 'node_modules', component, filename);
  const fallback = path.join(rootDir, 'node_modules', component, 'LICENSE');
  fs.copyFileSync(fs.existsSync(license) ? license : fallback, path.join(noticesDir, component.toUpperCase() + '-LICENSE.txt'));
}
for (const [module, filename, notice] of [
  ['pdfjs-dist','LICENSE','PDFJS'], ['pdf-lib','LICENSE.md','PDF-LIB'],
  ['qrcode','license','QRCODE'], ['@zxing/library','LICENSE','ZXING'],
]) {
  fs.copyFileSync(path.join(rootDir,'node_modules',module,filename),path.join(noticesDir,notice+'-LICENSE.txt'));
}
const zipPath = path.join(publicDir, 'LocalConvert-Offline-Standalone.zip');

console.log('Building standalone single-file offline bundle...');
await build({ mode: 'standalone', configFile: path.join(rootDir, 'vite.config.standalone.ts') });

const builtHtmlPath = path.join(standaloneOutDir, 'index.html');
if (!fs.existsSync(builtHtmlPath)) {
  throw new Error(`Expected standalone HTML at ${builtHtmlPath}`);
}

// Hash the one inline executable bundle after HTML processing. The file://
// build can use embedded blobs and data, but it cannot contact a web origin.
const htmlSource = fs.readFileSync(builtHtmlPath, 'utf8').replace(/\r\n?/g, '\n');
const scripts = [...htmlSource.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
if (scripts.length !== 1 || !/\btype=(?:"module"|'module')/i.test(scripts[0][1]) ||
  /\bsrc\s*=/i.test(scripts[0][1]) || !/<head>/i.test(htmlSource)) {
  throw new Error('Expected exactly one inlined module in standalone HTML.');
}
const moduleHash = createHash('sha256').update(scripts[0][2], 'utf8').digest('base64');
const standalonePolicy = [
  "default-src 'none'",
  `script-src 'sha256-${moduleHash}' 'wasm-unsafe-eval'`,
  "style-src 'unsafe-inline'",
  'img-src blob: data:',
  'font-src data:',
  'connect-src blob: data:',
  'worker-src blob:',
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
const htmlContent = htmlSource.replace(/<head>/i, head =>
  head + `
  <meta http-equiv="Content-Security-Policy" content="${standalonePolicy}">`);

const readmeContent = `LocalConvert Toolbox v2.2 — Offline tools
======================================================

How to open the standalone toolbox:

1. Extract this ZIP archive to any folder on your computer.
2. Double-click "LocalConvert-Offline.html" to open it in a modern browser. Encoding support varies by browser.
3. Drag and drop images or entire folders to convert formats and bulk resize locally.

Notes:
- Find PDF, Office, data, image and QR tools under All Tools. File processing stays in your browser.
- Supported inputs: HEIC/HEIF still photos, PNG, JPG, WebP, AVIF, GIF, BMP, ICO, TIFF, SVG.
- Supported outputs: WebP, PNG, JPG, AVIF, HEIC (HEIF container), GIF, ICO (single or multi-size), BMP, TIFF, SVG.
- Animated GIF and WebP preserve animation when exported to either of those formats with ImageDecoder support; other outputs from these files save the first frame.
- Exports are re-encoded from pixels without source metadata.
- SVG export wraps PNG pixels; it does not create editable vectors.
- Image to Text includes Bengali, English and Hindi OCR offline. Other language packs are available on the website.
- See third-party/ for codec, OCR and font licences, source, and relinking instructions.
- Up to 20 images per batch, processed one at a time. No daily quota.
- Use trusted input files. Inputs are limited to 64 MiB, and images to 40 MP and 8,192 px per side.
`;

fs.mkdirSync(publicDir, { recursive: true });

const zip = new JSZip();
const date = new Date('2000-01-01T00:00:00Z');
zip.file('LocalConvert-Offline.html', htmlContent, { date });
zip.file('README.txt', readmeContent, { date });
if (fs.existsSync(noticesDir)) {
  for (const entry of fs.readdirSync(noticesDir, { withFileTypes: true })) {
    if (entry.isFile() && /^[-.a-zA-Z0-9_]+$/.test(entry.name)) {
      zip.file(`third-party/${entry.name}`, fs.readFileSync(path.join(noticesDir, entry.name)), { date });
    }
  }
}

const zipBuffer = await zip.generateAsync({
  type: 'nodebuffer',
  compression: 'DEFLATE',
  compressionOptions: { level: 9 },
});

fs.writeFileSync(zipPath, zipBuffer);
fs.rmSync(standaloneOutDir, { recursive: true, force: true });

console.log(
  `Created ${zipPath} (${(zipBuffer.byteLength / 1024).toFixed(1)} KB)`
);
