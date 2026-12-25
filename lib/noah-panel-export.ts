import type { NoahLocale } from './noah-i18n.ts';
import { NOAH_PANEL_REEL_MS, NOAH_PANEL_SCENES, noahPanelLook, noahPanelReel, noahPanelSignText, type NoahWorkPanel } from './noah-work-panels.ts';

// 終わりの 5 秒の動きを、端末の中だけで動画・GIF・1 枚の絵にする（R-eve-work-panels-09）。通信もモデルの呼び出しも無い。
// 計画には、決まった場面の文と線の絵だけを入れる。成果の文字は、本人が「文字も入れる」を選んだ時だけ入る（R-eve-work-panels-05）。Agent の名前と id は、いつも入れない。

/** 線の絵の 1 つ。at は [横の倍率, 縦の倍率, 横のずれ, 縦のずれ]。色の `var(--c)` は、計画を作る時に、その担当の色へ替える。 */
export type NoahPanelShape = { d: string; fill?: string; stroke?: string; width?: number; at?: readonly [number, number, number, number] };
/** 画面の言葉にした後の看板。 */
export type NoahPanelExportSign = { title: string; count?: string };
export type NoahPanelExportFormat = 'video' | 'gif' | 'image';
type PlanScene = { startMs: number; ms: number; hex: string; surface: number; final: boolean; label: string; bubble: string; sfx: string; art: NoahPanelShape[] };
export type NoahPanelExportPlan = { rtl: boolean; scenes: PlanScene[]; frames: { atMs: number; ms: number }[]; sign?: NoahPanelExportSign };

const INK = '#141414', PAPER = '#FFFFFF', YELLOW = '#FFD84D', BLUSH = '#FFB3AD';
/** GIF のこまの間（候補）。 */
const STEP_MS = 100;

/** 書き出しの計画。こまの長さの合計は、ちょうど 5 秒（GIF の単位に合わせ、どれも 10 ms の倍数）。 */
export function noahPanelExportPlan(panels: readonly NoahWorkPanel[], final: NoahWorkPanel | null, options: {
  locale: NoahLocale; art: (panel: NoahWorkPanel) => readonly NoahPanelShape[]; sign?: NoahPanelExportSign | null; withText?: boolean;
}): NoahPanelExportPlan {
  const { locale, art, sign, withText } = options, reel = noahPanelReel(panels, final);
  const scenes = reel.map(({ panel, startMs, ms }): PlanScene => {
    const [label, bubble, sfx = ''] = NOAH_PANEL_SCENES[panel.scene][locale] as readonly [string, string, string?], { hex } = noahPanelLook(panel.agent);
    const color = (value?: string) => value === 'var(--c)' ? hex : value;
    return {
      startMs, ms, hex, surface: panel.index % 3, final: panel === final, label: `${panel.index + 1} · ${label}`, bubble, sfx,
      art: art(panel).map((shape) => ({ ...shape, fill: color(shape.fill), stroke: color(shape.stroke) })),
    };
  });
  const frames = scenes.flatMap(({ startMs, ms }) => {
    const from = Math.round(startMs / 10), to = Math.round((startMs + ms) / 10), count = Math.max(1, Math.round(ms / STEP_MS));
    const edge = (n: number) => from + Math.round(n * (to - from) / count);
    return Array.from({ length: count }, (_, n) => ({ atMs: edge(n) * 10, ms: (edge(n + 1) - edge(n)) * 10 }));
  });
  const words = withText === true && sign && final?.scene === 'done'
    ? { title: noahPanelSignText(sign.title), ...(sign.count ? { count: noahPanelSignText(sign.count) } : {}) } : null;
  return { rtl: locale === 'ar', scenes, frames, ...(words && (words.title || words.count) ? { sign: words } : {}) };
}

// ---- 形式を選ぶ ----

export type NoahPanelExportCan = { canvas: boolean; stream: boolean; videoType?: string };
/** その端末で試す形式の順。動画 → GIF → 1 枚の絵。 */
export function noahPanelExportFormats(can: NoahPanelExportCan): NoahPanelExportFormat[] {
  if (!can.canvas) return [];
  return [...(can.stream && can.videoType ? ['video' as const] : []), 'gif', 'image'];
}

