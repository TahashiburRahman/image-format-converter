const maxFrameEdge = 4096;
const maxFramePixels = 12_000_000;
const frameTimeoutMs = 5000;

export function canCaptureScreen(): boolean {
  return typeof navigator.mediaDevices?.getDisplayMedia === 'function';
}

export async function captureScreenImage(signal: AbortSignal): Promise<File> {
  // Call directly from the click handler so the browser can show its source chooser.
  signal.throwIfAborted();
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const stop = () => {
    stream.getTracks().forEach(track => track.stop());
    video.srcObject = null;
  };
  signal.addEventListener('abort', stop, { once: true });

  let canvas: HTMLCanvasElement;
  try {
    signal.throwIfAborted();
    const track = stream.getVideoTracks()[0];
    if (!track || track.readyState === 'ended') throw new Error('The shared screen closed without an image.');

    await new Promise<void>((resolve, reject) => {
      const ready = () => {
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth && video.videoHeight) {
          finish();
        }
      };
      const ended = () => finish(new Error('The shared screen closed without an image.'));
      const abort = () => finish(signal.reason);
      const fail = () => finish(new Error('Could not read an image from the shared screen.'));
      const timeout = window.setTimeout(() => finish(new Error('No image was received from the shared screen.')), frameTimeoutMs);

      function finish(error?: unknown) {
        window.clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        track.removeEventListener('ended', ended);
        video.removeEventListener('loadeddata', ready);
        video.removeEventListener('resize', ready);
        video.removeEventListener('error', fail);
        if (error !== undefined) reject(error);
        else resolve();
      }

      signal.addEventListener('abort', abort, { once: true });
      track.addEventListener('ended', ended, { once: true });
      video.addEventListener('loadeddata', ready);
      video.addEventListener('resize', ready);
      video.addEventListener('error', fail, { once: true });
      video.srcObject = stream;
      void video.play().catch(fail);
      ready();
    });
    signal.throwIfAborted();

    const width = video.videoWidth;
    const height = video.videoHeight;
    const scale = Math.min(1, maxFrameEdge / Math.max(width, height), Math.sqrt(maxFramePixels / (width * height)));
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(width * scale));
    canvas.height = Math.max(1, Math.floor(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare the screen image.');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
  } finally {
    // Release the selected surface before PNG encoding, preview, or OCR.
    signal.removeEventListener('abort', stop);
    stop();
  }

  const image = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('Could not save the screen image.'));
  }, 'image/png'));
  signal.throwIfAborted();
  return new File([image], 'screen-capture.png', { type: 'image/png' });
}
