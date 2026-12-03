/**
 * Noah print-queue recovery agent (CUPS on the person's own Linux or Mac).
 *
 * Diagnose -> repair (resume the queue, accept jobs again) -> verify (read the
 * state back and print one test page). Every command is a fixed CUPS client
 * program with fixed arguments: no shell, no arbitrary command, no remote
 * scheduler. Deleting print jobs requires a confirmation phrase that names the
 * queue and the observed job numbers. The agent never moves paper, opens
 * covers, or touches printer firmware; physical faults are for the person.
 */
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmod, lstat, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const AGENT_ID = 'noah-print-queue-recovery';
export const AGENT_VERSION = '1.0.0';
export const RECORD_SCHEMA = 'noah.device-repair-record/1';
export const DIAGNOSIS_SCHEMA = 'noah.print-queue-diagnosis/1';
/** Platforms where the full diagnose -> repair -> verify run has been accepted. */
export const VERIFIED_PLATFORMS = Object.freeze(['linux']);
export const SUPPORTED_PLATFORMS = Object.freeze(['linux', 'darwin']);
export const SOURCE = 'https://openprinting.github.io/cups/';

export const PROGRAMS = Object.freeze({
  lpstat: '/usr/bin/lpstat',
  lpoptions: '/usr/bin/lpoptions',
  lp: '/usr/bin/lp',
  cancel: '/usr/bin/cancel',
  cupsenable: '/usr/sbin/cupsenable',
  cupsaccept: '/usr/sbin/cupsaccept',
});

const LOCAL_SOCKETS = Object.freeze({
  linux: ['/run/cups/cups.sock', '/var/run/cups/cups.sock'],
  darwin: ['/private/var/run/cupsd', '/var/run/cupsd'],
});
// Conservative subset of CUPS queue names. A leading letter or digit keeps a
// name from ever being read as a command-line option.
const QUEUE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,126}$/;
const LOOPBACK = /^(?:127\.0\.0\.1|localhost):([1-9][0-9]{0,4})$/;
const KEYWORD = /^[a-z][a-z0-9-]{0,62}$/;
const MAX_OUTPUT = 1024 * 1024;
const MAX_JOBS = 200;
const MAX_TEST_WAIT_MS = 45_000;
const DETAIL_KEYS = /^(?:Form mounted|Content types|Printer types|Description|Alerts|Location|Connection|Interface|On fault|After fault|Users allowed|Forms allowed|Banner required|Charset sets|Default pitch|Default page size|Default port settings)\b/;

export class PrintQueueError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Runs one fixed program without a shell and returns its exit code and output. */
export function execute(program, args, { timeout = 8_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LC_ALL: 'C', LANG: 'C' },
    });
    let stdout = '';
    let stderr = '';
    let size = 0;
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const collect = (target) => (chunk) => {
      size += chunk.length;
      if (size > MAX_OUTPUT) {
        child.kill('SIGKILL');
        finish(reject, Object.assign(new Error('output too large'), { code: 'EOUTPUT' }));
        return;
      }
      if (target === 'out') stdout += chunk;
      else stderr += chunk;
    };
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', collect('out'));
    child.stderr.on('data', collect('err'));
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(reject, Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' }));
    }, timeout);
    child.on('error', (error) => finish(reject, error));
    child.on('close', (code) => finish(resolve, { code: code ?? -1, stdout, stderr }));
  });
}

export function validQueueName(queue) {
  return typeof queue === 'string' && QUEUE.test(queue);
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function clean(text, max = 200) {
  if (typeof text !== 'string') return null;
  let value = '';
  for (const character of text) {
    const code = character.codePointAt(0);
    value += code < 0x20 || code === 0x7f ? ' ' : character;
  }
  value = value.replace(/\s+/g, ' ').trim();
  if (!value) return null;
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** Messages may contain printer addresses. Records keep the meaning, not the address. */
export function scrubAddresses(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"')]+/gi, '[address]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[address]')
    .replace(/\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b/gi, '[address]')
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.local\b/gi, '[address]');
}

const sameName = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

/** Parses `lpstat -l -p <queue>` (LC_ALL=C). */
export function parsePrinterStatus(text, queue) {
  const lines = String(text ?? '').split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const header = /^printer (\S+) (is idle\.|now printing \S+?\.|disabled since )/.exec(lines[index]);
    if (!header || !sameName(header[1], queue)) continue;
    const state = header[2].startsWith('is idle')
      ? 'idle'
      : header[2].startsWith('now printing')
        ? 'processing'
        : 'stopped';
    // The state message is the indented text right after the header; the
    // `-l` details that follow ("Form mounted:" ...) are not part of it.
    const message = [];
    let alerts = [];
    let inMessage = true;
    for (let next = index + 1; next < lines.length && /^\s/.test(lines[next]); next += 1) {
      const line = lines[next].trim();
      if (line.startsWith('Alerts:')) {
        alerts = line
          .slice('Alerts:'.length)
          .trim()
          .split(/[\s,]+/)
          .filter((word) => KEYWORD.test(word) && word !== 'none');
        inMessage = false;
        continue;
      }
      if (DETAIL_KEYS.test(line)) {
        inMessage = false;
        continue;
      }
      if (inMessage) message.push(line);
    }
    const joined = clean(message.filter(Boolean).join(' '));
    return {
      found: true,
      state,
      message: joined && !/^reason unknown$/i.test(joined) ? joined : null,
      alerts,
    };
  }
  return { found: false, state: 'unknown', message: null, alerts: [] };
}

