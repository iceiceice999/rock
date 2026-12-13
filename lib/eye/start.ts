/**
 * Eye の本体の入口。components/eye-gate.tsx が、Eye の時だけ import() で読み込む（普通の訪問者は、この file を読み込まない）。
 * 名前を変えたカードの表紙は、サイトの描く仕組み（lib/noah-card-video-paint.ts の drawNoahCardVideoFrame。
 * components/noah-agent-scene.tsx が使う物と同じ）で描き直す。絵の種類と種（seed）は、表紙の印（data-agent-art・data-artwork）から読む。
 */
import { drawNoahCardVideoFrame } from '../noah-card-video-paint.ts';
import type { NoahAgentArtScene } from '../noah-agent-art.ts';
import type { EyeAudience } from './flag.ts';
import { startEyeKit } from './kit.ts';
import type { EyeTarget } from './ops.ts';

export type EyeController = { audience: EyeAudience; navigated(path: string): void; stop(): void };
export type EyeStartOptions = { audience: EyeAudience; door: boolean; path: string; navigate: (href: string) => void; exit: () => void };

/** 名前を変えたカードの表紙の canvas と、今の名前。サイトが大きさの変わった時に元の名前で描き直すので、その後にもう一度描く。 */
const watched = new WeakMap<HTMLCanvasElement, { observer: ResizeObserver | null; name: string; root: Element }>();

function paint(li: Element, name: string | null) {
  const scene = li.querySelector<HTMLElement>('[data-agent-art][data-artwork]');
  const canvas = scene?.querySelector('canvas');
  // 動いている途中（data-scene-frame="playing"）は、サイトが毎回描くので、描き終わった時（complete）に描き直す。
  if (!scene || !canvas || !canvas.width || !canvas.height || canvas.dataset.sceneFrame === 'playing') return;
  const ctx = canvas.getContext('2d', { alpha: false });
  const signature = scene.dataset.artwork ?? '';
  if (!ctx || !/^[0-9a-f]{8}$/.test(signature)) return;
  const art = { scene: scene.dataset.agentArt as NoahAgentArtScene, seed: parseInt(signature, 16), signature };
  const original = li.querySelector('article')?.getAttribute('aria-label') ?? '';
  const summaryEl = li.querySelector('[class*="_summary_"]');
  const summary = (summaryEl?.getAttribute('data-eye-o') ?? summaryEl?.textContent ?? '').trim();
  try { drawNoahCardVideoFrame(ctx, art, 1, name ?? original, summary); } catch { /* 描けない絵は、そのままにする。 */ }
}

/**
 * カードの表紙（場面の絵の canvas）を、name で描き直す。name が null の時は、元の名前で描き直し、見張りをやめる。
 * サイトの表紙（components/noah-agent-scene.tsx）は、canvas の大きさが変わるたびに、自分の ResizeObserver で元の名前で描く。
 * Eye の ResizeObserver はそれより後に作るので、同じ時に後から呼ばれ、変えた名前で描き直せる。
 */
export function repaintEyeCover(target: EyeTarget, name: string | null) {
  const li = target.root;
  const canvas = li.querySelector<HTMLCanvasElement>('[data-agent-art][data-artwork] canvas');
  if (canvas) {
    const known = watched.get(canvas);
    if (name === null) { known?.observer?.disconnect(); watched.delete(canvas); }
    else if (known) known.name = name;
    else {
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { const now = watched.get(canvas); if (now) requestAnimationFrame(() => paint(now.root, now.name)); });
      watched.set(canvas, { observer, name, root: li });
      observer?.observe(canvas);
    }
  }
  paint(li, name);
}

export function startEye(options: EyeStartOptions): EyeController {
  const kit = startEyeKit({ ...options, repaint: repaintEyeCover });
  return { audience: options.audience, navigated: path => kit.navigated(path), stop: () => kit.stop() };
}
