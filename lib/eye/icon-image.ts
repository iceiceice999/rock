/**
 * アイコンの番号（lib/eye/icons.ts）を、絵にする。通信しない。画像は受け取らない。
 * 表紙の場面は、サイトの描く仕組み（lib/noah-card-video-paint.ts）で描く。小さな Agent の顔は、点の絵（lib/noah-wish-cast.ts）を SVG にする。
 * 返すのは CSS の画像の文字 `url("data:…")`。頁の要素は作り直さず、表紙の上に背景として重ねる（lib/eye/ops.ts の EyeApplier）。
 * アイコンの変更がある時だけ import() で読み込む。
 */
import { drawNoahCardVideoFrame } from '../noah-card-video-paint.ts';
import { resolveNoahAgentArt, type NoahAgentArtScene } from '../noah-agent-art.ts';
import { noahPinColors } from '../noah-pin-diagram.ts';
import { noahCastCharacter } from '../noah-wish-cast.ts';
import type { NoahInstantId } from '../noah-wish-instant.ts';
import { eyeIconValid } from './icons.ts';
import type { EyeTarget } from './ops.ts';

export type EyeIconSubject = { id: string; name: string; summary?: string; width?: number; height?: number };
/** 覚えておく絵の数（候補）。 */
const CACHE_LIMIT = 300;
const cache = new Map<string, string>();

/** 顔 1 つの SVG（点は、決まった絵から数字だけで組み立てる。打った文字は入らない）。 */
export function eyeFaceSvg(id: NoahInstantId): string {
  const face = noahCastCharacter(id), colors = noahPinColors(face.tone);
  const dots = face.sprite.flatMap((row, y) => Array.from(row).flatMap((dot, x) => (dot === '#' ? [`M${x} ${y}h1v1h-1z`] : []))).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -2 20 15" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges"><path d="M-40-40h100v100h-100z" fill="${colors.bg1}"/><path d="${dots}" fill="${colors.blueM}"/></svg>`;
}

/** value が null の時は、その Agent の元の場面の絵。描けない時は null（元の絵のまま）。 */
export function eyeIconImage(value: string | null, subject: EyeIconSubject, doc?: Document): string | null {
  if (value !== null && !eyeIconValid(value)) return null;
  if (value?.startsWith('face:')) return `url("data:image/svg+xml,${encodeURIComponent(eyeFaceSvg(value.slice(5) as NoahInstantId))}")`;
  const width = Math.min(640, Math.max(1, Math.round(subject.width || 320))), height = Math.min(640, Math.max(1, Math.round(subject.height || 215)));
  const key = JSON.stringify([value, subject.id, subject.name, subject.summary, width, height]);
  const known = cache.get(key);
  if (known) return known;
  try {
    const canvas = (doc ?? document).createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return null;
    const own = resolveNoahAgentArt(subject.id, subject.name, subject.summary);
    drawNoahCardVideoFrame(ctx, value === null ? own : { ...own, scene: value.slice(6) as NoahAgentArtScene }, 1, subject.name, subject.summary);
    const image = `url("${canvas.toDataURL('image/png')}")`;
    if (cache.size >= CACHE_LIMIT) cache.clear();
    cache.set(key, image);
    return image;
  } catch { return null; }
}

/** カードのアイコンの絵（EyeApplier の icon）。名前と説明は、今カードに出ている文字。大きさは表紙に合わせる。 */
export function eyeCardIcon(value: string, target: EyeTarget, cover: Element): string | null {
  const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const li = target.root, box = cover.getBoundingClientRect(), scale = Math.min(2, window.devicePixelRatio || 1);
  return eyeIconImage(value, { id: li.getAttribute('data-agent-pin-id') ?? '', name: text(target.title?.[0]) || li.querySelector('article')?.getAttribute('aria-label') || '', summary: text(target.desc?.[0]), width: box.width * scale, height: box.height * scale });
}