/** Parses `lpstat -a <queue>`. */
export function parseAccepting(text, queue) {
  const lines = String(text ?? '').split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const match = /^(\S+) (accepting|not accepting) requests since /.exec(lines[index]);
    if (!match || !sameName(match[1], queue)) continue;
    const accepting = match[2] === 'accepting';
    const reason = !accepting && /^\s/.test(lines[index + 1] ?? '') ? clean(lines[index + 1]) : null;
    return { accepting, reason };
  }
  return { accepting: null, reason: null };
}

/** Parses `lpstat -l -o <queue>` into job numbers and their CUPS reasons. */
export function parseJobs(text, queue) {
  const jobs = [];
  let current = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const header = /^(\S+)-(\d+)\s+\S+\s+(\d+)\s+/.exec(line);
    if (header) {
      current = null;
      if (!sameName(header[1], queue) || jobs.length >= MAX_JOBS) continue;
      current = { id: Number(header[2]), bytes: Number(header[3]), reasons: [], status: null };
      jobs.push(current);
      continue;
    }
    if (!current || !/^\s/.test(line)) continue;
    const detail = line.trim();
    if (detail.startsWith('Alerts:'))
      current.reasons = detail
        .slice('Alerts:'.length)
        .trim()
        .split(/[\s,]+/)
        .filter((word) => KEYWORD.test(word) && word !== 'none');
    else if (detail.startsWith('Status:')) current.status = clean(detail.slice('Status:'.length));
  }
  return jobs.map((job) => ({ ...job, condition: jobCondition(job.reasons) }));
}

function jobCondition(reasons) {
  if (reasons.includes('job-printing')) return 'processing';
  if (reasons.some((reason) => reason.startsWith('job-hold-until'))) return 'held';
  if (reasons.includes('printer-stopped')) return 'waiting-for-queue';
  if (reasons.includes('job-completed-with-errors') || reasons.includes('job-stopped')) return 'stopped-with-errors';
  return 'pending';
}

/** Parses `lpoptions -p <queue>` (space separated name=value, single or double quotes). */
export function parseOptions(text) {
  const values = new Map();
  const input = String(text ?? '').trim();
  let index = 0;
  while (index < input.length) {
    while (input[index] === ' ') index += 1;
    let name = '';
    while (index < input.length && input[index] !== '=' && input[index] !== ' ') name += input[index++];
    let value = '';
    if (input[index] === '=') {
      index += 1;
      let quote = null;
      while (index < input.length) {
        const character = input[index];
        if (quote) {
          if (character === '\\' && index + 1 < input.length) {
            value += input[index + 1];
            index += 2;
            continue;
          }
          if (character === quote) {
            quote = null;
            index += 1;
            continue;
          }
          value += character;
          index += 1;
          continue;
        }
        if (character === ' ') break;
        if (character === "'" || character === '"') {
          quote = character;
          index += 1;
          continue;
        }
        if (character === '\\' && index + 1 < input.length) {
          value += input[index + 1];
          index += 2;
          continue;
        }
        value += character;
        index += 1;
      }
    }
    if (name) values.set(name, value);
  }
  return values;
}

export function connectionKind(deviceUri) {
  const scheme = /^([a-z][a-z0-9+.-]{0,15}):/i.exec(String(deviceUri ?? ''))?.[1]?.toLowerCase();
  if (!scheme) return null;
  return ['ipp', 'ipps', 'http', 'https', 'usb', 'socket', 'lpd', 'dnssd', 'mdns', 'file', 'smb', 'serial', 'parallel', 'implicitclass'].includes(scheme)
    ? scheme
    : 'other';
}

const REASON_TEXT = [
  [/^paused$/, 'キューが一時停止しています。'],
  [/^media-(?:empty|needed)/, '用紙が無いと印刷機が知らせています。'],
  [/^media-jam/, '紙詰まりを印刷機が知らせています。'],
  [/^(?:toner|marker-supply|marker-waste)-(?:low|empty|almost)/, 'インク・トナーなどの消耗品を印刷機が知らせています。'],
  [/^(?:cover|door|interlock)-open/, 'カバーや扉が開いていると印刷機が知らせています。'],
  [/^(?:offline-report|connecting-to-device|shutdown|timed-out)/, '印刷機に繋がっていません（電源・ケーブル・ネットワーク）。'],
  [/^cups-missing-filter/, 'この印刷機の変換部品（ドライバー）が足りません。'],
];

function reasonText(reason) {
  return REASON_TEXT.find(([pattern]) => pattern.test(reason))?.[1] ?? null;
}

export function diagnosisDigest(diagnosis) {
  const material = JSON.stringify({
    queue: diagnosis.queue.toLowerCase(),
    state: diagnosis.state,
    accepting: diagnosis.accepting,
    reasons: [...diagnosis.reasons].sort((left, right) => left.localeCompare(right)),
    jobs: diagnosis.jobs.map((job) => [job.id, job.condition]).sort((a, b) => a[0] - b[0]),
  });
  return sha256(material).slice(0, 32);
}

