#!/usr/bin/env node
/**
 * ピンの GIF と同じ動きの、軽い WebP を作る（一覧のカード用）。
 * <名前>.gif と <名前>.mp4 がある所に、<名前>.webp を足す。GIF は消さない（WebP を出せないブラウザは GIF を使う）。
 * 元は mp4（GIF より色が多く、絵が細かい）。コマは GIF と同じ 1 秒 8 枚で、繰り返す。
 *
 * 使い方: node scripts/noah-pin-webp.mjs public/noah/assigned-clips
 * ffmpeg と sharp（wrangler と一緒に入る）が要る。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const NOAH_PIN_WEBP_MAKE = { width: 480, fps: 8, quality: 55 };

/** 1 本を作る。mp4 から、決まった幅とコマ数の、繰り返す WebP を out に置く。できた物の大きさ（バイト）を返す。 */
export async function makeNoahPinWebp({ mp4, out, width = NOAH_PIN_WEBP_MAKE.width, fps = NOAH_PIN_WEBP_MAKE.fps, quality = NOAH_PIN_WEBP_MAKE.quality, ffmpeg = 'ffmpeg' }) {
  const { default: sharp } = await import('sharp');
  const work = mkdtempSync(join(tmpdir(), 'noah-pin-webp-'));
  try {
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', mp4, '-vf', `fps=${fps},scale=${width}:-2:flags=lanczos`, join(work, '%04d.png')]);
    const frames = readdirSync(work).sort().map((name) => join(work, name));
    if (frames.length < 2) throw Object.assign(new Error('動画からコマを取り出せません。'), { code: 'no_frames' });
    const made = join(work, 'pin.webp');
    await sharp(frames, { join: { animated: true } }).webp({ quality, effort: 6, delay: frames.map(() => Math.round(1000 / fps)), loop: 0 }).toFile(made);
    renameSync(made, out);
    return statSync(out).size;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = resolve(process.argv[2] ?? '');
  if (!process.argv[2] || !existsSync(dir)) {
    console.error('使い方: node scripts/noah-pin-webp.mjs <GIF と mp4 がある所>');
    process.exit(2);
  }
  let gifBytes = 0, webpBytes = 0;
  for (const name of readdirSync(dir).filter((file) => file.endsWith('.gif')).sort()) {
    const base = join(dir, name.slice(0, -4));
    if (!existsSync(`${base}.mp4`)) continue;
    const bytes = await makeNoahPinWebp({ mp4: `${base}.mp4`, out: `${base}.webp` });
    gifBytes += statSync(`${base}.gif`).size;
    webpBytes += bytes;
    console.log(`${name.slice(0, -4)}.webp ${Math.round(bytes / 1024)} KB（GIF は ${Math.round(statSync(`${base}.gif`).size / 1024)} KB）`);
  }
  console.log(`合計: GIF ${(gifBytes / 1048576).toFixed(2)} MB → WebP ${(webpBytes / 1048576).toFixed(2)} MB`);
}
