import { decodeCameraRawPreview } from './cameraRawPreview';

self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    const { bitmap, jpeg } = await decodeCameraRawPreview(data);
    const { width, height } = bitmap;
    const workingCap = 8_000_000;
    if ((width * height) <= workingCap) {
      bitmap.close();
      self.postMessage({ jpeg, width, height });
      return;
    }
    const scale = Math.sqrt(workingCap / (width * height));
    const limitedWidth = Math.max(1, Math.floor(width * scale));
    const limitedHeight = Math.max(1, Math.floor(height * scale));
    const canvas = new OffscreenCanvas(limitedWidth, limitedHeight);
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('This browser cannot prepare the large RAW preview.');
      ctx.drawImage(bitmap, 0, 0, limitedWidth, limitedHeight);
      bitmap.close();
      const reduced = await canvas.convertToBlob({ type: 'image/jpeg', quality: .95 });
      self.postMessage({ jpeg: reduced, width: limitedWidth, height: limitedHeight });
    } finally {
      bitmap.close();
      canvas.width = 0;
      canvas.height = 0;
    }
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Could not open the embedded RAW preview.' });
  }
};
