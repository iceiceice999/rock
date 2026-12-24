import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inspectNoahPackage } from '../lib/jev-noah-package.ts';
import {
  noahPackageRun, noahRunAfterAttempt, noahRunAsked, noahRunExcerpt, noahRunPersonDone, noahRunWait,
} from '../lib/noah-package-run.ts';

const digest = text => createHash('sha256').update(text).digest('hex');
const agent = {
  kind: 'agent', role: '制作', label: null, pick: null,
  candidates: [{ familyId: 'one', tool: 'write', name: 'one' }],
};
const person = { kind: 'person', role: null, label: '本人の作業', pick: null, candidates: [] };

function fixture() {
  const evidence = ['最初だけの語', '🍏'.repeat(601) + '最終版の結論'].map((text, i) =>
    ({ askId: 'id' + i, state: 'succeeded', text, textSha256: digest(text) }));
  let run = noahPackageRun({
    packageId: 'package', packageRevision: 1, title: '件名', input: {}, steps: [agent, agent, person],
  }, 1);
  let at = 2;
  const ask = askId => noahRunAsked(run, at++, { askId, readOnly: true, sent: '' });
  run = noahRunAfterAttempt(ask('retry'), at++, { state: 'failed', error: 'timeout' });
  for (const item of evidence) {
    run = noahRunAfterAttempt(ask(item.askId), at++, { state: 'succeeded', ...noahRunExcerpt(item.text) });
    run.steps[run.current - 1].output.textSha256 = item.textSha256;
  }
  run = noahRunPersonDone(noahRunWait(run, { reason: 'person' }), at);
  return { run, evidence };
}

void test('checks persisted results by id across retries and a final human step without changing either input', () => {
  const { run, evidence } = fixture();
  run.criteria = ['結論', '最終版'];
  evidence.reverse();
  const before = structuredClone({ run, evidence });
  assert.deepEqual(inspectNoahPackage(run, evidence), { passed: true, reasons: [] });
  assert.deepEqual({ run, evidence }, before);
  for (const step of run.steps) if (step.output) delete step.output.textSha256;
  assert.equal(inspectNoahPackage(run, evidence).passed, true, 'legacy output');
});

void test('explicit criteria apply only to the full last Agent result and never leak text', () => {
  const { run, evidence } = fixture();
  assert.equal(inspectNoahPackage(run, evidence).passed, true);
  for (const criteria of [['最初だけの語'], ['結論', '非公開'], ['  '], [1], '結論']) {
    assert.deepEqual(inspectNoahPackage({ ...run, criteria }, evidence), { passed: false, reasons: ['criteria_not_met'] });
  }
});

void test('requires original evidence once for every successful Agent and validates the full digest when available', () => {
  for (const change of [
    rows => rows.pop(),
    rows => rows.push(rows[0]),
    rows => rows.push({ ...rows[1], askId: 'outside' }),
    rows => { rows[0].state = 'unknown'; },
    rows => { rows[0].text = ' '; },
    rows => { rows[0].text = 'unrelated'; },
    rows => { delete rows[1].textSha256; },
    rows => { rows[1].text += 'changed tail'; rows[1].textSha256 = digest(rows[1].text); },
  ]) {
    const { run, evidence } = fixture();
    change(evidence);
    assert.equal(inspectNoahPackage(run, evidence).passed, false, String(change));
  }
});

void test('rejects incomplete or contradictory checkpoints including a fabricated tool result for a human step', () => {
  for (const change of [
    run => { run.steps = []; run.current = 0; },
    run => { run.stopRequested = true; },
    run => { run.current--; },
    run => { run.state = 'waiting'; },
    run => { run.steps[0].output = null; },
    run => { run.steps[0].output.truncated = true; },
    run => { run.steps[0].attempts[0].state = 'running'; },
    run => { run.steps[0].attempts[0].askId = 'id1'; },
    run => { run.steps[0].attempts.at(-1).candidate = 9; },
    run => { run.steps[1].attempts[0].state = 'unknown'; },
    run => { run.steps[1].output.askId = 'id0'; },
    run => { run.steps[2].state = 'waiting'; },
    run => { run.steps[2].wait = { reason: 'person' }; },
    run => { run.steps[2].output = run.steps[0].output; },
  ]) {
    const { run, evidence } = fixture();
    change(run);
    assert.equal(inspectNoahPackage(run, evidence).passed, false, String(change));
  }
});
