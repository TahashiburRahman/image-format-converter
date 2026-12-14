import { BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource } from '@zxing/library';

const bars = [
  BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_39, BarcodeFormat.CODE_93, BarcodeFormat.CODE_128, BarcodeFormat.ITF, BarcodeFormat.CODABAR,
];

self.onmessage = (event: MessageEvent<{ image: ImageData; qr: boolean }>) => {
  const { image, qr } = event.data;
  const reader = new MultiFormatReader();
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, qr ? [BarcodeFormat.QR_CODE] : bars);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const w = image.width;
  const h = image.height;
  const gray = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    gray[i] = (image.data[j] + 2 * image.data[j + 1] + image.data[j + 2]) >> 2;
  }
  function attempt(data: Uint8ClampedArray, width: number, height: number) {
    for (const invert of [false, true]) {
      try {
        const src = new RGBLuminanceSource(data, width, height);
        const image = new BinaryBitmap(new HybridBinarizer(invert ? src.invert() : src));
        const result = reader.decode(image, hints);
        return result.getText();
      } catch {
        // A different polarity/orientation can be decodable.
      } finally {
        reader.reset();
      }
    }
  }
  let text = attempt(gray, w, h);
  // ZXing's RGB source lacks rotation. Try bounded 90° and 180° rotations
  // to handle vertical bars and reversed photos.
  if (!text && !qr) {
    const quarter = new Uint8ClampedArray(gray.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) quarter[x * h + (h - 1 - y)] = gray[y * w + x];
    }
    text = attempt(quarter, h, w);
    if (!text) text = attempt(quarter.reverse(), h, w) ?? attempt(gray.reverse(), w, h);
  }
  self.postMessage(text ?? null);
};