function findings(diagnosis) {
  const lines = [];
  if (diagnosis.state === 'stopped') lines.push('印刷キューが止まっています。');
  if (diagnosis.message) lines.push(`CUPS が示す理由: ${diagnosis.message}`);
  for (const reason of diagnosis.reasons) {
    const text = reasonText(reason);
    if (text && !lines.includes(text)) lines.push(text);
  }
  if (diagnosis.accepting === false)
    lines.push(`新しい印刷の受付が止まっています${diagnosis.rejectReason ? `（${diagnosis.rejectReason}）` : ''}。`);
  const jobMessages = [...new Set(diagnosis.jobs.map((job) => job.status).filter(Boolean))].slice(0, 3);
  for (const status of jobMessages) lines.push(`仕事に残っている CUPS の知らせ: ${status}`);
  if (diagnosis.jobs.length) {
    const waiting = diagnosis.jobs.filter((job) => job.condition === 'waiting-for-queue').length;
    const held = diagnosis.jobs.filter((job) => job.condition === 'held').length;
    const stopped = diagnosis.jobs.filter((job) => job.condition === 'stopped-with-errors').length;
    lines.push(
      `残っている印刷の仕事が ${diagnosis.jobs.length} 件あります（キューの停止で待っている ${waiting} 件・保留 ${held} 件・誤りで止まった ${stopped} 件）。`,
    );
  }
  if (diagnosis.state !== 'stopped' && diagnosis.accepting === true && !diagnosis.jobs.length)
    lines.push('キューは動いていて、受付も開いています。');
  return lines;
}

function nextSteps(diagnosis) {
  const steps = [];
  const physical = diagnosis.reasons.some((reason) => /^(?:media-|toner|marker|cover|door|interlock|offline|connecting|shutdown|timed-out)/.test(reason));
  const notices = [diagnosis.message, ...diagnosis.jobs.map((job) => job.status)].filter(Boolean).join(' ');
  if (diagnosis.state === 'stopped' || physical || /not responding|unable to|offline|connect/i.test(notices))
    steps.push('先に本人が印刷機の電源・ケーブル・用紙・紙詰まりを確かめてください。Agent は印刷機の中を動かしません。');
  if (diagnosis.state === 'stopped') steps.push('原因を直した後に「キューを再開」すると、残っている仕事が印刷されます。');
  if (diagnosis.accepting === false) steps.push('「受付を再開」すると、新しい印刷を受け付けます。');
  if (diagnosis.jobs.length)
    steps.push('要らない仕事は「仕事を消す」で消せます。消した仕事は戻せないため、本人の確認の後だけ行います。');
  steps.push('直した後は、試し印刷で紙が出る事を確かめます。');
  return steps;
}

export async function resolveScheduler({ server, platform = process.platform, inspect = lstat } = {}) {
  const isSocket = async (candidate) => {
    try {
      return (await inspect(candidate)).isSocket();
    } catch {
      return false;
    }
  };
  if (server !== undefined) {
    if (typeof server !== 'string' || server.length > 300 || server.includes('\0'))
      throw new PrintQueueError('invalid-scheduler', 'CUPS の窓口はこの端末の中だけを指定できます。');
    if (path.isAbsolute(server)) {
      if (await isSocket(server)) return { server, kind: 'socket' };
      throw new PrintQueueError('scheduler-unavailable', 'CUPS の窓口が見つかりません。');
    }
    const loopback = LOOPBACK.exec(server);
    if (loopback && Number(loopback[1]) <= 65535) return { server, kind: 'loopback-tcp' };
    throw new PrintQueueError('invalid-scheduler', 'CUPS の窓口はこの端末の中だけを指定できます。');
  }
  for (const candidate of LOCAL_SOCKETS[platform] ?? [])
    if (await isSocket(candidate)) return { server: candidate, kind: 'socket' };
  throw new PrintQueueError(
    'scheduler-unavailable',
    'この端末で CUPS の窓口が見つかりません。CUPS が入っているか、印刷の機能が動いているかを確かめてください。',
  );
}

async function missingPrograms(inspect, names) {
  const missing = [];
  for (const name of names) {
    try {
      const info = await inspect(PROGRAMS[name]);
      if (!info.isFile() && !info.isSymbolicLink()) missing.push(name);
    } catch {
      missing.push(name);
    }
  }
  return missing;
}

function context({ run = execute, platform = process.platform, server, inspect = lstat, now = () => new Date() } = {}) {
  return { run, platform, server, inspect, now };
}

async function prepare(options, programs) {
  const ctx = context(options);
  if (!SUPPORTED_PLATFORMS.includes(ctx.platform))
    throw new PrintQueueError('unsupported-platform', 'この Agent は Linux と Mac の CUPS だけに対応しています。');
  const scheduler = await resolveScheduler({ server: ctx.server, platform: ctx.platform, inspect: ctx.inspect });
  const missing = await missingPrograms(ctx.inspect, programs);
  if (missing.length)
    throw new PrintQueueError(
      'tools-missing',
      `CUPS の命令が見つかりません（${missing.join('・')}）。Linux では cups-client を入れてください。`,
    );
  return { ...ctx, scheduler };
}

