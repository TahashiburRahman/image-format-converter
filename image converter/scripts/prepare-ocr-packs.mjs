import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const lock = JSON.parse(await readFile('ocr-language-lock.json','utf8'));
const catalog = JSON.parse(await readFile('ocr-languages.json','utf8'));
const folder = 'public/ocr/languages';
const base = `https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/${lock.revision}/`;
const cache = process.env.OCR_LANG_CACHE ?? '.ocr-cache';
await mkdir(folder,{recursive:true});
await mkdir(cache,{recursive:true});
// Named as binary so a static server does not transparently ungzip the asset.
const core = await readFile('node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js');
await writeFile(path.join(folder,'core-lstm-7.0.0.gzipbin'), gzipSync(core,{level:9}));
const hashes = (bytes, entry) => bytes.length === entry.size &&
  createHash('sha256').update(bytes).digest('hex') === entry.sha256;
async function download(name) {
  const p = path.join(cache,name);
  const entry = lock.packs[name.split('.')[0]];
  let data = await readFile(p).catch(() => null);
  if (data && hashes(data,entry)) return data;
  for (let retry=0;retry<3;retry++) {
    try {
      const response = await fetch(base+name,{signal:AbortSignal.timeout(45_000)});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      data = Buffer.from(await response.arrayBuffer());
      if (!hashes(data,entry)) throw new Error('Language pack integrity mismatch');
      await writeFile(p,data);
      return data;
    } catch (error) {
      if (retry===2) throw new Error(`${name}: ${error.message}`);
    }
  }
}
const todo = catalog.map(([code])=>code);
await Promise.all(Array.from({length:6},async () => {
  for (let code; (code=todo.shift());) {
    const bytes=await download(`${code}.traineddata`);
    await writeFile(path.join(folder,`${code}.traineddata.gz`),gzipSync(bytes,{level:6}));
  }
}));
console.log(`Prepared ${catalog.length} verified on-demand OCR language packs.`);
