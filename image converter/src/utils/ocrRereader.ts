type Candidate = { text: string; confidence: number };
export function rereadLocally(crops: ImageData[], signal: AbortSignal): Promise<Array<Candidate | null> | null> {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string; downlink?: number } }).connection;
  const slow = connection?.saveData || ['slow-2g','2g','3g'].includes(connection?.effectiveType ?? '') ||
    (typeof connection?.downlink === 'number' && connection.downlink > 0 && connection.downlink < 1.5);
  if (!crops.length || signal.aborted || (import.meta.env.MODE === 'standalone' || location.protocol === 'file:') || slow ||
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
    const timeout = setTimeout(cancel, 8500);
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }) => finish(Array.isArray(data) ? data : null);
    worker.onerror = cancel;
    const base = new URL('./ocr/rereader/', document.baseURI).href;
    worker.postMessage({ base, crops }, crops.map(crop => crop.data.buffer));
  });
}