function failure(error, extra = {}) {
  if (error instanceof PrintQueueError) return { status: error.status, message: error.message, writes: 'none', ...extra };
  throw error;
}

async function call(ctx, name, args, commands, timeout) {
  const fullArgs = ['-h', ctx.scheduler.server, ...args];
  commands.push([name, ...args]);
  return ctx.run(PROGRAMS[name], fullArgs, { timeout });
}

async function readQueue(ctx, queue, commands) {
  const running = await call(ctx, 'lpstat', ['-r'], commands, 5_000);
  if (!/scheduler is running/.test(running.stdout))
    throw new PrintQueueError('scheduler-not-running', 'CUPS の印刷の機能が動いていません。');
  const status = await call(ctx, 'lpstat', ['-l', '-p', queue], commands, 5_000);
  const printer = parsePrinterStatus(status.stdout, queue);
  if (status.code !== 0 || !printer.found) {
    if (/invalid destination|unknown destination|not found|does not exist/i.test(`${status.stderr}${status.stdout}`))
      throw new PrintQueueError('queue-not-found', `「${queue}」という印刷キューはこの端末にありません。`);
    throw new PrintQueueError('read-failed', '印刷キューの状態を読めませんでした。');
  }
  const accepting = parseAccepting((await call(ctx, 'lpstat', ['-a', queue], commands, 5_000)).stdout, queue);
  const jobs = parseJobs((await call(ctx, 'lpstat', ['-l', '-o', queue], commands, 8_000)).stdout, queue);
  const options = parseOptions((await call(ctx, 'lpoptions', ['-p', queue], commands, 5_000)).stdout);
  const reasons = (options.get('printer-state-reasons') ?? '')
    .split(',')
    .map((reason) => reason.trim())
    .filter((reason) => KEYWORD.test(reason) && reason !== 'none');
  const stateCode = options.get('printer-state');
  const state = stateCode === '5' ? 'stopped' : stateCode === '4' ? 'processing' : stateCode === '3' ? 'idle' : printer.state;
  const accepted = options.get('printer-is-accepting-jobs');
  const diagnosis = {
    queue,
    state,
    enabled: state === 'unknown' ? null : state !== 'stopped',
    accepting: accepted === 'true' ? true : accepted === 'false' ? false : accepting.accepting,
    reasons: [...new Set([...reasons, ...printer.alerts])].sort((left, right) => left.localeCompare(right)),
    message: printer.message,
    rejectReason: accepting.reason,
    model: clean(options.get('printer-make-and-model'), 120),
    connection: connectionKind(options.get('device-uri')),
    jobs,
  };
  return diagnosis;
}

function publicDiagnosis(diagnosis, ctx) {
  const result = {
    schema: DIAGNOSIS_SCHEMA,
    ...diagnosis,
    findings: findings(diagnosis),
    nextSteps: nextSteps(diagnosis),
    actions: {
      resume: diagnosis.state === 'stopped',
      accept: diagnosis.accepting === false,
      cancelCandidates: diagnosis.jobs.map((job) => job.id),
      testPrint: diagnosis.state !== 'stopped' && diagnosis.accepting === true,
    },
    platform: ctx.platform,
    platformVerified: VERIFIED_PLATFORMS.includes(ctx.platform),
    scheduler: ctx.scheduler.kind,
    checkedAt: ctx.now().toISOString(),
  };
  result.diagnosisId = diagnosisDigest(diagnosis);
  return result;
}

/** Read-only. Returns the queue state, why it stopped, the jobs left and what may be done next. */
export async function diagnoseQueue(queue, options = {}) {
  const commands = [];
  if (!validQueueName(queue)) return { status: 'invalid-queue', message: 'キューの名前を確かめてください。', writes: 'none', commands };
  try {
    const ctx = await prepare(options, ['lpstat', 'lpoptions']);
    const diagnosis = publicDiagnosis(await readQueue(ctx, queue, commands), ctx);
    return { status: 'diagnosed', writes: 'none', diagnosis, commands };
  } catch (error) {
    return failure(error, { commands });
  }
}

/** Read-only list of the local queues and a short state for each. */
export async function listQueues(options = {}) {
  const commands = [];
  try {
    const ctx = await prepare(options, ['lpstat', 'lpoptions']);
    const listed = (await call(ctx, 'lpstat', ['-e'], commands, 5_000)).stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const names = listed.filter((line) => validQueueName(line)).slice(0, 20);
    const skipped = listed.length - names.length;
    const queues = [];
    for (const name of names) {
      try {
        const diagnosis = publicDiagnosis(await readQueue(ctx, name, commands), ctx);
        queues.push({
          queue: name,
          state: diagnosis.state,
          accepting: diagnosis.accepting,
          jobs: diagnosis.jobs.length,
          needsRepair: diagnosis.actions.resume || diagnosis.actions.accept,
        });
      } catch (error) {
        if (!(error instanceof PrintQueueError)) throw error;
        queues.push({ queue: name, state: 'unknown', accepting: null, jobs: 0, needsRepair: false, error: error.status });
      }
    }
    return { status: 'listed', writes: 'none', queues, skipped, commands };
  } catch (error) {
    return failure(error, { commands });
  }
}

