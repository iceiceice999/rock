import { OWNER_SCOPE_HEADER } from './owner-intent.ts';
import {
  loadBrowserPrograms, makeBrowserPoolApi, releaseBrowserPrograms, runBrowserLot,
} from './noah-compute-pool-browser.ts';
import { compareVersion, isSharingVersion, parseSharingRules } from './noah-sharing-rules.ts';
import { workLoop } from '../public/noah-shared-compute/pool-loop.mjs';
import rulesDocument from '../public/noah-shared-compute/sharing-rules.json' with { type: 'json' };

const rules = parseSharingRules(rulesDocument);

const endpoint = '/api/noah/shared-compute/pool';
const accountTimeoutMs = 20_000;
// A device left alone overnight must come back by itself. After a phase that can clear
// without the person (a network failure, a closed pool, a rest, a lost connection), the
// board is read again at this interval, so the app shell sees `idle` and can start again.
const recoveryIntervalMs = 60_000;
const recoveryLimitMs = 3_600_000;
// A status read can fail while the device keeps working. The session ends only after this
// many reads in a row have failed; the work loop reports its own failures separately.
const readFailureLimit = 3;
const recoverable: readonly Phase[] = ['error', 'closed', 'rest', 'signedOut'];
type Kind = 'browser' | 'android';
type Device = { id: string; token: string };
type Host = { id: string; active: boolean; kind: string; validTotal: number; quarantinedUntil: number | null };
type HostBoard = { ownerScope: string; hostConsentVersion: string; devices: Host[] };
type EmbedBoard = HostBoard & { accepting: boolean; points: { total: number }; earnedThisMonth: number };
type BoardReply = ({ open: true } & EmbedBoard) | { open: false };
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;
type Runtime = {
  loadPrograms?: typeof loadBrowserPrograms;
  releasePrograms?: typeof releaseBrowserPrograms;
  compute?: typeof runBrowserLot;
};
type StartOptions = { workers?: number; kind?: string };
type Phase = 'signedOut' | 'closed' | 'updateRequired' | 'idle' | 'starting' | 'sharing' | 'stopping' | 'rest' | 'error';

export type EmbedState = {
  v: 1;
  phase: Phase;
  workers: number;
  passedTotal: number;
  passedToday: number;
  earnedThisMonth: number;
  balance: number;
  restUntil: number;
  message: string;
  activeLots: number | null;
};
export type NoahPoolEmbed = {
  version: 1;
  start: (options?: StartOptions) => Promise<void>;
  stop: () => Promise<void>;
  state: () => EmbedState;
};

const messages: Record<Phase, string> = {
  signedOut: 'Noah用eSIMの接続を確認してください。', closed: '計算共有の受付を停止しています。',
  updateRequired: 'アプリを更新してください。', idle: '計算共有の待機中',
  starting: '登録とプログラムを確認中', sharing: '計算共有中', stopping: '計算共有を停止中',
  rest: 'この端末の参加を一時停止しています。', error: '計算共有を続けられませんでした。',
};

function readSaved<T>(key: string, storage?: StorageAccess): T | null {
  try { return JSON.parse((storage ?? localStorage).getItem(key) ?? 'null') as T | null; }
  catch { return null; }
}

function writeSaved(key: string, value: object, storage?: StorageAccess) {
  try { (storage ?? localStorage).setItem(key, JSON.stringify(value)); }
  catch { /* Some WebViews do not persist storage. */ }
}

function deviceKey(kind: Kind) {
  return kind === 'browser' ? 'noah.pool.browser-device.v1' : 'noah.pool.embed-device.android';
}

export function readPoolBrowserDevice(owner: string, kind: Kind = 'browser', storage?: StorageAccess): Device | null {
  const value = readSaved<Device & { owner: string }>(deviceKey(kind), storage)
    ?? (kind === 'browser' ? readSaved<Device & { owner: string }>('noah.pool.embed-device.browser', storage) : null);
  return value && value.owner === owner && typeof value.id === 'string' && typeof value.token === 'string' && value.token ? value : null;
}

