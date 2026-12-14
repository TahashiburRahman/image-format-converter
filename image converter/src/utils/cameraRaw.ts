import { validateImageDimensions } from './imageLimits.mjs';

export async function loadCameraRawPreview(file: File) {
  const { default: PreviewWorker } = await import('./cameraRawPreview.worker?worker&inline');
  const worker = new PreviewWorker();
  try {
    const result = await new Promise<{ jpeg: Blob; width: number; height: number }>((resolve, reject) => {
      const fail = (message: string) => { clearTimeout(timer); reject(new Error(message)); };
      const timer = setTimeout(() => fail('Opening the RAW preview took too long.'), 12_000);
      worker.onmessage = ({ data }) => {
        if (!(data.jpeg instanceof Blob) || data.jpeg.type !== 'image/jpeg') {
          fail(typeof data.error === 'string' ? data.error : 'This RAW file has no readable embedded JPEG.');
          return;
        }
        clearTimeout(timer);
        resolve(data);
      };
      worker.onerror = worker.onmessageerror = () => fail('This browser could not open the RAW preview.');
      worker.postMessage(file);
    });
    validateImageDimensions(result.width, result.height, 'RAW preview');
    return { width: result.width, height: result.height, previewUrl: URL.createObjectURL(result.jpeg) };
  } finally {
    worker.terminate();
  }
}
