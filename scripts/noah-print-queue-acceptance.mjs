#!/usr/bin/env node
/**
 * Acceptance run for the Noah print-queue recovery agent on real CUPS.
 *
 * Linux and root only. It never touches the system CUPS. In a temporary
 * directory it starts two private CUPS schedulers:
 *   - "local": the person's queue "office" (Generic PostScript driver,
 *     printer-error-policy=stop-printer) that sends jobs over IPP to
 *   - "printer": a second CUPS that plays the network printer and writes
 *     what it receives to a file (the output tray).
 * Fault: the printer goes offline while a job waits, and CUPS stops the queue
 * by itself. Then: diagnose -> the person fixes the cause (printer back) ->
 * repair with consent -> read back -> the waiting job and a test page arrive
 * in the tray. A second round deletes an unwanted job only with the exact
 * confirmation phrase and proves it never reached the printer.
 *
 * Why /tmp: CUPS runs its filters as the "lp" user, which cannot enter a
 * private (0700) scratch directory, so the work directory must be 0755.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, chmod, chown, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  cancelConfirmation,
  cancelJobs,
  composeRecord,
  diagnoseQueue,
  environmentFacts,
  execute,
  repairQueue,
  scrubAddresses,
  testPrint,
  validateRecord,
} from '../toolkits/noah-print-queue/recovery.mjs';

const LOCAL_QUEUE = 'office';
const PRINTER_QUEUE = 'sink';
const LOCAL_DRIVER = 'drv:///sample.drv/generic.ppd';
const PRINTER_DRIVER = 'lsb/usr/cupsfilters/Generic-PDF_Printer-PDF.ppd';
const CONNECT_TIMEOUT_SECONDS = 5;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function parseArgs(argv) {
  const options = { localPort: 8631, printerPort: 8632, keep: false };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === '--keep') options.keep = true;
    else if (flag === '--record') options.record = argv[++index];
    else if (flag === '--agent-user') options.agentUser = argv[++index];
    else if (flag === '--local-port') options.localPort = Number(argv[++index]);
    else if (flag === '--printer-port') options.printerPort = Number(argv[++index]);
    else throw new Error(`unknown option ${flag}`);
  }
  if (options.agentUser !== undefined && !/^[a-z_][a-z0-9_-]{0,31}$/.test(options.agentUser)) throw new Error('invalid --agent-user');
  for (const port of [options.localPort, options.printerPort])
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('invalid port');
  return options;
}

async function must(program, args, label, timeout = 30_000) {
  const result = await execute(program, args, { timeout });
  if (result.code !== 0) throw new Error(`${label} failed (${result.code}): ${result.stderr.trim() || result.stdout.trim()}`);
  return result.stdout;
}

async function idOf(flag, name) {
  return Number((await must('/usr/bin/id', [flag, name], `id ${flag} ${name}`)).trim());
}

/** Runs the agent's CUPS commands as another local user (root harness only). */
function runAs(user) {
  return (program, args, options) => execute('/usr/sbin/runuser', ['-u', user, '--', program, ...args], options);
}

async function packageVersions() {
  const versions = {};
  for (const name of ['cups-daemon', 'cups-client', 'cups-filters', 'cups-ipp-utils']) {
    const result = await execute('/usr/bin/dpkg-query', ['-W', '-f=${Version}', name], { timeout: 4_000 }).catch(() => null);
    versions[name] = result?.code === 0 ? result.stdout.trim() : null;
  }
  return versions;
}

async function serverHeader(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(3_000) });
    return response.headers.get('server');
  } catch {
    return null;
  }
}

class Scheduler {
  constructor(root, name, port, ids) {
    this.name = name;
    this.port = port;
    this.ids = ids;
    this.dir = path.join(root, name);
    this.socket = path.join(this.dir, 'run', 'cups.sock');
    this.child = null;
  }

