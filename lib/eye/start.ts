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

/** カードの表紙（場面の絵の canvas）を、name で描き直す。name が null の時は、元の名前で描き直す。 */
export function repaintEyeCover(target: EyeTarget, name: string | null) {
  const li = target.root;
  const scene = li.querySelector<HTMLElement>('[data-agent-art][data-artwork]');
  const canvas = scene?.querySelector('canvas');
  if (!scene || !canvas || !canvas.width || !canvas.height) return;
  // 動いている途中（data-scene-frame="playing"）は、サイトが毎回描くので、描き終わった時（complete）に描き直す。
  if (canvas.dataset.sceneFrame === 'playing') return;
  const ctx = canvas.getContext('2d', { alpha: false });
  const signature = scene.dataset.artwork ?? '';
  if (!ctx || !/^[0-9a-f]{8}$/.test(signature)) return;
  const art = { scene: scene.dataset.agentArt as NoahAgentArtScene, seed: parseInt(signature, 16), signature };
  const original = li.querySelector('article')?.getAttribute('aria-label') ?? '';
  const summaryEl = li.querySelector('[class*="_summary_"]');
  const summary = (summaryEl?.getAttribute('data-eye-o') ?? summaryEl?.textContent ?? '').trim();
  try { drawNoahCardVideoFrame(ctx, art, 1, name ?? original, summary); } catch { /* 描けない絵は、そのままにする。 */ }
}

export function startEye(options: EyeStartOptions): EyeController {
  const kit = startEyeKit({ ...options, repaint: repaintEyeCover });
  return { audience: options.audience, navigated: path => kit.navigated(path), stop: () => kit.stop() };
}
