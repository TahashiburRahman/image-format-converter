import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
const mirror='https://huggingface.co/udgamlabs/Paar-en-bn/resolve/7ead4df9382146546848c13c3c17fcc5d42a27d4/';
const cache=process.env.BANGLA_MODEL_CACHE ?? '.ocr-cache/bangla';
const root='public/translation';
const payload={
  'config.json':'94615eb6bbf9aeed8696a6a9746a108a6867010e12e142b1d078d0ad46e70394',
  'generation_config.json':'266d83173a97bde122f82cda42ce53b1520f87b4436025c2d62cd5220e2f7999',
  'tokenizer.json':'35197f026891e5330230851200fd005953feecf44f52801cd19e230612527b12',
  'tokenizer_config.json':'95af8891accd45eec7982387824d3a313395adecfe4d5080aa42e183fc694f70',
  'onnx/decoder_model_merged_quantized.onnx':'fd852a55e5cd2f7c85215d296445739947abaf2de03b1152ff6bd223e9060862',
  'onnx/encoder_model_quantized.onnx':'9dd4ef617514596be2968260f39fcce4d9b9f5c69c4d9e460f542e12c8f53287',
  'LICENSE':'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4',
  'NOTICE':'3f882aa82ee6e19907e28146d951e7f32af11cca61cfb5ae9ca05deabe5415b5',
};
const verified=(buffer,hash)=>buffer && createHash('sha256').update(buffer).digest('hex')===hash;
await Promise.all(Object.entries(payload).map(async ([file,hash])=>{
  const cached=path.join(cache,file);
  let data=await readFile(cached).catch(()=>null);
  if (!verified(data,hash)) {
    for(let retry=0;retry<3;retry++){
      try{
        const res=await fetch(mirror+file+`?download=true&fresh=${Date.now()}`,{signal:AbortSignal.timeout(90_000)});
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        data=Buffer.from(await res.arrayBuffer());
        if (!verified(data,hash)) throw new Error('SHA-256 mismatch');
        await mkdir(path.dirname(cached),{recursive:true});
        await writeFile(cached,data);
        break;
      }catch(e){if(retry===2)throw new Error(`Couldn't prepare Bangla model ${file}: ${e.message}`);}
    }
  }
  const dest=path.join(root,'models/paar-en-bn',file);
  await mkdir(path.dirname(dest),{recursive:true});
  await writeFile(dest,data);
}));
const runtime=path.join(root,'runtime');
await mkdir(runtime,{recursive:true});
await Promise.all([
  ['node_modules/@huggingface/transformers/dist/transformers.min.js','transformers.min.js'],
  ['node_modules/@huggingface/transformers/LICENSE','TRANSFORMERS-LICENSE.txt'],
  ['node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.mjs'],
  ['node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm','ort-wasm-simd-threaded.jsep.wasm'],
  ['licenses/onnxruntime-web-1.22-LICENSE.txt','ORT-LICENSE.txt'],
  ['licenses/onnxruntime-web-1.22-NOTICES.txt','ORT-NOTICES.txt'],
].map(([from,to])=>copyFile(from,path.join(runtime,to))));
console.log('Prepared optional English to Bangla model; not included in the main app or Offline ZIP.');
