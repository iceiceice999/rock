/**
 * Noah のクラウドの依頼を、端末がオフラインの間も扱うための、この端末の中だけの記録。
 *
 * 本人の言葉（Codex チャット 197、2026-11-26 05:41）: 「端末自体がオフラインになってもクラウド上でエージェントがオフラインでも動くみたいな形にしたい。
 * でも進捗状況は何かしらの接続ないと見れない。…進捗状況と成果の受け取りはオンラインじゃないと受け取れんって感じ」。
 * 条件の文書: docs/services/noah-screenless.md の「タブを閉じたとき・ネットが切れたとき」。
 *
 * - 送信待ち: 圏外で「依頼する」を押した依頼。この端末の localStorage にだけ置き、つながったら同じ依頼 ID（jobId）で送る。
 *   二重の実行は、サーバーの今の仕組みで防ぐ（lib/noah-cloud-api.ts: 同じ ID・同じ入力の再送は今の状態を返す。内容が違えば 409。
 *   受付から 240 秒を過ぎた再送は、実行せずに読み戻す）。ここでは、ID を変えずに送り直すだけで、別の ID を作らない。
 * - 最後に見た段: クラウドの依頼の段（1 受付・2 実行・3 受取）のうち、この端末が最後に見た所。つながり直した時と開き直した時に、
 *   止まっていた間に進んだ段の数を出すのに使う。進み具合と成果は、つながっている時に読んだ物だけを出す（作った数を出さない）。
 *
 * この file は React も '@/…' も読まない（画面の試験の台と node の試験から、そのまま読めるように）。
 */

import { EVE_OFFLINE_OUTBOX_KEY, readEveOutboxWaiting } from '../lib/eve-offline-outbox.ts';

/** 段の数（1 受付・2 実行・3 受取）。lib/noah-work-view.ts の noahWorkStages と同じ 3 つの名前。 */
export const NOAH_CLOUD_STAGE_COUNT = 3;
/** lib/owner-intent.ts の OWNER_SCOPE_HEADER と同じ値（試験が確かめる）。 */
export const NOAH_CLOUD_OFFLINE_SCOPE_HEADER = 'X-Rock-Owner-Scope';
/** localStorage の鍵。中身は、この端末の本人の送信待ちの依頼と、最後に見た段だけ。 */
export const NOAH_CLOUD_OFFLINE_KEY = 'noah-cloud-offline-v1';
/** 2 秒ごとに読む画面が、これより長く読めていなかった時は「見ていなかった間」とみなす。 */
export const NOAH_CLOUD_UNWATCHED_MS = 10_000;
const ENDPOINT = '/api/noah/cloud-agents';
const LIMITS = Object.freeze({
  queue: 20, seen: 200, seenMs: 30 * 86_400_000, continuingMs: 86_400_000,
  retryMs: 5_000, retryMaxMs: 60_000, otherOwnerMs: 60_000, requestMs: 25_000, prompt: 65_536,
});

