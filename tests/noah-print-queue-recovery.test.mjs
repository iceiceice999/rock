import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as agent from '../toolkits/noah-print-queue/recovery.mjs';
import { APP_ID, APP_NAME, LOCAL_SERVER_ID, TOOL_NAMES, createPrintQueueApp } from '../toolkits/noah-print-queue/app.mjs';
import { createConnector } from '../toolkits/sky-mcp-connector/server.mjs';

const SOCKET = '/run/cups/cups.sock';
const SINCE = 'Fri Dec  4 05:24:55 2026';
const programs = new Set(Object.values(agent.PROGRAMS));
const ENVIRONMENT = Object.freeze({ platform: 'linux', platformVerified: true, os: 'Test Linux', cups: '2.4.7' });

async function inspect(file) {
  if (file === SOCKET) return { isSocket: () => true, isFile: () => false, isSymbolicLink: () => false };
  if (programs.has(file)) return { isSocket: () => false, isFile: () => true, isSymbolicLink: () => false };
  throw Object.assign(new Error('missing'), { code: 'ENOENT' });
}

const stoppedOffice = () => ({
  running: true,
  nextJob: 10,
  queues: {
    office: {
      state: 'stopped',
      message: 'cfFilterChain: pdftops (PID 5160) exited with no errors.',
      accepting: false,
      rejectReason: 'Rejecting Jobs',
      reasons: ['paused'],
      model: 'Brother HL-L2350DW series',
      uri: 'ipp://192.168.1.20:631/ipp/print',
      jobs: [{ id: 2, status: 'The printer is not responding.', reasons: ['printer-stopped'] }],
    },
  },
  completed: [],
  denied: [],
  stopsAgain: false,
  finishesPrinting: true,
});

