import { isNoahDepthCoverSource, NOAH_COVER_LIMIT } from './noah-cover';

export async function animateNoahCover(file: File, signal: AbortSignal): Promise<File> {
  signal.throwIfAborted();
  if (!isNoahDepthCoverSource(file) || typeof Worker === 'undefined' ||
      typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return file;

  let worker: Worker;
  try {
    worker = new Worker(new URL('./noah-depth-gif-worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return file;
  }
  return new Promise((resolve, reject) => {
    const dispose = () => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      worker.terminate();
    };
    const fallback = () => { dispose(); resolve(file); };
    const abort = () => { dispose(); reject(signal.reason); };
    const timeout = setTimeout(fallback, 12_000);
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = fallback;
    worker.onmessageerror = fallback;
    worker.onmessage = ({ data }: MessageEvent<{ gif?: Blob }>) => {
      const gif = data?.gif;
      dispose();
      resolve(gif?.type === 'image/gif' && gif.size >= 16 && gif.size <= NOAH_COVER_LIMIT
        ? new File([gif], 'agent-cover.gif', { type: 'image/gif' })
        : file);
    };
    try {
      worker.postMessage(file);
    } catch {
      fallback();
    }
  });
}