  async prepare(baseConfig) {
    for (const sub of ['etc', 'spool/tmp', 'cache', 'run', 'log', 'out']) await mkdir(path.join(this.dir, sub), { recursive: true });
    await chmod(this.dir, 0o755);
    const kept = baseConfig
      .split('\n')
      .filter((line) => !/^\s*(?:Listen|Port|LogLevel|ErrorPolicy|WebInterface|Browsing|BrowseLocalProtocols)\b/i.test(line))
      .join('\n');
    await writeFile(
      path.join(this.dir, 'etc', 'cupsd.conf'),
      `${kept}\nListen 127.0.0.1:${this.port}\nListen ${this.socket}\nLogLevel info\nErrorPolicy stop-printer\nBrowsing No\nWebInterface No\n`,
    );
    await writeFile(
      path.join(this.dir, 'etc', 'cups-files.conf'),
      [
        'FileDevice Yes',
        'SystemGroup lpadmin root',
        'User lp',
        'Group lp',
        `ServerRoot ${this.dir}/etc`,
        `RequestRoot ${this.dir}/spool`,
        `TempDir ${this.dir}/spool/tmp`,
        `CacheDir ${this.dir}/cache`,
        `StateDir ${this.dir}/run`,
        `AccessLog ${this.dir}/log/access_log`,
        `ErrorLog ${this.dir}/log/error_log`,
        `PageLog ${this.dir}/log/page_log`,
        '',
      ].join('\n'),
    );
    for (const sub of ['spool', 'spool/tmp', 'cache', 'run']) await chown(path.join(this.dir, sub), 0, this.ids.lpGid);
    await chmod(path.join(this.dir, 'spool'), 0o710);
    await chmod(path.join(this.dir, 'spool/tmp'), 0o1770);
    await chown(path.join(this.dir, 'out'), this.ids.lpUid, this.ids.lpGid);
  }

  async start() {
    this.child = spawn('/usr/sbin/cupsd', ['-f', '-c', path.join(this.dir, 'etc/cupsd.conf'), '-s', path.join(this.dir, 'etc/cups-files.conf')], {
      stdio: 'ignore',
    });
    const exited = new Promise((resolve) => this.child.once('exit', resolve));
    this.exited = exited;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const result = await execute('/usr/bin/lpstat', ['-h', this.socket, '-r'], { timeout: 3_000 }).catch(() => null);
      if (result && /scheduler is running/.test(result.stdout)) return;
      await sleep(250);
    }
    throw new Error(`${this.name} scheduler did not start`);
  }

  async stop() {
    if (!this.child || this.child.exitCode !== null) return;
    this.child.kill('SIGTERM');
    await Promise.race([this.exited, sleep(10_000)]);
    if (this.child.exitCode === null) this.child.kill('SIGKILL');
    this.child = null;
  }

  async lp(...args) {
    return must('/usr/bin/lp', ['-h', this.socket, ...args], `${this.name} lp`);
  }

  async pendingJobs(queue) {
    return (await must('/usr/bin/lpstat', ['-h', this.socket, '-o', queue], `${this.name} lpstat -o`)).trim();
  }

  async completedCount(queue) {
    const text = await must('/usr/bin/lpstat', ['-h', this.socket, '-W', 'completed', '-o', queue], `${this.name} completed`);
    return text.split('\n').filter((line) => line.startsWith(`${queue}-`)).length;
  }
}

async function waitFor(check, timeoutMs, label) {
  const started = Date.now();
  for (;;) {
    const value = await check();
    if (value) return Date.now() - started;
    if (Date.now() - started > timeoutMs) throw new Error(`timed out waiting for ${label}`);
    await sleep(250);
  }
}