/** A fake CUPS that answers with the exact text formats of CUPS 2.4 (LC_ALL=C). */
function fakeCups(initial = stoppedOffice()) {
  const state = initial;
  const calls = [];
  const queueBlock = (name, q) => {
    const header =
      q.state === 'stopped'
        ? `printer ${name} disabled since ${SINCE} -\n\t${q.message ?? 'reason unknown'}\n`
        : q.state === 'processing'
          ? `printer ${name} now printing ${name}-${q.jobs[0]?.id ?? 1}.  enabled since ${SINCE}\n${q.message ? `\t${q.message}\n` : ''}`
          : `printer ${name} is idle.  enabled since ${SINCE}\n${q.message ? `\t${q.message}\n` : ''}`;
    return `${header}\tForm mounted:\n\tContent types: any\n\tPrinter types: unknown\n\tDescription: ${name}\n\tAlerts: ${q.reasons.join(' ') || 'none'}\n\tLocation: \n\tConnection: direct\n\tUsers allowed:\n\t\t(all)\n\tForms allowed:\n\t\t(none)\n`;
  };
  const run = async (program, args) => {
    assert.deepEqual(args.slice(0, 2), ['-h', SOCKET], 'every command goes to the local scheduler');
    const name = program.split('/').pop();
    const rest = args.slice(2);
    calls.push([name, ...rest]);
    const missing = (q) => ({ code: 1, stdout: '', stderr: `lpstat: Invalid destination name in list "${q}".\n` });
    if (state.denied.includes(name)) return { code: 1, stdout: '', stderr: `${name}: Operation failed: client-error-forbidden\n` };
    if (name === 'lpstat' && rest[0] === '-r') return { code: 0, stdout: state.running ? 'scheduler is running\n' : 'scheduler is not running\n', stderr: '' };
    if (name === 'lpstat' && rest[0] === '-e') return { code: 0, stdout: Object.keys(state.queues).map((q) => `${q}\n`).join(''), stderr: '' };
    const queueName = rest.at(-1);
    const q = state.queues[queueName];
    if (name === 'lpstat' && rest[0] === '-l' && rest[1] === '-p') return q ? { code: 0, stdout: queueBlock(queueName, q), stderr: '' } : missing(queueName);
    if (name === 'lpstat' && rest[0] === '-a')
      return q
        ? { code: 0, stdout: q.accepting ? `${queueName} accepting requests since ${SINCE}\n` : `${queueName} not accepting requests since ${SINCE} -\n\t${q.rejectReason}\n`, stderr: '' }
        : missing(queueName);
    if (name === 'lpstat' && rest[0] === '-l' && rest[1] === '-o')
      return q
        ? {
            code: 0,
            stdout: q.jobs
              .map((job) => `${queueName}-${job.id}                root              1024   ${SINCE}\n${job.status ? `\tStatus: ${job.status}\n` : ''}\tAlerts: ${job.reasons.join(' ') || 'none'}\n\tqueued for ${queueName}\n`)
              .join(''),
            stderr: '',
          }
        : missing(queueName);
    if (name === 'lpstat' && rest.includes('-W'))
      return {
        code: 0,
        stdout: state.completed
          .filter((job) => job.queue === queueName)
          .map((job) => `${queueName}-${job.id}                root              1024   ${SINCE}\n\tStatus: \n\tAlerts: ${job.reasons.join(' ')}\n\tqueued for ${queueName}\n`)
          .join(''),
        stderr: '',
      };
    if (name === 'lpoptions') {
      if (!q) return { code: 0, stdout: '', stderr: '' };
      const code = { idle: 3, processing: 4, stopped: 5 }[q.state];
      return {
        code: 0,
        stdout: `copies=1 device-uri=${q.uri} finishings=3 job-sheets=none,none printer-info=${queueName} printer-is-accepting-jobs=${q.accepting} printer-location printer-make-and-model='${q.model}' printer-state=${code} printer-state-reasons=${q.reasons.join(',') || 'none'} printer-type=8925260\n`,
        stderr: '',
      };
    }
    if (name === 'cupsenable') {
      q.state = state.stopsAgain ? 'stopped' : 'idle';
      if (!state.stopsAgain) q.reasons = q.reasons.filter((reason) => reason !== 'paused');
      return { code: 0, stdout: '', stderr: '' };
    }
    if (name === 'cupsaccept') {
      q.accepting = true;
      q.rejectReason = null;
      return { code: 0, stdout: '', stderr: '' };
    }
    if (name === 'cancel') {
      const [target] = rest;
      const id = Number(target.slice(target.lastIndexOf('-') + 1));
      const owner = target.slice(0, target.lastIndexOf('-'));
      const jobs = state.queues[owner]?.jobs ?? [];
      const index = jobs.findIndex((job) => job.id === id);
      if (index < 0) return { code: 1, stdout: '', stderr: `cancel: cancel-job failed: Job #${id} does not exist.\n` };
      jobs.splice(index, 1);
      state.completed.push({ queue: owner, id, reasons: ['job-canceled-by-user'] });
      return { code: 0, stdout: '', stderr: '' };
    }
    if (name === 'lp') {
      const destination = rest[rest.indexOf('-d') + 1];
      const target = state.queues[destination];
      if (!target?.accepting) return { code: 1, stdout: '', stderr: `lp: Destination "${destination}" is not accepting jobs.\n` };
      const id = state.nextJob++;
      if (state.finishesPrinting) state.completed.push({ queue: destination, id, reasons: ['job-completed-successfully'] });
      else target.jobs.push({ id, status: null, reasons: ['job-printing'] });
      if (state.stopsAgain) target.state = 'stopped';
      return { code: 0, stdout: `request id is ${destination}-${id} (1 file(s))\n`, stderr: '' };
    }
    throw new Error(`unexpected command ${name} ${rest.join(' ')}`);
  };
  return { state, calls, run, options: { run, inspect, platform: 'linux', environment: ENVIRONMENT } };
}

const writes = (calls) => calls.filter(([name]) => ['cupsenable', 'cupsaccept', 'cancel', 'lp'].includes(name));

