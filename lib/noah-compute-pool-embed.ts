import { OWNER_SCOPE_HEADER } from './owner-intent.ts';
import {
  loadBrowserPrograms, makeBrowserPoolApi, releaseBrowserPrograms, runBrowserLot,
} from './noah-compute-pool-browser.ts';
import { compareVersion, isSharingVersion, parseSharingRules } from './noah-sharing-rules.ts';
import { workLoop } from '../public/noah-shared-compute/pool-loop.mjs';

const endpoint = '/api/noah/shared-compute/pool';
const rulesUrl = '/noah-shared-compute/sharing-rules.json';
const accountTimeoutMs = 20_000;
const appKinds = ['ios', 'android', 'mac', 'windows'] as const;
type Kind = 'browser' | 'android';
type Device = { id: string; token: string };
type Host = { id: string; active: boolean; kind: string; validTotal: number; quarantinedUntil: number | null };
type HostBoard = { ownerScope: string; hostConsentVersion: string; devices: Host[] };
type EmbedBoard = HostBoard & { accepting: boolean; points: { total: number }; earnedThisMonth: number };
type BoardReply = ({ open: true } & EmbedBoard) | { open: false };
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;
type Translate = (message: string, values?: Record<string, string | number>) => string;
type Runtime = {
  loadPrograms?: typeof loadBrowserPrograms;
  releasePrograms?: typeof releaseBrowserPrograms;
  compute?: typeof runBrowserLot;
};
type StartOptions = { workers: number; kind: string };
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
};
export type NoahPoolEmbed = {
  version: 1;
  start: (options: StartOptions) => Promise<void>;
  stop: () => Promise<void>;
  state: () => EmbedState;
};

const messages: Record<Phase, string> = {
  signedOut: 'Noah にサインインしてください',
  closed: 'みんなの計算は準備中です',
  updateRequired: '新しい版を入れてください',
  idle: '計算共有は待機中です',
  starting: '計算共有を始めています…',
  sharing: '計算共有中です',
  stopping: '計算共有を止めています…',
  rest: '検収のため、{time}まで休みます',
  error: '計算共有を続けられませんでした。接続を確認してください。',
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
  return kind === 'browser' ? 'noah.pool.browser-device.v1' : 'noah.pool.android-device.v1';
}

export function readPoolBrowserDevice(owner: string, kind: Kind = 'browser', storage?: StorageAccess): Device | null {
  const value = readSaved<Device & { owner: string }>(deviceKey(kind), storage);
  return value && value.owner === owner && typeof value.id === 'string' && typeof value.token === 'string' ? value : null;
}

export function clearPoolBrowserDevice() {
  try { localStorage.removeItem(deviceKey('browser')); }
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

export function createNoahPoolEmbed({
  app, version, t, publish, online = () => navigator.onLine, storage, runtime,
}: {
  app?: string; version?: string; t: Translate; publish: (state: EmbedState) => void;
  online?: () => boolean; storage?: StorageAccess; runtime?: Runtime;
}) {
  const lifetime = new AbortController();
  const appKind = appKinds.find(kind => kind === app);
  let kind: Kind = appKind === 'android' ? 'android' : 'browser';
  let board: EmbedBoard | null = null;
  let activeId: string | undefined;
  let baseline: { id: string; day: string; total: number } | null = null;
  let session: { controller: AbortController; done: Promise<void> } | null = null;
  let state: EmbedState = {
    v: 1, phase: 'starting', workers: 0, passedTotal: 0, passedToday: 0,
    earnedThisMonth: 0, balance: 0, restUntil: 0, message: t('参加の状態を確認しています…'),
  };

  function update(phase: Phase, values: Partial<EmbedState> = {}, force = false) {
    const next = { ...state, ...values, phase };
    next.message = phase === 'rest'
      ? t(messages.rest, { time: new Date(next.restUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) })
      : t(messages[phase]);
    const changed = (Object.keys(next) as (keyof EmbedState)[]).some(key => next[key] !== state[key]);
    state = next;
    if (!lifetime.signal.aborted && (changed || force)) publish({ ...state });
  }

  async function checkVersion() {
    if (app === undefined) return true;
    if (!appKind || !isSharingVersion(version)) return false;
    const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(accountTimeoutMs)]);
    const response = await fetch(rulesUrl, { cache: 'no-store', signal }).catch(() => null);
    const value: unknown = response?.ok ? await response.json().catch(() => null) : null;
    return compareVersion(version, parseSharingRules(value).apps[appKind].min) >= 0;
  }
  let versionAllowed = checkVersion();

  let pendingRead: Promise<void> | null = null;
  async function readBoard() {
    try {
      if (!(await versionAllowed)) return update('updateRequired');
      lifetime.signal.throwIfAborted();
      const reply = await callBrowserPool<BoardReply>(null, null, lifetime.signal);
      if (!reply.open || !reply.accepting) {
        board = null;
        session?.controller.abort();
        return update('closed', { passedTotal: 0, passedToday: 0, earnedThisMonth: 0, balance: 0, restUntil: 0 });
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
        const known = baseline?.id === id ? baseline : readSaved<typeof baseline>(key, storage);
        baseline = known?.id === id && known.day === day && Number.isSafeInteger(known.total) && known.total >= 0 && known.total <= passedTotal
          ? known : { id, day, total: passedTotal };
        if (baseline !== known) writeSaved(key, baseline, storage);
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
        update('signedOut', { passedTotal: 0, passedToday: 0, earnedThisMonth: 0, balance: 0, restUntil: 0 });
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

  async function start(options: StartOptions) {
    if (session || lifetime.signal.aborted) return;
    kind = options?.kind === 'android' ? 'android' : 'browser';
    const workers = Number.isFinite(options?.workers)
      ? Math.max(1, Math.min(4, Math.trunc(options.workers))) : 1;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, lifetime.signal]);
    let resolveReady!: () => void;
    const ready = new Promise<void>(resolve => { resolveReady = resolve; });
    const running = { controller, done: Promise.resolve() };
    session = running;
    activeId = undefined;
    running.done = (async () => {
      try {
        versionAllowed = checkVersion();
        if (!(await versionAllowed)) {
          board = null;
          update('updateRequired');
          return;
        }
        await refresh();
        if (!board || signal.aborted || !online()) return;
        const participating = board;
        update('starting', { workers });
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
            if (action === 'complete' || reply.quarantinedUntil || reply.closing) void refresh();
          },
        });
      } catch {
        if (!signal.aborted) update('error');
      } finally {
        session = null;
        if (['sharing', 'starting', 'stopping'].includes(state.phase)) {
          update('idle', { workers: 0 });
        } else {
          update(state.phase, { workers: 0 });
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
    bridge: { version: 1, start, stop, state: () => ({ ...state }) } satisfies NoahPoolEmbed,
    refresh, tick,
    dispose: () => lifetime.abort(),
  };
}