export type NoahPanelMakers = {
  formats: readonly NoahPanelExportFormat[];
  make: (format: NoahPanelExportFormat, plan: NoahPanelExportPlan) => Promise<Blob>;
  save: (blob: Blob, name: string) => void;
};
/** 作れた形式で保存し、その形式を返す。どれも作れない時は null（例外にしない）。 */
export async function noahPanelExport(plan: NoahPanelExportPlan, makers: NoahPanelMakers): Promise<NoahPanelExportFormat | null> {
  if (!plan.scenes.length) return null;
  for (const format of makers.formats) {
    let blob: Blob;
    try { blob = await makers.make(format, plan); } catch { continue; }
    if (!blob?.size) continue;
    // 名前には、成果の文字・Agent の名前・本人の入力を入れない。
    const kind = format === 'gif' ? 'gif' : format === 'image' ? 'png' : blob.type.includes('mp4') ? 'mp4' : 'webm';
    try { makers.save(blob, `noah-panel.${kind}`); return format; } catch { return null; }
  }
  return null;
}

const running = new Map<object, Promise<NoahPanelExportFormat | null>>();
let last: Promise<unknown> = Promise.resolve();
/** 同時に書き出すのは 1 つ。同じ押す所（key）から書き出しの最中にもう一度呼ばれたら、同じ約束を返す。別の押す所の分は、前の分が終わってから始める。 */
export function saveNoahPanelReel(key: object, plan: NoahPanelExportPlan, makers?: NoahPanelMakers): Promise<NoahPanelExportFormat | null> {
  const same = running.get(key);
  if (same) return same;
  const before = last;
  const work = (async () => {
    await before;
    try { return await noahPanelExport(plan, makers ?? browserMakers()); } catch { return null; } finally { running.delete(key); }
  })();
  running.set(key, work);
  last = work;
  return work;
}

// ---- 絵を描く（canvas。文字は fillText だけで、HTML としては読まない） ----

/** 描く場所の 1 辺。画面の幅 390px の時のコマに近い大きさで決めた（候補）。 */
const SIDE = 360;
const FONT = 'system-ui, -apple-system, "Hiragino Sans", "Noto Sans", sans-serif';

const pieces = (text: string, granularity: 'word' | 'grapheme') => typeof Intl.Segmenter === 'function'
  ? Array.from(new Intl.Segmenter(undefined, { granularity }).segment(text), (part) => part.segment) : Array.from(text);
/** 幅に入るように、語の間で折り返す。1 語が長すぎる時だけ、字の間で折る。 */
export function noahPanelLines(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  const add = (part: string) => {
    if (line && measure((line + part).trimEnd()) > width) { lines.push(line.trimEnd()); line = ''; }
    line += line ? part : part.trimStart();
  };
  for (const word of pieces(text, 'word')) {
    if (measure(word) > width) for (const char of pieces(word, 'grapheme')) add(char);
    else add(word);
  }
  return line.trimEnd() ? [...lines, line.trimEnd()] : lines;
}

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
/** 白い面に、担当の色を 14% 混ぜた面（画面の CSS と同じ割合）。 */
const tint = (hex: string) => '#' + channels(hex).map((value) => Math.round(255 + (value - 255) * 0.14).toString(16).padStart(2, '0')).join('');

