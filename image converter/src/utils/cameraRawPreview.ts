/** Locally extracts an embedded JPEG. This does NOT develop camera sensor data. */
const extension = /\.(?:arw|nef|dng|cr3)$/i;
const maxBytes = 64 * 1024 ** 2;
const maxJpegBytes = 24 * 1024 ** 2;
const maxPixels = 30_000_000;
const maxCandidates = 256;

export function isCameraRawPreviewFile(file: Pick<File, 'name'>) {
  return extension.test(file.name);
}

type Candidate = { start: number; end: number; width: number; height: number };
const isSof = (marker: number) => marker === 0xc0 || marker === 0xc1 || marker === 0xc2;
const isOtherSof = (marker: number) => marker >= 0xc3 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

function bigEndian32(input: Uint8Array, at: number) {
  return input[at] * 0x1000000 + input[at + 1] * 0x10000 + input[at + 2] * 0x100 + input[at + 3];
}

function isRawContainer(input: Uint8Array, isCr3: boolean) {
  if (!isCr3) {
    if (input.length < 8) return false;
    const little = input[0] === 0x49 && input[1] === 0x49 && input[2] === 42 && input[3] === 0;
    const big = input[0] === 0x4d && input[1] === 0x4d && input[2] === 0 && input[3] === 42;
    if (!little && !big) return false;
    const off = new DataView(input.buffer).getUint32(input.byteOffset + 4, little);
    return off >= 8 && off <= input.length - 2;
  }
  if (input.length < 16 || String.fromCharCode(...input.subarray(4, 8)) !== 'ftyp') return false;
  const box = bigEndian32(input, 0);
  if (box < 16 || box > 4096 || box > input.length || box % 4) return false;
  for (let at = 8; at < box; at += 4) {
    if (at !== 12 && String.fromCharCode(...input.subarray(at, at + 4)) === 'crx ') return true;
  }
  return false;
}

function jpegCandidate(bytes: Uint8Array, start: number, limit: number, budget: { remaining: number }): Candidate | null {
  // Share a parsing budget across candidates so overlapping malformed streams cannot keep rescanning.
  const charge = (n: number) => {
    budget.remaining -= n;
    if (budget.remaining < 0) throw new Error('Camera RAW preview scan exceeded its parsing limit.');
  };
  let at = start + 2;
  let width = 0;
  let height = 0;
  let scanning = false;
  let scanned = false;
  let marker = 0;
  while (at + 1 < limit) {
    if (scanning) {
      const offset = bytes.subarray(at, limit).indexOf(0xff);
      charge(offset < 0 ? limit - at : offset + 1);
      if (offset < 0 || at + offset + 1 >= limit) return null;
      at += offset;
    } else if (bytes[at] !== 0xff) return null;
    while (at + 1 < limit && bytes[at] === 0xff) { at++; charge(1); }
    if (at >= limit) return null;
    marker = bytes[at++];
    if (scanning && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) continue;
    scanning = false;
    if (marker === 0xd9) return width && height && scanned ? { start, end: at, width, height } : null;
    if (marker < 0xc0 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || isOtherSof(marker) || at + 2 > limit) return null;
    const length = bytes[at] * 256 + bytes[at + 1];
    if (length < 2 || at + length > limit) return null;
    if (isSof(marker)) {
      if (width || length < 11 || bytes[at + 2] !== 8) return null;
      height = bytes[at + 3] * 256 + bytes[at + 4];
      width = bytes[at + 5] * 256 + bytes[at + 6];
      const components = bytes[at + 7];
      if (!width || !height || width * height > maxPixels || width > 12000 || height > 12000 ||
          ![1, 3].includes(components) || length !== 8 + components * 3) return null;
    }
    if (marker === 0xda) {
      if (!width || length < 6) return null;
      scanning = true;
      scanned = true;
    }
    charge(length);
    at += length;
  }
  return null;
}

export async function decodeCameraRawPreview(file: File): Promise<{ bitmap: ImageBitmap; jpeg: Blob }> {
  if (!isCameraRawPreviewFile(file) || file.size < 16 || file.size > maxBytes) {
    throw new Error('Camera RAW preview requires a supported RAW file up to 64 MiB.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isRawContainer(bytes, /\.cr3$/i.test(file.name))) throw new Error('Unrecognized camera RAW container.');
  const candidates: Candidate[] = [];
  let attempts = 0;
  const budget = { remaining: maxBytes * 2 };
  for (let at = bytes.indexOf(0xff); at !== -1 && at + 3 < bytes.length; at = bytes.indexOf(0xff, at + 1)) {
    if (bytes[at + 1] !== 0xd8 || bytes[at + 2] !== 0xff || bytes[at + 3] < 0xc0) continue;
    if (++attempts > maxCandidates) throw new Error('Too many candidate previews in the camera RAW file.');
    const candidate = jpegCandidate(bytes, at, Math.min(bytes.length, at + maxJpegBytes), budget);
    if (candidate) {
      candidates.push(candidate);
      at = candidate.end - 1;
    }
  }
  candidates.sort((a, b) => b.width * b.height - a.width * a.height || b.end - b.start - (a.end - a.start));
  for (const candidate of candidates.slice(0, 8)) {
    const jpeg = file.slice(candidate.start, candidate.end, 'image/jpeg');
    try {
      const bitmap = await createImageBitmap(jpeg);
      // Browser may apply EXIF orientation. That can swap, but not resize, dimensions.
      if ((bitmap.width === candidate.width && bitmap.height === candidate.height) ||
          (bitmap.width === candidate.height && bitmap.height === candidate.width)) return { bitmap, jpeg };
      bitmap.close();
    } catch { /* Try the next valid candidate if the browser cannot decode this one. */ }
  }
  throw new Error('No readable embedded JPEG preview was found. Full RAW sensor decoding is not supported.');
}
