import { EVE_AGENT_SHA256, EVE_WORKLOAD } from './noah-eve-participant.ts';
import { POOL_PROGRAMS_SHA256 } from './noah-compute-pool-digest.ts';
import { SIGNATURE_WORKLOAD } from '../public/noah-shared-compute/pool-programs.mjs';

// Taking part in the shared compute pool from a browser tab (phone or computer).
// The tab downloads the two pinned program files, checks their SHA-256, and runs each
// lot in a separate worker thread that is stopped after its time limit. It works only
// while the page is open and visible.

export type PoolCondition = 'ok' | 'no' | 'unknown';
export type BrowserProgram = { sha256: string; entry: string; url: string };
type Lease = { signal: AbortSignal; lotMs: number };

const FILES = [
  { workload: EVE_WORKLOAD, path: '/noah-shared-compute/eve-agents.mjs', sha256: EVE_AGENT_SHA256, entry: 'runEveAgents' },
  { workload: SIGNATURE_WORKLOAD, path: '/noah-shared-compute/pool-programs.mjs', sha256: POOL_PROGRAMS_SHA256, entry: 'runSignature' },
];
const BOOT = `self.onmessage = async (event) => {
  const { url, entry, input } = event.data;
  try {
    const program = await import(url);
    self.postMessage({ result: JSON.stringify(program[entry](JSON.parse(input))) });
  } catch {
    self.postMessage({ failed: true });
  }
};`;

async function sha256(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Download the pinned programs. A file with another hash is not used. */
export async function loadBrowserPrograms(signal: AbortSignal) {
  const programs: Record<string, BrowserProgram> = {};
  for (const file of FILES) {
    const response = await fetch(file.path, { cache: 'no-store', signal });
    if (!response.ok) continue;
    const bytes = await response.arrayBuffer();
    if ((await sha256(bytes)) !== file.sha256) continue;
    programs[file.workload] = {
      sha256: file.sha256,
      entry: file.entry,
      url: URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' })),
    };
  }
  return programs;
}
export function releaseBrowserPrograms(programs: Record<string, BrowserProgram>) {
  for (const program of Object.values(programs)) URL.revokeObjectURL(program.url);
}

/** One lot in one worker thread. The thread is ended when the lot is done or too slow. */
export function runBrowserLot(program: BrowserProgram, input: unknown, { signal, lotMs }: Lease) {
  return new Promise<unknown>((resolve, reject) => {
    const boot = URL.createObjectURL(new Blob([BOOT], { type: 'text/javascript' }));
    const worker = new Worker(boot, { type: 'module' });
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      worker.terminate();
      URL.revokeObjectURL(boot);
      settle();
    };
    const stop = () => finish(() => reject(new Error('端末の処理を停止しました。')));
    const timer = setTimeout(stop, lotMs + 500);
    signal.addEventListener('abort', stop, { once: true });
    worker.onerror = stop;
    worker.onmessage = (event: MessageEvent<{ result?: string }>) => {
      const text = event.data?.result;
      if (typeof text !== 'string') return stop();
      finish(() => resolve(JSON.parse(text)));
    };
    worker.postMessage({ url: program.url, entry: program.entry, input: JSON.stringify(input) });
  });
}

type BatteryNavigator = Navigator & {
  getBattery?: () => Promise<{ charging: boolean }>;
  connection?: { saveData?: boolean; type?: string };
};
/** What the browser can tell about power and network. Many browsers cannot tell either. */
export async function browserConditions() {
  const nav = navigator as BatteryNavigator;
  let power: PoolCondition = 'unknown';
  try {
    const battery = await nav.getBattery?.();
    if (battery) power = battery.charging ? 'ok' : 'no';
  } catch {
    power = 'unknown';
  }
  const link = nav.connection;
  const network: PoolCondition = !link
    ? 'unknown'
    : link.saveData || link.type === 'cellular'
      ? 'no'
      : link.type === 'wifi' || link.type === 'ethernet'
        ? 'ok'
        : 'unknown';
  return { power, network, visible: document.visibilityState === 'visible', online: navigator.onLine };
}

/** May this tab work now? Unknown conditions need the owner's declaration. */
export function browserEligible(
  now: Awaited<ReturnType<typeof browserConditions>>,
  declared: { power: boolean; network: boolean },
) {
  const pass = (value: PoolCondition, declaration: boolean) =>
    value === 'ok' || (value === 'unknown' && declaration);
  return now.visible && now.online && pass(now.power, declared.power) && pass(now.network, declared.network);
}

export function makeBrowserPoolApi(endpoint: string, deviceId: string, deviceToken: string) {
  return async (action: string, data: Record<string, unknown>, signal: AbortSignal) => {
    const response = await fetch(endpoint, {
      method: 'POST',
      // The device token is the only credential of a device call: no cookie is sent.
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, action, deviceId, deviceToken }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    const reply = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok || !reply) {
      const error = new Error(typeof reply?.error === 'string' ? reply.error : '参加受付が停止しました。') as Error & { status?: number; closed?: boolean };
      error.status = response.status;
      // The pool itself is switched off, as opposed to a request that failed.
      error.closed = reply?.open === false;
      throw error;
    }
    return reply;
  };
}