export type NoahCloudQueuedState = 'waiting' | 'confirm' | 'rejected';
/** 送信待ちの依頼（サーバーの `start` に送る中身と、送り直しの記録）。 */
export type NoahCloudQueued = {
  jobId: string;
  ownerScope: string;
  projectId: string;
  purpose?: 'eve-engineering';
  /** 本人用の Agent（Eve で作って保存した物）への依頼。読む時も送る時も、サーバーへこの ID を付ける（無いと、その Agent の履歴に入らない）。 */
  personalAgentId?: string;
  connectionId: string;
  prompt: string;
  proposalLanguage?: string;
  confirm: boolean;
  /** 「依頼する」を押した時刻。 */
  queuedAt: number;
  attempts: number;
  /** 次に送ってよい時刻（応答が無かった時は、間を空けて送り直す）。 */
  nextAt: number;
  /** waiting: 送信待ち。confirm: 送る前に本人の確認が要る。rejected: サーバーが断った（本文を失わないよう残す）。 */
  state: NoahCloudQueuedState;
  /** 送った後に応答が無かった。サーバーに届いたかを、まだ確かめていない。 */
  uncertain: boolean;
  error?: string;
};
type Seen = { scope: string; jobId: string; stage: number; at: number };
type Store = { queue: NoahCloudQueued[]; seen: Seen[]; scope?: string };
/** 前に見た段から、今の段へ進んだ依頼。 */
export type NoahCloudSeenChange = { jobId: string; from: number; to: number };
export type NoahCloudFlushReport = { sent: string[]; confirm: string[]; rejected: string[]; offline: boolean };
export type NoahCloudAnswer = { status: number; ok: boolean; json: boolean; data: Record<string, unknown> };
type Locks = { request: (name: string, options: { ifAvailable: boolean }, run: (lock: unknown) => Promise<void>) => Promise<unknown> };
type Store_ = Pick<Storage, 'getItem' | 'setItem'>;
export type NoahCloudOfflineEnv = {
  storage: () => Store_ | null;
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
  now: () => number;
  online: () => boolean;
  locks: () => Locks | undefined;
  /** 別のタブが同じ鍵を書いた時に呼ぶ（window の storage の出来事）。 */
  listen: (changed: (key: string | null) => void) => () => void;
};

/** クラウドの依頼の状態から、段（1 受付・2 実行・3 受取）。送信待ち（まだ端末の中）と、知らない状態は 0。 */
export function noahCloudStage(state: string | null | undefined): number {
  if (state === 'queued') return 1;
  if (state === 'running') return 2;
  if (state === 'returned' || state === 'failed' || state === 'cancelled' || state === 'unknown') return 3;
  return 0;
}

const errorName = (error: unknown) => (error && typeof error === 'object' && 'name' in error ? String((error as { name: unknown }).name) : '');
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/**
 * サーバーへの 1 回の要求。応答が無い（圏外・切断・時間切れ）時は null を返す。呼んだ側が止めた時（AbortError）は投げる。
 * 応答があって本文が JSON でない時は、json: false（HTTP の応答はあった。圏外とは扱わない）。
 */
export async function noahCloudAnswer(fetcher: NoahCloudOfflineEnv['fetch'], url: string, init: RequestInit): Promise<NoahCloudAnswer | null> {
  let response: Response;
  try { response = await fetcher(url, init); }
  catch (error) { if (errorName(error) === 'AbortError') throw error; return null; }
  try {
    const data = await response.json() as unknown;
    return record(data) ? { status: response.status, ok: response.ok, json: true, data } : { status: response.status, ok: response.ok, json: false, data: {} };
  } catch (error) {
    if (errorName(error) === 'AbortError') throw error;
    return { status: response.status, ok: response.ok, json: false, data: {} };
  }
}

