/** Wait until the server-issued HttpOnly cookie is usable before mounting private Noah views. */
export async function startNoahBrowser(fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<void> {
  const start = async () => {
    const response = await fetcher('/api/noah/session', { method: 'POST', credentials: 'same-origin', cache: 'no-store', signal });
    const body = await response.json() as { connected?: boolean; created?: boolean };
    if (!response.ok || body.connected !== true) throw Error('NOAH_ACCESS_UNAVAILABLE');
    if (body.created) {
      const check = await fetcher('/api/noah/session', { credentials: 'same-origin', cache: 'no-store', signal });
      const observed = await check.json() as { connected?: boolean };
      if (!check.ok || observed.connected !== true) throw Error('NOAH_COOKIE_UNAVAILABLE');
    }
  };
  // Concurrent tabs must reuse the first cookie, not mint competing owners.
  if (globalThis.navigator?.locks) await navigator.locks.request('noah-browser-start-v1', { signal }, start);
  else await start();
}

// 保存先ができたか（docs/noah/spec-251-first-result.md の 2.2）。読むだけの頁は、保存先を待たずに描くので、
// 本人が要る操作（保存・表示しない など）は、押した後で noahBrowserStarted() を待ってから送る。
let started = false;
const waiting = new Set<() => void>();

/** 門（components/noah-browser-access.tsx）が呼ぶ。保存先ができた時と、門が待たない頁（/noah/account）と分かった時。 */
export function markNoahBrowserStarted(): void {
  started = true;
  for (const done of waiting) done();
  waiting.clear();
}

/** 保存先ができるのを待つ。もうできていれば、すぐ終わる。15 秒たってもできない時は NOAH_ACCESS_UNAVAILABLE。再試行で成功すれば、次の呼び出しは終わる。 */
export function noahBrowserStarted(timeoutMs = 15_000): Promise<void> {
  if (started) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const done = () => { clearTimeout(timer); waiting.delete(done); resolve(); };
    const timer = setTimeout(() => { waiting.delete(done); reject(Error('NOAH_ACCESS_UNAVAILABLE')); }, timeoutMs);
    waiting.add(done);
  });
}
