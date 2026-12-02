/** Noah navigation motion is presentation only; no effects on data or authorization. */
export type NoahMotionRect = { left: number; top: number; width: number; height: number };
export type NoahRouteMotion = 'push' | 'crossfade' | 'zoom' | 'tab';

const ROUTE_FIELDS = ['id', 'view', 'tab', 'board', 'job', 'package', 'model'] as const;

/** Query text, filters, polling, and infinite scrolling must not replay page transitions. */
export function noahMotionRouteKey(pathname: string, params: Pick<URLSearchParams, 'get'>): string {
  const relevant = new URLSearchParams();
  for (const field of ROUTE_FIELDS) {
    const value = params.get(field);
    if (value !== null) relevant.set(field, value);
  }
  return pathname + '?' + relevant.toString();
}

export function noahRouteMotion(fromPath: string, toPath: string, fromKey: string, toKey: string, historyTraversal: boolean): NoahRouteMotion {
  if (historyTraversal) return 'crossfade';
  if (fromPath === toPath) {
    const oldParams = new URLSearchParams(fromKey.split('?')[1]);
    const nextParams = new URLSearchParams(toKey.split('?')[1]);
    return ['view', 'tab'].some(field => oldParams.get(field) !== nextParams.get(field)) ? 'tab' : 'crossfade';
  }
  if (toPath === '/noah/profile' || toPath === '/noah/account') return 'zoom';
  return 'push';
}

/** Invert only a visible, finite source/target pair; use a gentle uniform scale to avoid stretching art. */
export function noahSharedTransform(source: NoahMotionRect, target: NoahMotionRect, viewport: { width: number; height: number }): string | null {
  const visible = (r: NoahMotionRect) => [r.left, r.top, r.width, r.height].every(Number.isFinite)
    && r.width >= 24 && r.height >= 24
    && r.left < viewport.width && r.top < viewport.height && r.left + r.width > 0 && r.top + r.height > 0;
  if (!visible(source) || !visible(target)) return null;
  const scale = Math.min(source.width / target.width, source.height / target.height);
  if (scale < 0.08 || scale > 1.5) return null;
  const x = source.left + source.width / 2 - target.left - target.width / 2;
  const y = source.top + source.height / 2 - target.top - target.height / 2;
  return `translate(${x}px, ${y}px) scale(${scale})`;
}

/** Completed registration means receipt, not successful Agent connection. */
export function noahRegistrationStep(accountState: string | undefined, pending: boolean, jobState: string | undefined): 1 | 2 | 3 {
  if (accountState === 'ready' || jobState === 'completed') return 3;
  return pending || accountState === 'pending' ? 2 : 1;
}