function queuedItem(value: unknown): NoahCloudQueued | null {
  if (!record(value)) return null;
  const v = value;
  const text = (key: string) => typeof v[key] === 'string' && (v[key] as string).length > 0 && (v[key] as string).length <= 512;
  const count = (key: string) => typeof v[key] === 'number' && Number.isSafeInteger(v[key]) && (v[key] as number) >= 0;
  if (!text('jobId') || !text('ownerScope') || !text('projectId') || !text('connectionId') || typeof v.prompt !== 'string' || !v.prompt || v.prompt.length > LIMITS.prompt
    || !count('queuedAt') || !count('attempts') || !count('nextAt') || !['waiting', 'confirm', 'rejected'].includes(String(v.state))
    || (v.purpose !== undefined && v.purpose !== 'eve-engineering') || (v.proposalLanguage !== undefined && !text('proposalLanguage'))
    || (v.personalAgentId !== undefined && (!text('personalAgentId') || v.purpose !== undefined))
    || (v.error !== undefined && typeof v.error !== 'string')) return null;
  return {
    jobId: v.jobId as string, ownerScope: v.ownerScope as string, projectId: v.projectId as string,
    ...(v.purpose ? { purpose: 'eve-engineering' as const } : {}),
    ...(v.personalAgentId ? { personalAgentId: v.personalAgentId as string } : {}),
    connectionId: v.connectionId as string, prompt: v.prompt,
    ...(v.proposalLanguage ? { proposalLanguage: v.proposalLanguage as string } : {}),
    confirm: v.confirm === true, queuedAt: v.queuedAt as number, attempts: v.attempts as number, nextAt: v.nextAt as number,
    state: v.state as NoahCloudQueuedState, uncertain: v.uncertain === true,
    ...(typeof v.error === 'string' ? { error: v.error.slice(0, 300) } : {}),
  };
}
function seenItem(value: unknown): Seen | null {
  if (!record(value)) return null;
  const { scope, jobId, stage, at } = value;
  return typeof scope === 'string' && scope && typeof jobId === 'string' && jobId && typeof stage === 'number' && [1, 2, 3].includes(stage)
    && typeof at === 'number' && Number.isSafeInteger(at) && at >= 0 ? { scope, jobId, stage, at } : null;
}
function parse(text: string | null): Store {
  if (!text) return { queue: [], seen: [] };
  try {
    const value = JSON.parse(text) as unknown;
    if (!record(value)) return { queue: [], seen: [] };
    const queue = Array.isArray(value.queue) ? value.queue.map(queuedItem).filter((item): item is NoahCloudQueued => item !== null) : [];
    const seen = Array.isArray(value.seen) ? value.seen.map(seenItem).filter((item): item is Seen => item !== null) : [];
    return { queue, seen, ...(typeof value.scope === 'string' && value.scope ? { scope: value.scope } : {}) };
  } catch { return { queue: [], seen: [] }; }
}

