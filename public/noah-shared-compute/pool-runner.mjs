// Noah shared compute pool: participant program for Linux and macOS. Requires Node 22+.
// Put eve-agents.mjs and pool-programs.mjs (downloaded from the same page) next to this file.
//
//   node pool-runner.mjs --device <端末ID>
//
// What it does: asks the pool for small lots of work that other people agreed to share,
// runs the fixed, version-pinned program on them inside an isolated worker, and sends
// the results back for checking. It never runs downloaded code other than the two pinned
// files, never opens your files, and stops on Ctrl-C, on battery, when hot, or on a
// metered connection.
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { open, readFile, readdir } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { Writable } from 'node:stream';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const runCommand = promisify(execFile);
export const POOL_API = 'https://avoado.si/api/noah/shared-compute/pool';
// Pinned versions of the two program files. A different file is refused.
export const PROGRAMS = Object.freeze({
  'eve-agent-chain-v1': {
    file: './eve-agents.mjs',
    sha256: 'f55ce73ace6e469e945e223d5533afac296228ecfb9deced2f811c93c0e7b066',
    entry: 'runEveAgents',
    maxBytes: 128 * 1024,
  },
  'public-text-signature-v1': {
    file: './pool-programs.mjs',
    sha256: '76c43c53fbc151b317296707275a22858b98d9fbfd8ede4937f5ce6e8ce776a7',
    entry: 'runSignature',
    maxBytes: 64 * 1024,
  },
});
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const REPLY_LIMIT = 8 * 1024;
const WIRE_LIMIT = 1_200_000;

async function readArtifact({ file, sha256, maxBytes }) {
  const handle = await open(new URL(file, import.meta.url), 'r');
  try {
    const { size } = await handle.stat();
    if (size < 1 || size > maxBytes) throw new Error('配布ファイルのサイズを確認できません: ' + file);
    const bytes = Buffer.alloc(size);
    const { bytesRead } = await handle.read(bytes, 0, size, 0);
    if (bytesRead !== size || createHash('sha256').update(bytes).digest('hex') !== sha256)
      throw new Error('配布ファイルの版が一致しません: ' + file);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } finally {
    await handle.close();
  }
}

/** Load every program whose file is present and unmodified. Missing files are skipped. */
export async function loadPrograms(names = Object.keys(PROGRAMS)) {
  const loaded = {};
  for (const name of names) {
    try {
      loaded[name] = { source: await readArtifact(PROGRAMS[name]), ...PROGRAMS[name] };
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
  return loaded;
}

// ---- isolated execution ----
/** Run one lot in a fresh worker thread: no environment, small heap, hard time limit. */
export function runLot(program, input, { signal, lotMs }) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { source: program.source, sha256: program.sha256, entry: program.entry, input: JSON.stringify(input), lotMs },
      env: {},
      execArgv: ['--experimental-vm-modules', '--no-warnings'],
      resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16, stackSizeMb: 2 },
    });
    let stopped = false;
    let result;
    const stop = () => {
      stopped = true;
      void worker.terminate();
    };
    signal.addEventListener('abort', stop, { once: true });
    const deadline = setTimeout(stop, lotMs + 500);
    worker.once('error', reject);
    worker.once('message', (value) => {
      result = value;
    });
    worker.once('exit', (code) => {
      clearTimeout(deadline);
      signal.removeEventListener('abort', stop);
      if (stopped || code !== 0 || result === undefined) reject(new Error('端末の処理を停止しました。'));
      else resolve(JSON.parse(result));
    });
  });
}

async function executeInWorker({ source, sha256, entry, input, lotMs }) {
  if (createHash('sha256').update(source).digest('hex') !== sha256) throw new Error('プログラムの版が一致しません。');
  const { SourceTextModule, createContext, runInContext } = await import('node:vm');
  // The program sees only the lot's JSON. No API, token, file, clock or network enters.
  const context = createContext({ URL, TextEncoder, inputJson: input }, { codeGeneration: { strings: false, wasm: false } });
  const module = new SourceTextModule(source, { context });
  await module.link(() => {
    throw new Error('プログラムの外部依存は利用できません。');
  });
  await module.evaluate({ timeout: lotMs });
  context.entry = module.namespace[entry];
  return runInContext('JSON.stringify(entry(JSON.parse(inputJson)))', context, { timeout: lotMs });
}

// ---- may this device work right now? ----
async function command(file, args, signal) {
  const { stdout } = await runCommand(file, args, {
    encoding: 'utf8', timeout: 1500, maxBuffer: 16384, signal, env: { PATH: '/usr/bin:/bin:/usr/sbin', LC_ALL: 'C' },
  });
  return stdout.trim();
}
const readValue = async (path) => (await readFile(path, 'utf8')).trim();
const attempt = async (measure) => {
  try {
    return await measure();
  } catch {
    return 'unknown';
  }
};