void test('parsers read the CUPS 2.4 text formats and keep only the address scheme', () => {
  const stopped = agent.parsePrinterStatus(
    `printer office disabled since ${SINCE} -\n\tThe printer is not responding.\n\tForm mounted:\n\tAlerts: paused\n\tUsers allowed:\n\t\t(all)\n`,
    'office',
  );
  assert.deepEqual(stopped, { found: true, state: 'stopped', message: 'The printer is not responding.', alerts: ['paused'] });
  assert.equal(agent.parsePrinterStatus(`printer office disabled since ${SINCE} -\n\treason unknown\n`, 'office').message, null);
  assert.equal(agent.parsePrinterStatus(`printer office now printing office-5.  enabled since ${SINCE}\n`, 'office').state, 'processing');
  assert.equal(agent.parsePrinterStatus(`printer other is idle.  enabled since ${SINCE}\n`, 'office').found, false);
  assert.deepEqual(agent.parseAccepting(`office not accepting requests since ${SINCE} -\n\tRejecting Jobs\n`, 'office'), { accepting: false, reason: 'Rejecting Jobs' });
  const jobs = agent.parseJobs(
    `office-2nd-7                root              1024   ${SINCE}\n\tAlerts: none\n\tqueued for office-2nd\noffice-3                root              2048   ${SINCE}\n\tStatus: The printer is not responding.\n\tAlerts: printer-stopped\n\tqueued for office\noffice-4    root   10  ${SINCE}\n\tAlerts: job-hold-until-specified\n`,
    'office',
  );
  assert.deepEqual(jobs.map(({ id, condition, status }) => [id, condition, status]), [
    [3, 'waiting-for-queue', 'The printer is not responding.'],
    [4, 'held', null],
  ]);
  const options = agent.parseOptions("device-uri=ipp://10.0.0.5/ipp/print printer-location printer-make-and-model='Generic \\'PS\\' Printer' printer-state=5");
  assert.equal(options.get('printer-make-and-model'), "Generic 'PS' Printer");
  assert.equal(options.get('printer-location'), '');
  assert.equal(agent.connectionKind(options.get('device-uri')), 'ipp');
  assert.equal(agent.connectionKind('smb://user:secret@host/printer'), 'smb');
  assert.equal(agent.scrubAddresses('Unable to connect to 192.168.1.20:631 via ipp://printer.local/ipp'), 'Unable to connect to [address] via [address]');
});

void test('diagnosis explains why the queue stopped, what is left and what the person may do', async () => {
  const cups = fakeCups();
  const result = await agent.diagnoseQueue('office', { ...cups.options, now: () => new Date('2026-12-04T00:00:00Z') });
  assert.equal(result.status, 'diagnosed');
  assert.equal(result.writes, 'none');
  const diagnosis = result.diagnosis;
  assert.equal(diagnosis.state, 'stopped');
  assert.equal(diagnosis.accepting, false);
  assert.deepEqual(diagnosis.reasons, ['paused']);
  assert.equal(diagnosis.model, 'Brother HL-L2350DW series');
  assert.equal(diagnosis.connection, 'ipp');
  assert.ok(!JSON.stringify(diagnosis).includes('192.168.1.20'), 'the device address is not returned');
  assert.deepEqual(diagnosis.jobs.map((job) => [job.id, job.condition]), [[2, 'waiting-for-queue']]);
  assert.ok(diagnosis.findings.includes('印刷キューが止まっています。'));
  assert.ok(diagnosis.findings.some((line) => line.includes('The printer is not responding.')));
  assert.ok(diagnosis.nextSteps[0].includes('電源'));
  assert.deepEqual(diagnosis.actions, { resume: true, accept: true, cancelCandidates: [2], testPrint: false });
  assert.match(diagnosis.diagnosisId, /^[a-f0-9]{32}$/);
  assert.equal(diagnosis.platformVerified, true);
  assert.deepEqual(result.environment, ENVIRONMENT);
  assert.deepEqual(writes(cups.calls), []);
});

void test('the Noah page finds the local tool by the id the connector derives from the app id', () => {
  assert.equal(LOCAL_SERVER_ID, `sdk-${createHash('sha256').update(APP_ID).digest('hex').slice(0, 24)}`);
});

void test('bad names, other platforms and remote schedulers stop before any command runs', async () => {
  for (const name of ['--help', 'a b', '../x', '', 'office;rm', 'x'.repeat(200)]) {
    const cups = fakeCups();
    assert.equal((await agent.diagnoseQueue(name, cups.options)).status, 'invalid-queue');
    assert.equal(cups.calls.length, 0);
  }
  const cups = fakeCups();
  assert.equal((await agent.diagnoseQueue('office', { ...cups.options, platform: 'win32' })).status, 'unsupported-platform');
  for (const server of ['printer.example.com:631', '10.0.0.5:631', 'relative/socket'])
    assert.equal((await agent.diagnoseQueue('office', { ...cups.options, server })).status, 'invalid-scheduler');
  assert.equal((await agent.diagnoseQueue('office', { ...cups.options, inspect: async () => { throw new Error('none'); } })).status, 'scheduler-unavailable');
  assert.equal(cups.calls.length, 0);
  const noScheduler = fakeCups({ ...stoppedOffice(), running: false });
  assert.equal((await agent.diagnoseQueue('office', noScheduler.options)).status, 'scheduler-not-running');
  assert.equal((await agent.diagnoseQueue('nosuch', fakeCups().options)).status, 'queue-not-found');
});

