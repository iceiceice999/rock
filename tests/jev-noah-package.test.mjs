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

function fixture(finalText = '🍏'.repeat(601) + '最終版の結論') {
  const evidence = ['最初だけの語', finalText].map((text, i) =>
    ({ askId: 'id' + i, state: 'succeeded', text, textSha256: digest(text) }));
  let run = noahPackageRun({
    packageId: 'package', packageRevision: 1, title: '件名', input: {}, steps: [agent, agent, person],
  }, 1);
  let at = 2;
  const ask = askId => noahRunAsked(run, at++, { askId, readOnly: true, sent: '' });
  run = noahRunAfterAttempt(ask('retry'), at++, { askId: 'retry', state: 'failed', error: 'timeout' });
  for (const item of evidence) {
    run = noahRunAfterAttempt(ask(item.askId), at++, { askId: item.askId, state: 'succeeded', ...noahRunExcerpt(item.text) });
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

void test('row criteria bind every required term to one distinct saved result row', () => {
  const check = (text, criteria) => {
    const { run, evidence } = fixture(text);
    run.criteria = criteria;
    run.steps[1].output = { askId: evidence[1].askId, ...noahRunExcerpt(text), textSha256: digest(text) };
    evidence[1].textSha256 = digest(text);
    return inspectNoahPackage(run, evidence);
  };
  const criteria = ['見積|佐藤|4月5日', '発注|鈴木|4月6日'];
  assert.equal(check('見積 佐藤 4月5日\n発注 鈴木 4月6日', criteria).passed, true);
  assert.equal(check('見積 鈴木 4月5日\n発注 佐藤 4月6日', criteria).passed, false);
  assert.equal(check('見積 佐藤 4月5日', criteria).passed, false);
  assert.equal(check('見積 佐藤 4月5日', ['見積|佐藤|4月5日', '見積|佐藤|4月5日']).passed, false);
  assert.equal(check('見積 佐藤 4月5日', ['見積 || 佐藤']).passed, false);
  assert.equal(check('共通', Array.from({ length: 13 }, (_, i) => `条件${i}`)).passed, false);
  const crowded = Array.from({ length: 11 }, () => `${Array.from({ length: 12 }, (_, i) => `語${i}`).join(' ')} 共通`).join('\n');
  assert.equal(check(crowded, Array.from({ length: 12 }, (_, i) => `語${i}|共通`)).passed, false);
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

void test('同じ課題の初回・一度以上・毎回の合格を分け、工程内の再試行を独立した試験に数えない', async () => {
  const { evaluateNoahPackageTrials: evaluate } = await import('../lib/jev-noah-package.ts');
  const trial = (id, text = '結論') => {
    const { run, evidence } = fixture(text);
    run.criteria = ['結論'];
    run.input = id[1] === '1' ? { sample: id[0], n: 1 } : { n: 1, sample: id[0] };
    for (const step of run.steps) {
      for (const attempt of step.attempts) attempt.askId = id + attempt.askId;
      if (step.output) step.output.askId = id + step.output.askId;
    }
    for (const record of evidence) record.askId = id + record.askId;
    return { run, evidence };
  };
  const changed = trial('c1'), failed = trial('c2');
  changed.evidence[0].text = '変更済み';
  failed.run.state = 'failed';
  assert.deepEqual(evaluate([[trial('a1', '未達'), trial('a2')], [trial('b1'), trial('b2')], [changed, failed]]), {
    cases: 3, k: 2, first: 1 / 3, atLeastOnce: 2 / 3, everyTime: 1 / 3, retried: 6,
    failures: { execution: 1, evidence: 1, criteria: 1 },
  });
  assert.throws(() => evaluate([]), /empty_trials/);
  assert.throws(() => evaluate([[trial('a1'), trial('a1')]]), /reused_attempt/);
  assert.throws(() => evaluate([[trial('a1'), trial('b1')]]), /different_task/);
  assert.throws(() => evaluate([[trial('a1')], []]), /unequal_trial_counts/);
  failed.run.state = 'waiting';
  assert.throws(() => evaluate([[failed]]), /unfinished_trial/);
});