/** 計画の atMs の時の 1 枚を描く。画面の動きと同じ、出る時の縮みと、2 回のはね。 */
function paint(ctx: CanvasRenderingContext2D, size: number, plan: NoahPanelExportPlan, atMs: number) {
  const scene = plan.scenes.findLast((one) => one.startMs <= atMs) ?? plan.scenes[0], since = atMs - scene.startMs, part = since / scene.ms;
  const middle = SIDE / 2, sign = scene.final ? plan.sign : undefined;
  const font = (px: number) => { ctx.font = `800 ${px}px ${FONT}`; };
  const wide = (text: string) => ctx.measureText(text).width;
  const box = (x: number, y: number, w: number, h: number, r: number, fill: string, line: number) => {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = line; ctx.stroke();
  };
  ctx.setTransform(size / SIDE, 0, 0, size / SIDE, 0, 0);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.direction = plan.rtl ? 'rtl' : 'ltr';
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.save();
  const zoom = 1 + 0.06 * Math.max(0, 1 - since / 260);
  ctx.translate(middle, middle); ctx.scale(zoom, zoom); ctx.translate(-middle, -middle);

  // 面: 終わりの 1 枚は集中線、ほかは点の網・担当の色・白。
  if (scene.final) {
    ctx.fillStyle = INK;
    for (let turn = 0; turn < 360; turn += 16) {
      const [a, b] = [turn, turn + 1].map((degree) => degree * Math.PI / 180), y = SIDE * 0.78;
      ctx.beginPath(); ctx.moveTo(middle + 150 * Math.cos(a), y + 150 * Math.sin(a));
      ctx.lineTo(middle + 520 * Math.cos(a), y + 520 * Math.sin(a)); ctx.lineTo(middle + 520 * Math.cos(b), y + 520 * Math.sin(b)); ctx.fill();
    }
  } else if (scene.surface === 0) {
    ctx.fillStyle = '#999999';
    for (let y = 6; y < SIDE; y += 8) for (let x = 6; x < SIDE; x += 8) ctx.fillRect(x, y, 1.5, 1.5);
  } else if (scene.surface === 1) { ctx.fillStyle = tint(scene.hex); ctx.fillRect(0, 0, SIDE, SIDE); }

  // 吹き出しと擬音。
  font(16);
  const talk = noahPanelLines(scene.bubble, 132, wide), talkHeight = talk.length * 22 + 20, talkX = plan.rtl ? 12 : 184;
  box(talkX, 40, 164, talkHeight, Math.min(talkHeight * 0.48, 30), PAPER, 3);
  // 吹き出しのしっぽ。
  const tail = plan.rtl ? talkX + 126 : talkX + 38, foot = 40 + talkHeight, lean = plan.rtl ? 8 : -8;
  ctx.beginPath(); ctx.moveTo(tail - 7, foot - 1); ctx.lineTo(tail + lean, foot + 9); ctx.lineTo(tail + 7, foot - 1);
  ctx.fillStyle = PAPER; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillRect(tail - 5, foot - 3.5, 10, 4);
  ctx.fillStyle = INK;
  talk.forEach((line, n) => ctx.fillText(line, talkX + 82, 40 + 10 + 11 + n * 22));
  if (scene.sfx) {
    font(24);
    ctx.save(); ctx.translate(plan.rtl ? 266 : 94, 40 + talkHeight / 2); ctx.rotate(-7 * Math.PI / 180);
    ctx.strokeStyle = YELLOW; ctx.lineWidth = 5; ctx.strokeText(scene.sfx, 0, 0, 156); ctx.fillText(scene.sfx, 0, 0, 156); ctx.restore();
  }
  let top = 40 + talkHeight + 8;

  // 成果の看板。計画に入っている時（本人が選んだ時）だけ。
  if (sign) {
    font(17);
    const rows = [...noahPanelLines(sign.title, 300, wide), ...(sign.count ? noahPanelLines(sign.count, 300, wide) : [])];
    const width = Math.max(...rows.map(wide)) + 28, height = rows.length * 23 + 14;
    box(middle - width / 2, top, width, height, 0.1, YELLOW, 4);
    ctx.fillStyle = INK; ctx.direction = /^\P{L}*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(sign.title) ? 'rtl' : 'ltr';
    rows.forEach((row, n) => ctx.fillText(row, middle, top + 7 + 11.5 + n * 23));
    ctx.direction = plan.rtl ? 'rtl' : 'ltr';
    top += height + 8;
  }

  // 絵。残りの高さに合わせる。
  const scale = Math.min((344 - top) / 200, 1.3), hop = part < 0.8 ? 9 * Math.sin(Math.PI * (part % 0.4) / 0.4) : 0;
  ctx.save(); ctx.translate(middle - 120 * scale, 344 - 200 * scale - hop); ctx.scale(scale, scale);
  for (const { d, fill, stroke, width = 1, at } of scene.art) {
    const path = new Path2D(d);
    ctx.save();
    if (at) ctx.transform(at[0], 0, 0, at[1], at[2], at[3]);
    if (fill && fill !== 'none') { ctx.fillStyle = fill; ctx.fill(path); }
    if (stroke && stroke !== 'none') { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(path); }
    ctx.restore();
  }
  ctx.restore();

  // 左上（右から読む言葉では右上）の札。
  font(14);
  const label = wide(scene.label) + 20;
  ctx.fillStyle = INK; ctx.fillRect(plan.rtl ? SIDE - label : 0, 0, label, 28);
  ctx.fillStyle = PAPER; ctx.fillText(scene.label, plan.rtl ? SIDE - label / 2 : label / 2, 15);
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'miter'; ctx.strokeRect(2, 2, SIDE - 4, SIDE - 4);
  // 時間の線。最後の 1 枚の絵には描かない。
  if (atMs < NOAH_PANEL_REEL_MS) { ctx.fillStyle = INK; ctx.fillRect(0, SIDE - 8, SIDE * atMs / NOAH_PANEL_REEL_MS, 8); }
}