void test('repair needs the diagnosis the person saw, applies only reversible steps and reads the state back', async () => {
  const cups = fakeCups();
  const stale = await agent.repairQueue('office', { ...cups.options, resume: true, accept: true, diagnosisId: '0'.repeat(32) });
  assert.equal(stale.status, 'state-changed');
  assert.equal(stale.writes, 'none');
  assert.deepEqual(writes(cups.calls), []);
  assert.equal((await agent.repairQueue('office', { ...cups.options, diagnosisId: 'x' })).status, 'nothing-selected');

  const { diagnosis } = await agent.diagnoseQueue('office', cups.options);
  const repaired = await agent.repairQueue('office', { ...cups.options, resume: true, accept: true, diagnosisId: diagnosis.diagnosisId });
  assert.equal(repaired.status, 'repaired');
  assert.deepEqual(repaired.applied, ['cupsenable', 'cupsaccept']);
  assert.equal(repaired.after.state, 'idle');
  assert.equal(repaired.after.accepting, true);
  assert.deepEqual(writes(cups.calls), [['cupsenable', 'office'], ['cupsaccept', 'office']]);
  assert.ok(!writes(cups.calls).some(([name]) => name === 'cancel'), 'repair never deletes jobs');

  const again = await agent.repairQueue('office', { ...cups.options, resume: true, diagnosisId: repaired.after.diagnosisId });
  assert.equal(again.status, 'nothing-to-repair');
  assert.equal(writes(cups.calls).length, 2);
});

void test('repair reports missing rights, unknown outcomes and a queue that stops again', async () => {
  const denied = fakeCups({ ...stoppedOffice(), denied: ['cupsenable'] });
  const { diagnosis } = await agent.diagnoseQueue('office', denied.options);
  const refused = await agent.repairQueue('office', { ...denied.options, resume: true, accept: true, diagnosisId: diagnosis.diagnosisId });
  assert.equal(refused.status, 'permission-denied');
  assert.equal(refused.writes, 'none');
  assert.match(refused.message, /lpadmin/);

  const broken = fakeCups();
  const first = await agent.diagnoseQueue('office', broken.options);
  const timeout = async (program, args, options) => {
    if (program.endsWith('cupsenable')) throw Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' });
    return broken.run(program, args, options);
  };
  const unknown = await agent.repairQueue('office', { ...broken.options, run: timeout, resume: true, diagnosisId: first.diagnosis.diagnosisId });
  assert.equal(unknown.status, 'result-unverified');
  assert.equal(unknown.writes, 'unknown');

  const stuck = fakeCups({ ...stoppedOffice(), stopsAgain: true });
  const seen = await agent.diagnoseQueue('office', stuck.options);
  const notFixed = await agent.repairQueue('office', { ...stuck.options, resume: true, diagnosisId: seen.diagnosis.diagnosisId });
  assert.equal(notFixed.status, 'not-repaired');
});

void test('deleting jobs needs the exact confirmation for the observed job numbers', async () => {
  const cups = fakeCups();
  const { diagnosis } = await agent.diagnoseQueue('office', cups.options);
  const base = { ...cups.options, diagnosisId: diagnosis.diagnosisId };
  for (const confirmation of [undefined, '', 'cancel office', 'cancel office 2,3', 'CANCEL office 2', 'はい'])
    assert.equal((await agent.cancelJobs('office', { ...base, jobIds: [2], confirmation })).status, 'confirmation-required');
  assert.equal((await agent.cancelJobs('office', { ...base, jobIds: [], confirmation: 'cancel office ' })).status, 'invalid-jobs');
  assert.equal((await agent.cancelJobs('office', { ...base, jobIds: [99], confirmation: agent.cancelConfirmation('office', [99]) })).status, 'job-not-found');
  assert.deepEqual(writes(cups.calls), [], 'nothing was deleted without the exact confirmation');
  assert.equal(agent.cancelConfirmation('office', [12, 3]), 'cancel office 3,12');
  const deleted = await agent.cancelJobs('office', { ...base, jobIds: [2], confirmation: agent.cancelConfirmation('office', [2]) });
  assert.equal(deleted.status, 'canceled');
  assert.deepEqual(deleted.canceled, [2]);
  assert.deepEqual(writes(cups.calls), [['cancel', 'office-2']]);
  assert.equal(deleted.after.jobs.length, 0);
});