/**
 * Measure power, heat and network. Each answer is 'ok', 'no' or 'unknown'.
 * 'unknown' means this machine has no way to measure it (a desktop without a battery,
 * a Mac's network billing). The owner may then declare it with a flag; a measured 'no'
 * always wins over a declaration.
 */
export async function probe({ platform = process.platform, list = readdir, read = readValue, execute = command, signal } = {}) {
  if (platform === 'linux') {
    const power = await attempt(async () => {
      const supplies = await list('/sys/class/power_supply');
      let mains = false, battery = false;
      for (const supply of supplies) {
        const base = '/sys/class/power_supply/' + supply;
        const type = await read(base + '/type');
        if (type === 'Mains' && (await read(base + '/online')) === '1') mains = true;
        if (type === 'Battery') battery = true;
      }
      // No battery at all is a desktop or server: the owner declares it.
      return mains ? 'ok' : battery ? 'no' : 'unknown';
    });
    const thermal = await attempt(async () => {
      const zones = (await list('/sys/class/thermal')).filter((name) => /^thermal_zone\d+$/.test(name));
      let measured = false;
      for (const zone of zones) {
        const base = '/sys/class/thermal/' + zone;
        if (!/^(x86_pkg_temp|cpu[-_]thermal|cpu[-_]thermal[-_]zone)$/i.test(await read(base + '/type'))) continue;
        const temp = await read(base + '/temp');
        if (!/^\d+$/.test(temp) || Number(temp) < 1000) return 'unknown';
        if (Number(temp) >= 70_000) return 'no';
        measured = true;
      }
      return measured ? 'ok' : 'unknown';
    });
    const network = await attempt(async () => {
      const devices = await execute('/usr/bin/nmcli', ['-t', '-e', 'no', '-f', 'DEVICE,TYPE,STATE', 'device', 'status'], signal);
      const active = devices.split('\n').map((row) => row.split(':')).filter((parts) => parts[2]?.startsWith('connected') && parts[1] !== 'loopback');
      if (!active.length) return 'no';
      for (const [name, type] of active) {
        if (!/^[a-zA-Z0-9_.-]{1,32}$/.test(name) || !['wifi', 'ethernet'].includes(type)) return 'no';
        if ((await execute('/usr/bin/nmcli', ['-g', 'GENERAL.METERED', 'device', 'show', name], signal)) !== 'no') return 'no';
      }
      return 'ok';
    });
    return { power, thermal, network };
  }
  if (platform === 'darwin') {
    const power = await attempt(async () => {
      const text = await execute('/usr/bin/pmset', ['-g', 'batt'], signal);
      return /'AC Power'/.test(text) ? 'ok' : /'Battery Power'/.test(text) ? 'no' : 'unknown';
    });
    const thermal = await attempt(async () => {
      const text = await execute('/usr/bin/pmset', ['-g', 'therm'], signal);
      const limit = /CPU_Speed_Limit\s*=\s*(\d+)/.exec(text);
      if (limit) return Number(limit[1]) >= 100 ? 'ok' : 'no';
      return /No thermal warning level has been recorded/.test(text) ? 'ok' : 'unknown';
    });
    return { power, thermal, network: 'unknown' };
  }
  return { power: 'unknown', thermal: 'unknown', network: 'unknown' };
}

export function eligible(measured, declared = {}) {
  const pass = (value, declaration) => value === 'ok' || (value === 'unknown' && declaration === true);
  return pass(measured.power, declared.power) && pass(measured.thermal, declared.thermal) && pass(measured.network, declared.network);
}

export function explain(measured, declared = {}) {
  const lines = [];
  const say = (value, declaration, no, unknown) => {
    if (value === 'no') lines.push(no);
    else if (value === 'unknown' && !declaration) lines.push(unknown);
  };
  say(measured.power, declared.power, '電池で動いています。電源につないでください。', '電源の状態を測れません。電源につないだ据え置きの機械なら --on-ac を付けてください。');
  say(measured.thermal, declared.thermal, '機械が熱くなっています。冷めてから参加してください。', '温度を測れません。冷却に問題が無ければ --cool を付けてください。');
  say(measured.network, declared.network, '従量制の回線か、確認できない回線です。', '回線の課金の種類を測れません。使い放題の回線なら --unmetered を付けてください。');
  return lines;
}

