import { OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { loadBrowserPrograms, makeBrowserPoolApi, releaseBrowserPrograms, runBrowserLot } from './noah-compute-pool-browser.ts';
import { workLoop } from '../public/noah-shared-compute/pool-loop.mjs';
import rules from '../public/noah-shared-compute/sharing-rules.json' with { type: 'json' };

const endpoint = '/api/noah/shared-compute/pool';
type Device = { owner: string; id: string; token: string };
type Board = {
  ownerScope: string;
  open: boolean;
  accepting: boolean;
  hostConsentVersion: string;
  earnedThisMonth: number;
  points: { total: number };
  devices: { id: string; active: boolean; kind: string; validTotal: number; quarantinedUntil: number | null }[];
};
type Phase = 'signedOut' | 'closed' | 'updateRequired' | 'idle' | 'starting' | 'sharing' | 'stopping' | 'rest' | 'error';
export type EmbedState = {
  v: 1; phase: Phase; workers: number; passedTotal: number; passedToday: number;
  earnedThisMonth: number; balance: number; restUntil: number; message: string;
  activeLots: number | null;
};
const messages: Record<Phase, string> = {
  signedOut: 'Noah用eSIMの接続を確認してください。', closed: '計算共有の受付を停止しています。',
  updateRequired: 'アプリを更新してください。', idle: '計算共有の待機中',
  starting: '登録とプログラムを確認中', sharing: '計算共有中', stopping: '計算共有を停止中',
  rest: 'この端末の参加を一時停止しています。', error: '計算共有を続けられませんでした。',
};

function versionAllowed(params: URLSearchParams) {
  const app = params.get('app');
  if (!app) return true;
  if (!Object.hasOwn(rules.apps, app)) return false;
  const version = params.get('v') ?? '';
  if (!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)) return false;
  const actual = version.split('.').map(Number);
  const minimum = rules.apps[app as keyof typeof rules.apps].min.split('.').map(Number);
  const changed = actual.findIndex((part, index) => part !== minimum[index]);
  return changed < 0 || actual[changed] > minimum[changed];
}

export function createPoolEmbed(publish: (state: EmbedState) => void, search = location.search) {
  const allowed = versionAllowed(new URLSearchParams(search));
  let state: EmbedState = { v: 1, phase: 'idle', message: messages.idle, workers: 0, passedTotal: 0, passedToday: 0, earnedThisMonth: 0, balance: 0, restUntil: 0, activeLots: 0 };
  let active: AbortController | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let waiting = false;
  function update(phase: Phase, extra: Partial<EmbedState> = {}) {
    state = { ...state, ...extra, phase, message: messages[phase] };
    publish(state);
  }
  async function read(signal?: AbortSignal): Promise<Board | null> {
    const response = await fetch(endpoint, { cache: 'no-store', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000) });
    if (response.status === 401) { update('signedOut'); return null; }
    if (!response.ok) throw new Error('pool unavailable');
    const board: Board = await response.json();
    if (!board.open || !board.accepting) { update('closed'); return null; }
    return board;
  }
  function counters(board: Board, device?: Device) {
    const host = board.devices.find(entry => entry.id === device?.id);
    const passedTotal = host?.validTotal ?? 0;
    const today = new Date().toLocaleDateString('en-CA');
    const key = 'noah.pool.daily.' + (device?.id ?? '');
    let start = passedTotal;
    if (device) {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (saved?.today === today && Number.isSafeInteger(saved.start)) start = saved.start;
      else localStorage.setItem(key, JSON.stringify({today, start}));
    }
    return { passedTotal, passedToday: Math.max(0, passedTotal - start), earnedThisMonth: board.earnedThisMonth, balance: board.points.total, restUntil: host?.quarantinedUntil ?? 0 };
  }
  const refresh = async () => {
    if (!allowed) { update('updateRequired'); return; }
    try {
      const board = await read();
      if (board && !active) update('idle', counters(board));
    } catch {
      if (!active) update('error');
    }
  };
  async function start(options: { workers?: number; kind?: string } = {}) {
    if (!allowed || active) return;
    const controller = new AbortController();
    active = controller;
    const { signal } = controller;
    const workers = Number.isFinite(options.workers) ? Math.max(1, Math.min(4, Math.trunc(options.workers!))) : 1;
    const kind = options.kind === 'android' ? 'android' : 'browser';
    const key = 'noah.pool.embed-device.' + kind;
    let programs: Awaited<ReturnType<typeof loadBrowserPrograms>> = {};
    let device: Device | undefined;
    update('starting', { workers, activeLots: null });
    try {
      const board = await read(signal);
      if (!board) return;
      const saved: Device | null = JSON.parse(localStorage.getItem(key) ?? 'null');
      device = saved?.owner === board.ownerScope && board.devices.some(entry => entry.active && entry.kind === kind && entry.id === saved.id) ? saved : undefined;
      if (!device) {
        const id = crypto.randomUUID();
        const added = await fetch(endpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: board.ownerScope },
          body: JSON.stringify({ action: 'enroll', deviceId: id, kind, consentVersion: board.hostConsentVersion, acceptThirdParty: true }),
          signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
        });
        if (!added.ok) throw new Error('enrollment failed');
        const { deviceToken } = await added.json() as { deviceToken?: unknown };
        if (typeof deviceToken !== 'string' || !deviceToken) throw new Error('missing device token');
        device = { owner: board.ownerScope, id, token: deviceToken };
        localStorage.setItem(key, JSON.stringify(device));
      }
      const initial = counters(board, device);
      if (initial.restUntil > Date.now()) { update('rest', initial); return; }
      programs = await loadBrowserPrograms(signal);
      signal.throwIfAborted();
      update('sharing', initial);
      const api = makeBrowserPoolApi(endpoint, device.id, device.token);
      const report = async () => {
        if (waiting || signal.aborted) return;
        waiting = true;
        try {
          const current = await read(signal);
          if (current && !signal.aborted) update('sharing', counters(current, device));
          else if (!signal.aborted) controller.abort();
        } catch { /* Next state update can retry. */ }
        finally { waiting = false; }
      };
      timer = setInterval(() => void report(), 5000);
      await workLoop({
        api: async (action, data, requestSignal) => {
          const reply = await api(action, data, requestSignal);
          if (!signal.aborted && state.phase === 'sharing') {
            if (action === 'claim') {
              if (reply.closing) update('closed');
              else if (typeof reply.quarantinedUntil === 'number') update('rest', { restUntil: reply.quarantinedUntil });
              else update('sharing', { activeLots: Array.isArray(reply.leases) ? reply.leases.length : 0 });
            }
            if (action === 'complete' || action === 'release') {
              update('sharing', { activeLots: Math.max(0, (state.activeLots ?? 0) - 1) });
              if (action === 'complete') void report();
            }
          }
          return reply;
        },
        programs, signal, parallel: workers, compute: runBrowserLot, isEligible: async () => navigator.onLine,
      });
    } catch {
      if (!signal.aborted) update('error');
    } finally {
      if (timer) clearInterval(timer);
      releaseBrowserPrograms(programs);
      active = undefined;
      if (['sharing', 'starting', 'stopping'].includes(state.phase)) update('idle', { workers: 0, activeLots: 0 });
    }
  }
  function stop() {
    if (!active) return;
    update('stopping');
    active.abort();
  }
  return { version: 1, start, stop, state: () => state, refresh };
}