void test('the test page is plain ASCII, needs a working queue and leaves paper confirmation to the person', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'noah-print-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const stopped = fakeCups();
  assert.equal((await agent.testPrint('office', { ...stopped.options, tempDirectory: directory })).status, 'queue-not-ready');
  assert.deepEqual(writes(stopped.calls), []);

  const healthy = fakeCups(stoppedOffice());
  Object.assign(healthy.state.queues.office, { state: 'idle', accepting: true, reasons: [], jobs: [], message: null });
  const printed = await agent.testPrint('office', { ...healthy.options, tempDirectory: directory, sleep: async () => {} });
  assert.equal(printed.status, 'printed');
  assert.equal(printed.outputArrival, 'needs-person-confirmation');
  assert.match(printed.title, /^noah-test-[a-f0-9]{8}$/);
  const lp = writes(healthy.calls).find(([name]) => name === 'lp');
  assert.deepEqual(lp.slice(0, 7), ['lp', '-d', 'office', '-t', printed.title, '-o', 'job-sheets=none']);
  const text = agent.testPageText({ queue: 'office', nonce: 'abcd1234', at: '2026-12-04T00:00:00.000Z' });
  assert.match(text, /^[\x20-\x7e\n]+$/);

  const slow = fakeCups(stoppedOffice());
  Object.assign(slow.state.queues.office, { state: 'idle', accepting: true, reasons: [], jobs: [], message: null });
  slow.state.finishesPrinting = false;
  let now = 0;
  const waiting = await agent.testPrint('office', { ...slow.options, tempDirectory: directory, waitMs: 2_000, clock: () => now, sleep: async () => { now += 600; } });
  assert.equal(waiting.status, 'still-queued');

  const again = fakeCups(stoppedOffice());
  Object.assign(again.state.queues.office, { state: 'idle', accepting: true, reasons: [], jobs: [], message: null });
  again.state.finishesPrinting = false;
  again.state.stopsAgain = true;
  assert.equal((await agent.testPrint('office', { ...again.options, tempDirectory: directory, sleep: async () => {} })).status, 'queue-stopped-again');
});

void test('a session record keeps the model, versions, steps and before/after states without addresses', async () => {
  const cups = fakeCups();
  const at = '2026-12-04T00:00:00.000Z';
  const first = await agent.diagnoseQueue('office', cups.options);
  const repaired = await agent.repairQueue('office', { ...cups.options, resume: true, accept: true, diagnosisId: first.diagnosis.diagnosisId });
  const printed = await agent.testPrint('office', { ...cups.options, sleep: async () => {} });
  const record = agent.composeRecord({
    queue: 'office',
    environment: { platform: 'linux', platformVerified: true, os: 'Ubuntu 24.04.5 LTS', cups: '2.4.7-1.2ubuntu7.14' },
    steps: [
      { name: 'diagnose', at, result: first },
      { name: 'repair', at, result: repaired, consent: 'approved' },
      { name: 'test-print', at, result: printed, consent: 'approved' },
    ],
    outputArrival: 'confirmed-by-person',
  });
  assert.deepEqual(agent.validateRecord(record), []);
  assert.equal(record.outcome, 'repaired-and-verified');
  assert.equal(record.device.model, 'Brother HL-L2350DW series');
  assert.equal(record.before.state, 'stopped');
  assert.equal(record.after.state, 'idle');
  assert.ok(!JSON.stringify(record).includes('192.168.1.20'));
  assert.deepEqual(agent.validateRecord({ ...record, notes: ['printer at 10.0.0.5'] }), ['address-in-record']);
  const unconfirmed = agent.composeRecord({ queue: 'office', environment: record.environment, steps: [{ name: 'test-print', at, result: printed }] });
  assert.equal(unconfirmed.outcome, 'repaired-awaiting-output-confirmation');
});

void test('the committed acceptance record came from a real CUPS run that passed every check', async () => {
  const record = JSON.parse(await readFile(new URL('../docs/noah/device-repair-records/2026-12-04-print-queue-recovery-linux.json', import.meta.url), 'utf8'));
  assert.deepEqual(agent.validateRecord(record), []);
  assert.equal(record.outcome, 'repaired-and-verified');
  assert.equal(record.verification.outputArrival, 'confirmed-by-output-file');
  assert.equal(record.environment.platform, 'linux');
  assert.match(record.environment.cups, /^2\.4\./);
  assert.equal(record.acceptance.host.agentUser === 'root', false, 'the agent ran as a non-root admin user');
  assert.ok(record.acceptance.checks.length >= 16);
  assert.ok(record.acceptance.checks.every((check) => check.passed));
  for (const name of ['cancel-without-confirmation-deletes-nothing', 'user-without-admin-rights-is-refused', 'test-page-reached-the-tray', 'deleted-job-never-printed'])
    assert.ok(record.acceptance.checks.some((check) => check.name === name), name);
});

