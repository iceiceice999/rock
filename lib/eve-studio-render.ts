import { illustrate } from './eve-story-illustration.ts';
import { drawStudioArt } from './eve-studio-art.ts';
import { frameAt, type Panel } from './eve-studio.ts';

type Brush = CanvasRenderingContext2D;
export type Drawings = Map<string, HTMLImageElement>;

function brush(canvas: HTMLCanvasElement, w: number, h: number) {
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw Error('この端末では画像を描画できません。');
  return ctx;
}

async function decode(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  if (!image.naturalHeight || image.naturalWidth * image.naturalHeight > 24_000_000)
    throw Error('画像は2400万画素以内にしてください。');
  return image;
}

export async function importDrawing(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12_000_000)
    throw Error('12 MB以内のPNG、JPEG、WebPを選んでください。');
  const url = URL.createObjectURL(file);
  try {
    const source = await decode(url);
    const scale = Math.min(1, 1600 / Math.max(source.naturalWidth, source.naturalHeight));
    const canvas = document.createElement('canvas');
    const ctx = brush(canvas, Math.max(1, Math.round(source.naturalWidth * scale)), Math.max(1, Math.round(source.naturalHeight * scale)));
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.91);
    if (data.length > 3_800_000 || !data.startsWith('data:image/jpeg;base64,')) throw Error('画像を小さくして試してください。');
    return data;
  } finally { URL.revokeObjectURL(url); }
}

export async function loadDrawings(panels: Panel[], previous: Drawings = new Map()) {
  const images: Drawings = new Map();
  for (const p of panels) {
    if (p.image && !images.has(p.image)) images.set(p.image, previous.get(p.image) ?? await decode(p.image));
  }
  return images;
}

function dialogue(ctx: Brush, line: string, width: number, height: number, film: boolean) {
  if (!line.trim()) return;
  const maxWidth = width * (film ? .86 : .49);
  let size = Math.round(Math.min(width / 17, height / 12));
  let rows: string[];
  do {
    ctx.font = 'bold ' + size + 'px "Hiragino Sans", sans-serif';
    rows = [''];
    for (const c of Array.from(line)) {
      const i = rows.length - 1;
      if (c === '\n' || ctx.measureText(rows[i] + c).width > maxWidth) rows.push(c === '\n' ? '' : c);
      else rows[i] += c;
    }
    if (rows.length * size * 1.35 <= height * (film ? .29 : .45)) break;
    size -= 2;
  } while (size > 10);
  const pad = size * .6;
  const w = Math.max(...rows.map(s => ctx.measureText(s).width)) + pad * 2;
  const h = size * 1.35 * rows.length + pad * 2;
  const left = film ? (width - w) / 2 : width * .04;
  const top = film ? height * .93 - h : height * .05;
  ctx.fillStyle = film ? 'rgba(8,8,8,.84)' : '#fff';
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, Math.min(size, h / 3));
  ctx.fill();
  if (!film) {
    ctx.beginPath();
    ctx.moveTo(left + w * .56, top + h - 1);
    ctx.lineTo(left + w * .84, top + h + size * .62);
    ctx.lineTo(left + w * .72, top + h - 1);
    ctx.fill();
  }
  ctx.fillStyle = film ? '#fff' : '#080808';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  rows.forEach((s, i) => ctx.fillText(s, left + w / 2, top + pad + (i + .5) * size * 1.35));
}

function paint(ctx: Brush, p: Panel, images: Drawings, w: number, h: number, time: number, film: boolean) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  const image = p.image && images.get(p.image);
  if (image) {
    const scale = Math.min(w / image.width, h / image.height);
    if (film && p.art) {
      // Use the whole composition. A defocused copy fills the sides of a square frame.
      const cover = Math.max(w / image.width, h / image.height);
      ctx.save();
      ctx.filter = 'blur(22px) brightness(.48)';
      ctx.drawImage(image,(w-image.width*cover*1.15)/2,(h-image.height*cover*1.15)/2,image.width*cover*1.15,image.height*cover*1.15);
      ctx.restore();
    }
    const iw = image.width * scale, ih = image.height * scale;
    if (!film || !p.art) { ctx.fillStyle = '#080808'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
  } else {
    if (p.image) throw Error('差し替えた絵を読み込み中です。');
    if (p.art) illustrate(ctx, w, h, p.art, p.shot, time);
    else drawStudioArt(ctx, w, h, p.scene, p.shot, time);
  }
  if (film && image && p.art) {
    // Particles are drawn over the original picture. Do not stretch or morph the art.
    const { weather, seed } = p.art;
    const rain = weather === 'rain', snow = weather === 'snow';
    ctx.save();
    ctx.lineWidth = 1.5;
    for (let n = 0; n < (rain ? 135 : snow ? 86 : 24); n++) {
      const key = (Math.imul(n + 31, 2654435761) ^ seed) >>> 0;
      const phase = (key % 101) / 101;
      const seconds = time * p.seconds;
      const y = (((key >>> 9) % 997) / 997 + seconds * (rain ? 1.2 : snow ? .12 : -.028) * (1 + phase) + 1) % 1;
      const x = w * phase + (rain ? -60*y : 15*Math.sin(seconds + n));
      ctx.globalAlpha = rain ? .35 : snow ? .7 : .09 + .07*Math.cos(seconds * 2 + n);
      ctx.fillStyle = snow ? '#fff' : '#ffe8b2';
      ctx.strokeStyle = '#d4e7ff';
      ctx.beginPath();
      if (rain) { ctx.moveTo(x, y*h); ctx.lineTo(x-3, y*h+27); ctx.stroke(); }
      else { ctx.arc(x, y*h, (snow ? 1 : 3) + (key % 4), 0, 2*Math.PI); ctx.fill(); }
    }
    ctx.restore();
  }
  dialogue(ctx, p.line, w, h, film);
  ctx.restore();
}