export function clearPoolBrowserDevice() {
  try {
    localStorage.removeItem(deviceKey('browser'));
    localStorage.removeItem('noah.pool.embed-device.browser');
  }
  catch { /* Storage may be unavailable. */ }
}

function savedDevice(board: HostBoard, kind: Kind, storage?: StorageAccess): Device | null {
  const value = readPoolBrowserDevice(board.ownerScope, kind, storage);
  if (!value) return null;
  return board.devices.some(host => host.id === value.id && host.kind === kind && host.active) ? value : null;
}

export async function callBrowserPool<T>(owner: string | null, body: object | null, signal?: AbortSignal, query = ''): Promise<T> {
  const timeout = AbortSignal.timeout(accountTimeoutMs);
  const response = await fetch(endpoint + query, {
    method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    ...(body ? { headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner ?? '' }, body: JSON.stringify(body) } : {}),
  });
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok || !data) {
    const detail = typeof data?.error === 'string' ? data.error : '操作を完了できませんでした。もう一度お試しください。';
    throw Object.assign(new Error(detail), { status: response.status });
  }
  return data as T;
}

export async function runPoolBrowser({
  board, kind, workers, signal, eligible, onDevice, onSharing, log, onReply, storage, runtime = {},
}: {
  board: HostBoard; kind: Kind; workers: number; signal: AbortSignal; eligible: () => Promise<boolean>;
  onDevice?: (id: string) => void; onSharing?: () => void; log?: (line: string) => void;
  onReply?: (action: string, reply: Record<string, unknown>) => void;
  storage?: StorageAccess; runtime?: Runtime;
}) {
  let device = savedDevice(board, kind, storage);
  if (!device) {
    const id = crypto.randomUUID();
    const { deviceToken } = await callBrowserPool<{ deviceToken: string }>(board.ownerScope, {
      action: 'enroll', deviceId: id, kind, consentVersion: board.hostConsentVersion, acceptThirdParty: true,
    }, signal);
    device = { id, token: deviceToken };
    writeSaved(deviceKey(kind), { owner: board.ownerScope, ...device }, storage);
  }
  signal.throwIfAborted();
  onDevice?.(device.id);
  const programs = await (runtime.loadPrograms ?? loadBrowserPrograms)(signal);
  try {
    signal.throwIfAborted();
    if (Object.keys(programs).length) onSharing?.();
    const api = makeBrowserPoolApi(endpoint, device.id, device.token);
    return await workLoop({
      api: async (action, data, leaseSignal) => {
        if (action !== 'claim') {
          const reply = await api(action, data, leaseSignal);
          onReply?.(action, reply);
          return reply;
        }
        leaseSignal.throwIfAborted();
        // A claim already sent can commit before its response arrives. Keep its
        // response alive long enough to release any leases acquired during stop.
        const reply = await api(action, data, new AbortController().signal);
        if (leaseSignal.aborted) {
          const leases = reply.leases as { runId: string; leaseId: string }[] | undefined;
          await Promise.allSettled((leases ?? []).map(({ runId, leaseId }) =>
            api('release', { runId, leaseId }, AbortSignal.timeout(3_000)),
          ));
          leaseSignal.throwIfAborted();
        }
        onReply?.(action, reply);
        return reply;
      },
      programs, signal, parallel: workers, compute: runtime.compute ?? runBrowserLot, isEligible: eligible, log,
    });
  } finally {
    (runtime.releasePrograms ?? releaseBrowserPrograms)(programs);
  }
}

