// Bounded container inspection. Pixel decoding is delegated to ImageDecoder.
export const ANIMATION_LIMITS = Object.freeze({
  frames: 120, pixelsPerFrame: 2_100_000, decodedPixels: 72_000_000,
  inputBytes: 16 * 1024 * 1024, outputBytes: 32 * 1024 * 1024,
});
export function checkAnimationSize(count, width, height) {
  if (width < 1 || height < 1 || count > ANIMATION_LIMITS.frames ||
      width * height > ANIMATION_LIMITS.pixelsPerFrame ||
      width * height * count > ANIMATION_LIMITS.decodedPixels) {
    throw new Error('Animation is too large. Use up to 120 frames, 2.1 megapixels per frame, and 72 megapixels across all frames.');
  }
}
const ascii = (data, offset, len) => String.fromCharCode(...data.subarray(offset, offset + len));
const utf = str => Uint8Array.from(str, c => c.charCodeAt(0));
function need(condition) { if (!condition) throw new Error('Invalid or incomplete GIF/WebP data.'); }
const read24 = (d, n) => d[n] | d[n+1] << 8 | d[n+2] << 16;
function write24(d, n, v) { d[n] = v; d[n+1] = v >>> 8; d[n+2] = v >>> 16; }

function gifAnimation(d) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  need(d.length >= 14 && /^GIF8[79]a$/.test(ascii(d,0,6)));
  const width = v.getUint16(6, true), height = v.getUint16(8, true);
  let p = 13 + ((d[10] & 128) ? 3 * (2 << (d[10] & 7)) : 0);
  let delay = 0, plays = 1, end = false;
  const durations = [];
  function blocks() {
    while (p < d.length) {
      const count = d[p++];
      if (!count) return;
      p += count;
    }
    need(false);
  }
  while (p < d.length) {
    const marker = d[p++];
    if (marker === 0x3b) { end = true; break; }
    if (marker === 0x21) {
      const tag = d[p++];
      if (tag === 0xf9) {
        need(p + 6 <= d.length && d[p] === 4 && d[p+5] === 0);
        delay = v.getUint16(p+2, true) * 10;
      } else if (tag === 0xff && d[p] === 11 && p + 16 <= d.length &&
                 ['NETSCAPE2.0','ANIMEXTS1.0'].includes(ascii(d,p+1,11)) &&
                 d[p+12] === 3 && d[p+13] === 1) {
        const repeats = v.getUint16(p+14,true);
        plays = repeats === 0 ? 0 : repeats + 1;
      }
      blocks();
      if (tag === 1) delay = 0; // Plain-text extension consumes its graphic control.
    } else if (marker === 0x2c) {
      need(p + 10 <= d.length);
      const x = v.getUint16(p,true), y = v.getUint16(p+2,true);
      const w = v.getUint16(p+4,true), h = v.getUint16(p+6,true);
      need(w > 0 && h > 0 && x+w <= width && y+h <= height);
      const packed = d[p+8];
      p += 9 + ((packed & 128) ? 3 * (2 << (packed & 7)) : 0);
      need(p < d.length && d[p] >= 2 && d[p] <= 8);
      p++;
      blocks();
      durations.push(delay); delay = 0;
      if (durations.length > 1) checkAnimationSize(durations.length,width,height);
    } else need(false);
  }
  need(end && durations.length > 0);
  return durations.length > 1 ? {mime:'image/gif',width,height,durations,plays} : undefined;
}

function* riffChunks(d) {
  need(d.length >= 12 && ascii(d,0,4) === 'RIFF' && ascii(d,8,4) === 'WEBP');
  const v = new DataView(d.buffer,d.byteOffset,d.byteLength), end = 8+v.getUint32(4,true);
  need(end >= 12 && end <= d.length);
  let p = 12;
  while (p+8 <= end) {
    const size = v.getUint32(p+4,true), after = p+8+size+(size&1);
    need(after <= end);
    yield {tag:ascii(d,p,4), content:d.subarray(p+8,p+8+size), chunk:d.subarray(p,after)};
    p = after;
  }
  need(p === end);
}
function webpAnimation(d) {
  let width = 0, height = 0, animated = false, plays = undefined;
  const durations = [];
  for (const {tag,content:c} of riffChunks(d)) {
    if (tag === 'VP8X') {
      need(c.length === 10);
      animated = Boolean(c[0] & 2);
      width = read24(c,4)+1; height = read24(c,7)+1;
    } else if (tag === 'ANIM') {
      need(animated && c.length === 6 && plays === undefined);
      plays = c[4] | (c[5] << 8);
    } else if (tag === 'ANMF') {
      need(animated && plays !== undefined && c.length >= 24);
      const x = 2*read24(c,0), y = 2*read24(c,3);
      need(x+read24(c,6)+1 <= width && y+read24(c,9)+1 <= height);
      durations.push(read24(c,12));
      checkAnimationSize(durations.length,width,height);
    }
  }
  if (!animated) return undefined;
  need(durations.length && plays !== undefined);
  return durations.length > 1 ? {mime:'image/webp',width,height,durations,plays:plays ?? 1} : undefined;
}
export function inspectAnimation(buffer) {
  const d = new Uint8Array(buffer);
  const parsed = ascii(d,0,3) === 'GIF' ? gifAnimation(d)
    : ascii(d,0,4) === 'RIFF' && ascii(d,8,4) === 'WEBP' ? webpAnimation(d)
    : undefined;
  if (parsed && d.length > ANIMATION_LIMITS.inputBytes) {
    throw new Error('Animated GIF/WebP files are limited to 16 MiB.');
  }
  return parsed;
}
function chunkHeader(name, len) {
  const bytes = new Uint8Array(8);
  bytes.set(utf(name));
  new DataView(bytes.buffer).setUint32(4,len,true);
  return bytes;
}
export function webpFrame(buffer, width,height,delay) {
  const header = new Uint8Array(16);
  write24(header,6,width-1); write24(header,9,height-1); write24(header,12,delay);
  header[15] = 2; // Full-canvas frames replace the previous frame, including alpha.
  let alpha = false, image = false;
  const payload = [header];
  for (const {tag,content,chunk} of riffChunks(new Uint8Array(buffer))) {
    if (tag === 'VP8X') alpha ||= Boolean(content[0] & 16);
    if (tag === 'ALPH') alpha = true;
    if (tag === 'VP8 ' || tag === 'VP8L') image = true;
    if (tag === 'VP8L') alpha ||= Boolean(content[4] & 16);
    if (['ALPH','VP8 ','VP8L'].includes(tag)) payload.push(chunk);
  }
  need(image);
  const len = payload.reduce((acc,x) => acc + x.byteLength,0);
  return {parts:[chunkHeader('ANMF',len),...payload], length:8+len, alpha};
}
export function muxAnimatedWebp(frames,width,height,plays) {
  need(frames.length > 1 && Number.isInteger(plays) && plays >= 0 && plays <= 65535);
  const extended = new Uint8Array(10);
  extended[0] = 2 | (frames.some(f => f.alpha) ? 16 : 0);
  write24(extended,4,width-1); write24(extended,7,height-1);
  const anim = new Uint8Array(6);
  new DataView(anim.buffer).setUint16(4,plays,true);
  const riffLength = 4+18+14+frames.reduce((acc,f) => acc+f.length,0);
  return new Blob([chunkHeader('RIFF',riffLength),utf('WEBP'),
    chunkHeader('VP8X',10),extended,chunkHeader('ANIM',6),anim,
    ...frames.flatMap(f=>f.parts)], {type:'image/webp'});
}
