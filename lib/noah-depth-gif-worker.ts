import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';

const MODEL_URL = 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/34f40a4c93991327074907b51792dbc27e7d6f1c/onnx/model_quantized.onnx';
const MODEL_SHA256 = 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d';
const WIDTH = 320;
const HEIGHT = 180;
// DINOv2 uses 14-pixel patches. Keep the inference raster close to the cover size.
const MODEL_WIDTH = 224;
const MODEL_HEIGHT = 126;
const FRAMES = 32;
const DURATION_MS = 5_000;

env.wasm.numThreads = 1;
env.wasm.wasmPaths = { wasm: wasmUrl };

async function loadModel() {
  const response = await fetch(MODEL_URL, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('Depth model download failed');
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  if (hash !== MODEL_SHA256) throw new Error('Depth model checksum mismatch');
  return InferenceSession.create(bytes, { executionProviders: ['wasm'] });
}

async function isAnimated(file: File) {
  if (file.type === 'image/webp') {
    const header = new Uint8Array(await file.slice(12, 21).arrayBuffer());
    return String.fromCharCode(...header.subarray(0, 4)) === 'VP8X' && (header[8] & 2) !== 0;
  }
  if (file.type !== 'image/png') return false;
  const bytes = new DataView(await file.arrayBuffer());
  for (let offset = 8; offset + 12 <= bytes.byteLength;) {
    const type = bytes.getUint32(offset + 4);
    if (type === 0x6163544c) return true; // acTL precedes IDAT in APNG.
    if (type === 0x49444154) return false;
    offset += 12 + bytes.getUint32(offset);
  }
  return false;
}

function readCover(bitmap: ImageBitmap) {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas unavailable');
  const scale = Math.max(WIDTH / bitmap.width, HEIGHT / bitmap.height);
  const width = WIDTH / scale;
  const height = HEIGHT / scale;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.drawImage(bitmap, (bitmap.width - width) / 2, (bitmap.height - height) / 2, width, height, 0, 0, WIDTH, HEIGHT);
  return canvas;
}

async function inferDepth(session: InferenceSession, cover: OffscreenCanvas) {
  const canvas = new OffscreenCanvas(MODEL_WIDTH, MODEL_HEIGHT);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(cover, 0, 0, MODEL_WIDTH, MODEL_HEIGHT);
  const { data } = ctx.getImageData(0, 0, MODEL_WIDTH, MODEL_HEIGHT);
  const pixels = MODEL_WIDTH * MODEL_HEIGHT;
  const values = new Float32Array(pixels * 3);
  const mean = [0.485, 0.456, 0.406];
  const deviation = [0.229, 0.224, 0.225];
  for (let channel = 0; channel < 3; channel++) {
    for (let i = 0; i < pixels; i++) {
      values[channel * pixels + i] = (data[i * 4 + channel] / 255 - mean[channel]) / deviation[channel];
    }
  }
  const output = await session.run({ [session.inputNames[0]]: new Tensor('float32', values, [1, 3, MODEL_HEIGHT, MODEL_WIDTH]) });
  const depth = output[session.outputNames[0]].data;
  if (!(depth instanceof Float32Array) || depth.length !== pixels) throw new Error('Unexpected depth map');
  const sorted = depth.slice().sort();
  const low = sorted[Math.floor(pixels * 0.01)];
  const high = sorted[Math.floor(pixels * 0.99)];
  if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) throw new Error('No usable depth');
  const map = new Float32Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const d = depth[Math.floor(y * MODEL_HEIGHT / HEIGHT) * MODEL_WIDTH + Math.floor(x * MODEL_WIDTH / WIDTH)];
      map[y * WIDTH + x] = Number.isFinite(d) ? Math.min(1, Math.max(0, (d - low) / (high - low))) : 0.5;
    }
  }
  return map;
}

function encodeLoop(source: Uint8ClampedArray, depth: Float32Array) {
  const gif = GIFEncoder();
  const palette = quantize(source, 256);
  const frame = source.slice();
  const cx = (WIDTH - 1) / 2;
  const cy = (HEIGHT - 1) / 2;
  const frameDuration = Math.floor(DURATION_MS / 10);
  for (let i = 0; i < FRAMES; i++) {
    const travel = (1 - Math.cos(2 * Math.PI * i / FRAMES)) / 2;
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const index = y * WIDTH + x;
        const near = depth[index];
        const zoom = 1 + travel * (0.055 + near * 0.055);
        const sx = Math.min(WIDTH - 1, Math.max(0, cx + (x - cx) / zoom + travel * (2 + near * 5)));
        const sy = Math.min(HEIGHT - 1, Math.max(0, cy + (y - cy) / zoom - travel * (0.5 + near * 1.5)));
        const x0 = Math.floor(sx), x1 = Math.min(x0 + 1, WIDTH - 1), dx = sx - x0;
        const y0 = Math.floor(sy), y1 = Math.min(y0 + 1, HEIGHT - 1), dy = sy - y0;
        for (let c = 0; c < 3; c++) {
          const top = source[(y0 * WIDTH + x0) * 4 + c] * (1 - dx) + source[(y0 * WIDTH + x1) * 4 + c] * dx;
          const bottom = source[(y1 * WIDTH + x0) * 4 + c] * (1 - dx) + source[(y1 * WIDTH + x1) * 4 + c] * dx;
          frame[index * 4 + c] = top * (1 - dy) + bottom * dy;
        }
      }
    }
    const delay = (Math.floor((i + 1) * frameDuration / FRAMES) - Math.floor(i * frameDuration / FRAMES)) * 10;
    gif.writeFrame(applyPalette(frame, palette), WIDTH, HEIGHT, { palette: i === 0 ? palette : undefined, delay, repeat: 0 });
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

const worker = globalThis as unknown as {
  onmessage: (event: MessageEvent<File>) => void;
  postMessage: (reply: unknown) => void;
};

worker.onmessage = async ({ data: file }) => {
  let bitmap: ImageBitmap | undefined;
  let session: InferenceSession | undefined;
  try {
    const started = performance.now();
    if (await isAnimated(file)) { worker.postMessage({ gif: null }); return; }
    bitmap = await createImageBitmap(file);
    const cover = readCover(bitmap);
    session = await loadModel();
    const loaded = performance.now();
    const depth = await inferDepth(session, cover);
    const inferred = performance.now();
    const image = cover.getContext('2d')!.getImageData(0, 0, WIDTH, HEIGHT);
    const gif = encodeLoop(image.data, depth);
    worker.postMessage({ gif, time: { load: loaded - started, depth: inferred - loaded, encode: performance.now() - inferred } });
  } catch {
    worker.postMessage({ gif: null });
  } finally {
    bitmap?.close();
    await session?.release();
  }
};
