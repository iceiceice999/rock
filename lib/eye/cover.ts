/**
 * Eye が名前を変えたカードの表紙を描き直す（lib/eye/start.ts と、公開した変更を当てる lib/eye/published.ts が使う）。
 * 名前を変えたカードの表紙は、サイトの描く仕組み（lib/noah-card-video-paint.ts の drawNoahCardVideoFrame。
 * components/noah-agent-scene.tsx が使う物と同じ）で描き直す。絵の種類と種（seed）は、表紙の印（data-agent-art・data-artwork）から読む。
 */
import { drawNoahCardVideoFrame } from '../noah-card-video-paint.ts';
import type { NoahAgentArtScene } from '../noah-agent-art.ts';
import type { EyeTarget } from './ops.ts';
import { eyeIconScene } from './icons.ts';


/** 名前を変えたカードの表紙の canvas と、今の名前。サイトが大きさの変わった時に元の名前で描き直すので、その後にもう一度描く。 */
const watched = new WeakMap<HTMLCanvasElement, { observer: ResizeObserver | null; name: string | null; icon?: string; root: Element }>();

function paint(li: Element, name: string | null, icon?: string) {
  const scene = li.querySelector<HTMLElement>('[data-agent-art][data-artwork]');
  const canvas = scene?.querySelector('canvas');
  // 動いている途中（data-scene-frame="playing"）は、サイトが毎回描くので、描き終わった時（complete）に描き直す。
  if (!scene || !canvas || !canvas.width || !canvas.height || canvas.dataset.sceneFrame === 'playing') return;
  const ctx = canvas.getContext('2d', { alpha: false });
  const signature = scene.dataset.artwork ?? '';
  if (!ctx || !/^[0-9a-f]{8}$/.test(signature)) return;
  const art = { scene: eyeIconScene(icon) ?? scene.dataset.agentArt as NoahAgentArtScene, seed: parseInt(signature, 16), signature };
  const original = li.querySelector('article')?.getAttribute('aria-label') ?? '';
  const summaryEl = li.querySelector('[class*="_summary_"]');
  const summary = (summaryEl?.getAttribute('data-eye-o') ?? summaryEl?.textContent ?? '').trim();
  try { drawNoahCardVideoFrame(ctx, art, 1, name ?? original, summary); } catch { /* 描けない絵は、そのままにする。 */ }
}

/**
 * カードの表紙（場面の絵の canvas）を、name と icon（今ある表紙の番号）で描き直す。name が null の時は元の名前。どちらも無い時は、元に戻して見張りをやめる。
 * サイトの表紙（components/noah-agent-scene.tsx）は、canvas の大きさが変わるたびに、自分の ResizeObserver で元の名前で描く。
 * Eye の ResizeObserver はそれより後に作るので、同じ時に後から呼ばれ、変えた名前で描き直せる。
 */
export function repaintEyeCover(target: EyeTarget, name: string | null, icon?: string) {
  const li = target.root;
  const canvas = li.querySelector<HTMLCanvasElement>('[data-agent-art][data-artwork] canvas');
  if (canvas) {
    const known = watched.get(canvas);
    if (name === null && icon === undefined) { known?.observer?.disconnect(); watched.delete(canvas); }
    else if (known) { known.name = name; known.icon = icon; }
    else {
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { const now = watched.get(canvas); if (now) requestAnimationFrame(() => paint(now.root, now.name, now.icon)); });
      watched.set(canvas, { observer, name, icon, root: li });
      observer?.observe(canvas);
    }
  }
  paint(li, name, icon);
}