function writeFailure(result) {
  const text = `${result.stderr}\n${result.stdout}`;
  if (/forbidden|not authori[sz]ed|authentication|permission|not permitted|unauthori[sz]ed/i.test(text)) return 'permission-denied';
  if (/invalid destination|unknown printer|not found|does not exist/i.test(text)) return 'queue-not-found';
  return 'command-failed';
}

function permissionMessage(platform) {
  return platform === 'darwin'
    ? 'この利用者には印刷キューを動かす権限がありません。Mac の管理者の利用者で動かしてください。'
    : 'この利用者には印刷キューを動かす権限がありません。印刷の管理者の組（lpadmin）に入っている利用者で動かしてください。';
}

async function rediagnose(ctx, queue, expectedDiagnosisId, commands) {
  const before = publicDiagnosis(await readQueue(ctx, queue, commands), ctx);
  if (typeof expectedDiagnosisId !== 'string' || expectedDiagnosisId !== before.diagnosisId)
    throw Object.assign(
      new PrintQueueError('state-changed', '確かめた後にキューの状態が変わりました。もう一度診断してから選んでください。'),
      { before },
    );
  return before;
}

/**
 * Resumes a stopped queue and/or accepts jobs again. Both are reversible and
 * delete nothing. The caller must pass the diagnosisId the person looked at.
 */
export async function repairQueue(queue, { resume = false, accept = false, diagnosisId, ...options } = {}) {
  const commands = [];
  if (!validQueueName(queue)) return { status: 'invalid-queue', message: 'キューの名前を確かめてください。', writes: 'none', commands };
  if (resume !== true && accept !== true)
    return { status: 'nothing-selected', message: '直す操作を選んでください。', writes: 'none', commands };
  let ctx;
  let before;
  try {
    ctx = await prepare(options, ['lpstat', 'lpoptions', 'cupsenable', 'cupsaccept']);
    before = await rediagnose(ctx, queue, diagnosisId, commands);
  } catch (error) {
    return failure(error, { commands, ...(error.before ? { before: error.before } : {}) });
  }
  const operations = [];
  if (resume && before.state === 'stopped') operations.push(['cupsenable', [queue]]);
  if (accept && before.accepting === false) operations.push(['cupsaccept', [queue]]);
  if (!operations.length)
    return { status: 'nothing-to-repair', message: '選んだ操作は要りませんでした。', writes: 'none', before, commands };
  const applied = [];
  for (const [name, args] of operations) {
    let result;
    try {
      result = await call(ctx, name, args, commands, 8_000);
    } catch {
      // The scheduler may have applied the change before the command failed.
      return { status: 'result-unverified', message: '操作の結果を確かめられません。自動でやり直さず、状態を診断し直してください。', writes: 'unknown', before, applied, commands };
    }
    if (result.code !== 0) {
      const status = writeFailure(result);
      return {
        status,
        message: status === 'permission-denied' ? permissionMessage(ctx.platform) : 'CUPS が操作を受け付けませんでした。',
        writes: applied.length ? 'partial' : 'none',
        before,
        applied,
        commands,
      };
    }
    applied.push(name);
  }
  let after;
  try {
    after = publicDiagnosis(await readQueue(ctx, queue, commands), ctx);
  } catch {
    return { status: 'result-unverified', message: '直した後の状態を読めませんでした。', writes: 'queue-state', before, applied, commands };
  }
  const resumed = !resume || before.state !== 'stopped' || after.state !== 'stopped';
  const accepted = !accept || before.accepting !== false || after.accepting === true;
  return {
    status: resumed && accepted ? 'repaired' : 'not-repaired',
    message: resumed && accepted
      ? 'キューを直し、状態を読み戻しました。試し印刷で紙が出る事を確かめてください。'
      : '操作は受け付けられましたが、読み戻した状態が直っていません。印刷機の電源と接続を確かめてください。',
    writes: 'queue-state',
    before,
    after,
    applied,
    commands,
  };
}

export function cancelConfirmation(queue, jobIds) {
  return `cancel ${queue} ${[...jobIds].sort((a, b) => a - b).join(',')}`;
}

/**
 * Deletes print jobs. This cannot be undone, so it runs only with the exact
 * confirmation phrase for the queue and job numbers the person saw.
 */