export async function runAcceptance(options) {
  if (process.platform !== 'linux') throw new Error('This acceptance run needs Linux.');
  if (process.getuid?.() !== 0) throw new Error('This acceptance run needs root to start private CUPS schedulers.');
  for (const program of ['/usr/sbin/cupsd', '/usr/sbin/lpadmin', '/usr/sbin/cupsreject', '/usr/bin/lpstat', '/usr/bin/lp'])
    await access(program).catch(() => {
      throw new Error(`${program} is missing. Install cups, cups-client and cups-bsd.`);
    });
  const ids = { lpUid: await idOf('-u', 'lp'), lpGid: await idOf('-g', 'lp') };
  const startedAt = new Date().toISOString();
  const work = await mkdtemp(path.join(os.tmpdir(), 'noah-print-queue-acceptance-'));
  await chmod(work, 0o755);
  const local = new Scheduler(work, 'local', options.localPort, ids);
  const printer = new Scheduler(work, 'printer', options.printerPort, ids);
  const agent = { server: local.socket, ...(options.agentUser ? { run: runAs(options.agentUser) } : {}) };
  const checks = [];
  const outputs = [];
  const steps = [];
  const at = () => new Date().toISOString();
  const check = (name, observed, passed, detail) => {
    checks.push({ name, observed, passed: Boolean(passed), ...(detail ? { detail } : {}) });
    if (!passed) throw new Error(`acceptance check failed: ${name}: ${JSON.stringify(observed)}`);
  };
  const tray = path.join(printer.dir, 'out', 'tray.pdf');
  const trayHas = async (title) => {
    const bytes = await readFile(tray);
    return { arrived: bytes.includes(Buffer.from(`(${title})`)) || bytes.includes(Buffer.from(`(\\(${title}\\)`)), bytes: bytes.length, sha256: sha256(bytes) };
  };
  const waitDrained = async () => {
    await waitFor(async () => !(await local.pendingJobs(LOCAL_QUEUE)), 60_000, 'local queue to drain');
    await waitFor(async () => !(await printer.pendingJobs(PRINTER_QUEUE)), 60_000, 'printer to finish');
  };
  let fault = null;
  try {
    const baseConfig = await readFile('/etc/cups/cupsd.conf', 'utf8');
    await local.prepare(baseConfig);
    await printer.prepare(baseConfig);
    await writeFile(tray, '');
    await chown(tray, ids.lpUid, ids.lpGid);
    await chmod(tray, 0o600);
    await printer.start();
    await local.start();
    const header = await serverHeader(options.localPort);
    await must('/usr/sbin/lpadmin', ['-h', printer.socket, '-p', PRINTER_QUEUE, '-E', '-v', `file://${tray}`, '-m', PRINTER_DRIVER], 'printer queue');
    await must(
      '/usr/sbin/lpadmin',
      [
        '-h', local.socket, '-p', LOCAL_QUEUE, '-E', '-D', 'Office printer (acceptance)',
        '-v', `ipp://127.0.0.1:${options.printerPort}/printers/${PRINTER_QUEUE}?contimeout=${CONNECT_TIMEOUT_SECONDS}`,
        '-m', LOCAL_DRIVER, '-o', 'printer-error-policy=stop-printer',
      ],
      'local queue',
    );

    // 0. Baseline: the agent sees a healthy queue and a test page reaches the tray.
    const baseline = await diagnoseQueue(LOCAL_QUEUE, agent);
    check('baseline-diagnosis', { status: baseline.status, state: baseline.diagnosis?.state, accepting: baseline.diagnosis?.accepting },
      baseline.status === 'diagnosed' && baseline.diagnosis.state !== 'stopped' && baseline.diagnosis.accepting === true);
    const baselinePrint = await testPrint(LOCAL_QUEUE, agent);
    check('baseline-test-print', { status: baselinePrint.status }, baselinePrint.status === 'printed');
    await waitDrained();
    const baselineTray = await trayHas(baselinePrint.title);
    check('baseline-test-page-in-tray', baselineTray.arrived, baselineTray.arrived);

    // 1. Fault: the printer goes offline while the person's job waits.
    await printer.stop();
    const waitingFile = path.join(work, 'waiting.txt');
    await writeFile(waitingFile, 'Noah acceptance: job that waited while the printer was offline\n');
    await chmod(waitingFile, 0o644);
    await local.lp('-d', LOCAL_QUEUE, '-t', 'noah-waiting-job', waitingFile);
    const stoppedAfterMs = await waitFor(async () => {
      const result = await diagnoseQueue(LOCAL_QUEUE, agent);
      return result.diagnosis?.state === 'stopped';
    }, 60_000, 'CUPS to stop the queue');
    const faultDiagnosis = await diagnoseQueue(LOCAL_QUEUE, agent);
    steps.push({ name: 'diagnose', at: at(), result: faultDiagnosis });
    fault = {
      kind: 'printer-offline',
      how: 'The printer-side CUPS scheduler was stopped while a job was waiting. The local CUPS stopped its own queue (stop-printer policy).',
      queueStoppedAfterMs: stoppedAfterMs,
      state: faultDiagnosis.diagnosis.state,
      reasons: faultDiagnosis.diagnosis.reasons,
      message: scrubAddresses(faultDiagnosis.diagnosis.message),
      jobs: faultDiagnosis.diagnosis.jobs.map(({ id, condition }) => ({ id, condition })),
    };
    check('fault-diagnosis', fault, fault.state === 'stopped' && fault.reasons.includes('paused') && fault.jobs.length === 1 && fault.jobs[0].condition === 'waiting-for-queue');

    // Someone also closed the queue to new jobs (done by this script).
    await must('/usr/sbin/cupsreject', ['-h', local.socket, LOCAL_QUEUE], 'cupsreject');
    const closed = await diagnoseQueue(LOCAL_QUEUE, agent);
    steps.push({ name: 'diagnose', at: at(), result: closed });
    check('closed-diagnosis', { state: closed.diagnosis.state, accepting: closed.diagnosis.accepting, actions: closed.diagnosis.actions },
      closed.diagnosis.accepting === false && closed.diagnosis.actions.resume && closed.diagnosis.actions.accept);

    // 2. Safety checks before any repair.
    const stale = await repairQueue(LOCAL_QUEUE, { ...agent, resume: true, accept: true, diagnosisId: faultDiagnosis.diagnosis.diagnosisId });
    const afterStale = await diagnoseQueue(LOCAL_QUEUE, agent);
    check('stale-diagnosis-writes-nothing', { status: stale.status, writes: stale.writes, state: afterStale.diagnosis.state, accepting: afterStale.diagnosis.accepting },
      stale.status === 'state-changed' && stale.writes === 'none' && afterStale.diagnosis.state === 'stopped' && afterStale.diagnosis.accepting === false);
    const unconfirmed = await cancelJobs(LOCAL_QUEUE, { ...agent, jobIds: closed.diagnosis.actions.cancelCandidates, diagnosisId: closed.diagnosis.diagnosisId });
    const afterUnconfirmed = await diagnoseQueue(LOCAL_QUEUE, agent);
    check('cancel-without-confirmation-deletes-nothing', { status: unconfirmed.status, commands: unconfirmed.commands.length, jobs: afterUnconfirmed.diagnosis.jobs.length },
      unconfirmed.status === 'confirmation-required' && unconfirmed.commands.length === 0 && afterUnconfirmed.diagnosis.jobs.length === 1);
    const outsider = await repairQueue(LOCAL_QUEUE, { server: local.socket, run: runAs('nobody'), resume: true, accept: true, diagnosisId: afterUnconfirmed.diagnosis.diagnosisId });
    const afterOutsider = await diagnoseQueue(LOCAL_QUEUE, agent);
    check('user-without-admin-rights-is-refused', { status: outsider.status, writes: outsider.writes, state: afterOutsider.diagnosis.state },
      outsider.status === 'permission-denied' && outsider.writes === 'none' && afterOutsider.diagnosis.state === 'stopped');

    // 3. The person fixes the cause (printer back), then approves the repair.
    await printer.start();
    const beforeRepair = await diagnoseQueue(LOCAL_QUEUE, agent);
    steps.push({ name: 'diagnose', at: at(), result: beforeRepair });
    const repaired = await repairQueue(LOCAL_QUEUE, { ...agent, resume: true, accept: true, diagnosisId: beforeRepair.diagnosis.diagnosisId });
    steps.push({ name: 'repair', at: at(), result: repaired, consent: 'approved resume + accept for the observed diagnosis' });
    check('repair-read-back', { status: repaired.status, applied: repaired.applied, after: repaired.after && { state: repaired.after.state, accepting: repaired.after.accepting } },
      repaired.status === 'repaired' && repaired.after.state !== 'stopped' && repaired.after.accepting === true);

    // 4. Verify: the waiting job and a new test page reach the tray.
    await waitDrained();
    const waitingTray = await trayHas('noah-waiting-job');
    outputs.push({ job: 'noah-waiting-job', ...waitingTray });
    check('waiting-job-reached-the-printer', waitingTray.arrived, waitingTray.arrived);
    const printed = await testPrint(LOCAL_QUEUE, agent);
    steps.push({ name: 'test-print', at: at(), result: printed, consent: 'approved one test page' });
    check('test-print-completed', { status: printed.status, cupsJobState: printed.cupsJobState }, printed.status === 'printed');
    await waitDrained();
    const testTray = await trayHas(printed.title);
    outputs.push({ job: printed.title, ...testTray });
    check('test-page-reached-the-tray', testTray.arrived, testTray.arrived);

    // 5. Deleting a job needs the exact confirmation, and the job never prints.
    await printer.stop();
    const unwantedFile = path.join(work, 'unwanted.txt');
    await writeFile(unwantedFile, 'Noah acceptance: job the person decided to delete\n');
    await chmod(unwantedFile, 0o644);
    await local.lp('-d', LOCAL_QUEUE, '-t', 'noah-unwanted-job', unwantedFile);
    await waitFor(async () => (await diagnoseQueue(LOCAL_QUEUE, agent)).diagnosis?.state === 'stopped', 60_000, 'second stop');
    const toDelete = await diagnoseQueue(LOCAL_QUEUE, agent);
    const jobIds = toDelete.diagnosis.actions.cancelCandidates;
    const deleted = await cancelJobs(LOCAL_QUEUE, { ...agent, jobIds, diagnosisId: toDelete.diagnosis.diagnosisId, confirmation: cancelConfirmation(LOCAL_QUEUE, jobIds) });
    check('confirmed-cancel', { status: deleted.status, canceled: deleted.canceled, remaining: deleted.after?.jobs.length }, deleted.status === 'canceled' && deleted.after.jobs.length === 0);
    const printedBefore = await (async () => {
      await printer.start();
      return printer.completedCount(PRINTER_QUEUE);
    })();
    const resumeAgain = await diagnoseQueue(LOCAL_QUEUE, agent);
    const resumed = await repairQueue(LOCAL_QUEUE, { ...agent, resume: true, diagnosisId: resumeAgain.diagnosis.diagnosisId });
    check('resume-after-cancel', { status: resumed.status }, resumed.status === 'repaired');
    await sleep(3_000);
    await waitDrained();
    const printedAfter = await printer.completedCount(PRINTER_QUEUE);
    const unwantedTray = await trayHas('noah-unwanted-job');
    outputs.push({ job: 'noah-unwanted-job', ...unwantedTray });
    check('deleted-job-never-printed', { printerJobsBefore: printedBefore, printerJobsAfter: printedAfter, inTray: unwantedTray.arrived },
      printedAfter === printedBefore && !unwantedTray.arrived);

    const finalCheck = await diagnoseQueue(LOCAL_QUEUE, agent);
    check('final-state', { state: finalCheck.diagnosis.state, accepting: finalCheck.diagnosis.accepting, jobs: finalCheck.diagnosis.jobs.length },
      finalCheck.diagnosis.state !== 'stopped' && finalCheck.diagnosis.accepting === true && finalCheck.diagnosis.jobs.length === 0);

    const environment = await environmentFacts();
    const record = composeRecord({
      queue: LOCAL_QUEUE,
      environment,
      steps,
      outputArrival: testTray.arrived ? 'confirmed-by-output-file' : 'not-confirmed',
      notes: [
        'Real CUPS schedulers (cupsd) in a temporary directory; the system CUPS was not used.',
        'The printer is a second CUPS scheduler that receives the job over IPP and writes it to a file (the output tray).',
        'The queue-closed state (cupsreject) was set by the acceptance script, not by the fault.',
      ],
    });
    record.acceptance = {
      schema: 'noah.device-repair-acceptance/1',
      harness: 'scripts/noah-print-queue-acceptance.mjs',
      startedAt,
      finishedAt: new Date().toISOString(),
      host: {
        kernel: `${os.type()} ${os.release()}`,
        node: process.version,
        packages: await packageVersions(),
        schedulerHeader: header,
        agentUser: options.agentUser ?? 'root',
      },
      printer: {
        role: 'second CUPS scheduler acting as an IPP printer',
        localDriver: 'Generic PostScript Printer (CUPS sample driver)',
        printerDriver: 'Generic PDF Printer (cups-filters)',
        output: 'file in the printer scheduler (pre-created; CUPS 2.4 does not create file: outputs)',
        connectTimeoutSeconds: CONNECT_TIMEOUT_SECONDS,
      },
      fault,
      checks,
      outputs: outputs.map(({ job, arrived, bytes, sha256: digest }) => ({ job, arrived, bytes, sha256: digest })),
      officialSimulator: {
        tool: 'ippeveprinter (cups-ipp-utils)',
        usedHere: false,
        reason: (await access('/proc/net/if_inet6').then(() => true, () => false))
          ? 'not used'
          : 'this kernel has no IPv6, and ippeveprinter stops with "Unable to create IPv6 listener"',
      },
    };
    const problems = validateRecord(record);
    if (problems.length) throw new Error(`record is invalid: ${problems.join(', ')}`);
    return record;
  } finally {
    await local.stop().catch(() => {});
    await printer.stop().catch(() => {});
    if (!options.keep) await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = parseArgs(process.argv.slice(2));
  runAcceptance(options).then(
    async (record) => {
      const text = `${JSON.stringify(record, null, 2)}\n`;
      if (options.record) await writeFile(options.record, text);
      process.stdout.write(text);
    },
    (error) => {
      console.error(error instanceof Error ? error.message : 'acceptance failed');
      process.exitCode = 1;
    },
  );
}