void test('Noah reaches the agent through the PC connector, and every call needs a one-time approval', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'noah-print-queue-connector-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const registryPath = join(directory, 'registry.json');
  await writeFile(registryPath, JSON.stringify({ schema: 'rockstaros-mcp-registry/1', servers: [] }));
  const discovery = join(directory, 'discovery');
  const cups = fakeCups();
  const runtime = await createPrintQueueApp({ options: cups.options, localToolDirectory: discovery, logger: { warn() {} } }).start();
  t.after(() => runtime.close());
  assert.equal(runtime.localId, LOCAL_SERVER_ID);
  const origin = 'https://avoado.si';
  const connector = await createConnector({ registryPath, port: 0, localToolDirectory: discovery, allowedOrigins: new Set([origin]) });
  t.after(() => new Promise((done) => connector.server.close(done)));
  const base = `http://127.0.0.1:${connector.port}`;
  const { token } = await (await fetch(`${base}/connect`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' })).json();
  const request = (route, body) =>
    fetch(`${base}${route}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Origin: origin, Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const { servers } = await (await request('/servers')).json();
  assert.deepEqual(servers.map((server) => [server.id, server.name]), [[LOCAL_SERVER_ID, APP_NAME]]);
  const { passport } = await (await request(`/servers/${LOCAL_SERVER_ID}/connect`, {})).json();
  assert.deepEqual(passport.tools.map((tool) => tool.name).sort(), Object.values(TOOL_NAMES).sort());
  assert.ok(passport.tools.every((tool) => tool.pricing.model === 'free' && tool.approval === 'required'));

  const call = async (name, args) => {
    const prepared = await (await request(`/servers/${LOCAL_SERVER_ID}/prepare`, { name, arguments: args })).json();
    const response = await request(`/servers/${LOCAL_SERVER_ID}/execute`, { name, arguments: args, approvalToken: prepared.approvalToken, confirmed: true });
    return (await response.json()).result.structuredContent;
  };
  const unapproved = await request(`/servers/${LOCAL_SERVER_ID}/execute`, { name: TOOL_NAMES.repair, arguments: { queue: 'office', diagnosisId: 'x', resume: true }, confirmed: true });
  assert.equal(unapproved.status, 403);
  assert.deepEqual(writes(cups.calls), []);

  const diagnosed = await call(TOOL_NAMES.diagnose, { queue: 'office' });
  assert.equal(diagnosed.status, 'diagnosed');
  const refused = await call(TOOL_NAMES.cancel, { queue: 'office', diagnosisId: diagnosed.diagnosis.diagnosisId, jobIds: [2], confirmation: 'はい' });
  assert.equal(refused.status, 'confirmation-required');
  assert.deepEqual(writes(cups.calls), []);
  const repaired = await call(TOOL_NAMES.repair, { queue: 'office', diagnosisId: diagnosed.diagnosis.diagnosisId, resume: true, accept: true });
  assert.equal(repaired.status, 'repaired');
  assert.deepEqual(writes(cups.calls), [['cupsenable', 'office'], ['cupsaccept', 'office']]);
  const printed = await call(TOOL_NAMES.testPrint, { queue: 'office' });
  assert.equal(printed.status, 'printed');
  assert.equal(printed.outputArrival, 'needs-person-confirmation');
});

void test('the real CUPS acceptance passes when explicitly enabled on Linux as root', { timeout: 300_000 }, async (t) => {
  if (process.env.NOAH_CUPS_LIVE !== '1' || process.platform !== 'linux' || process.getuid?.() !== 0) {
    t.skip('set NOAH_CUPS_LIVE=1 and run as root on Linux with CUPS installed');
    return;
  }
  const { runAcceptance } = await import('../scripts/noah-print-queue-acceptance.mjs');
  const record = await runAcceptance({ localPort: 8641, printerPort: 8642, keep: false });
  assert.equal(record.outcome, 'repaired-and-verified');
  assert.ok(record.acceptance.checks.every((check) => check.passed));
});
