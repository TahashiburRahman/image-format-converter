import { validateImageDimensions } from './imageLimits.mjs';

// HEIF stores image extents under meta > iprp > ipco (the ispe property).
// Bound every declared extent before the WASM worker receives the input.
export function checkHeifImageExtents(bytes) {
  const view = new DataView(bytes);
  let extents = 0, totalPixels = 0, primaryOffset = null;
  function walk(start, end, parent = '') {
    let offset = start;
    while (offset + 8 <= end) {
      let size = view.getUint32(offset);
      const tag = String.fromCharCode(...new Uint8Array(bytes, offset + 4, 4));
      let header = 8;
      if (size === 1) {
        if (offset + 16 > end || view.getUint32(offset + 8) !== 0) throw new Error('Invalid HEIC/HEIF box size.');
        size = view.getUint32(offset + 12);
        header = 16;
      } else if (size === 0) {
        size = end - offset;
      }
      if (size < header || size > end - offset) throw new Error('Invalid HEIC/HEIF box size.');
      const from = offset + header, to = offset + size;
      if (parent === '' && tag === 'meta') walk(from + 4, to, 'meta');
      if (parent === 'meta' && tag === 'iprp') walk(from, to, 'iprp');
      if (parent === 'iprp' && tag === 'ipco') walk(from, to, 'ipco');
      if (parent === 'ipco' && tag === 'ispe') {
        if (from + 12 > to) throw new Error('Invalid HEIC/HEIF image extent.');
        const width = view.getUint32(from + 4), height = view.getUint32(from + 8);
        validateImageDimensions(width, height, 'HEIC/HEIF image');
        totalPixels += width * height;
        extents++;
        if (extents > 512 || totalPixels > 80_000_000) throw new Error('HEIC/HEIF file declares too many image pixels for a single import.');
      }
      // Primary image ID (pitm) is preferred by the CLI inspection, but the
      // decode command writes all visible top-level images when there are several.
      if (parent === 'meta' && tag === 'pitm') primaryOffset = from;
      offset = to;
    }
  }
  walk(0, bytes.byteLength);
  if (!extents || primaryOffset === null) throw new Error('No HEIC/HEIF still-image properties found.');
  return extents;
}
