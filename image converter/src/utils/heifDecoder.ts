import { checkHeifImageExtents } from './heifBounds.mjs';
import { validateImageDimensions } from './imageLimits.mjs';

async function codec() {
  const [{ default: glue }, { default: wasm }] = await Promise.all([
    import('@ai-ecoverse/wasm-libheif/bin/heif-dec?raw'),
    import('@ai-ecoverse/wasm-libheif/bin/heif-dec.wasm?url&inline'),
  ]);
  if (!wasm.startsWith('data:') || !wasm.includes(';base64,')) {
    throw new Error('The local HEIC/HEIF decoder was not bundled.');
  }
  // This is pinned application code, not user input. The file bytes are
  // transferred separately; no user data becomes part of a script.
  const bootstrap = `
self.onmessage = ({data: {bytes, extension}}) => {
  const raw = atob(${JSON.stringify(wasm.split(',')[1])});
  const localWasmBytes = Uint8Array.from(raw, char => char.charCodeAt(0));
  var Module = {
    wasmBinary: localWasmBytes,
    noInitialRun: true,
    print() {},
    printErr() {},
    onAbort() { self.postMessage({error: true}); },
    onRuntimeInitialized() {
      try {
        Module.FS.writeFile('/input.' + extension, new Uint8Array(bytes));
        const status = Module.callMain(['--quiet', '--png-compression-level', '2', '/input.' + extension, '/converted.png']);
        if (status) throw new Error('Decoder rejected input');
        const files = Module.FS.readdir('/').filter(name => /^converted(?:-[0-9]+)?[.]png$/.test(name));
        if (files.length !== 1) throw new Error('Only single-image HEIC/HEIF files are supported');
        const output = Module.FS.readFile('/' + files[0]);
        self.postMessage({png: output}, [output.buffer]);
      } catch (_) {
        self.postMessage({error: true});
      }
    }
  };
${glue}
};
`;
  return new Blob([bootstrap], { type: 'application/javascript' });
}

export async function decodeHeifToCanvas(file: File): Promise<HTMLCanvasElement> {
  const bytes = await file.arrayBuffer();
  checkHeifImageExtents(bytes);
  const workerUrl = URL.createObjectURL(await codec());
  let worker: Worker | undefined;
  try {
    const decoder = worker = new Worker(workerUrl);
    const png = await new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
      const error = () => reject(new Error('HEIC/HEIF decoder failed.'));
      const timer = setTimeout(error, 20000);
      function finish() { clearTimeout(timer); }
      decoder.onmessage = ({ data }: MessageEvent<{ png?: Uint8Array<ArrayBuffer> }>) => {
        finish();
        if (data.png instanceof Uint8Array) resolve(data.png);
        else error();
      };
      decoder.onerror = () => { finish(); error(); };
      decoder.onmessageerror = () => { finish(); error(); };
      try { decoder.postMessage({ bytes, extension: (file.type === 'image/avif' || /[.]avif$/i.test(file.name)) ? 'avif' : 'heic' }, [bytes]); }
      catch { finish(); error(); }
    });
    const preview = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = preview;
      });
      const { naturalWidth: width, naturalHeight: height } = image;
      validateImageDimensions(width, height, 'HEIC/HEIF image');
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not initialize the HEIC/HEIF preview.');
      context.drawImage(image, 0, 0);
      return canvas;
    } finally {
      URL.revokeObjectURL(preview);
    }
  } finally {
    worker?.terminate();
    URL.revokeObjectURL(workerUrl);
  }
}