// ---- GIF（自前の符号化。色は 256 色の決まった表、圧縮は LZW） ----

/** 色の表。計画に出る色をそのまま入れ、残りは 6×6×6 の色と灰色で埋める（線のふちのぼかしのため）。 */
export function noahPanelGifColors(plan: NoahPanelExportPlan): number[][] {
  const own = [...new Set([INK, PAPER, YELLOW, BLUSH, ...plan.scenes.flatMap((scene) => [scene.hex, tint(scene.hex)])])].map(channels).slice(0, 40);
  const cube = Array.from({ length: 216 }, (_, n) => [Math.floor(n / 36) * 51, Math.floor(n / 6) % 6 * 51, n % 6 * 51]), rest = 256 - own.length - cube.length;
  return [...own, ...cube, ...Array.from({ length: rest }, (_, n) => Array<number>(3).fill(Math.round((n + 0.5) * 255 / rest)))];
}

/** 1 こまずつ足して、GIF のバイト列を作る。くり返しの印は入れないので、1 回で止まる。colors は 256 色。 */
export function noahPanelGif(width: number, height: number, colors: readonly (readonly number[])[]) {
  const two = (value: number) => [value & 255, value >> 8];
  const parts: Uint8Array[] = [Uint8Array.from([...Array.from('GIF89a', (char) => char.charCodeAt(0)), ...two(width), ...two(height), 0xf7, 0, 0, ...colors.flat()])];
  const nearest = new Map<number, number>(), codes = new Uint16Array(4096 * 256);
  const colorAt = (r: number, g: number, b: number) => {
    const key = r << 16 | g << 8 | b, known = nearest.get(key);
    if (known !== undefined) return known;
    let best = 0, distance = Infinity;
    colors.forEach(([x, y, z], n) => { const far = (x - r) ** 2 + (y - g) ** 2 + (z - b) ** 2; if (far < distance) { best = n; distance = far; } });
    nearest.set(key, best);
    return best;
  };
  const CLEAR = 256, END = 257;
  const compress = (rgba: ArrayLike<number>) => {
    const out: number[] = [];
    let held = 0, bits = 0, size = 9, next = END + 1;
    const emit = (code: number) => { held |= code << bits; bits += size; while (bits >= 8) { out.push(held & 255); held >>>= 8; bits -= 8; } };
    codes.fill(0); emit(CLEAR);
    let prefix = colorAt(rgba[0], rgba[1], rgba[2]);
    for (let at = 4; at < width * height * 4; at += 4) {
      const color = colorAt(rgba[at], rgba[at + 1], rgba[at + 2]), key = prefix << 8 | color;
      if (codes[key]) { prefix = codes[key]; continue; }
      emit(prefix);
      if (next < 4096) { if (next === 1 << size) size++; codes[key] = next++; }
      else { emit(CLEAR); codes.fill(0); size = 9; next = END + 1; }
      prefix = color;
    }
    emit(prefix);
    if (next === 1 << size && size < 12) size++;
    emit(END);
    if (bits) out.push(held & 255);
    return out;
  };
  return {
    /** ms は 10 の倍数（GIF の時間は 1/100 秒の単位）。 */
    add(rgba: ArrayLike<number>, ms: number) {
      const data = compress(rgba), blocks: number[] = [];
      for (let at = 0; at < data.length; at += 255) { const block = data.slice(at, at + 255); blocks.push(block.length, ...block); }
      parts.push(Uint8Array.from([0x21, 0xf9, 4, 4, ...two(Math.round(ms / 10)), 0, 0, 0x2c, 0, 0, 0, 0, ...two(width), ...two(height), 0, 8]), Uint8Array.from(blocks), Uint8Array.of(0));
    },
    end(): Uint8Array<ArrayBuffer> {
      const all = [...parts, Uint8Array.of(0x3b)], bytes = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
      let at = 0;
      for (const part of all) { bytes.set(part, at); at += part.length; }
      return bytes;
    },
  };
}

