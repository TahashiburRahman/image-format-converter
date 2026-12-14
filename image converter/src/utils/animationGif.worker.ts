import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { ANIMATION_LIMITS } from './animationFormat.mjs';

const gif = GIFEncoder();
self.onmessage = ({ data }) => {
  try {
    if (data.done) {
      gif.finish();
      const bytes = gif.bytes();
      self.postMessage({ bytes }, { transfer: [bytes.buffer] });
      return;
    }
    const rgba = new Uint8Array(data.pixels);
    const {width,height,delay,plays} = data;
    // Reserve index zero for transparent pixels in every frame so the
    // previous frame can always be cleared back to transparent.
    const palette = [[0,0,0], ...quantize(rgba,255,{format:'rgb565'})];
    const ids = applyPalette(rgba,palette.slice(1),'rgb565');
    for (let i=0;i<ids.length;i++) ids[i] = rgba[i*4+3] < 128 ? 0 : 1+ids[i];
    gif.writeFrame(ids,width,height,{
      palette, transparent:true, transparentIndex:0, dispose:2,
      delay, repeat: plays===0 ? 0 : plays===1 ? -1 : plays-1,
    });
    if (gif.bytesView().byteLength > ANIMATION_LIMITS.outputBytes) {
      self.postMessage({ error:'Animation output exceeds 32 MiB. Resize it before converting.' });
      return;
    }
    self.postMessage({ ok:true });
  } catch {
    self.postMessage({ error:'Could not encode the GIF animation.' });
  }
};