// ---- talking to the pool ----
export function makePoolApi({ api = POOL_API, deviceId, token, maxBytes, request = fetch }) {
  let used = 0;
  const call = async (action, data, signal) => {
    const body = JSON.stringify({ ...data, action, deviceId, deviceToken: token });
    // Count application bytes against the owner's data limit, reserving room for the reply.
    const requestBytes = Buffer.byteLength(body);
    const limit = action === 'claim' ? WIRE_LIMIT : REPLY_LIMIT;
    if (requestBytes > WIRE_LIMIT || used + requestBytes + limit > maxBytes) throw new Error('通信枠の上限です。');
    used += requestBytes + limit;
    const response = await request(api, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
      redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    const reader = response.body?.getReader();
    if (!reader) throw new Error('応答を受け取れませんでした。');
    let size = 0;
    const chunks = [];
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > limit) {
          await reader.cancel();
          throw new Error('応答が大きすぎます。');
        }
        chunks.push(chunk.value);
      }
    } finally {
      reader.releaseLock();
    }
    used -= limit - size;
    const reply = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (!response.ok) {
      const error = new Error(typeof reply.error === 'string' ? reply.error : '参加受付が停止しました (HTTP ' + response.status + ')。');
      error.status = response.status;
      throw error;
    }
    return reply;
  };
  call.used = () => used;
  return call;
}

/** Run one leased lot and report it. Returns 'accepted', 'returned', 'rejected' or 'skipped'. */
export async function processPoolLease({ lease, programs, api, signal, compute = runLot }) {
  const ids = { runId: lease.runId, leaseId: lease.leaseId };
  const program = programs[lease.workload];
  const lotMs = Math.min(lease.lotMs ?? 2_000, 30_000);
  let reported = false;
  try {
    // Only the pinned version of a known program runs. Anything else goes back to the pool.
    if (!program || program.sha256 !== lease.artifactSha256) return 'skipped';
    // `deadline` is on this device's clock (see workLoop). Extend a lease that is too short.
    if ((lease.deadline ?? Infinity) - Date.now() < lotMs + 2_000) {
      const beat = await api('heartbeat', ids, signal);
      if (beat.expiresAt - beat.now < lotMs + 1_000) return 'skipped';
    }
    const local = AbortSignal.any([signal, AbortSignal.timeout(lotMs + 1_000)]);
    const start = performance.now();
    const result = await compute(program, lease.input, { signal: local, lotMs });
    const elapsedMs = Math.ceil(performance.now() - start);
    signal.throwIfAborted();
    const reply = await api('complete', { ...ids, result, elapsedMs }, signal);
    reported = true;
    return reply.state;
  } finally {
    if (!reported) await api('release', ids, AbortSignal.timeout(3_000)).catch(() => {});
  }
}

/**
 * The work loop. Stops when aborted, when the device is no longer eligible, when the
 * pool sets this device aside, or when a limit set by the owner is reached.
 */
export async function workLoop({ api, programs, signal, parallel = 1, maxLots = Infinity, isEligible = async () => true, log = () => {}, compute = runLot, pause = (ms, s) => sleep(ms, undefined, { signal: s }) }) {
  const workloads = Object.keys(programs);
  const totals = { lots: 0, accepted: 0, returned: 0, rejected: 0, skipped: 0 };
  if (!workloads.length) throw new Error('プログラムのファイルが見つかりません。eve-agents.mjs と pool-programs.mjs をこのファイルの隣に置いてください。');
  let idle = 0;
  while (!signal.aborted && totals.lots < maxLots) {
    if (!(await isEligible(signal))) {
      log('参加条件を満たさなくなったので停止します。');
      break;
    }
    const reply = await api('claim', { max: Math.max(1, Math.min(parallel, maxLots - totals.lots)), workloads }, signal);
    if (reply.quarantinedUntil) {
      log('検収で結果が一致しなかったため、この端末は ' + new Date(reply.quarantinedUntil).toLocaleString() + ' まで参加できません。');
      break;
    }
    if (!reply.leases?.length) {
      idle++;
      await pause(Math.min(Math.max(reply.retryAfterMs ?? 5_000, 1_000) * Math.min(idle, 4), 60_000), signal);
      continue;
    }
    // Lease times are the server's. Convert them once to this device's clock, so a wrong
    // device clock cannot make every lease look expired.
    const received = Date.now();
    for (const lease of reply.leases) lease.deadline = received + (lease.expiresAt - reply.now);
    const states = await Promise.allSettled(reply.leases.map((lease) => processPoolLease({ lease, programs, api, signal, compute })));
    let worked = 0;
    for (const state of states) {
      totals.lots++;
      if (state.status === 'fulfilled' && state.value in totals) totals[state.value]++;
      else totals.skipped++;
      if (state.status === 'fulfilled' && state.value !== 'skipped') worked++;
    }
    log(`ロット ${totals.lots} 件（合格 ${totals.accepted}、検収待ち ${totals.returned}、不一致 ${totals.rejected}）`);
    if (worked) idle = 0;
    else if (++idle >= 3) {
      // Nothing offered can run here (another program version, or leases too short).
      log('この端末で実行できる仕事がありません。プログラムのファイルが最新か確認してください。');
      break;
    } else await pause(5_000 * idle, signal);
    if (states.some((state) => state.status === 'rejected' && state.reason?.status === 403)) {
      log('この端末の登録が停止されました。');
      break;
    }
  }
  return totals;
}