// ---- 端末（ブラウザ）で作って、保存する ----

/** 絵の 1 辺の画素（候補）。GIF は、重くなりすぎないように小さくする。 */
const PIXELS: Readonly<Record<NoahPanelExportFormat, number>> = { video: 720, gif: 480, image: 720 };

function board(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: size === PIXELS.gif });
  if (!ctx) throw new Error('canvas');
  return { canvas, ctx };
}

function makeVideo(plan: NoahPanelExportPlan, mimeType: string): Promise<Blob> {
  const { canvas, ctx } = board(PIXELS.video);
  paint(ctx, canvas.width, plan, 0);
  const stream = canvas.captureStream(30), recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 }), parts: Blob[] = [];
  return new Promise<Blob>((resolve, reject) => {
    let frame = 0;
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    const fail = () => { reject(new Error('video')); stop(); clean(); };
    // 裏に回ると描く間が空いて、5 秒の動きにならないので、GIF へ替える。
    const hidden = () => { if (document.hidden) fail(); };
    const timer = window.setTimeout(fail, NOAH_PANEL_REEL_MS + 5_000);
    const clean = () => {
      window.clearTimeout(timer); cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', hidden);
      for (const track of stream.getTracks()) track.stop();
    };
    recorder.ondataavailable = (event) => { if (event.data.size) parts.push(event.data); };
    recorder.onerror = fail;
    recorder.onstop = () => { clean(); resolve(new Blob(parts, { type: recorder.mimeType.split(';')[0] || mimeType.split(';')[0] })); };
    document.addEventListener('visibilitychange', hidden);
    if (document.hidden) { fail(); return; }
    recorder.onstart = () => {
      const start = performance.now();
      const draw = (now: number) => {
        const at = Math.max(0, now - start);
        if (at >= NOAH_PANEL_REEL_MS) { stop(); return; }
        try { paint(ctx, canvas.width, plan, at); } catch { fail(); return; }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    };
    try { recorder.start(); } catch { fail(); }
  });
}

async function makeGif(plan: NoahPanelExportPlan): Promise<Blob> {
  const { canvas, ctx } = board(PIXELS.gif), size = canvas.width, gif = noahPanelGif(size, size, noahPanelGifColors(plan));
  for (const [n, { atMs, ms }] of plan.frames.entries()) {
    paint(ctx, size, plan, atMs);
    gif.add(ctx.getImageData(0, 0, size, size).data, ms);
    // 画面が固まらないように、時々ゆずる。
    if (n % 4 === 3) await new Promise((resolve) => { setTimeout(resolve, 0); });
  }
  return new Blob([gif.end()], { type: 'image/gif' });
}

function makeImage(plan: NoahPanelExportPlan): Promise<Blob> {
  const { canvas, ctx } = board(PIXELS.image);
  paint(ctx, canvas.width, plan, NOAH_PANEL_REEL_MS);
  return new Promise((resolve, reject) => { canvas.toBlob((blob) => { if (blob) resolve(blob); else reject(new Error('image')); }, 'image/png'); });
}

function browserMakers(): NoahPanelMakers {
  const videoType = typeof MediaRecorder === 'undefined' ? undefined
    : ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) => MediaRecorder.isTypeSupported(type));
  const canvas = typeof HTMLCanvasElement !== 'undefined' && typeof Path2D !== 'undefined';
  return {
    formats: noahPanelExportFormats({ canvas, stream: canvas && typeof HTMLCanvasElement.prototype.captureStream === 'function', videoType }),
    make: async (format, plan) => format === 'video' ? makeVideo(plan, videoType ?? '') : format === 'gif' ? makeGif(plan) : makeImage(plan),
    save(blob, name) {
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    },
  };
}
