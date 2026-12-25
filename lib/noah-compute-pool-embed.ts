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
// A registered device reads its own state with its own token: every minute, and after a result
// when the last read is at least 15 seconds old. The person's points are read only every ten
// minutes, because a failed or signed-out account read must not stop a registered device
// (docs/noah/compute-pool-next-20261206.md, 2.1-2.3). All three numbers are 候補.
const statusIntervalMs = 60_000;
const statusAfterResultMs = 15_000;
const accountIntervalMs = 600_000;
const recoverable: readonly Phase[] = ['error', 'closed', 'rest', 'signedOut'];
type Kind = 'browser' | 'android';
type Device = { id: string; token: string };
type Host = { id: string; active: boolean; kind: string; validTotal: number; quarantinedUntil: number | null };
type HostBoard = { ownerScope: string; hostConsentVersion: string; devices: Host[] };
type EmbedBoard = HostBoard & { accepting: boolean; points: { total: number }; earnedThisMonth: number };
type BoardReply = ({ open: true } & EmbedBoard) | { open: false };
type DeviceStatus = { now: number; accepting: boolean; validTotal: number; invalidTotal: number; quarantinedUntil: number; lastClaimAt: number };
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;
type Runtime = {
  loadPrograms?: typeof loadBrowserPrograms;
  releasePrograms?: typeof releaseBrowserPrograms;
  compute?: typeof runBrowserLot;
};
type StartOptions = { workers?: number; kind?: string; device?: Device };
type Phase = 'signedOut' | 'closed' | 'updateRequired' | 'idle' | 'starting' | 'sharing' | 'stopping' | 'rest' | 'error';