export function createPoolEmbed(
  publish: (state: EmbedState) => void,
  search = location.search,
  { online = () => navigator.onLine, storage, runtime, recoveryMs = recoveryIntervalMs }: {
    online?: () => boolean; storage?: StorageAccess; runtime?: Runtime; recoveryMs?: number;
  } = {},
) {
  const lifetime = new AbortController();
  const params = new URLSearchParams(search);
  const app = params.get('app');
  const version = params.get('v');
  const versionAllowed = app === null || Object.hasOwn(rules.apps, app) && isSharingVersion(version)
    && compareVersion(version, rules.apps[app as keyof typeof rules.apps].min) >= 0;
  let kind: Kind = app === 'android' ? 'android' : 'browser';
  let board: EmbedBoard | null = null;
  let activeId: string | undefined;
  let baseline: { id: string; day: string; total: number } | null = null;
  let session: { controller: AbortController; done: Promise<void> } | null = null;
  let state: EmbedState = {
    v: 1, phase: 'starting', workers: 0, passedTotal: 0, passedToday: 0,
    earnedThisMonth: 0, balance: 0, restUntil: 0, message: messages.starting, activeLots: 0,
  };

  function update(phase: Phase, values: Partial<EmbedState> = {}, force = false) {
    const next = { ...state, ...values, phase, message: messages[phase] };
    const changed = (Object.keys(next) as (keyof EmbedState)[]).some(key => next[key] !== state[key]);
    state = next;
    if (!lifetime.signal.aborted && (changed || force)) publish({ ...state });
    scheduleRecovery();
  }

  let readFailures = 0;
  let recovery: ReturnType<typeof setTimeout> | null = null;
  function scheduleRecovery() {
    if (recovery || lifetime.signal.aborted || !versionAllowed || !recoverable.includes(state.phase)) return;
    const rest = state.phase === 'rest' ? state.restUntil - Date.now() + 1_000 : 0;
    const timer = setTimeout(() => {
      recovery = null;
      void refresh().then(scheduleRecovery);
    }, Math.min(Math.max(rest, recoveryMs), recoveryLimitMs));
    // Node keeps a process alive for a pending timer; a page does not have `unref`.
    (timer as { unref?: () => void }).unref?.();
    recovery = timer;
  }

  let pendingRead: Promise<void> | null = null;
  async function readBoard() {
    try {
      if (!versionAllowed) return update('updateRequired');
      lifetime.signal.throwIfAborted();
      const reply = await callBrowserPool<BoardReply>(null, null, lifetime.signal);
      lifetime.signal.throwIfAborted();
      readFailures = 0;
      if (!reply.open || !reply.accepting) {
        board = null;
        activeId = undefined;
        session?.controller.abort();
        return update('closed', { passedTotal: 0, passedToday: 0, earnedThisMonth: 0, balance: 0, restUntil: 0, activeLots: 0 });
      }
      if (board && board.ownerScope !== reply.ownerScope) {
        activeId = undefined;
        session?.controller.abort();
      }
      board = reply;
      const id = activeId ?? savedDevice(reply, kind, storage)?.id;
      const device = reply.devices.find(host => host.id === id);
      const passedTotal = device?.validTotal ?? 0;
      const restUntil = Math.max(0, device?.quarantinedUntil ?? 0);
      if (id) {
        const day = new Date().toDateString();
        const key = 'noah.pool.passed-today.v1.' + id;
        const legacy = readSaved<{ today: string; start: number }>('noah.pool.daily.' + id, storage);
        const saved = readSaved<typeof baseline>(key, storage);
        const known = baseline?.id === id ? baseline : saved ?? (legacy?.today === new Date().toLocaleDateString('en-CA')
          ? { id, day, total: legacy.start } : null);
        baseline = known?.id === id && known.day === day && Number.isSafeInteger(known.total) && known.total >= 0 && known.total <= passedTotal
          ? known : { id, day, total: passedTotal };
        if (baseline !== saved) writeSaved(key, baseline, storage);
      } else {
        baseline = null;
      }
      const phase = restUntil > Date.now() ? 'rest' : session && !session.controller.signal.aborted
        ? state.phase : 'idle';
      if (phase === 'rest') session?.controller.abort();
      update(state.phase === 'stopping' && phase === 'idle' ? 'stopping' : phase, {
        balance: reply.points.total, earnedThisMonth: reply.earnedThisMonth, restUntil,
        passedTotal, passedToday: baseline ? passedTotal - baseline.total : 0,
      });
    } catch (failure) {
      if (lifetime.signal.aborted) return;
      const status = (failure as { status?: number }).status;
      if (status === 401) {
        board = null;
        activeId = undefined;
        session?.controller.abort();
        update('signedOut', { passedTotal: 0, passedToday: 0, earnedThisMonth: 0, balance: 0, restUntil: 0, activeLots: 0 });
      } else if (session && !session.controller.signal.aborted && board && ++readFailures < readFailureLimit) {
        // Keep the working session and the last board: one failed read is not a reason to stop.
      } else {
        board = null;
        session?.controller.abort();
        update('error');
      }
    }
  }

  function refresh() {
    pendingRead ??= readBoard().finally(() => { pendingRead = null; });
    return pendingRead;
  }

  async function start(options: StartOptions = {}) {
    if (session || lifetime.signal.aborted) return;
    if (!versionAllowed) return update('updateRequired');
    kind = options?.kind === 'android' ? 'android' : 'browser';
    const workers = Number.isFinite(options?.workers)
      ? Math.max(1, Math.min(4, Math.trunc(options.workers ?? 1))) : 1;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, lifetime.signal]);
    let resolveReady!: () => void;
    const ready = new Promise<void>(resolve => { resolveReady = resolve; });
    const running = { controller, done: Promise.resolve() };
    session = running;
    activeId = undefined;
    running.done = (async () => {
      try {
        await refresh();
        if (!board || signal.aborted || !online()) return;
        const participating = board;
        update('starting', { workers, activeLots: null });
        const heartbeat = setInterval(tick, 5_000);
        try {
          await runPoolBrowser({
            board: participating, kind, workers, signal, storage, runtime,
            eligible: async () => {
              if (!online()) return false;
              await refresh();
              return board?.ownerScope === participating.ownerScope && !signal.aborted;
            },
            onDevice: id => {
              activeId = id;
              if (!baseline || baseline.id !== id) {
                const day = new Date().toDateString();
                baseline = { id, day, total: 0 };
                writeSaved('noah.pool.passed-today.v1.' + id, baseline, storage);
              }
            },
            onSharing: () => { update('sharing'); resolveReady(); },
            onReply: (action, reply) => {
              if (signal.aborted) return;
              if (action === 'claim') {
                if (reply.closing) update('closed', { activeLots: 0 });
                else if (typeof reply.quarantinedUntil === 'number') update('rest', { restUntil: reply.quarantinedUntil, activeLots: 0 });
                else update('sharing', { activeLots: Array.isArray(reply.leases) ? reply.leases.length : 0 });
              }
              if (action === 'complete' || action === 'release') {
                update(state.phase, { activeLots: Math.max(0, (state.activeLots ?? 0) - 1) });
                if (action === 'complete') void refresh();
              }
            },
          });
        } finally { clearInterval(heartbeat); }
      } catch {
        if (!signal.aborted) update('error');
      } finally {
        session = null;
        if (['sharing', 'starting', 'stopping'].includes(state.phase)) {
          update('idle', { workers: 0, activeLots: 0 });
        } else {
          update(state.phase, { workers: 0, activeLots: 0 });
        }
        resolveReady();
      }
    })();
    await ready;
  }

  async function stop() {
    const running = session;
    if (!running) return;
    update('stopping');
    running.controller.abort();
    await running.done;
    await refresh();
  }

  function tick() {
    if (state.phase !== 'sharing') return;
    update('sharing', {}, true);
    void refresh();
  }

  return {
    version: 1 as const, start, stop, state: () => ({ ...state }),
    refresh,
    dispose: () => {
      lifetime.abort();
      if (recovery) clearTimeout(recovery);
      recovery = null;
    },
  };
}