export async function cancelJobs(queue, { jobIds, confirmation, diagnosisId, ...options } = {}) {
  const commands = [];
  if (!validQueueName(queue)) return { status: 'invalid-queue', message: 'キューの名前を確かめてください。', writes: 'none', commands };
  if (!Array.isArray(jobIds) || !jobIds.length || jobIds.length > 50 || jobIds.some((id) => !Number.isSafeInteger(id) || id < 1) || new Set(jobIds).size !== jobIds.length)
    return { status: 'invalid-jobs', message: '消す仕事の番号を選んでください。', writes: 'none', commands };
  if (confirmation !== cancelConfirmation(queue, jobIds))
    return {
      status: 'confirmation-required',
      message: '仕事を消すと戻せません。消す仕事を本人が確かめた後に、確認の文を付けて実行してください。',
      expectedConfirmation: cancelConfirmation(queue, jobIds),
      writes: 'none',
      commands,
    };
  let ctx;
  let before;
  try {
    ctx = await prepare(options, ['lpstat', 'lpoptions', 'cancel']);
    before = await rediagnose(ctx, queue, diagnosisId, commands);
  } catch (error) {
    return failure(error, { commands, ...(error.before ? { before: error.before } : {}) });
  }
  const present = new Set(before.jobs.map((job) => job.id));
  const unknown = jobIds.filter((id) => !present.has(id));
  if (unknown.length)
    return { status: 'job-not-found', message: `診断に無い仕事は消しません（${unknown.join('・')}）。`, writes: 'none', before, commands };
  const canceled = [];
  for (const id of [...jobIds].sort((a, b) => a - b)) {
    let result;
    try {
      result = await call(ctx, 'cancel', [`${queue}-${id}`], commands, 8_000);
    } catch {
      return { status: 'result-unverified', message: '仕事を消せたかを確かめられません。診断し直してください。', writes: 'unknown', before, canceled, commands };
    }
    if (result.code !== 0) {
      const status = writeFailure(result);
      return {
        status,
        message: status === 'permission-denied' ? permissionMessage(ctx.platform) : 'CUPS が仕事を消す操作を受け付けませんでした。',
        writes: canceled.length ? 'partial' : 'none',
        before,
        canceled,
        commands,
      };
    }
    canceled.push(id);
  }
  let after;
  try {
    after = publicDiagnosis(await readQueue(ctx, queue, commands), ctx);
  } catch {
    return { status: 'result-unverified', message: '消した後の状態を読めませんでした。', writes: 'jobs-deleted', before, canceled, commands };
  }
  const remaining = after.jobs.filter((job) => jobIds.includes(job.id)).map((job) => job.id);
  return {
    status: remaining.length ? 'not-canceled' : 'canceled',
    message: remaining.length ? `消えていない仕事があります（${remaining.join('・')}）。` : `${canceled.length} 件の仕事を消しました。`,
    writes: 'jobs-deleted',
    before,
    after,
    canceled,
    commands,
  };
}

function completedState(text, queue, jobId) {
  const lines = String(text ?? '').split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const header = /^(\S+)-(\d+)\s/.exec(lines[index]);
    if (!header || !sameName(header[1], queue) || Number(header[2]) !== jobId) continue;
    const reasons = [];
    for (let next = index + 1; next < lines.length && /^\s/.test(lines[next]); next += 1) {
      const line = lines[next].trim();
      if (line.startsWith('Alerts:')) reasons.push(...line.slice(7).trim().split(/[\s,]+/).filter((word) => KEYWORD.test(word)));
    }
    if (reasons.some((reason) => /cancel/.test(reason))) return 'canceled';
    if (reasons.some((reason) => /abort/.test(reason))) return 'aborted';
    return 'completed';
  }
  return null;
}

export function testPageText({ queue, nonce, at }) {
  return [
    'Noah print queue test page',
    '',
    `queue: ${queue}`,
    `time: ${at}`,
    `check: noah-test-${nonce}`,
    '',
    'This page was printed by the Noah print-queue recovery agent',
    'to confirm that the queue works again.',
    '',
  ].join('\n');
}

/**
 * Prints one small ASCII test page and waits until CUPS reports the job as
 * finished. Whether paper actually came out is for the person to confirm.
 */