export type EmbedState = {
  v: 1;
  phase: Phase;
  workers: number;
  passedTotal: number;
  passedToday: number;
  /** null until the person's account has been read. */
  earnedThisMonth: number | null;
  balance: number | null;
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

// After "提供を停止" (or any other refusal of the device's token) nothing registers this device
// again until the person agrees again.
const stoppedMessage = '端末の提供を停止しました。もう一度参加する時は、Noahの画面で「同意して参加する」を押してください。共有がオンのままの時は、先に「この端末の共有を止める」を押してください。';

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

const stoppedKey = (kind: Kind) => 'noah.pool.stopped.v1.' + kind;

function removeSaved(key: string, storage?: StorageAccess) {
  try { (storage ?? localStorage).removeItem?.(key); }
  catch { /* Storage may be unavailable. */ }
}

/** The person agreed to take part again: a stopped device may register once more. */
export function allowPoolRejoin(kind: Kind, storage?: StorageAccess) {
  removeSaved(stoppedKey(kind), storage);
}

type StoredDevice = Device & { owner: string };
function readStoredDevice(kind: Kind, storage?: StorageAccess): StoredDevice | null {
  for (const key of [deviceKey(kind), 'noah.pool.embed-device.' + kind]) {
    const value = readSaved<StoredDevice>(key, storage);
    if (value && typeof value.owner === 'string' && typeof value.id === 'string' && value.id
      && typeof value.token === 'string' && value.token) return value;
  }
  return null;
}
function clearStoredDevice(kind: Kind, storage?: StorageAccess) {
  removeSaved(deviceKey(kind), storage);
  removeSaved('noah.pool.embed-device.' + kind, storage);
}

export function readPoolBrowserDevice(owner: string, kind: Kind = 'browser', storage?: StorageAccess): Device | null {
  const value = readSaved<Device & { owner: string }>(deviceKey(kind), storage)
    ?? (kind === 'browser' ? readSaved<Device & { owner: string }>('noah.pool.embed-device.browser', storage) : null);
  return value && value.owner === owner && typeof value.id === 'string' && typeof value.token === 'string' && value.token ? value : null;
}

/** 「提供を停止」 on this browser: forget the device, and register none until the person agrees again. */
export function clearPoolBrowserDevice(storage?: StorageAccess) {
  clearStoredDevice('browser', storage);
  writeSaved(stoppedKey('browser'), { at: Date.now() }, storage);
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
  board, device: registered, kind, workers, signal, eligible, onDevice, onSharing, log, onReply, storage, runtime = {},
}: {
  /** The person's account. Needed only to register a new device. */
  board: HostBoard | null; device?: Device | null; kind: Kind; workers: number; signal: AbortSignal; eligible: () => Promise<boolean>;
  onDevice?: (id: string, device: Device) => void; onSharing?: () => void; log?: (line: string) => void;
  onReply?: (action: string, reply: Record<string, unknown>) => void;
  storage?: StorageAccess; runtime?: Runtime;
}) {
  let device = registered ?? (board ? savedDevice(board, kind, storage) : null);
  if (!device) {
    if (!board) throw new Error('端末の登録を確認できませんでした。');
    const id = crypto.randomUUID();
    const { deviceToken } = await callBrowserPool<{ deviceToken: string }>(board.ownerScope, {
      action: 'enroll', deviceId: id, kind, consentVersion: board.hostConsentVersion, acceptThirdParty: true,
    }, signal);
    device = { id, token: deviceToken };
    writeSaved(deviceKey(kind), { owner: board.ownerScope, ...device }, storage);
  }
  signal.throwIfAborted();
  onDevice?.(device.id, device);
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
  { online = () => navigator.onLine, storage, runtime, recoveryMs = recoveryIntervalMs, statusMs = statusIntervalMs,
    resultMs = statusAfterResultMs, accountMs = accountIntervalMs }: {
    online?: () => boolean; storage?: StorageAccess; runtime?: Runtime; recoveryMs?: number;
    statusMs?: number; resultMs?: number; accountMs?: number;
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
  // `given`: the shell of a computer holds the device; nothing is stored in the page and the
  // account is never read. `current`: the device this page registered or read from storage.
  let given: Device | null = null;
  let current: (Device & { owner?: string }) | null = null;
  let stopped = false;
  let ready = false;
  let lastStatusAt = 0;
  let lastAccountAt = 0;
  let baseline: { id: string; day: string; total: number } | null = null;
  let session: { controller: AbortController; done: Promise<void> } | null = null;
  let state: EmbedState = {
    v: 1, phase: 'starting', workers: 0, passedTotal: 0, passedToday: 0,
    earnedThisMonth: null, balance: null, restUntil: 0, message: messages.starting, activeLots: 0,
  };

  function update(phase: Phase, values: Partial<EmbedState> = {}, force = false) {
    const next = { ...state, ...values, phase, message: values.message ?? messages[phase] };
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
  const deviceNow = () => given ?? (current ??= readStoredDevice(kind, storage));
  const cleared = { passedTotal: 0, passedToday: 0, earnedThisMonth: null, balance: null, restUntil: 0, activeLots: 0 };
  // The mark lives in storage, so it survives a reload and the Noah screen can remove it.
  // Where storage does not work, this page remembers it.
  const isStopped = () => stopped || !given && readSaved(stoppedKey(kind), storage) !== null;

  function showStopped() {
    ready = false;
    session?.controller.abort();
    update('signedOut', { ...cleared, message: stoppedMessage });
  }

  /** The server refused this device's token. Forget it and wait for the person. */
  function refuseDevice() {
    if (!given) {
      clearStoredDevice(kind, storage);
      current = null;
      board = null;
      writeSaved(stoppedKey(kind), { at: Date.now() }, storage);
      stopped = readSaved(stoppedKey(kind), storage) === null;
    }
    showStopped();
  }

  function countFrom(id: string, passedTotal: number) {
    const day = new Date().toDateString();
    const key = 'noah.pool.passed-today.v1.' + id;
    const keep = !given;
    const legacy = keep ? readSaved<{ today: string; start: number }>('noah.pool.daily.' + id, storage) : null;
    const saved = keep ? readSaved<typeof baseline>(key, storage) : null;
    const known = baseline?.id === id ? baseline : saved ?? (legacy?.today === new Date().toLocaleDateString('en-CA')
      ? { id, day, total: legacy.start } : null);
    baseline = known?.id === id && known.day === day && Number.isSafeInteger(known.total) && known.total >= 0 && known.total <= passedTotal
      ? known : { id, day, total: passedTotal };
    if (keep && baseline !== saved) writeSaved(key, baseline, storage);
    return passedTotal - baseline.total;
  }

  function settle(passedTotal: number, passedToday: number, restUntil: number, values: Partial<EmbedState> = {}) {
    const resting = restUntil > Date.now();
    const phase: Phase = resting ? 'rest' : session && !session.controller.signal.aborted ? state.phase : 'idle';
    if (resting) session?.controller.abort();
    ready = !resting;
    update(state.phase === 'stopping' && phase === 'idle' ? 'stopping' : phase, { ...values, restUntil, passedTotal, passedToday });
  }

  function readFailed() {
    // One failed read is not a reason to stop a working session.
    if (session && !session.controller.signal.aborted && ready && ++readFailures < readFailureLimit) return;
    ready = false;
    session?.controller.abort();
    update('error');
  }

  /** The device's own state, read with its own token. No account, no cookie. */
  async function readDevice(device: Device) {
    try {
      lastStatusAt = Date.now();
      const status = await makeBrowserPoolApi(endpoint, device.id, device.token)('status', {}, lifetime.signal) as unknown as DeviceStatus;
      if (lifetime.signal.aborted || deviceNow()?.id !== device.id) return;
      readFailures = 0;
      if (!status.accepting) return closePool();
      settle(status.validTotal, countFrom(device.id, status.validTotal), Math.max(0, status.quarantinedUntil));
    } catch (failure) {
      if (lifetime.signal.aborted || deviceNow()?.id !== device.id) return;
      const { status, closed } = failure as { status?: number; closed?: boolean };
      if (status === 403) refuseDevice();
      else if (closed) closePool();
      else readFailed();
    }
  }

  function closePool() {
    board = null;
    ready = false;
    session?.controller.abort();
    update('closed', cleared);
  }

  /** The person's account: needed to register a device. */
  async function readAccount() {
    try {
      lastAccountAt = Date.now();
      const reply = await callBrowserPool<BoardReply>(null, null, lifetime.signal);
      lifetime.signal.throwIfAborted();
      readFailures = 0;
      if (!reply.open || !reply.accepting) return closePool();
      board = reply;
      // This read also covers the device that is about to be registered.
      lastStatusAt = lastAccountAt;
      settle(0, 0, 0, { balance: reply.points.total, earnedThisMonth: reply.earnedThisMonth });
    } catch (failure) {
      if (lifetime.signal.aborted) return;
      board = null;
      if ((failure as { status?: number }).status !== 401) return readFailed();
      ready = false;
      session?.controller.abort();
      update('signedOut', cleared);
    }
  }

  /** Points for a device that already shares. A failure, even a 401, changes nothing. */
  async function readPoints() {
    const device = deviceNow();
    if (given || !device) return;
    lastAccountAt = Date.now();
    try {
      const reply = await callBrowserPool<BoardReply>(null, null, lifetime.signal);
      if (lifetime.signal.aborted || !reply.open || deviceNow()?.id !== device.id) return;
      if (current?.owner && current.owner !== reply.ownerScope) {
        // Another person signed in on this page: this device was registered by someone else.
        // The app shell restarts by itself, so nothing registers until this person agrees.
        return refuseDevice();
      }
      update(state.phase, { balance: reply.points.total, earnedThisMonth: reply.earnedThisMonth, message: state.message });
    } catch { /* The last points that could be read stay on the screen. */ }
  }

  async function readState() {
    if (!versionAllowed) return update('updateRequired');
    if (lifetime.signal.aborted) return;
    if (isStopped()) return showStopped();
    const device = deviceNow();
    return device ? readDevice(device) : readAccount();
  }

  function refresh() {
    pendingRead ??= readState().finally(() => { pendingRead = null; });
    return pendingRead;
  }

  async function start(options: StartOptions = {}) {
    if (session || lifetime.signal.aborted) return;
    if (!versionAllowed) return update('updateRequired');
    const nextKind: Kind = options?.kind === 'android' ? 'android' : 'browser';
    if (nextKind !== kind) current = null;
    kind = nextKind;
    given = options?.device?.id && options.device.token
      ? { id: options.device.id, token: options.device.token } : null;
    const workers = Number.isFinite(options?.workers)
      ? Math.max(1, Math.min(4, Math.trunc(options.workers ?? 1))) : 1;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, lifetime.signal]);
    let resolveReady!: () => void;
    const started = new Promise<void>(resolve => { resolveReady = resolve; });
    const running = { controller, done: Promise.resolve() };
    session = running;
    running.done = (async () => {
      try {
        await refresh();
        if (!ready || signal.aborted || !online()) return;
        const device = deviceNow();
        update('starting', { workers, activeLots: null });
        const publishing = setInterval(tick, 5_000);
        const reading = setInterval(() => void refresh(), statusMs);
        const points = given ? null : setInterval(() => void readPoints(), accountMs);
        // A first registration has just read the account; a known device has not.
        if (device && Date.now() - lastAccountAt >= accountMs) void readPoints();
        try {
          await runPoolBrowser({
            board, device, kind, workers, signal, storage, runtime,
            eligible: async () => online() && !signal.aborted,
            onDevice: (id, registered) => {
              if (!given) current = { ...registered, owner: current?.id === id ? current.owner : board?.ownerScope };
              if (!baseline || baseline.id !== id) countFrom(id, 0);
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
                if (action === 'complete') {
                  // Count an accepted lot at once; the next status read has the server's number.
                  if (reply.state === 'accepted') update(state.phase, { passedTotal: state.passedTotal + 1, passedToday: state.passedToday + 1 });
                  if (Date.now() - lastStatusAt >= resultMs) void refresh();
                }
              }
            },
          });
        } finally {
          clearInterval(publishing);
          clearInterval(reading);
          if (points) clearInterval(points);
        }
      } catch (failure) {
        if (signal.aborted) { /* Stopped on purpose. */ }
        else if ((failure as { status?: number }).status === 403 && deviceNow()) refuseDevice();
        else update('error');
      } finally {
        session = null;
        if (['sharing', 'starting', 'stopping'].includes(state.phase)) {
          update('idle', { workers: 0, activeLots: 0 });
        } else {
          update(state.phase, { workers: 0, activeLots: 0, message: state.message });
        }
        resolveReady();
      }
    })();
    await started;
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
