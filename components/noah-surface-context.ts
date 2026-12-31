'use client';
import { createContext, useContext } from 'react';
import type { NoahSurfaceMode } from '@/lib/noah-surface';
import type { NoahAllowancesState, NoahUsageMeter } from './use-noah-usage-meter';
export const NoahSurfaceContext = createContext<{
  mode: NoahSurfaceMode;
  base: string;
  hash: string;
  setSupportOwner?: (owner: string | undefined) => void;
  /** プロフィールの「今日の無料クラウド枠の残り」（残りの枠の「今日のクラウド」から作る）。 */
  usageMeter?: NoahUsageMeter | null;
  /** 右上の円と利用状況の画面が共有する、残りの枠（殻が 1 か所で読む。null は読まない画面）。 */
  allowances?: NoahAllowancesState | null;
  reloadAllowances?: () => void;
} | null>(null);
export const useNoahSurface = () => useContext(NoahSurfaceContext);
