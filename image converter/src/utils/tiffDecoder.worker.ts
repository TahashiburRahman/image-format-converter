import UTIF from 'utif2';
import { validateImageDimensions } from './imageLimits.mjs';

self.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
  try {
    const ifds = UTIF.decode(data);
    if (!ifds.length || ifds.length > 256) throw new Error('Unsupported TIFF page list.');
    const candidates = [...ifds, ...(ifds[0].subIFD ?? [])];
    if (candidates.length > 256) throw new Error('Unsupported TIFF page list.');

    let target = ifds[0], maxArea = 0;
    for (const candidate of candidates) {
      const width = candidate.t256?.[0] ?? 0, height = candidate.t257?.[0] ?? 0;
      if (width * height > maxArea) { target = candidate; maxArea = width * height; }
    }

    validateImageDimensions(target.t256?.[0], target.t257?.[0], 'TIFF image');
    UTIF.decodeImage(data, target, ifds);
    const { width, height } = target;
    validateImageDimensions(width, height, 'TIFF image');
    const rgba = UTIF.toRGBA8(target);
    if (rgba.byteLength !== width * height * 4) throw new Error('Invalid TIFF pixels.');
    self.postMessage({ width, height, rgba }, { transfer: [rgba.buffer] });
  } catch {
    self.postMessage({ error: true });
  }
};