/** 試験では env を渡す。画面は noahCloudOffline()（ブラウザの localStorage・fetch・navigator）を使う。 */
export function createNoahCloudOffline(partial: Partial<NoahCloudOfflineEnv> = {}) {
  const env: NoahCloudOfflineEnv = { ...browserEnv(), ...partial };
  const listeners = new Set<() => void>();
  // localStorage が使えない時（プライベートの窓・容量の上限）は、このタブの間だけ覚える。書けなかった後は、このタブの記録を読む。
  let memory: string | null = null, onlyMemory = false;
  let running: Promise<NoahCloudFlushReport> | null = null, again = false;

  function load(): Store {
    const storage = env.storage();
    if (storage && !onlyMemory) { try { return parse(storage.getItem(NOAH_CLOUD_OFFLINE_KEY)); } catch { /* 読めない時は、このタブの記録を使う。 */ } }
    return parse(memory);
  }
  function save(store: Store) {
    const now = env.now();
    const queue = store.queue.slice(-LIMITS.queue);
    const seen = store.seen.filter(item => now - item.at < LIMITS.seenMs).sort((a, b) => b.at - a.at).slice(0, LIMITS.seen);
    const text = JSON.stringify({ queue, seen, ...(store.scope ? { scope: store.scope } : {}) });
    memory = text;
    const storage = env.storage();
    if (storage) { try { storage.setItem(NOAH_CLOUD_OFFLINE_KEY, text); onlyMemory = false; } catch { onlyMemory = true; } }
    for (const listener of listeners) listener();
  }
  function change(edit: (store: Store) => void) { const store = load(); edit(store); save(store); }
  function settle(jobId: string, scope: string, state: unknown) {
    change(store => {
      store.queue = store.queue.filter(item => item.jobId !== jobId);
      const stage = noahCloudStage(typeof state === 'string' ? state : undefined);
      const old = store.seen.find(item => item.scope === scope && item.jobId === jobId);
      if (stage && !old) store.seen.push({ scope, jobId, stage, at: env.now() });
      else if (old && stage > old.stage) { old.stage = stage; old.at = env.now(); }
    });
  }
  function retryLater(jobId: string, uncertain: boolean, wait?: number) {
    change(store => {
      const item = store.queue.find(entry => entry.jobId === jobId); if (!item) return;
      if (wait === undefined) item.attempts++;
      item.nextAt = env.now() + (wait ?? Math.min(LIMITS.retryMaxMs, LIMITS.retryMs * 2 ** Math.min(item.attempts, 6)));
      if (uncertain) item.uncertain = true;
    });
  }
  function mark(jobId: string, state: NoahCloudQueuedState, error?: string) {
    change(store => {
      const item = store.queue.find(entry => entry.jobId === jobId); if (!item) return;
      item.state = state; item.nextAt = 0;
      if (error) item.error = error.slice(0, 300); else delete item.error;
    });
  }
  const listed = (jobs: unknown, jobId: string) => (Array.isArray(jobs) ? jobs.find(job => record(job) && job.id === jobId) as Record<string, unknown> | undefined : undefined);
  const timeout = () => (typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(LIMITS.requestMs) : undefined);

  /** 1 件を送る。返す物: sent（受け付けられた・前に受け付けられていた）/ confirm / rejected / offline（応答が無い）/ later（あとで送り直す）。 */
  async function sendOne(item: NoahCloudQueued): Promise<'sent' | 'confirm' | 'rejected' | 'offline' | 'later'> {
    const target = `${ENDPOINT}?${new URLSearchParams({ projectId: item.projectId, ...(item.purpose ? { purpose: item.purpose } : {}), ...(item.personalAgentId ? { personalAgentId: item.personalAgentId } : {}) })}`;
    const status = await noahCloudAnswer(env.fetch, target, { cache: 'no-store', signal: timeout() });
    if (!status) { retryLater(item.jobId, false); return 'offline'; }
    // その Agent がもう無い（本人用の Agent を消した・掲載が無くなった）: 送り直しても通らないので止める。本文は端末に残す。
    if (status.status === 404 && status.json) { mark(item.jobId, 'rejected', typeof status.data.error === 'string' && status.data.error ? status.data.error : '送れませんでした。'); return 'rejected'; }
    // サインアウト中・一時的な失敗は、消さずに、あとで送り直す。
    if (!status.ok || !status.json) { retryLater(item.jobId, false); return 'later'; }
    // 別の本人（アカウントが変わった）の依頼は送らない。その本人が戻った時に送る。
    if (status.data.ownerScope !== item.ownerScope) { retryLater(item.jobId, false, LIMITS.otherOwnerMs); return 'later'; }
    // 前に送った時に、応答だけが届かなかった（受付済み）。送り直さない。
    const known = listed(status.data.jobs, item.jobId);
    if (known) { settle(item.jobId, item.ownerScope, known.state); return 'sent'; }
    const body = { action: 'start', projectId: item.projectId, ...(item.purpose ? { purpose: item.purpose } : {}), ...(item.personalAgentId ? { personalAgentId: item.personalAgentId } : {}), jobId: item.jobId, connectionId: item.connectionId,
      prompt: item.prompt, ...(item.proposalLanguage ? { proposalLanguage: item.proposalLanguage } : {}), confirm: item.confirm };
    const sent = await noahCloudAnswer(env.fetch, ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', [NOAH_CLOUD_OFFLINE_SCOPE_HEADER]: item.ownerScope }, body: JSON.stringify(body), signal: timeout() });
    // 送った後に応答が無い: 届いたかもしれない。同じ ID で確かめ直す（サーバーが二重の実行を防ぐ）。
    if (!sent) { retryLater(item.jobId, true); return 'offline'; }
    if (sent.ok && sent.json) { settle(item.jobId, item.ownerScope, record(sent.data.job) ? sent.data.job.state : 'queued'); return 'sent'; }
    if (sent.ok) { retryLater(item.jobId, true); return 'later'; }
    // 読んだ後にサインアウトされた: 断られたのではない。消さずに、本人が戻った時に送る。
    if (sent.status === 401) { retryLater(item.jobId, false); return 'later'; }
    if (sent.status === 409 && sent.data.confirmationRequired === true) { mark(item.jobId, 'confirm'); return 'confirm'; }
    if (sent.status >= 400 && sent.status < 500) {
      // サーバーが断った。Work に失敗として残した時は、履歴に出るので、ここからは消す。残さなかった時は、本文を失わないよう残す。
      const after = await noahCloudAnswer(env.fetch, target, { cache: 'no-store', signal: timeout() });
      const recorded = after?.ok && after.json && after.data.ownerScope === item.ownerScope ? listed(after.data.jobs, item.jobId) : undefined;
      if (recorded) { settle(item.jobId, item.ownerScope, recorded.state); return 'rejected'; }
      mark(item.jobId, 'rejected', typeof sent.data.error === 'string' && sent.data.error ? sent.data.error : '送れませんでした。');
      return 'rejected';
    }
    retryLater(item.jobId, true); return 'later';
  }

  async function sendDue(report: NoahCloudFlushReport) {
    if (!env.online()) { report.offline = true; return; }
    const due = load().queue.filter(item => item.state === 'waiting' && item.nextAt <= env.now()).sort((a, b) => a.queuedAt - b.queuedAt);
    for (const item of due) {
      // 別のタブが、間に送った・消した時は送らない。
      const fresh = load().queue.find(entry => entry.jobId === item.jobId);
      if (!fresh || fresh.state !== 'waiting' || fresh.nextAt > env.now()) continue;
      const outcome = await sendOne(fresh);
      if (outcome === 'offline') { report.offline = true; return; }
      if (outcome === 'sent' || outcome === 'confirm' || outcome === 'rejected') report[outcome].push(fresh.jobId);
    }
  }

  return {
    /** この端末の本人の、その Agent（と相談かどうか、本人用の Agent ならその ID）の送信待ち。古い順。 */
    queued(scope: string, projectId: string, purpose?: 'eve-engineering', personalAgentId?: string): NoahCloudQueued[] {
      return load().queue.filter(item => item.ownerScope === scope && item.projectId === projectId && item.purpose === purpose && item.personalAgentId === personalAgentId).sort((a, b) => a.queuedAt - b.queuedAt);
    },
    /** 送信待ちに入れる（同じ依頼 ID の物は置き換える）。 */
    put(item: NoahCloudQueued) {
      const valid = queuedItem(item); if (!valid) throw Error('送信待ちの依頼を確認できません。');
      change(store => { store.queue = [...store.queue.filter(entry => entry.jobId !== valid.jobId), valid]; store.scope = valid.ownerScope; });
    },
    /** 送らずに消す。 */
    remove(jobId: string) { change(store => { store.queue = store.queue.filter(item => item.jobId !== jobId); }); },
    /** 本人が「確認して送る」を押した。同じ依頼 ID のまま、確認済みとして送り直す。 */
    confirm(jobId: string) {
      change(store => { const item = store.queue.find(entry => entry.jobId === jobId); if (item) { item.confirm = true; item.state = 'waiting'; item.nextAt = 0; delete item.error; } });
    },
    /**
     * 読めたクラウドの依頼の段を記録し、前に見た段から進んだ依頼を返す（段が戻る事は無いので、下がった値は記録しない）。
     * 初めて見る依頼は記録だけする（何段進んだかは、前に見た所が無いので出さない）。
     */
    seen(scope: string, jobs: readonly { id: string; state?: string | null }[]): NoahCloudSeenChange[] {
      const store = load(), now = env.now(), changes: NoahCloudSeenChange[] = [];
      let changed = store.scope !== scope;
      store.scope = scope;
      for (const job of jobs) {
        const stage = noahCloudStage(job.state); if (!stage) continue;
        const old = store.seen.find(item => item.scope === scope && item.jobId === job.id);
        if (!old) { store.seen.push({ scope, jobId: job.id, stage, at: now }); changed = true; }
        else if (stage > old.stage) { changes.push({ jobId: job.id, from: old.stage, to: stage }); old.stage = stage; old.at = now; changed = true; }
      }
      if (changed) save(store);
      return changes;
    },
    /** オフラインの画面に出す数（最後に読めた本人の物だけ）。waiting: 送信待ち。continuing: 最後に見た時、クラウドが受け付けて終わっていなかった依頼。 */
    summary(): { waiting: number; continuing: number } {
      const store = load(), scope = store.scope, now = env.now();
      if (!scope) return { waiting: 0, continuing: 0 };
      return {
        waiting: store.queue.filter(item => item.ownerScope === scope && item.state !== 'rejected').length,
        continuing: store.seen.filter(item => item.scope === scope && item.stage < NOAH_CLOUD_STAGE_COUNT && now - item.at < LIMITS.continuingMs).length,
      };
    },
    /** 「通信が無い間にためた物 n 件」の数。この本人の、送信待ちの依頼と、端末の Agent が送る箱（lib/eve-offline-outbox.ts）で待つ物。 */
    stored(scope: string): number {
      return load().queue.filter(item => item.ownerScope === scope && item.state === 'waiting').length + readEveOutboxWaiting(env.storage, scope, env.now());
    },
    /**
     * 送ってよい送信待ちを、古い順に同じ依頼 ID で送る。オフラインの間は何もしない。応答が無ければ、そこで止める。
     * 同じタブでは 1 つずつ（呼ばれた時に送っている最中なら、終わった後にもう一度見る）。別のタブとは Web Locks で 1 つずつ。
     */
    flush(): Promise<NoahCloudFlushReport> {
      if (running) { again = true; return running; }
      if (!load().queue.some(item => item.state === 'waiting')) return Promise.resolve({ sent: [], confirm: [], rejected: [], offline: !env.online() });
      running = (async () => {
        const report: NoahCloudFlushReport = { sent: [], confirm: [], rejected: [], offline: false };
        try {
          for (let round = 0; round < 3; round++) {
            again = false;
            const locks = env.locks();
            if (locks) await locks.request('noah-cloud-offline-send-v1', { ifAvailable: true }, async lock => { if (lock) await sendDue(report); });
            else await sendDue(report);
            if (!again || report.offline) break;
          }
          return report;
        } finally { running = null; }
      })();
      return running;
    },
    /** 記録が変わった時（このタブ・別のタブ）に呼ぶ。 */
    subscribe(listener: () => void) {
      listeners.add(listener);
      const stop = env.listen(key => { if (key === null || key === NOAH_CLOUD_OFFLINE_KEY || key === EVE_OFFLINE_OUTBOX_KEY) listener(); });
      return () => { listeners.delete(listener); stop(); };
    },
  };
}
export type NoahCloudOffline = ReturnType<typeof createNoahCloudOffline>;

function browserEnv(): NoahCloudOfflineEnv {
  const scope = globalThis as typeof globalThis & { window?: Window; localStorage?: Storage };
  return {
    storage: () => { try { return scope.localStorage ?? null; } catch { return null; } },
    fetch: (input, init) => scope.fetch(input, init),
    now: () => Date.now(),
    online: () => scope.navigator?.onLine !== false,
    locks: () => (scope.navigator as (Navigator & { locks?: Locks }) | undefined)?.locks,
    listen: changed => {
      const target = scope.window;
      if (!target?.addEventListener) return () => {};
      const handle = (event: StorageEvent) => changed(event.key);
      target.addEventListener('storage', handle);
      return () => target.removeEventListener('storage', handle);
    },
  };
}

let shared: NoahCloudOffline | null = null;
/** 画面が使う、この端末の 1 つの記録。 */
export function noahCloudOffline(): NoahCloudOffline { return (shared ??= createNoahCloudOffline()); }
