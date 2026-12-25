// 学習の入口（task 246。設計: docs/noah/model-shelf-design-20261211.md の 3 章と 8.2）。
// T1〜T18 は設計書 3.7 の表の番号。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  EVE_LEARNING_GATE_VERSION,
  EVE_LEARNING_PURPOSE,
  decideLearning,
  decideLearningAll,
  learningBatchDigest,
  readLearningConsent,
  readLearningInstitution,
  readLearningRecord,
} from '../lib/eve-learning-gate.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 11);
const sha = text => createHash('sha256').update(text).digest('hex');
const owner = name => `owner-v1:${sha(name)}`; // 73 文字
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`; // 36 文字
const ME = owner('me');
const OTHER = owner('other');

const record = (extra = {}) => ({
  workId: uuid(1),
  ownerScope: ME,
  stepRef: 'extract',
  shelf: 'earn',
  kind: 'invoice-extract',
  acceptedByJev: true,
  evaluationVersion: 'jev-eval/3',
  fixCount: 0,
  reRequestCount: 0,
  spiderFindings: 0,
  spiderComplete: true,
  modelUnfiltered: false,
  textSha256: sha('redacted text'),
  completedAt: NOW - 10 * DAY,
  ...extra,
});
const consent = (extra = {}) => ({
  id: uuid(100),
  ownerScope: ME,
  purpose: EVE_LEARNING_PURPOSE,
  stepRefs: ['extract', 'classify'],
  startsAt: NOW - 30 * DAY,
  endsAt: NOW + 30 * DAY,
  thirdPartyFree: true,
  revokedAt: null,
  ...extra,
});
const NO_EXAMS = new Set();
const reasonsOf = decision => {
  assert.equal(decision.eligible, false);
  assert.equal(decision.gate, EVE_LEARNING_GATE_VERSION);
  return decision.reasons;
};

// ---------------------------------------------------------------------------
// 設計書 3.7 の T1〜T18
// ---------------------------------------------------------------------------

void test('T1: 全部の条件を満たす記録と同意は通り、consentId が同意の番号', () => {
  const decision = decideLearning(record(), [consent()], NO_EXAMS, NOW);
  assert.deepEqual(decision, { eligible: true, gate: EVE_LEARNING_GATE_VERSION, consentId: uuid(100) });
});

void test('T2: 同意が 1 つも無いと no-consent', () => {
  assert.deepEqual(reasonsOf(decideLearning(record(), [], NO_EXAMS, NOW)), ['no-consent']);
});

void test('T3: 同意が全部取り消されていると consent-revoked', () => {
  const consents = [consent({ revokedAt: NOW - DAY }), consent({ id: uuid(101), revokedAt: NOW - 2 * DAY })];
  assert.deepEqual(reasonsOf(decideLearning(record(), consents, NO_EXAMS, NOW)), ['consent-revoked']);
});

void test('T4: 同意の期間が、記録が終わった時より前に終わっていると consent-expired', () => {
  const consents = [consent({ startsAt: NOW - 60 * DAY, endsAt: NOW - 20 * DAY })];
  assert.deepEqual(reasonsOf(decideLearning(record({ completedAt: NOW - 10 * DAY }), consents, NO_EXAMS, NOW)), ['consent-expired']);
  // 境目: 終わりの時刻ちょうどに終わった記録も、期間の外。
  const edge = [consent({ startsAt: NOW - 60 * DAY, endsAt: NOW + DAY })];
  assert.deepEqual(reasonsOf(decideLearning(record({ completedAt: NOW + DAY }), edge, NO_EXAMS, NOW)), ['consent-expired']);
  // 同意の始まりより前に終わった記録も、期間の外。
  const late = [consent({ startsAt: NOW - 5 * DAY })];
  assert.deepEqual(reasonsOf(decideLearning(record({ completedAt: NOW - 10 * DAY }), late, NO_EXAMS, NOW)), ['consent-expired']);
});

void test('T5: 同意の期間が、今より前に終わっていると consent-expired（記録の時には有効でも）', () => {
  const consents = [consent({ startsAt: NOW - 60 * DAY, endsAt: NOW - 5 * DAY })];
  assert.deepEqual(reasonsOf(decideLearning(record({ completedAt: NOW - 10 * DAY }), consents, NO_EXAMS, NOW)), ['consent-expired']);
  // 今がちょうど終わりの時刻でも通さない。
  const edge = [consent({ endsAt: NOW })];
  assert.deepEqual(reasonsOf(decideLearning(record(), edge, NO_EXAMS, NOW)), ['consent-expired']);
});

void test('T6: 同意はあるが、その工程が対象に無いと step-not-covered（空の対象も同じ）', () => {
  assert.deepEqual(reasonsOf(decideLearning(record({ stepRef: 'format' }), [consent()], NO_EXAMS, NOW)), ['step-not-covered']);
  assert.deepEqual(reasonsOf(decideLearning(record(), [consent({ stepRefs: [] })], NO_EXAMS, NOW)), ['step-not-covered']);
});

void test('T7: 別の人の同意しか無いと no-consent（他人の同意を使わない。owner-mismatch は返さない）', () => {
  const reasons = reasonsOf(decideLearning(record(), [consent({ ownerScope: OTHER })], NO_EXAMS, NOW));
  assert.deepEqual(reasons, ['no-consent']);
  assert.equal(reasons.includes('owner-mismatch'), false);
  // まとめて判定でも同じ。
  const all = decideLearningAll([record()], [consent({ ownerScope: OTHER })], NO_EXAMS, NOW);
  assert.deepEqual(all.decisions[0].decision.reasons, ['no-consent']);
});

void test('T8: thirdPartyFree が false だと third-party-unconfirmed', () => {
  assert.deepEqual(reasonsOf(decideLearning(record(), [consent({ thirdPartyFree: false })], NO_EXAMS, NOW)), ['third-party-unconfirmed']);
});

void test('T9: 検収に通っていないと not-accepted', () => {
  assert.deepEqual(reasonsOf(decideLearning(record({ acceptedByJev: false }), [consent()], NO_EXAMS, NOW)), ['not-accepted']);
});

void test('T10: 手直しが 2 回だと too-many-fixes。境目の 1 回は通る', () => {
  assert.equal(decideLearning(record({ fixCount: 1 }), [consent()], NO_EXAMS, NOW).eligible, true);
  assert.deepEqual(reasonsOf(decideLearning(record({ fixCount: 2 }), [consent()], NO_EXAMS, NOW)), ['too-many-fixes']);
});

void test('T11: 再依頼が 1 回だと re-requested', () => {
  assert.deepEqual(reasonsOf(decideLearning(record({ reRequestCount: 1 }), [consent()], NO_EXAMS, NOW)), ['re-requested']);
});

void test('T12: 健康の記録、顧客対応の本文は excluded-kind', () => {
  for (const kind of ['health-note', 'customer-reply']) {
    assert.deepEqual(reasonsOf(decideLearning(record({ kind }), [consent()], NO_EXAMS, NOW)), ['excluded-kind'], kind);
  }
});

void test('T13: Spider の検査が終わっていないと spider-incomplete（検知 0 でも通さない）', () => {
  assert.deepEqual(reasonsOf(decideLearning(record({ spiderComplete: false, spiderFindings: 0 }), [consent()], NO_EXAMS, NOW)), ['spider-incomplete']);
  // 検査が途中なら、検知の数があっても spider-incomplete だけ。
  assert.deepEqual(reasonsOf(decideLearning(record({ spiderComplete: false, spiderFindings: 3 }), [consent()], NO_EXAMS, NOW)), ['spider-incomplete']);
});

void test('T14: Spider の検知が 1 件だと spider-findings', () => {
  assert.deepEqual(reasonsOf(decideLearning(record({ spiderFindings: 1 }), [consent()], NO_EXAMS, NOW)), ['spider-findings']);
});

void test('T15: 無検閲のモデルだと unfiltered-model', () => {
  assert.deepEqual(reasonsOf(decideLearning(record({ modelUnfiltered: true }), [consent()], NO_EXAMS, NOW)), ['unfiltered-model']);
});

void test('T16: 本文の hash が試験の問いと同じだと exam-overlap', () => {
  const exams = new Set([sha('redacted text'), sha('another exam')]);
  assert.deepEqual(reasonsOf(decideLearning(record(), [consent()], exams, NOW)), ['exam-overlap']);
});

void test('T17: 2 つ以上の条件に落ちると、理由が全部、関数の中の順で並ぶ', () => {
  const exams = new Set([sha('redacted text')]);
  const all = record({
    acceptedByJev: false, fixCount: 2, reRequestCount: 1, kind: 'health-note',
    spiderFindings: 2, modelUnfiltered: true,
  });
  // 同意の理由は 1 つだけ（else if）。対象の同意があって thirdPartyFree が false の時は third-party-unconfirmed。
  assert.deepEqual(reasonsOf(decideLearning(all, [consent({ thirdPartyFree: false })], exams, NOW)), [
    'third-party-unconfirmed', 'not-accepted', 'too-many-fixes', 're-requested', 'excluded-kind',
    'spider-findings', 'unfiltered-model', 'exam-overlap',
  ]);
  assert.deepEqual(reasonsOf(decideLearning({ ...all, spiderComplete: false }, [], exams, NOW)), [
    'no-consent', 'not-accepted', 'too-many-fixes', 're-requested', 'excluded-kind',
    'spider-incomplete', 'unfiltered-model', 'exam-overlap',
  ]);
  assert.deepEqual(reasonsOf(decideLearning(record({ stepRef: 'format', modelUnfiltered: true }), [consent()], NO_EXAMS, NOW)), [
    'step-not-covered', 'unfiltered-model',
  ]);
});

void test('T18: 同じ入力で 2 回呼ぶと同じ結果（乱数・時刻の読み取りを中でしない）', t => {
  const inputs = [
    [record(), [consent()]],
    [record({ fixCount: 3, spiderComplete: false }), [consent({ revokedAt: NOW - DAY })]],
  ];
  // 中で時刻や乱数を読んでいたら、ここで分かる。
  t.mock.method(Date, 'now', () => { throw new Error('Date.now を呼んだ'); });
  t.mock.method(Math, 'random', () => { throw new Error('Math.random を呼んだ'); });
  for (const [r, c] of inputs) {
    const first = decideLearning(r, c, NO_EXAMS, NOW);
    const second = decideLearning(r, c, NO_EXAMS, NOW);
    assert.deepEqual(second, first);
  }
  const a = decideLearningAll([record(), { bad: true }], [consent()], NO_EXAMS, NOW);
  const b = decideLearningAll([record(), { bad: true }], [consent()], NO_EXAMS, NOW);
  assert.deepEqual(b, a);
});

// ---------------------------------------------------------------------------
// C9: 研究機関の入口（設計書 3.8。T19〜T24）
// ---------------------------------------------------------------------------

const institution = (extra = {}) => ({ ref: 'lab-1', granted: true, ...extra });
const BAD_INSTITUTIONS = [
  'lab-1', '', 0, 1, true, false, [], [institution()], {}, new Map(),
  { ref: 'lab-1' }, { granted: true },
  institution({ granted: 1 }), institution({ granted: 'true' }), institution({ granted: null }),
  institution({ extra: true }), institution({ ref: '' }), institution({ ref: 'Lab 1' }), institution({ ref: 'a'.repeat(65) }), institution({ ref: 1 }),
  { ref: 'lab-1', get granted() { return true; } },
];

void test('T19: 研究機関の値が無い（undefined・null）と、T1〜T18 の入力の結果は前と同じ', () => {
  const exams = new Set([sha('redacted text')]);
  const failing = { acceptedByJev: false, fixCount: 2, reRequestCount: 1, kind: 'health-note', spiderFindings: 2, modelUnfiltered: true };
  const passed = { eligible: true, gate: EVE_LEARNING_GATE_VERSION, consentId: uuid(100) };
  const cases = [
    ['T1', record(), [consent()], NO_EXAMS, null],
    ['T2', record(), [], NO_EXAMS, ['no-consent']],
    ['T3', record(), [consent({ revokedAt: NOW - DAY }), consent({ id: uuid(101), revokedAt: NOW - 2 * DAY })], NO_EXAMS, ['consent-revoked']],
    ['T4', record(), [consent({ startsAt: NOW - 60 * DAY, endsAt: NOW - 20 * DAY })], NO_EXAMS, ['consent-expired']],
    ['T4 終わりの境目', record({ completedAt: NOW + DAY }), [consent({ startsAt: NOW - 60 * DAY, endsAt: NOW + DAY })], NO_EXAMS, ['consent-expired']],
    ['T4 始まりの前', record(), [consent({ startsAt: NOW - 5 * DAY })], NO_EXAMS, ['consent-expired']],
    ['T5', record(), [consent({ startsAt: NOW - 60 * DAY, endsAt: NOW - 5 * DAY })], NO_EXAMS, ['consent-expired']],
    ['T5 境目', record(), [consent({ endsAt: NOW })], NO_EXAMS, ['consent-expired']],
    ['T6', record({ stepRef: 'format' }), [consent()], NO_EXAMS, ['step-not-covered']],
    ['T6 空の対象', record(), [consent({ stepRefs: [] })], NO_EXAMS, ['step-not-covered']],
    ['T7', record(), [consent({ ownerScope: OTHER })], NO_EXAMS, ['no-consent']],
    ['T8', record(), [consent({ thirdPartyFree: false })], NO_EXAMS, ['third-party-unconfirmed']],
    ['T9', record({ acceptedByJev: false }), [consent()], NO_EXAMS, ['not-accepted']],
    ['T10 1 回', record({ fixCount: 1 }), [consent()], NO_EXAMS, null],
    ['T10 2 回', record({ fixCount: 2 }), [consent()], NO_EXAMS, ['too-many-fixes']],
    ['T11', record({ reRequestCount: 1 }), [consent()], NO_EXAMS, ['re-requested']],
    ['T12 健康', record({ kind: 'health-note' }), [consent()], NO_EXAMS, ['excluded-kind']],
    ['T12 顧客対応', record({ kind: 'customer-reply' }), [consent()], NO_EXAMS, ['excluded-kind']],
    ['T13', record({ spiderComplete: false }), [consent()], NO_EXAMS, ['spider-incomplete']],
    ['T13 検知あり', record({ spiderComplete: false, spiderFindings: 3 }), [consent()], NO_EXAMS, ['spider-incomplete']],
    ['T14', record({ spiderFindings: 1 }), [consent()], NO_EXAMS, ['spider-findings']],
    ['T15', record({ modelUnfiltered: true }), [consent()], NO_EXAMS, ['unfiltered-model']],
    ['T16', record(), [consent()], exams, ['exam-overlap']],
    ['T17', record(failing), [consent({ thirdPartyFree: false })], exams, [
      'third-party-unconfirmed', 'not-accepted', 'too-many-fixes', 're-requested', 'excluded-kind', 'spider-findings', 'unfiltered-model', 'exam-overlap',
    ]],
    ['T17 同意なし', record({ ...failing, spiderComplete: false }), [], exams, [
      'no-consent', 'not-accepted', 'too-many-fixes', 're-requested', 'excluded-kind', 'spider-incomplete', 'unfiltered-model', 'exam-overlap',
    ]],
    ['T17 工程の外', record({ stepRef: 'format', modelUnfiltered: true }), [consent()], NO_EXAMS, ['step-not-covered', 'unfiltered-model']],
    ['T18', record({ fixCount: 3, spiderComplete: false }), [consent({ revokedAt: NOW - DAY })], NO_EXAMS, ['consent-revoked', 'too-many-fixes', 'spider-incomplete']],
  ];
  for (const [name, r, c, examHashes, reasons] of cases) {
    if (typeof name !== 'string') throw new TypeError('表の 1 列目は、試験の名前の文字列');
    const expected = reasons === null ? passed : { eligible: false, gate: EVE_LEARNING_GATE_VERSION, reasons };
    assert.deepEqual(decideLearning(r, c, examHashes, NOW), expected, name);
    assert.deepEqual(decideLearning(r, c, examHashes, NOW, undefined), expected, `${name} undefined`);
    assert.deepEqual(decideLearning(r, c, examHashes, NOW, null), expected, `${name} null`);
  }
});

void test('T20: 全部の条件を満たす研究機関の記録は、許可があれば通り、無ければ no-institution-grant だけ', () => {
  assert.deepEqual(decideLearning(record(), [consent()], NO_EXAMS, NOW, institution()), { eligible: true, gate: EVE_LEARNING_GATE_VERSION, consentId: uuid(100) });
  assert.deepEqual(reasonsOf(decideLearning(record(), [consent()], NO_EXAMS, NOW, institution({ granted: false }))), ['no-institution-grant']);
});

void test('T21: 機関の許可は、本人の同意の代わりにも、ほかの条件の代わりにもならない', () => {
  const cases = [
    [{}, [], 'no-consent'],
    [{}, [consent({ ownerScope: OTHER })], 'no-consent'],
    [{}, [consent({ revokedAt: NOW - DAY })], 'consent-revoked'],
    [{}, [consent({ endsAt: NOW })], 'consent-expired'],
    [{ stepRef: 'format' }, [consent()], 'step-not-covered'],
    [{}, [consent({ thirdPartyFree: false })], 'third-party-unconfirmed'],
    [{ acceptedByJev: false }, [consent()], 'not-accepted'],
    [{ fixCount: 2 }, [consent()], 'too-many-fixes'],
    [{ reRequestCount: 1 }, [consent()], 're-requested'],
    [{ kind: 'health-note' }, [consent()], 'excluded-kind'],
    [{ spiderComplete: false }, [consent()], 'spider-incomplete'],
    [{ spiderFindings: 1 }, [consent()], 'spider-findings'],
    [{ modelUnfiltered: true }, [consent()], 'unfiltered-model'],
  ];
  for (const [extra, consents, reason] of cases) {
    assert.deepEqual(reasonsOf(decideLearning(record(extra), consents, NO_EXAMS, NOW, institution())), [reason], reason);
  }
  assert.deepEqual(reasonsOf(decideLearning(record(), [consent()], new Set([sha('redacted text')]), NOW, institution())), ['exam-overlap']);
});

void test('T22: 機関の許可が無く、ほかの条件にも落ちると、理由が全部並ぶ（no-institution-grant は最後）', () => {
  const all = record({
    acceptedByJev: false, fixCount: 2, reRequestCount: 1, kind: 'health-note', spiderFindings: 2, modelUnfiltered: true,
  });
  assert.deepEqual(reasonsOf(decideLearning(all, [], new Set([sha('redacted text')]), NOW, institution({ granted: false }))), [
    'no-consent', 'not-accepted', 'too-many-fixes', 're-requested', 'excluded-kind',
    'spider-findings', 'unfiltered-model', 'exam-overlap', 'no-institution-grant',
  ]);
});

void test('T23: 形の違う研究機関の値は読めず、許可が無い物として落ちる', () => {
  assert.deepEqual(readLearningInstitution(institution()), institution());
  assert.deepEqual(readLearningInstitution(institution({ granted: false })), institution({ granted: false }));
  for (const value of [null, undefined]) assert.equal(readLearningInstitution(value), null);
  for (const [i, bad] of BAD_INSTITUTIONS.entries()) {
    assert.equal(readLearningInstitution(bad), null, `${i}`);
    assert.deepEqual(reasonsOf(decideLearning(record(), [consent()], NO_EXAMS, NOW, bad)), ['no-institution-grant'], `${i}`);
  }
});

void test('T24: 研究機関の値を渡しても、同じ入力で 2 回呼ぶと同じ結果', t => {
  t.mock.method(Date, 'now', () => { throw new Error('Date.now を呼んだ'); });
  t.mock.method(Math, 'random', () => { throw new Error('Math.random を呼んだ'); });
  for (const value of [institution(), institution({ granted: false }), 'lab-1']) {
    const first = decideLearning(record({ fixCount: 1 }), [consent()], NO_EXAMS, NOW, value);
    assert.deepEqual(decideLearning(record({ fixCount: 1 }), [consent()], NO_EXAMS, NOW, value), first);
  }
});

// ---------------------------------------------------------------------------
// 同意の有効さ: 記録が終わった時と、今の両方
// ---------------------------------------------------------------------------

void test('取り消した同意と、有効な同意が混ざる時は、有効な同意で通る', () => {
  const consents = [consent({ id: uuid(101), revokedAt: NOW - DAY }), consent({ id: uuid(102) })];
  assert.deepEqual(decideLearning(record(), consents, NO_EXAMS, NOW), { eligible: true, gate: EVE_LEARNING_GATE_VERSION, consentId: uuid(102) });
});

// ---------------------------------------------------------------------------
// 読み取り
// ---------------------------------------------------------------------------

void test('読み取り: 正しい記録と同意は、同じ中身で読める', () => {
  assert.deepEqual(readLearningRecord(record()), record());
  assert.deepEqual(readLearningConsent(consent()), consent());
  assert.deepEqual(readLearningConsent(consent({ revokedAt: NOW, stepRefs: [] })), consent({ revokedAt: NOW, stepRefs: [] }));
});

void test('読み取り: 知らない鍵・欠けた欄は null', () => {
  assert.equal(readLearningRecord({ ...record(), extra: 1 }), null);
  assert.equal(readLearningConsent({ ...consent(), extra: 1 }), null);
  const { kind: _kind, ...noKind } = record();
  assert.equal(readLearningRecord(noKind), null);
  const { revokedAt: _revokedAt, ...noRevoked } = consent();
  assert.equal(readLearningConsent(noRevoked), null);
  for (const value of [null, undefined, 'x', 1, [], [record()], new Map()]) {
    assert.equal(readLearningRecord(value), null);
    assert.equal(readLearningConsent(value), null);
  }
});

void test('読み取り: 長さの違う ownerScope・id・workId は null', () => {
  for (const ownerScope of [ME.slice(1), `${ME}0`, '', 73]) {
    assert.equal(readLearningRecord(record({ ownerScope })), null);
    assert.equal(readLearningConsent(consent({ ownerScope })), null);
  }
  assert.equal(readLearningRecord(record({ workId: uuid(1).slice(1) })), null);
  assert.equal(readLearningConsent(consent({ id: `${uuid(1)}0` })), null);
});

void test('読み取り: 負の数・小数・安全でない整数は null', () => {
  for (const key of ['fixCount', 'reRequestCount', 'spiderFindings', 'completedAt']) {
    for (const bad of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Infinity, '0', null]) {
      assert.equal(readLearningRecord(record({ [key]: bad })), null, `${key}=${bad}`);
    }
  }
  for (const key of ['startsAt', 'endsAt']) assert.equal(readLearningConsent(consent({ [key]: -1 })), null);
  assert.equal(readLearningConsent(consent({ revokedAt: -1 })), null);
});

void test('読み取り: 文字の真偽値・数の真偽値は null', () => {
  for (const key of ['acceptedByJev', 'spiderComplete', 'modelUnfiltered']) {
    for (const bad of ['true', 1, 0, null]) assert.equal(readLearningRecord(record({ [key]: bad })), null, `${key}=${bad}`);
  }
  for (const bad of ['true', 1]) assert.equal(readLearningConsent(consent({ thirdPartyFree: bad })), null);
});

void test('読み取り: 工程の名前・hash・棚・目的・期間の形', () => {
  for (const stepRef of ['', 'Extract', '-extract', 'a'.repeat(65), 'ex tract']) assert.equal(readLearningRecord(record({ stepRef })), null, stepRef);
  assert.notEqual(readLearningRecord(record({ stepRef: 'a'.repeat(64) })), null);
  for (const textSha256 of [sha('x').toUpperCase(), sha('x').slice(1), `${sha('x')}0`]) assert.equal(readLearningRecord(record({ textSha256 })), null);
  assert.equal(readLearningRecord(record({ shelf: 'other' })), null);
  assert.equal(readLearningRecord(record({ evaluationVersion: '' })), null);
  assert.equal(readLearningConsent(consent({ purpose: 'noah-quality-v1' })), null);
  assert.equal(readLearningConsent(consent({ endsAt: NOW - 30 * DAY })), null); // endsAt = startsAt
  assert.equal(readLearningConsent(consent({ endsAt: NOW - 31 * DAY })), null);
  assert.equal(readLearningConsent(consent({ stepRefs: ['extract', 'extract'] })), null);
  assert.equal(readLearningConsent(consent({ stepRefs: ['Extract'] })), null);
  assert.equal(readLearningConsent(consent({ stepRefs: 'extract' })), null);
  const many = Array.from({ length: 64 }, (_, i) => `step-${i}`);
  assert.notEqual(readLearningConsent(consent({ stepRefs: many })), null);
  assert.equal(readLearningConsent(consent({ stepRefs: [...many, 'step-64'] })), null);
  const holey = [];
  holey.length = 1;
  assert.equal(readLearningConsent(consent({ stepRefs: holey })), null);
});

void test('読み取り: 読んだ同意の工程の一覧は、元の配列と切り離される', () => {
  const raw = consent();
  const read = readLearningConsent(raw);
  raw.stepRefs.push('format');
  assert.deepEqual(read.stepRefs, ['extract', 'classify']);
  assert.ok(Object.isFrozen(read.stepRefs));
});

// ---------------------------------------------------------------------------
// まとめて判定
// ---------------------------------------------------------------------------

void test('decideLearningAll: 読めない記録 2 件と同意 1 件を捨てて数え、残りを判定する', () => {
  const values = [
    record(),
    { ...record(), extra: true },
    record({ workId: uuid(2), fixCount: 2 }),
    record({ acceptedByJev: 'true' }),
    record({ workId: uuid(3), ownerScope: OTHER }),
  ];
  const consents = [consent(), { ...consent(), id: 'short' }, consent({ id: uuid(200), ownerScope: OTHER, stepRefs: ['extract'] })];
  const result = decideLearningAll(values, consents, NO_EXAMS, NOW);
  assert.equal(result.unreadableRecords, 2);
  assert.equal(result.unreadableConsents, 1);
  assert.deepEqual(result.decisions, [
    { workId: uuid(1), stepRef: 'extract', decision: { eligible: true, gate: EVE_LEARNING_GATE_VERSION, consentId: uuid(100) } },
    { workId: uuid(2), stepRef: 'extract', decision: { eligible: false, gate: EVE_LEARNING_GATE_VERSION, reasons: ['too-many-fixes'] } },
    { workId: uuid(3), stepRef: 'extract', decision: { eligible: true, gate: EVE_LEARNING_GATE_VERSION, consentId: uuid(200) } },
  ]);
  // 1 件ずつの判定と同じ結果になる。
  const readConsents = consents.map(readLearningConsent).filter(Boolean);
  for (const [i, value] of [values[0], values[2], values[4]].entries()) {
    assert.deepEqual(result.decisions[i].decision, decideLearning(value, readConsents, NO_EXAMS, NOW));
  }
});

void test('decideLearningAll: 10 万件を超える入力と、配列でない入力・おかしな今の時刻は NoahAgentError', () => {
  const big = Array.from({ length: 100_001 }, () => 0);
  assert.throws(() => decideLearningAll(big, [], NO_EXAMS, NOW), NoahAgentError);
  assert.throws(() => decideLearningAll([], big, NO_EXAMS, NOW), NoahAgentError);
  assert.throws(() => decideLearningAll('x', [], NO_EXAMS, NOW), NoahAgentError);
  assert.throws(() => decideLearningAll([], [], NO_EXAMS, -1), NoahAgentError);
  const edge = decideLearningAll(Array.from({ length: 100_000 }, () => 0), [], NO_EXAMS, NOW);
  assert.equal(edge.unreadableRecords, 100_000);
});

// ---------------------------------------------------------------------------
// 束の hash
// ---------------------------------------------------------------------------

void test('learningBatchDigest: 並びを替えても同じ値。辞書順・改行つなぎの SHA-256', async () => {
  const hashes = [sha('c'), sha('a'), sha('b')];
  const digest = await learningBatchDigest(hashes);
  assert.equal(digest, await learningBatchDigest([...hashes].reverse()));
  assert.equal(digest, sha([...hashes].sort((a, b) => a.localeCompare(b, 'en')).join('\n')));
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.notEqual(digest, await learningBatchDigest(hashes.slice(1)));
  assert.deepEqual(hashes, [sha('c'), sha('a'), sha('b')]); // 渡した配列を並べ替えない
});

void test('learningBatchDigest: 空・重なり・形の違う hash は NoahAgentError', async () => {
  await assert.rejects(learningBatchDigest([]), NoahAgentError);
  await assert.rejects(learningBatchDigest([sha('a'), sha('b'), sha('a')]), NoahAgentError);
  await assert.rejects(learningBatchDigest([sha('a').toUpperCase()]), NoahAgentError);
  await assert.rejects(learningBatchDigest(['abc']), NoahAgentError);
});

// ---------------------------------------------------------------------------
// 表の下書き（docs/contracts/eve-learning-v1.sql）
// ---------------------------------------------------------------------------

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch { DatabaseSync = null; }
const SQL = readFileSync(new URL('../docs/contracts/eve-learning-v1.sql', import.meta.url), 'utf8');

void test('表の下書き: 2 回流しても定義が変わらず、設計書 3.5 の CHECK が効く', { skip: DatabaseSync ? false : 'node:sqlite が使えない' }, t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const schema = () => db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  db.exec(SQL);
  const first = schema();
  db.exec(SQL);
  assert.deepEqual(schema(), first);
  assert.deepEqual(first.map(r => r.name), ['eve_learning_batches', 'eve_learning_consents', 'eve_learning_consents_owner', 'eve_learning_decisions']);

  const decision = db.prepare(`INSERT INTO eve_learning_decisions
    (work_id, step_ref, owner_scope, gate_version, eligible, reasons_json, consent_id, text_sha256, object_key, decided_at)
    VALUES (?, 'extract', ?, ?, ?, ?, ?, ?, ?, ?)`);
  // 通った行（consent_id と object_key あり）と、通らなかった行（両方なし）は入る。
  decision.run(uuid(1), ME, EVE_LEARNING_GATE_VERSION, 1, '[]', uuid(100), sha('a'), 'learning/extract/a', NOW);
  decision.run(uuid(2), ME, EVE_LEARNING_GATE_VERSION, 0, '["no-consent"]', null, sha('b'), null, NOW);
  // 通った行に consent_id が無い時は落ちる。
  assert.throws(() => decision.run(uuid(3), ME, EVE_LEARNING_GATE_VERSION, 1, '[]', null, sha('c'), null, NOW), /CHECK constraint failed/);
  // 通らなかった行に consent_id がある時も落ちる。
  assert.throws(() => decision.run(uuid(4), ME, EVE_LEARNING_GATE_VERSION, 0, '[]', uuid(100), sha('d'), null, NOW), /CHECK constraint failed/);
  // 通らなかった行に object_key がある時は落ちる。
  assert.throws(() => decision.run(uuid(5), ME, EVE_LEARNING_GATE_VERSION, 0, '["no-consent"]', null, sha('e'), 'learning/extract/e', NOW), /CHECK constraint failed/);

  const consentRow = db.prepare(`INSERT INTO eve_learning_consents
    (id, owner_scope, purpose, step_refs_json, notice_version, third_party_free, starts_at, ends_at, revoked_at, created_at)
    VALUES (?, ?, ?, '["extract"]', 'notice/1', 1, ?, ?, NULL, ?)`);
  consentRow.run(uuid(100), ME, EVE_LEARNING_PURPOSE, NOW, NOW + DAY, NOW);
  // ends_at <= starts_at の同意は落ちる。
  assert.throws(() => consentRow.run(uuid(101), ME, EVE_LEARNING_PURPOSE, NOW, NOW, NOW), /CHECK constraint failed/);
  assert.throws(() => consentRow.run(uuid(102), ME, EVE_LEARNING_PURPOSE, NOW, NOW - 1, NOW), /CHECK constraint failed/);
  // 目的の違う同意も落ちる。
  assert.throws(() => consentRow.run(uuid(103), ME, 'noah-quality-v1', NOW, NOW + DAY, NOW), /CHECK constraint failed/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM eve_learning_decisions').get().n, 2);
  assert.equal(db.prepare('SELECT count(*) AS n FROM eve_learning_consents').get().n, 1);
});