export async function testPrint(
  queue,
  { waitMs = 40_000, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), clock = Date.now, tempDirectory = os.tmpdir(), ...options } = {},
) {
  const commands = [];
  if (!validQueueName(queue)) return { status: 'invalid-queue', message: 'キューの名前を確かめてください。', writes: 'none', commands };
  const limit = Math.min(Math.max(Number(waitMs) || 0, 1_000), MAX_TEST_WAIT_MS);
  let ctx;
  let before;
  try {
    ctx = await prepare(options, ['lpstat', 'lpoptions', 'lp']);
    before = publicDiagnosis(await readQueue(ctx, queue, commands), ctx);
  } catch (error) {
    return failure(error, { commands });
  }
  if (before.state === 'stopped' || before.accepting !== true)
    return { status: 'queue-not-ready', message: 'キューが止まっているか、受付が閉じています。先に直してください。', writes: 'none', before, commands };
  const nonce = randomBytes(4).toString('hex');
  const title = `noah-test-${nonce}`;
  const at = ctx.now().toISOString();
  const directory = await mkdtemp(path.join(tempDirectory, 'noah-print-test-'));
  // The page is not secret; another local user (an admin running lp) may need to read it.
  await chmod(directory, 0o755);
  const file = path.join(directory, `${title}.txt`);
  let jobId = null;
  const started = clock();
  try {
    await writeFile(file, testPageText({ queue, nonce, at }), { mode: 0o644, flag: 'wx' });
    let submitted;
    try {
      submitted = await call(ctx, 'lp', ['-d', queue, '-t', title, '-o', 'job-sheets=none', file], commands, 10_000);
    } catch {
      return { status: 'result-unverified', message: '試し印刷を送れたかを確かめられません。キューを診断し直してください。', writes: 'unknown', title, before, commands };
    }
    const match = /request id is (\S+)-(\d+)\b/.exec(submitted.stdout);
    if (submitted.code !== 0 || !match || !sameName(match[1], queue)) {
      const status = writeFailure(submitted);
      return { status: status === 'command-failed' ? 'print-rejected' : status, message: 'CUPS が試し印刷を受け付けませんでした。', writes: 'none', title, before, commands };
    }
    jobId = Number(match[2]);
    for (;;) {
      const done = completedState(
        (await call(ctx, 'lpstat', ['-l', '-W', 'completed', '-o', queue], commands, 8_000)).stdout,
        queue,
        jobId,
      );
      if (done) {
        const after = publicDiagnosis(await readQueue(ctx, queue, commands), ctx);
        return {
          status: done === 'completed' ? 'printed' : done,
          message:
            done === 'completed'
              ? 'CUPS は試し印刷を印刷機へ送り終えました。紙が出たかを本人が確かめてください。'
              : '試し印刷は印刷されずに終わりました。',
          writes: 'test-page',
          title,
          jobId,
          cupsJobState: done,
          waitedMs: clock() - started,
          outputArrival: 'needs-person-confirmation',
          before,
          after,
          commands,
        };
      }
      const now = publicDiagnosis(await readQueue(ctx, queue, commands), ctx);
      if (now.state === 'stopped')
        return {
          status: 'queue-stopped-again',
          message: '試し印刷の途中でキューがまた止まりました。原因が残っています。印刷機の電源と接続を確かめてください。',
          writes: 'test-page',
          title,
          jobId,
          waitedMs: clock() - started,
          before,
          after: now,
          commands,
        };
      if (clock() - started >= limit)
        return {
          status: 'still-queued',
          message: '試し印刷はまだ終わっていません。少し待ってから診断してください（自動でやり直しません）。',
          writes: 'test-page',
          title,
          jobId,
          waitedMs: clock() - started,
          before,
          after: now,
          commands,
        };
      await sleep(500);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Best-effort, read-only facts about the machine for the record. */
export async function environmentFacts({ run = execute, platform = process.platform, readText = (file) => readFile(file, 'utf8') } = {}) {
  const facts = { platform, platformVerified: VERIFIED_PLATFORMS.includes(platform), os: null, cups: null };
  const attempt = async (program, args) => {
    try {
      const result = await run(program, args, { timeout: 4_000 });
      return result.code === 0 ? clean(result.stdout, 80) : null;
    } catch {
      return null;
    }
  };
  if (platform === 'linux') {
    try {
      facts.os = clean(/^PRETTY_NAME="?([^"\n]*)"?/m.exec(await readText('/etc/os-release'))?.[1] ?? '', 80);
    } catch {
      facts.os = null;
    }
    facts.cups =
      (await attempt('/usr/bin/dpkg-query', ['-W', '-f=${Version}', 'cups-client'])) ??
      (await attempt('/usr/bin/rpm', ['-q', '--qf', '%{VERSION}-%{RELEASE}', 'cups-client'])) ??
      (await attempt('/usr/bin/cups-config', ['--version']));
  } else if (platform === 'darwin') {
    const version = await attempt('/usr/bin/sw_vers', ['-productVersion']);
    facts.os = version ? `macOS ${version}` : null;
    facts.cups = await attempt('/usr/bin/cups-config', ['--version']);
  }
  return facts;
}

/** Builds a record of one repair session from the step results above. */
export function composeRecord({ queue, environment, steps, outputArrival = 'not-confirmed', notes = [] }) {
  const diagnoses = steps.flatMap((step) => [step.result?.diagnosis, step.result?.before, step.result?.after]).filter(Boolean);
  const first = diagnoses[0] ?? null;
  const last = diagnoses.at(-1) ?? null;
  const print = [...steps].reverse().find((step) => step.name === 'test-print')?.result;
  const repaired = last ? last.state !== 'stopped' && last.accepting === true : false;
  const outcome = repaired && print?.status === 'printed'
    ? outputArrival.startsWith('confirmed')
      ? 'repaired-and-verified'
      : 'repaired-awaiting-output-confirmation'
    : repaired
      ? 'repaired-not-verified'
      : 'not-repaired';
  const summarize = (diagnosis) =>
    diagnosis && {
      state: diagnosis.state,
      accepting: diagnosis.accepting,
      reasons: diagnosis.reasons,
      message: scrubAddresses(diagnosis.message),
      rejectReason: scrubAddresses(diagnosis.rejectReason),
      jobs: diagnosis.jobs.map(({ id, condition, reasons, status }) => ({ id, condition, reasons, status: scrubAddresses(status) })),
      diagnosisId: diagnosis.diagnosisId,
    };
  return {
    schema: RECORD_SCHEMA,
    agent: AGENT_ID,
    agentVersion: AGENT_VERSION,
    device: {
      family: 'printer-scanner',
      kind: 'cups-print-queue',
      queue,
      model: first?.model ?? null,
      connection: first?.connection ?? null,
    },
    environment,
    steps: steps.map((step) => ({
      name: step.name,
      at: step.at,
      status: step.result?.status ?? null,
      writes: step.result?.writes ?? null,
      commands: step.result?.commands ?? [],
      ...(step.consent ? { consent: step.consent } : {}),
      ...(step.result?.title ? { title: step.result.title } : {}),
      ...(step.result?.jobId ? { jobId: step.result.jobId } : {}),
      ...(step.result?.canceled ? { canceled: step.result.canceled } : {}),
    })),
    before: summarize(first),
    after: summarize(last),
    verification: {
      stateReadback: last ? (repaired ? 'passed' : 'failed') : 'not-run',
      testPrint: print ? print.status : 'not-run',
      outputArrival,
    },
    outcome,
    notes,
  };
}

/** Structural check used by tests and by the acceptance script. */
export function validateRecord(record) {
  const problems = [];
  if (record?.schema !== RECORD_SCHEMA) problems.push('schema');
  if (record?.agent !== AGENT_ID) problems.push('agent');
  if (!validQueueName(record?.device?.queue)) problems.push('device.queue');
  if (!record?.environment || typeof record.environment.platform !== 'string') problems.push('environment.platform');
  if (!Array.isArray(record?.steps) || !record.steps.length) problems.push('steps');
  for (const step of record?.steps ?? [])
    if (!['list', 'diagnose', 'repair', 'cancel', 'test-print'].includes(step.name) || typeof step.at !== 'string') problems.push('step');
  if (!['passed', 'failed', 'not-run'].includes(record?.verification?.stateReadback)) problems.push('verification.stateReadback');
  if (!['repaired-and-verified', 'repaired-awaiting-output-confirmation', 'repaired-not-verified', 'not-repaired'].includes(record?.outcome))
    problems.push('outcome');
  const text = JSON.stringify(record ?? {});
  if (/\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(text) || /:\/\//.test(text)) problems.push('address-in-record');
  return problems;
}

function parseFlags(args) {
  const flags = { _: [] };
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (!value.startsWith('--')) {
      flags._.push(value);
      continue;
    }
    const name = value.slice(2);
    if (['resume', 'accept', 'apply', 'help'].includes(name)) flags[name] = true;
    else flags[name] = args[++index];
  }
  return flags;
}

const USAGE = `Usage: node recovery.mjs <command> [queue] [options]
  list                                  List local print queues (read-only)
  diagnose <queue>                      Diagnose one queue (read-only)
  repair <queue> --diagnosis <id> [--resume] [--accept]
  cancel <queue> --diagnosis <id> --jobs 3,4 --confirm "cancel <queue> 3,4"
  test-print <queue> [--wait 40]        Print one ASCII test page
  run <queue> [--apply] [--record file] Diagnose, then with --apply repair and test print
Options: --server <local socket path | 127.0.0.1:port>  (default: this machine's CUPS)`;

export async function main(argv = process.argv.slice(2), { print = (text) => console.log(text) } = {}) {
  const flags = parseFlags(argv);
  const [command, queue] = flags._;
  const options = flags.server ? { server: flags.server } : {};
  const show = (value) => print(JSON.stringify(value, null, 2));
  if (!command || flags.help) {
    print(USAGE);
    return command ? 0 : 2;
  }
  if (command === 'list') {
    const result = await listQueues(options);
    show(result);
    return result.status === 'listed' ? 0 : 1;
  }
  if (command === 'diagnose') {
    const result = await diagnoseQueue(queue, options);
    show(result);
    return result.status === 'diagnosed' ? 0 : 1;
  }
  if (command === 'repair') {
    const result = await repairQueue(queue, { ...options, resume: flags.resume === true, accept: flags.accept === true, diagnosisId: flags.diagnosis });
    show(result);
    return result.status === 'repaired' ? 0 : 1;
  }
  if (command === 'cancel') {
    const jobIds = String(flags.jobs ?? '').split(',').filter(Boolean).map(Number);
    const result = await cancelJobs(queue, { ...options, jobIds, confirmation: flags.confirm, diagnosisId: flags.diagnosis });
    show(result);
    return result.status === 'canceled' ? 0 : 1;
  }
  if (command === 'test-print') {
    const result = await testPrint(queue, { ...options, waitMs: Number(flags.wait ?? 40) * 1000 });
    show(result);
    return result.status === 'printed' ? 0 : 1;
  }
  if (command === 'run') {
    const steps = [];
    const at = () => new Date().toISOString();
    const diagnosed = await diagnoseQueue(queue, options);
    steps.push({ name: 'diagnose', at: at(), result: diagnosed });
    if (flags.apply && diagnosed.status === 'diagnosed') {
      const { actions, diagnosisId } = diagnosed.diagnosis;
      if (actions.resume || actions.accept) {
        const repaired = await repairQueue(queue, { ...options, resume: actions.resume, accept: actions.accept, diagnosisId });
        steps.push({ name: 'repair', at: at(), result: repaired, consent: 'cli --apply' });
      }
      steps.push({ name: 'test-print', at: at(), result: await testPrint(queue, options), consent: 'cli --apply' });
    }
    const record = composeRecord({ queue, environment: await environmentFacts(), steps });
    if (flags.record) await writeFile(flags.record, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    show(record);
    return record.outcome.startsWith('repaired') ? 0 : 1;
  }
  print(USAGE);
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(error instanceof Error ? error.message : 'failed');
      process.exitCode = 1;
    },
  );
}
