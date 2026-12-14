import { ANIMATION_LIMITS, checkAnimationSize, muxAnimatedWebp, webpFrame } from './animationFormat.mjs';
import { canvasToBlob } from './encoders';
import type { ImageAnimation } from '../types/image';

type Decoder = {
  tracks: {ready: Promise<void>; selectedTrack: {frameCount: number} | null};
  decode: (options: {frameIndex: number; completeFramesOnly: boolean}) =>
    Promise<{image: VideoFrame; complete: boolean}>;
  close(): void;
};

function imageDecoderClass() {
  return (globalThis as typeof globalThis & { ImageDecoder?: {
    new(options: {type: string; data: ArrayBuffer; preferAnimation: boolean}): Decoder;
    isTypeSupported(type: string): Promise<boolean>;
  }}).ImageDecoder;
}

export async function supportsAnimation(mime: string): Promise<boolean> {
  const api = imageDecoderClass();
  return typeof api?.isTypeSupported === 'function' && await api.isTypeSupported(mime).catch(() => false);
}

async function openDecoder(file: File,mime: string): Promise<Decoder> {
  const api = imageDecoderClass();
  if (!api || !await supportsAnimation(mime)) {
    throw new Error('Animated conversion needs a browser with ImageDecoder support. Try a recent Chrome or Edge.');
  }
  return new api({type:mime,data:await file.arrayBuffer(),preferAnimation:true});
}

function within<T>(job: Promise<T>, deadline: number): Promise<T> {
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(new Error('Animation took too long. Try smaller dimensions or fewer frames.')),Math.max(0,deadline-performance.now()));
    job.then(result=>{ clearTimeout(timer); resolve(result); }, error=>{ clearTimeout(timer); reject(error); });
  });
}

export async function firstAnimationFrame(file: File,mime: string): Promise<HTMLCanvasElement> {
  const decoder = await openDecoder(file,mime);
  try {
    const deadline = performance.now()+15000;
    await within(decoder.tracks.ready,deadline);
    const {image,complete} = await within(decoder.decode({frameIndex:0,completeFramesOnly:true}),deadline);
    try {
      if (!complete) throw new Error('The first animation frame is incomplete.');
      const canvas = document.createElement('canvas');
      canvas.width=image.displayWidth; canvas.height=image.displayHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not create an animation preview.');
      ctx.drawImage(image,0,0);
      return canvas;
    } finally { image.close(); }
  } finally { decoder.close(); }
}

export async function convertAnimation(
  file: File, info: ImageAnimation, format: 'gif'|'webp',
  width: number,height: number,quality: number, render: (image: VideoFrame) => HTMLCanvasElement,
): Promise<Blob> {
  checkAnimationSize(info.durations.length,width,height);
  if (format==='gif' && info.durations.some(ms=>ms>655350)) {
    throw new Error('This animation has a frame delay too long for GIF. Choose WebP.');
  }
  if (format==='webp' && info.plays>65535) {
    throw new Error('This animation has more repeats than WebP can store. Choose GIF.');
  }
  const deadline=performance.now()+90000;
  const decoder=await openDecoder(file,info.mime);
  let worker: Worker | undefined;
  const encode = (message: Record<string,unknown>, transfer: Transferable[] = []) =>
    within(new Promise<{bytes?: Uint8Array<ArrayBuffer>}>((resolve,reject)=>{
      if (!worker) { reject(new Error('Could not start the GIF worker.')); return; }
      worker.onmessage = ({data}) => {
        if (data.error) reject(new Error(data.error));
        else resolve(data);
      };
      worker.onerror = () => reject(new Error('Could not encode the GIF animation.'));
      worker.onmessageerror = () => reject(new Error('Invalid response from the GIF encoder.'));
      worker.postMessage(message,transfer);
    }), deadline);
  try {
    await within(decoder.tracks.ready,deadline);
    if (decoder.tracks.selectedTrack?.frameCount!==info.durations.length) {
      throw new Error('This browser could not read every animation frame.');
    }
    if (format==='gif') {
      const {default: GifWorker} = await import('./animationGif.worker?worker&inline');
      worker = new GifWorker();
    }
    const frames: ReturnType<typeof webpFrame>[]=[];
    let bytes=44;
    for (const [frameIndex,delay] of info.durations.entries()) {
      const {image,complete}=await within(decoder.decode({frameIndex,completeFramesOnly:true}),deadline);
      let rendered: HTMLCanvasElement;
      try {
        if (!complete || image.displayWidth!==info.width || image.displayHeight!==info.height) {
          throw new Error('An animation frame is incomplete or has unexpected dimensions.');
        }
        rendered=render(image);
      } finally { image.close(); }
      try {
        if(format==='webp'){
          const blob = await within(canvasToBlob(rendered,'image/webp',quality),deadline);
          const frame=webpFrame(await blob.arrayBuffer(),width,height,delay);
          bytes+=frame.length;
          if(bytes>ANIMATION_LIMITS.outputBytes) throw new Error('Animation output exceeds 32 MiB. Resize it before converting.');
          frames.push(frame);
        } else {
          const ctx=rendered.getContext('2d');
          if (!ctx) throw new Error('Could not read animation pixels.');
          const pixels=ctx.getImageData(0,0,width,height).data.buffer;
          await encode({pixels,width,height,delay,plays:info.plays},[pixels]);
        }
      } finally { rendered.width=0; rendered.height=0; }
    }
    if (format==='webp') return muxAnimatedWebp(frames,width,height,info.plays);
    const {bytes:gif}=await encode({done:true});
    if (!gif?.length) throw new Error('Animation output was empty.');
    return new Blob([gif],{type:'image/gif'});
  } finally {
    worker?.terminate();
    decoder.close();
  }
}
