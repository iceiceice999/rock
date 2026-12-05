// task 128 §3 without a local intake export: captures -> run -> receipts ->
// local 0060 ledger -> machine pre-check -> repository copy. Nothing here
// touches a provider, D1 or a model; the label model is a fixed reply.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createNoahLocalCaptureWriter, familyFileName } from '../scripts/noah-local-capture.mjs';
import {
  assembleNoahLabelCaptures,
  exportNoahLabelLedger,
  NOAH_TOOL_LABELS_SCHEMA,
  precheckNoahLabelLedger,
  runNoahLabelOperator,
  writeNoahLabelLedger,
} from '../scripts/noah-label-agent-tools.mjs';
import { createNoahRuleVerifier, NOAH_LABEL_RULE_VERIFIER_VERSION } from '../lib/noah-label-rule-verifier.ts';

const RULE = NOAH_LABEL_RULE_VERIFIER_VERSION;
const labeled = 'mcp-registry:example/labeled';
const ready = 'mcp-registry:example/ready';
const plain = 'mcp-registry:example/plain';
const summarize = {
  name: 'summarize_topic',
  // A newline in provider prose is scrubbed by the capture writer, as in the patrol.
  description: 'Takes a topic\nand returns a summary.',
  inputSchema: { type: 'object', properties: { topic: { type: 'string', description: 'topic to search' } }, required: ['topic'] },
  readOnly: true,
};
const listing = { name: 'list_items', description: 'Lists every item.', inputSchema: { type: 'object' }, readOnly: true };
const ping = { name: 'ping', description: 'Answers pong.', inputSchema: { type: 'object' }, readOnly: true };
const labelReply = JSON.stringify({ schema: 'noah-label-family-reply/1', tools: [{ toolName: 'summarize_topic', proposal: { schema: 'noah-card/1', consumes: ['topic'], produces: ['summary'] } }] });
const ruleModels = { label: async () => labelReply, verifier: createNoahRuleVerifier() };

