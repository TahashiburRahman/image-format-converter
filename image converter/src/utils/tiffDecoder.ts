import { validateImageDimensions } from './imageLimits.mjs';

// Isolate parser work and keep an unresponsive decoder off the UI thread.
export async function decodeTiffToCanvas(bytes: ArrayBuffer): Promise<HTMLCanvasElement> {
  const { default: TiffWorker } = await import('./tiffDecoder.worker?worker&inline');
  const worker = new TiffWorker();
  try {
    const { width, height, rgba } = await new Promise<{
      width: number; height: number; rgba: Uint8Array<ArrayBuffer>;
    }>((resolve, reject) => {
      const fail = (message: string) => { clearTimeout(timer); reject(new Error(message)); };
      const timer = setTimeout(() => fail('TIFF decoding timed out. Try a smaller or simpler TIFF.'), 12000);
      worker.onmessage = ({ data }) => {
        if (!(data.rgba instanceof Uint8Array)) {
          fail('Invalid or unsupported TIFF image.');
          return;
        }
        clearTimeout(timer);
        resolve(data);
      };
      worker.onerror = worker.onmessageerror = () => fail('Could not decode this TIFF locally.');
      try { worker.postMessage(bytes, [bytes]); }
      catch { fail('Could not start the local TIFF decoder.'); }
    });

    validateImageDimensions(width, height, 'TIFF image');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize the TIFF preview.');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width, height), 0, 0);
    return canvas;
  } finally {
    worker.terminate();
  }
}
