// Only generated public assets are staged here. Never send a user image to a model host.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const cache = process.env.OCR_REREAD_CACHE ?? '.ocr-cache/rereader';
const dir = 'public/ocr/rereader';
await mkdir(cache, { recursive: true });
await mkdir(dir, { recursive: true });
const model = 'https://huggingface.co/PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx/resolve/3fafbc3b5dcf93dd72add9f48368be8a3a2cd33b/inference.onnx';
const ort = 'https://raw.githubusercontent.com/microsoft/onnxruntime/v1.24.3/';
const files = {
  'inference.onnx': [model, 'b5f833dfc5d0eb71da397b4efa06ebeee9b431b690a47d6af40d77d8eabc557f'],
  'PADDLE-LICENSE.txt': ['https://raw.githubusercontent.com/PaddlePaddle/PaddleOCR/v3.5.0/LICENSE', '3840c5c0c61c294264d2dd77b8777be6ddd90121ef4e0e64abcd22edea581d6e'],
  'ORT-LICENSE.txt': [ort+'LICENSE', '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c'],
  'ORT-NOTICES.txt': [ort+'ThirdPartyNotices.txt', '0e07b95f3a8d6230037707c5c4a2b554d12c4cb67369669ac255635528ffcee2'],
};
const dist = {
  'ort.wasm.min.mjs': 'd5a6d7bc8ee587648fb3742dde8c0094d17cbd3822a68bbec8ddfcd4f2adb88e',
  'ort-wasm-simd-threaded.mjs': '5687566b1bc1c8cf628d76c2ddb16b2a3b81a7997273d4666564880495088e57',
  'ort-wasm-simd-threaded.wasm': 'be0e129949062ad50290ef94683fac8be5bb6156f709e030b7a5f1661a2f6c17',
};
const verify = (b,h) => b && createHash('sha256').update(b).digest('hex') === h;
async function get(name, url, hash) {
  const dest = path.join(cache,name);
  const prior = await readFile(dest).catch(() => null);
  if (verify(prior,hash)) return prior;
  // Reuse our previously deployed, hash-identical model when available.
  // The pinned hash below is still required before either source can be cached.
  const canonical = url === model ? `${url}?download=true&fresh=${Date.now()}` : url;
  const sources = url === model
    ? ['https://tahashiburrahman.github.io/image-format-converter/ocr/rereader/inference.onnx', canonical, canonical]
    : [canonical, canonical, canonical];
  for (const [i, actual] of sources.entries()) {
    try {
      const res = await fetch(actual, { signal: AbortSignal.timeout(55_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      if (!verify(bytes,hash)) throw new Error('SHA-256 mismatch');
      await writeFile(dest,bytes);
      return bytes;
    } catch (e) { if (i===2) throw new Error(`Cannot prepare ${name}: ${e.message}`); }
  }
}
await Promise.all(Object.entries(files).map(async ([name,[url,hash]]) => writeFile(path.join(dir,name),await get(name,url,hash))));
const ready = await Promise.all(Object.entries(dist).map(async ([name,hash]) => verify(await readFile(path.join(cache,name)).catch(() => null),hash)));
if (!ready.every(Boolean)) {
  await get('ort.tgz','https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.24.3.tgz','d521349a11a1f6012ce6b21fcdafce310b3111bbb7552a1d1f7dcb2714b76d78');
  for (const [name,hash] of Object.entries(dist)) {
    const bytes=execFileSync('tar',['-xOf',path.join(cache,'ort.tgz'),`package/dist/${name}`],{maxBuffer:15_000_000});
    if (!verify(bytes,hash)) throw new Error(`SHA-256 mismatch for ${name}`);
    await writeFile(path.join(cache,name),bytes);
  }
}
await Promise.all(Object.keys(dist).map(async name => writeFile(path.join(dir,name),await readFile(path.join(cache,name)))));
