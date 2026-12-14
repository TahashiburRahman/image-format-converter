type Candidate = { text: string; confidence: number };
export function rereadLocally(crops: ImageData[], signal: AbortSignal): Promise<Array<Candidate | null> | null> {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (!crops.length || signal.aborted || location.protocol === 'file:' || connection?.saveData ||
      typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function') return Promise.resolve(null);
  return new Promise(resolve => {
    let worker: Worker;
    try { worker = new Worker(new URL('./ocrRereader.worker.ts', import.meta.url), { type: 'module' }); }
    catch { resolve(null); return; }
    const finish = (result: Array<Candidate | null> | null) => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      resolve(result);
    };
    const cancel = () => finish(null);
    const timeout = setTimeout(cancel, 15_000);
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }) => finish(Array.isArray(data) ? data : null);
    worker.onerror = cancel;
    const base = new URL('./ocr/rereader/', document.baseURI).href;
    worker.postMessage({ base, crops }, crops.map(crop => crop.data.buffer));
  });
}
