/**
 * Pure parts of the Noah print-queue recovery agent, shared by the CLI, the
 * local tool for the Sky MCP Connector, and the Noah detail page (browser).
 * No Node.js imports here: this file is bundled into the web page.
 */
export const AGENT_ID = 'noah-print-queue-recovery';
export const AGENT_VERSION = '1.0.0';
export const RECORD_SCHEMA = 'noah.device-repair-record/1';
export const DIAGNOSIS_SCHEMA = 'noah.print-queue-diagnosis/1';
/** Platforms where the full diagnose -> repair -> verify run has been accepted. */
export const VERIFIED_PLATFORMS = Object.freeze(['linux']);
export const SUPPORTED_PLATFORMS = Object.freeze(['linux', 'darwin']);

/** The local tool's app id. The connector lists it as `sdk-` + sha256(APP_ID)[0..24]. */
export const APP_ID = 'si.avoado.noah.print-queue';
export const LOCAL_SERVER_ID = 'sdk-c2ce746c7d5ed04510509ace';
export const APP_NAME = 'Noah 印刷キューの復旧';
export const TOOL_NAMES = Object.freeze({
  list: 'print_queue_list',
  diagnose: 'print_queue_diagnose',
  repair: 'print_queue_repair',
  testPrint: 'print_queue_test_print',
  cancel: 'print_queue_cancel_jobs',
});
export const OUTPUT_ARRIVALS = Object.freeze(['confirmed-by-person', 'confirmed-by-output-file', 'reported-missing', 'not-confirmed']);

// Conservative subset of CUPS queue names. A leading letter or digit keeps a
// name from ever being read as a command-line option.
const QUEUE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,126}$/;

export function validQueueName(queue) {
  return typeof queue === 'string' && QUEUE.test(queue);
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

/** The exact phrase the person approves before jobs are deleted. */
export function cancelConfirmation(queue, jobIds) {
  return `cancel ${queue} ${[...jobIds].sort((a, b) => a - b).join(',')}`;
}

/**
 * Builds a record of one repair session from the step results above.
 * @param {{ queue: string, environment: Record<string, unknown>, steps: Array<{ name: string, at: string, result?: any, consent?: string }>, outputArrival?: string, notes?: string[] }} input
 */
export function composeRecord({ queue, environment, steps, outputArrival = 'not-confirmed', notes = [] }) {
  const diagnoses = steps.flatMap((step) => [step.result?.diagnosis, step.result?.before, step.result?.after]).filter(Boolean);
  const first = diagnoses[0] ?? null;
  const last = diagnoses.at(-1) ?? null;
  const print = [...steps].reverse().find((step) => step.name === 'test-print')?.result;
  const repaired = last ? last.state !== 'stopped' && last.accepting === true : false;
  const outcome = repaired && print?.status === 'printed'
    ? outputArrival.startsWith('confirmed')
      ? 'repaired-and-verified'
      : outputArrival === 'reported-missing'
        ? 'repaired-not-verified'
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
  if (!OUTPUT_ARRIVALS.includes(record?.verification?.outputArrival)) problems.push('verification.outputArrival');
  if (!['repaired-and-verified', 'repaired-awaiting-output-confirmation', 'repaired-not-verified', 'not-repaired'].includes(record?.outcome))
    problems.push('outcome');
  const text = JSON.stringify(record ?? {});
  if (/\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(text) || /:\/\//.test(text)) problems.push('address-in-record');
  return problems;
}
