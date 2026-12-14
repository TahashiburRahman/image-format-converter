import dictionary from '../assets/ocr-rereader-alphabet.json';
type Input = { base: string; crops: ImageData[] };
const alphabet = ['', ...dictionary, ' '];
const width = 320;
const height = 48;

self.onmessage = async ({ data }: MessageEvent<Input>) => {
  let session: { release(): Promise<void> } | undefined;
  try {
    const base = new URL(data.base);
    if (base.origin !== self.location.origin || !base.pathname.endsWith('/ocr/rereader/')) throw new Error('Invalid OCR model location');
    const ort = await import(/* @vite-ignore */ new URL('ort.wasm.min.mjs', base).href);
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = base.href;
    const engine = await ort.InferenceSession.create(new URL('inference.onnx', base).href, { executionProviders: ['wasm'] });
    session = engine;
    async function read(crop: ImageData, threshold: number, inset: number) {
      const source = new OffscreenCanvas(crop.width, crop.height);
      source.getContext('2d')!.putImageData(crop, 0, 0);
      const scaled = new OffscreenCanvas(width, height);
      const ctx = scaled.getContext('2d', { willReadFrequently: true })!;
      const sourceW = Math.max(1, crop.width - inset * 2), sourceH = Math.max(1, crop.height - inset * 2);
      const w = Math.min(width, Math.max(1, Math.ceil(height * sourceW / sourceH)));
      ctx.drawImage(source, inset, inset, sourceW, sourceH, 0, 0, w, height);
      const rgba = ctx.getImageData(0, 0, w, height).data;
      const tensor = new Float32Array(3 * width * height);
      const sample = (i: number) => (77 * rgba[i] + 150 * rgba[i + 1] + 29 * rgba[i + 2]) >> 8;
      // Threshold the words and choose the paper polarity from image edges.
      let edges = 0;
      for (let x = 0; x < w; x++) edges += sample(x * 4) + sample(((height - 1) * w + x) * 4);
      const dark = edges / (2 * w) < 127;
      for (let y = 0; y < height; y++) for (let x = 0; x < w; x++) {
        const lum = sample((y*w+x)*4);
        const pixel = (dark ? lum <= threshold : lum >= threshold) ? 1 : -1;
        for (let channel = 0; channel < 3; channel++) tensor[(channel * height+y)*width+x] = pixel;
      }
      const output = await engine.run({ [engine.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, height, width]) });
      const scores = output[engine.outputNames[0]];
      const [, time, classes] = scores.dims;
      if (classes !== alphabet.length || time > 160) throw new Error('Unexpected OCR model output');
      let previous = -1, text = '', score = 0, count = 0;
      for (let t = 0; t < time; t++) {
        let best = 0;
        for (let i = 1; i < classes; i++) if (scores.data[t*classes+i] > scores.data[t*classes+best]) best = i;
        if (best && best !== previous) { text += alphabet[best]; score += scores.data[t*classes+best]; count++; }
        previous = best;
      }
      return { text: text.trim(), confidence: count ? score/count : 0 };
    }
    const results: Array<{ text: string; confidence: number } | null> = [];
    for (const crop of data.crops.slice(0, 4)) {
      if (crop.width > 1400 || crop.height > 140 || crop.width * crop.height > 150_000) { results.push(null); continue; }
      const votes = [await read(crop, 106, 0), await read(crop, 118, 1), await read(crop, 94, 2)];
      const consensus = votes.find((v, i) => v.text && v.confidence >= .86 && votes.some((w, j) => j !== i && w.text === v.text && w.confidence >= .86));
      results.push(consensus ?? null);
    }
    self.postMessage(results);
  } catch {
    self.postMessage(null);
  } finally { await session?.release().catch(() => undefined); }
};
