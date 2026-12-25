/**
 * Eye の本体の入口。components/eye-gate.tsx が、Eye の時だけ import() で読み込む（普通の訪問者は、この file を読み込まない）。
 * 名前を変えたカードの表紙は、サイトの描く仕組みで描き直す（lib/eye/cover.ts）。
 */
import type { EyeAudience } from './flag.ts';
import { startEyeKit } from './kit.ts';
import { repaintEyeCover } from './cover.ts';
import { eyeCardIcon, eyeIconImage } from './icon-image.ts';

export { repaintEyeCover };
export type EyeController = { audience: EyeAudience; navigated(path: string): void; stop(): void };
export type EyeStartOptions = { audience: EyeAudience; door: boolean; path: string; navigate: (href: string) => void; exit: () => void; openNormal?: () => void; publish?: boolean; key?: string };

export function startEye(options: EyeStartOptions): EyeController {
  const kit = startEyeKit({ ...options, repaint: repaintEyeCover, cardIcon: eyeCardIcon, iconImage: eyeIconImage });
  return { audience: options.audience, navigated: path => kit.navigated(path), stop: () => kit.stop() };
}