export function comic(canvas: HTMLCanvasElement, panels: Panel[], images: Drawings) {
  const gap = 16, width = 1440, rowHeight = 672, rows = Math.ceil(panels.length / 2);
  const ctx = brush(canvas, width, (rowHeight + gap) * rows + gap);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, canvas.height);
  panels.forEach((panel, i) => {
    const wide = i % 2 === 0 && i === panels.length - 1;
    const w = wide ? width - gap * 2 : (width - gap * 3) / 2;
    ctx.save();
    ctx.translate(i % 2 === 0 && !wide ? w + gap * 2 : gap, gap + Math.floor(i / 2) * (rowHeight + gap));
    paint(ctx, panel, images, w, rowHeight, .5, false);
    ctx.restore();
  });
}

export function filmFrame(canvas: HTMLCanvasElement, panel: Panel, images: Drawings, time: number) {
  paint(brush(canvas, 1280, 720), panel, images, 1280, 720, time, true);
}

export function recordingFormat() {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return;
  const mime = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm']
    .find(type => MediaRecorder.isTypeSupported(type));
  if (mime) return { mime, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
}

export function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(Error('漫画の保存に失敗しました。')), 'image/png'));
}

// Record only a fresh offscreen canvas. Never request desktop, microphone or camera access.
export async function record(panels: Panel[], images: Drawings, signal: AbortSignal, onTime: (seconds: number) => void) {
  const format = recordingFormat();
  if (!format) throw Error('動画の保存には対応ブラウザが必要です。');
  const canvas = document.createElement('canvas');
  filmFrame(canvas, panels[0], images, 0);
  const stream = canvas.captureStream(24);
  const duration = panels.reduce((sum, p) => sum + p.seconds, 0);
  let raf = 0;
  try {
    const recorder = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: 5_000_000 });
    const chunks: Blob[] = [];
    return await new Promise<Blob>((resolve, reject) => {
      const cleanup = () => {
        cancelAnimationFrame(raf);
        signal.removeEventListener('abort', abort);
        document.removeEventListener('visibilitychange', hide);
      };
      const fail = (reason: unknown) => {
        cleanup();
        reject(reason);
        if (recorder.state !== 'inactive') recorder.stop();
      };
      const abort = () => fail(Error('書き出しを中止しました。'));
      const hide = () => { if (document.hidden) fail(Error('動画の保存中はこの画面を開いたままにしてください。')); };
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => fail(Error('動画の書き出しに失敗しました。'));
      recorder.onstop = () => {
        cleanup();
        if (!chunks.length) reject(Error('動画を記録できませんでした。'));
        else resolve(new Blob(chunks, { type: format.mime.split(';')[0] }));
      };
      recorder.start();
      signal.addEventListener('abort', abort, { once: true });
      document.addEventListener('visibilitychange', hide);
      if (signal.aborted) return abort();
      if (document.hidden) return hide();
      const started = performance.now();
      let last = -1;
      const draw = () => {
        const elapsed = (performance.now() - started) / 1000;
        if (elapsed >= duration) { recorder.stop(); return; }
        if (Math.floor(elapsed * 24) !== last) {
          last = Math.floor(elapsed * 24);
          const { index, progress } = frameAt(panels, elapsed);
          try {
            filmFrame(canvas, panels[index], images, progress);
            onTime(elapsed);
          } catch (error) { fail(error); return; }
        }
        raf = requestAnimationFrame(draw);
      };
      draw();
    });
  } finally {
    cancelAnimationFrame(raf);
    stream.getTracks().forEach(track => track.stop());
  }
}