async function captured(t) {
  const root = mkdtempSync(join(tmpdir(), 'noah-label-ledger-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const captures = join(root, 'captures');
  const write = createNoahLocalCaptureWriter(captures);
  await write({ familyId: labeled, candidateId: labeled, toolsSha256: 'a'.repeat(64), tools: [summarize, listing] });
  await write({ familyId: ready, candidateId: ready, toolsSha256: 'b'.repeat(64), tools: [summarize] });
  await write({ familyId: plain, candidateId: plain, toolsSha256: 'c'.repeat(64), tools: [ping] });
  const broken = 'mcp-registry:example/broken';
  writeFileSync(join(captures, familyFileName(broken)), JSON.stringify({ schema: 'noah-label-batch/1', batchId: 'x', series: [{ familyId: broken, candidateId: broken, toolsSha256: 'not-a-hash', tools: [] }] }));
  const assembled = assembleNoahLabelCaptures([plain, broken, labeled, 'mcp-registry:example/missing', ready, labeled], captures);
  return { root, captures, assembled, state: join(root, 'state'), ledger: join(root, 'ledger.sqlite') };
}

void test('captures become one strict run, and missing or unreadable captures are listed rather than dropped', async (t) => {
  const { assembled } = await captured(t);
  assert.equal(assembled.population, 5);
  assert.equal(assembled.captured, 3);
  assert.deepEqual(assembled.missing, ['mcp-registry:example/missing']);
  assert.deepEqual(assembled.invalid, ['mcp-registry:example/broken']);
  assert.deepEqual(assembled.run.series.map(({ familyId }) => familyId), [labeled, plain, ready]);
  assert.equal(assembled.run.schema, 'noah-label-export/1');
  assert.equal(assembled.run.series[0].tools.find(({ name }) => name === 'summarize_topic').description, 'Takes a topic and returns a summary.');
});

void test('receipts remember the fixed-rule verifier, and a resume never reuses a receipt from another verifier', async (t) => {
  const { assembled, state } = await captured(t);
  const first = await runNoahLabelOperator(assembled.run, state, { models: ruleModels, verifier: RULE, now: () => 10 });
  assert.deepEqual([first.saved, first.accepted], [3, 2]);
  assert.ok(first.outcomes.every(({ receipt }) => receipt.status !== 'blocked'));
  const again = await runNoahLabelOperator(assembled.run, state, { models: ruleModels, verifier: RULE, now: () => 20 });
  assert.deepEqual([again.saved, again.skipped], [0, 3]);
  const allTrue = async () => JSON.stringify({ schema: 'noah-label-verifier-reply/1', judgments: [{ toolName: 'summarize_topic', input: true, output: true, noInventedWords: true }] });
  const model = await runNoahLabelOperator(assembled.run, state, { models: { label: async () => labelReply, verifier: allTrue }, now: () => 30 });
  assert.equal(model.saved, 3, 'model-verified run does not reuse rule-verified receipts');
  const ruleAgain = await runNoahLabelOperator(assembled.run, state, { models: ruleModels, verifier: RULE, now: () => 40 });
  assert.equal(ruleAgain.skipped, 3, 'rule-verified receipts are still found for a rule-verified resume');
});

void test('the local ledger uses the 0060 table, is idempotent, and is checked again through the production read path', async (t) => {
  const { assembled, state, ledger } = await captured(t);
  await runNoahLabelOperator(assembled.run, state, { models: ruleModels, verifier: RULE, now: () => 10 });
  const summary = await writeNoahLabelLedger(assembled.run, state, ledger, { verifier: RULE });
  assert.deepEqual(summary, { families: 3, withReceipt: 3, missingReceipt: 0, unknownCandidate: 0, rows: 4, accepted: 2, readyFamilies: 1, labeledFamilies: 2 });
  await writeNoahLabelLedger(assembled.run, state, ledger, { verifier: RULE });
  const db = new DatabaseSync(ledger);
  t.after(() => db.close());
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM noah_intake_tool_labels').get().n, 4, 'writing twice keeps one row per tool');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM noah_intake_tool_labels WHERE status='accepted'").get().n, 2);
  assert.equal((await writeNoahLabelLedger(assembled.run, state, ledger, { verifier: null })).missingReceipt, 3, 'model-verified receipts are a different ledger input');

  const report = await precheckNoahLabelLedger(assembled.run, ledger);
  assert.deepEqual(report.counts, { families: 3, ready: 1, partial: 2, missing: 0, stale: 0, labeledFamilies: 2, tools: 4, labeledTools: 2, recheckOk: 2, recheckFailed: 0, graphsBuilt: 1, graphsFailed: 0, graphsWithLinks: 0 });
  assert.deepEqual(report.families.find(({ familyId }) => familyId === ready).graph, { steps: 2, links: 0, consumes: ['topic'], produces: ['summary'] });
  assert.equal(report.versions.ruleVerifier, RULE);

  // A row changed by hand after the run no longer matches its evidence.
  db.prepare("UPDATE noah_intake_tool_labels SET produces='code' WHERE family_id=? AND status='accepted'").run(labeled);
  const tampered = await precheckNoahLabelLedger(assembled.run, ledger);
  assert.equal(tampered.counts.recheckFailed, 1);
  assert.deepEqual(tampered.failures, { evidence_gate_failed: 1 });
});

void test('the repository copy keeps accepted rows with the full tool count, and an existing intake table is never filled in', async (t) => {
  const { assembled, state, ledger, root } = await captured(t);
  await runNoahLabelOperator(assembled.run, state, { models: ruleModels, verifier: RULE, now: () => 10 });
  await writeNoahLabelLedger(assembled.run, state, ledger, { verifier: RULE });
  const copy = await exportNoahLabelLedger(assembled.run, ledger, { verifier: RULE, source: 'fixture' });
  assert.equal(copy.schema, NOAH_TOOL_LABELS_SCHEMA);
  assert.deepEqual(copy.counts, { families: 3, tools: 4, labeledFamilies: 2, readyFamilies: 1, acceptedTools: 2 });
  assert.deepEqual(Object.keys(copy.families), [labeled, ready]);
  assert.deepEqual(copy.population.map(({ familyId, toolCount }) => [familyId, toolCount]), [[labeled, 2], [plain, 1], [ready, 1]], 'the population keeps unlabelled families too');
  assert.equal(copy.families[labeled].toolCount, 2);
  assert.deepEqual(copy.families[labeled].rows.map(({ toolName, status, consumes, produces }) => [toolName, status, consumes, produces]), [['summarize_topic', 'accepted', ['topic'], 'summary']]);
  assert.equal(copy.versions.ruleVerifier, RULE);

  const existing = join(root, 'intake.sqlite');
  const intake = new DatabaseSync(existing);
  intake.exec('CREATE TABLE noah_intake_candidates (id text PRIMARY KEY NOT NULL, name text NOT NULL)');
  intake.close();
  const summary = await writeNoahLabelLedger(assembled.run, state, existing, { verifier: RULE });
  assert.deepEqual([summary.unknownCandidate, summary.rows], [3, 0]);
});
