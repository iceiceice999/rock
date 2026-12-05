'use client';

import { useCallback, useEffect, useState } from 'react';
import type { NoahAllowancesView } from '@/lib/noah-allowance';
import { readNoahAllowances } from './noah-allowance-view';
import { TIGER_REWARD_SYNCED } from './noah-tiger-reward';

/** プロフィールの「今日の無料クラウド枠の残り」の形（残りの枠の「今日のクラウド」から作る）。 */
export type NoahUsageMeter = { used: number; limit: number; resetsAt: number };

/** 残りの枠の読み込みの状態。ready の時だけ数がある。 */
export type NoahAllowancesState =
  | { status: 'loading' }
  | ({ status: 'ready' } & NoahAllowancesView)
  | { status: 'signin' }
  | { status: 'error' };

/** 画面が見えている間は 1 分ごとに、画面に戻った時はすぐに読み直す（docs/noah/spec-129-usage-ring.md）。 */
const REFRESH_MS = 60_000;

/**
 * `/api/noah/usage/allowances` を読む。一度読めた後の通信の失敗では、前の数を残す（円を急に消さない）。
 * 見えていない画面（裏のタブ・`document.visibilityState` の無い所）では読まない。
 */
export function useNoahAllowances(enabled: boolean): { state: NoahAllowancesState | null; reload: () => void } {
  const [state, setState] = useState<NoahAllowancesState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active: AbortController | undefined;
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      active?.abort();
      if (document.visibilityState !== 'visible') return;
      timer = window.setTimeout(refresh, REFRESH_MS);
      const request = new AbortController();
      active = request;
      fetch('/api/noah/usage/allowances', { signal: request.signal, cache: 'no-store' })
        .then(async (response): Promise<NoahAllowancesState> => {
          if (response.status === 401) return { status: 'signin' };
          if (!response.ok) return { status: 'error' };
          const view = readNoahAllowances(await response.json());
          return view ? { status: 'ready', ...view } : { status: 'error' };
        })
        .then(next => {
          if (!request.signal.aborted) setState(old => (next.status === 'error' && old.status === 'ready' ? old : next));
        })
        .catch(() => {
          if (!request.signal.aborted) setState(old => (old.status === 'ready' ? old : { status: 'error' }));
        });
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener(TIGER_REWARD_SYNCED, refresh);
    return () => {
      active?.abort();
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener(TIGER_REWARD_SYNCED, refresh);
      window.clearTimeout(timer);
    };
  }, [enabled, attempt]);
  const reload = useCallback(() => setAttempt(count => count + 1), []);
  return { state: enabled ? state : null, reload };
}