// ---- command line ----
export function options(argv) {
  const out = { hours: 1, maxLots: Infinity, maxMiB: 64, parallel: Math.max(1, Math.min(4, availableParallelism() - 1)), api: POOL_API, declared: {} };
  const numbers = { '--hours': ['hours', 24], '--max-lots': ['maxLots', 100_000], '--max-mib': ['maxMiB', 1024], '--parallel': ['parallel', 8] };
  const flags = { '--on-ac': 'power', '--cool': 'thermal', '--unmetered': 'network' };
  for (let i = 0; i < argv.length; ) {
    const key = argv[i++];
    if (flags[key]) {
      out.declared[flags[key]] = true;
      continue;
    }
    const value = argv[i++];
    if (key === '--device' && UUID.test(value ?? '')) {
      out.deviceId = value.toLowerCase();
      continue;
    }
    if (key === '--api') {
      // Another address is only for the operator's test pool: HTTPS, or this machine itself.
      const url = URL.canParse(value ?? '') ? new URL(value) : null;
      if (!url || !(url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))))
        throw new Error('--api は https:// か、この機械自身（http://127.0.0.1）だけ指定できます。');
      out.api = url.href;
      continue;
    }
    if (!numbers[key] || !/^\d+$/.test(value ?? '')) throw new Error(USAGE);
    const [field, max] = numbers[key];
    if (Number(value) < 1 || Number(value) > max) throw new Error('上限の範囲を超えています: ' + key);
    out[field] = Number(value);
  }
  if (!out.deviceId) throw new Error(USAGE);
  return out;
}
const USAGE = '使い方: node pool-runner.mjs --device <端末ID> [--hours 1..24] [--parallel 1..8] [--max-lots N] [--max-mib 1..1024] [--on-ac] [--cool] [--unmetered]';

async function readSecret(signal) {
  if (process.env.NOAH_POOL_DEVICE_TOKEN) return process.env.NOAH_POOL_DEVICE_TOKEN.trim();
  process.stderr.write('参加画面の端末トークンを貼り付けて Enter: ');
  const muted = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const input = createInterface({ input: process.stdin, output: muted, terminal: !!process.stdin.isTTY, historySize: 0 });
  try {
    return await new Promise((resolve, reject) => {
      signal.throwIfAborted();
      signal.addEventListener('abort', () => reject(new Error('停止しました。')), { once: true });
      input.once('line', (line) => resolve(line.trim()));
      input.once('close', () => reject(new Error('トークンの入力を終了しました。')));
    });
  } finally {
    input.close();
    process.stderr.write('\n');
  }
}

async function main() {
  const config = options(process.argv.slice(2));
  const measured = await probe();
  if (!eligible(measured, config.declared)) throw new Error(['参加条件を確認できません。', ...explain(measured, config.declared)].join('\n'));
  const programs = await loadPrograms();
  const stop = new AbortController();
  const interrupt = () => stop.abort();
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  try {
    const token = await readSecret(stop.signal);
    if (!UUID.test(token)) throw new Error('端末トークンを確認してください。');
    const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(config.hours * 3_600_000)]);
    const api = makePoolApi({ api: config.api, deviceId: config.deviceId, token, maxBytes: config.maxMiB * 1024 * 1024 });
    const log = (line) => process.stderr.write(line + '\n');
    log(`参加中です（${Object.keys(programs).length} 種類の仕事、同時に ${config.parallel} 件、最長 ${config.hours} 時間）。Ctrl-C で停止します。`);
    log('他の利用者が同意して送った公開の入力を、この端末の電力と通信で処理します。');
    const totals = await workLoop({
      api, programs, signal, parallel: config.parallel, maxLots: config.maxLots, log,
      isEligible: async (s) => eligible(await probe({ signal: s }), config.declared),
    });
    log(`終了しました。ロット ${totals.lots} 件、合格 ${totals.accepted} 件。`);
  } finally {
    stop.abort();
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', interrupt);
  }
}

if (!isMainThread) {
  parentPort.postMessage(await executeInWorker(workerData));
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return;
    process.stderr.write(String(error.message) + '\n');
    process.exitCode = 1;
  });
}
