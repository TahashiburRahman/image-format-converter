type LocalFormat = 'heic' | 'avif' | 'gif';

export function canUseLocalExport(): boolean {
  return typeof Worker === 'function' && typeof WebAssembly === 'object';
}

export async function encodeLocal(canvas: HTMLCanvasElement, format: LocalFormat, quality = 0.85): Promise<Blob> {
  if (!canUseLocalExport()) throw new Error('This browser does not support local encoding.');
  const { default: ExportWorker } = await import('./localExport.worker?worker&inline');
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not read canvas image data.');
  const pixels = ctx.getImageData(0, 0, width, height).data.buffer;
  const worker = new ExportWorker();
  try {
    return await new Promise<Blob>((resolve, reject) => {
      const fail = (reason: string) => {
        clearTimeout(timer);
        reject(new Error(reason));
      };
      const timer = setTimeout(() => fail('Local export timed out. Try smaller dimensions.'), 60000);
      worker.onmessage = ({ data }) => {
        if (!(data.bytes instanceof Uint8Array) || !data.bytes.length) {
          fail('Could not encode this image locally. Try smaller dimensions or a different format.');
          return;
        }
        clearTimeout(timer);
        resolve(new Blob([data.bytes], { type: 'image/' + format }));
      };
      worker.onerror = () => fail('Local encoder could not start in this browser.');
      worker.onmessageerror = () => fail('Local encoder returned invalid data.');
      try { worker.postMessage({ pixels, width, height, quality: Math.round(quality * 100), format }, [pixels]); }
      catch { fail('Could not start local export.'); }
    });
  } finally {
    worker.terminate();
  }
}
