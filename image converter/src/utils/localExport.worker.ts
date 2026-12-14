import init, { encode } from '../vendor/localconvert_codec.js';
import wasm from '../vendor/localconvert_codec_bg.wasm?url&inline';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

self.onmessage = async ({ data: { pixels, width, height, quality, format } }) => {
  try {
    let bytes: Uint8Array;
    if (format === 'gif') {
      // One frame, GIF's 256-color palette and single transparent index.
      const rgba = new Uint8Array(pixels);
      const options = { format: 'rgba4444' as const, oneBitAlpha: 127, clearAlpha: true };
      const palette = quantize(rgba, 256, options);
      const index = palette.findIndex((entry: number[]) => entry[3] === 0);
      const gif = GIFEncoder();
      gif.writeFrame(applyPalette(rgba, palette, 'rgba4444'), width, height, {
        palette, transparent: index !== -1, transparentIndex: Math.max(0, index),
      });
      gif.finish();
      bytes = gif.bytes();
    } else {
      // Loaded as bytes, not via a fetch, so file:// and Android work offline.
      const raw = atob(wasm.slice(wasm.indexOf(',') + 1));
      await init({ module_or_path: Uint8Array.from(raw, c => c.charCodeAt(0)) });
      bytes = encode(new Uint8Array(pixels), width, height, quality, format === 'avif');
    }
    self.postMessage({ bytes }, { transfer: [bytes.buffer] });
  } catch {
    self.postMessage({ error: true });
  }
};
