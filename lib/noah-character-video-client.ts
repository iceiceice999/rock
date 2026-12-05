/**
 * 本人の Mac の Noah で、Agent の表紙にキャラクターの動画を作る（task 150。scripts/noah-character-video-middleware.mjs を呼ぶ）。
 * 画面が localhost の時だけ試す。動画モデルが入っていない・入口が無い時は null（呼ぶ側は今までの絵の動画を作る）。
 * 動画モデルが入っていて、作るのに失敗した時は、理由を投げる（画面に出す）。
 */
import { OWNER_SCOPE_HEADER } from './owner-intent.ts';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
type Job = { id: string; state: 'running' | 'done' | 'failed'; error: string | null };
type Options = {
  id?: string; name: string; summary?: string; variation?: number; signal?: AbortSignal;
  fetcher?: typeof fetch; hostname?: string; wait?: (ms: number, signal?: AbortSignal) => Promise<void>; timeoutMs?: number; now?: () => number;
};

const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, ms);
  const abort = () => { clearTimeout(timer); reject(signal?.reason); };
  signal?.addEventListener('abort', abort, { once: true });
});
async function body(response: Response): Promise<Record<string, unknown> | null> {
  try { const value: unknown = await response.json(); return value && typeof value === 'object' ? value as Record<string, unknown> : null; } catch { return null; }
}

export async function requestNoahCharacterVideo({ id = '', name, summary = '', variation = 0, signal, fetcher = fetch,
  hostname = globalThis.location?.hostname ?? '', wait = pause, timeoutMs = 20 * 60 * 1000, now = Date.now }: Options): Promise<Blob | null> {
  if (!LOOPBACK.has(hostname)) return null;
  let scope: string;
  try {
    const owner = await fetcher('/api/noah/catalog/owner', { cache: 'no-store', signal });
    const who = owner.ok ? await body(owner) : null;
    if (who?.localHostOwner !== true || typeof who.ownerScope !== 'string') return null;
    scope = who.ownerScope;
    const status = await fetcher('/__noah/character-video', { cache: 'no-store', signal });
    const ready = status.ok ? await body(status) : null;
    if (ready?.ready !== true || ready.ownerScope !== scope) return null;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
  const started = await fetcher('/__noah/character-video', { method: 'POST', cache: 'no-store', signal,
    headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify({ id, name, summary, variation }) });
  const first = await body(started);
  let job = first?.job as Job | undefined;
  if (!started.ok || !job?.id) throw new Error(typeof first?.error === 'string' ? first.error : 'キャラクターの動画を作り始められませんでした。');
  const deadline = now() + timeoutMs;
  while (job.state === 'running') {
    if (now() > deadline) throw new Error('キャラクターの動画が時間内にできませんでした。');
    await wait(2000, signal);
    const polled = await fetcher(`/__noah/character-video/${job.id}`, { cache: 'no-store', signal });
    const data = await body(polled);
    if (!polled.ok || !data?.job) throw new Error(typeof data?.error === 'string' ? data.error : '作る状況を確かめられません。');
    job = data.job as Job;
  }
  if (job.state !== 'done') throw new Error(job.error || 'キャラクターの動画を作れませんでした。');
  const video = await fetcher(`/__noah/character-video/${job.id}/video`, { cache: 'no-store', signal });
  if (!video.ok) throw new Error('できた動画を受け取れませんでした。');
  const blob = await video.blob();
  return blob.type === 'video/mp4' ? blob : new Blob([blob], { type: 'video/mp4' });
}
