// 応募の採点。募集・応募文・採点・台帳は、全部作り物。通信しない。期待の数は、手計算の定数か、この中の別の計算で出す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PROPOSAL_RUBRIC_V1, ProposalScoringError, aggregate, auc, betaQuantile, blindPacket, calibrate, emptyLedger, expireStale, machineGates, markSent, proposeWeights,
  recordRun, setOutcome, summarize, validateRubric, validateSheet,
} from '../lib/noah-proposal-scoring.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts/proposal-scoring.mjs');
const CRITERIA = ['understanding', 'proof', 'risk', 'effort', 'trust', 'next'];
const GATES = ['facts', 'rules', 'asks'];
const WEIGHTS = { understanding: 20, proof: 25, risk: 20, effort: 15, trust: 10, next: 10 };
const SEED = 'made-up-seed-0123456789';
const code = (expected) => (error) => error instanceof ProposalScoringError && error.code === expected && /[ぁ-ん]/u.test(error.message);

const posting = { title: '作り物の募集', body: '表を 1 つ作ってください。', terms: '固定の金額' };
const candidate = (id, more = {}) => ({ id, approach: `${id}-way`, author: `${id}-writer`, text: `${id.length} 番目の作り物の文です。`, ...more });
const okGates = () => ['length', 'off_platform', 'unsupported_claims', 'ai_denial', 'questions'].map((gate) => ({ gate, ok: true, detail: '' }));
const flat = (value) => Object.fromEntries(CRITERIA.map((id) => [id, value]));
const pass = () => Object.fromEntries(GATES.map((id) => [id, true]));

/** 候補の ID で書いた点と順位を、ラベルの採点表に直す。 */
function board(ids, options = {}) {
  const { packet, key } = blindPacket({ runId: 'run-001', posting, candidates: ids.map((id) => candidate(id, { baseline: id === options.baseline })), rubric: PROPOSAL_RUBRIC_V1, seed: SEED });
  const labelOf = Object.fromEntries(Object.entries(key.map).map(([label, id]) => [id, label]));
  const sheet = (judge, points, ranking, gates = {}) => ({
    runId: 'run-001', judge, ranking: ranking.map((id) => labelOf[id]),
    scores: ids.map((id) => ({ label: labelOf[id], criteria: typeof points[id] === 'number' ? flat(points[id]) : points[id], gates: { ...pass(), ...gates[id] }, evidence: '作り物の理由' })),
  });
  const machine = Object.fromEntries(ids.map((id) => [id, okGates()]));
  const run = (sheets, more = {}) => aggregate({ packet, key, sheets, rubric: PROPOSAL_RUBRIC_V1, machine, ...more });
  return { packet, key, sheet, machine, run };
}
const order = (result) => result.table.map((row) => row.candidateId);
const rowOf = (result, id) => result.table.find((row) => row.candidateId === id);

void test('既定の基準は正しい。壊れた基準は誤り', () => {
  validateRubric(PROPOSAL_RUBRIC_V1);
  assert.deepEqual(Object.fromEntries(PROPOSAL_RUBRIC_V1.criteria.map((item) => [item.id, item.weight])), WEIGHTS);
  assert.deepEqual(PROPOSAL_RUBRIC_V1.gates.map((item) => item.id), GATES);
  const changed = (index, more) => ({ ...PROPOSAL_RUBRIC_V1, criteria: PROPOSAL_RUBRIC_V1.criteria.map((item, at) => (at === index ? { ...item, ...more } : item)) });
  assert.throws(() => validateRubric({ ...PROPOSAL_RUBRIC_V1, version: 0 }), code('RUBRIC_VERSION'));
  assert.throws(() => validateRubric(changed(0, { weight: 21 })), code('RUBRIC_WEIGHT'));
  assert.throws(() => validateRubric(changed(0, { weight: 4 })), code('RUBRIC_WEIGHT'));
  assert.throws(() => validateRubric(changed(0, { id: 'proof' })), code('RUBRIC_CRITERIA'));
  assert.throws(() => validateRubric({ ...PROPOSAL_RUBRIC_V1, criteria: PROPOSAL_RUBRIC_V1.criteria.slice(0, 1) }), code('RUBRIC_CRITERIA'));
});

void test('作者を隠す: 同じ seed なら同じ並び。並びは SHA-256 の昇順。seed が違えば並びも違う', () => {
  const candidates = ['alpha', 'bravo', 'charlie', 'delta', 'echo'].map((id) => candidate(id));
  const input = { runId: 'run-001', posting, candidates, rubric: PROPOSAL_RUBRIC_V1 };
  const orderFor = (seed) => candidates.map(({ id }) => [createHash('sha256').update(`${seed}\n${id}`).digest('hex'), id]).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, id]) => id);
  const first = blindPacket({ ...input, seed: SEED });
  assert.deepEqual(blindPacket({ ...input, seed: SEED }), first);
  assert.deepEqual(first.packet.entries.map((entry) => entry.label), ['A', 'B', 'C', 'D', 'E']);
  assert.deepEqual(Object.values(first.key.map), orderFor(SEED));
  const other = 'another-made-up-seed-98765';
  assert.notDeepEqual(orderFor(other), orderFor(SEED));
  assert.deepEqual(Object.values(blindPacket({ ...input, seed: other }).key.map), orderFor(other));
});

void test('作者を隠す: 採点者に渡す物に、ID・やり方・作者・出発点・seed・重みが無い', () => {
  const candidates = [candidate('alpha', { baseline: true, extra: 'alpha-extra' }), candidate('bravo', { answers: ['はい'], attachments: [{ name: '見本', note: '作り物の見本', path: 'bravo-path' }] }), candidate('charlie')]
    .map((item) => ({ ...item, text: '作り物の文です。' }));
  const { packet, key } = blindPacket({ runId: 'run-001', posting: { ...posting, client: 'hidden-client' }, candidates, rubric: PROPOSAL_RUBRIC_V1, seed: SEED });
  const text = JSON.stringify(packet);
  for (const word of [...candidates.flatMap((item) => [item.id, item.approach, item.author]), 'baseline', 'seed', SEED, 'weight', 'hidden-client']) assert.ok(!text.includes(word), word);
  assert.equal(key.candidates.find((item) => item.id === 'alpha').baseline, true);
  assert.equal(key.seed, SEED);
});

void test('作者を隠す: 正しくない入力は誤り', () => {
  const two = [candidate('alpha'), candidate('bravo')];
  const run = (more) => () => blindPacket({ runId: 'run-001', posting, candidates: two, rubric: PROPOSAL_RUBRIC_V1, seed: SEED, ...more });
  assert.throws(run({ runId: 'Run 1' }), code('RUN_ID'));
  assert.throws(run({ seed: 'short' }), code('SEED'));
  assert.throws(run({ posting: { title: '題', body: ' ' } }), code('POSTING'));
  assert.throws(run({ candidates: two.slice(0, 1) }), code('CANDIDATES'));
  assert.throws(run({ candidates: Array.from({ length: 27 }, (_, index) => candidate(`c${index}`)) }), code('CANDIDATES'));
  assert.throws(run({ candidates: [two[0], two[0]] }), code('CANDIDATE_ID'));
  assert.throws(run({ candidates: two.map((item) => ({ ...item, baseline: true })) }), code('BASELINE'));
});

void test('採点表: 足りない・重なる・範囲の外・違う回は誤り', () => {
  const { packet, sheet } = board(['a', 'b', 'c']);
  const good = sheet('judge-one', { a: 5, b: 3, c: 1 }, ['a', 'b', 'c']);
  validateSheet(packet, good);
  const score = (more) => ({ ...good, scores: good.scores.map((item, index) => (index === 0 ? { ...item, ...more } : item)) });
  const cases = [
    ['SHEET_RUN', { ...good, runId: 'run-002' }],
    ['SHEET_JUDGE', { ...good, judge: 'x'.repeat(41) }],
    ['SHEET_JUDGE', { ...good, judge: 'machine' }],
    ['SHEET_RANKING', { ...good, ranking: ['A', 'B'] }],
    ['SHEET_RANKING', { ...good, ranking: ['A', 'B', 'B'] }],
    ['SHEET_RANKING', { ...good, ranking: ['A', 'B', 'Z'] }],
    ['SHEET_SCORES', { ...good, scores: good.scores.slice(1) }],
    ['SHEET_POINT', score({ criteria: { ...flat(3), proof: 6 } })],
    ['SHEET_POINT', score({ criteria: { ...flat(3), proof: 2.5 } })],
    ['SHEET_CRITERIA', score({ criteria: { ...flat(3), extra: 3 } })],
    ['SHEET_GATES', score({ gates: { facts: true, rules: true } })],
    ['SHEET_GATES', score({ gates: { ...pass(), asks: 'yes' } })],
    ['SHEET_EVIDENCE', score({ evidence: 'あ'.repeat(301) })],
  ];
  for (const [expected, bad] of cases) assert.throws(() => validateSheet(packet, bad), code(expected), expected);
  validateSheet(packet, score({ evidence: 'あ'.repeat(300) }));
});

const handSheets = (one) => [one.sheet('judge-one', { a: 5, b: 3, c: 1 }, ['a', 'b', 'c']), one.sheet('judge-two', { a: 4, b: 2, c: 3 }, ['a', 'c', 'b'])];

void test('まとめ: 手計算と同じ', () => {
  const one = board(['a', 'b', 'c'], { baseline: 'b' });
  const result = one.run(handSheets(one));
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} と ${expected}`);
  assert.deepEqual(order(result), ['a', 'b', 'c']);
  assert.deepEqual(['a', 'b', 'c'].map((id) => rowOf(result, id).perJudge.map((item) => item.weighted)), [[100, 80], [60, 40], [20, 60]]);
  assert.deepEqual(['a', 'b', 'c'].map((id) => rowOf(result, id).perJudge.map((item) => item.rank)), [[1, 1], [2, 3], [3, 2]]);
  assert.deepEqual(['a', 'b', 'c'].map((id) => rowOf(result, id).meanWeighted), [90, 50, 40]);
  assert.deepEqual(['a', 'b', 'c'].map((id) => rowOf(result, id).borda), [2, 0.5, 0.5]);
  near(rowOf(result, 'a').meanZ, 1.224744871391589);
  near(rowOf(result, 'b').meanZ, -0.6123724356957945);
  assert.equal(rowOf(result, 'b').meanZ, rowOf(result, 'c').meanZ);
  assert.equal(rowOf(result, 'a').criteria.proof, 4.5);
  assert.equal(result.winner, 'a');
  assert.equal(result.bordaWinner, 'a');
  // 点の順位は 1 人目が 1・2・3、2 人目が 1・3・2。相関は 1 − 6 × (0 + 1 + 1) ÷ (3 × 8) = 0.5。
  near(result.agreement, 0.5);
  assert.deepEqual([result.split, result.inconsistentJudges, result.judges], [false, [], ['judge-one', 'judge-two']]);
  assert.deepEqual(result.baseline, { candidateId: 'b', meanWeighted: 50, rank: 2 });
  assert.equal(result.uplift, 1.8);
  assert.deepEqual(one.run(handSheets(one).reverse()), result);
});

void test('まとめ: 重みが基準ごとに効く', () => {
  const one = board(['a', 'b']);
  const result = one.run([one.sheet('judge-one', { a: { ...flat(0), proof: 4, next: 1 }, b: { ...flat(0), risk: 3, effort: 5 } }, ['b', 'a'])]);
  assert.equal(rowOf(result, 'a').meanWeighted, (25 * 4 + 10 * 1) / 5);
  assert.equal(rowOf(result, 'b').meanWeighted, (20 * 3 + 15 * 5) / 5);
  assert.deepEqual([result.winner, result.agreement, result.baseline, result.uplift], ['b', null, null, null]);
});

void test('まとめ: 厳しい採点者を足しても、順位は変わらない', () => {
  const one = board(['a', 'b', 'c', 'd'], { baseline: 'd' });
  const points = { a: 5, b: 4, c: 3, d: 2 };
  const strict = Object.fromEntries(Object.entries(points).map(([id, value]) => [id, value - 1]));
  const ranking = ['a', 'b', 'c', 'd'];
  const before = one.run([one.sheet('judge-one', points, ranking)]);
  const after = one.run([one.sheet('judge-one', points, ranking), one.sheet('strict', strict, ranking)]);
  assert.deepEqual(order(after), order(before));
  assert.deepEqual(after.table.map((row) => row.meanZ), before.table.map((row) => row.meanZ));
});

void test('まとめ: 全員に同じ点を付けた採点者は、そろえた点が 0', () => {
  const one = board(['a', 'b', 'c']);
  const result = one.run([one.sheet('judge-one', { a: 3, b: 3, c: 3 }, ['c', 'b', 'a'])]);
  assert.deepEqual(result.table.map((row) => row.meanZ), [0, 0, 0]);
  assert.deepEqual(order(result), ['c', 'b', 'a']);
});

void test('門: 機械でも採点者 1 人でも、外れた案は選ばない。全員が外れたら null', () => {
  const one = board(['a', 'b', 'c'], { baseline: 'b' });
  const failed = okGates().map((item) => (item.gate === 'ai_denial' ? { ...item, ok: false } : item));
  const byMachine = one.run(handSheets(one), { machine: { ...one.machine, a: failed } });
  assert.equal(byMachine.winner, 'b');
  assert.deepEqual(order(byMachine), ['b', 'c', 'a']);
  assert.deepEqual(rowOf(byMachine, 'a').gateFailures, [{ source: 'machine', gate: 'ai_denial' }]);
  // 出発点の順位は、門で外れた案も入れて数える。
  assert.deepEqual([byMachine.baseline.rank, byMachine.uplift], [2, 1]);

  const [first] = handSheets(one);
  const byJudge = one.run([first, one.sheet('judge-two', { a: 4, b: 2, c: 3 }, ['a', 'c', 'b'], { a: { facts: false } })]);
  assert.equal(byJudge.winner, 'b');
  assert.deepEqual(rowOf(byJudge, 'a').gateFailures, [{ source: 'judge-two', gate: 'facts' }]);

  const none = one.run(handSheets(one), { machine: { a: failed, b: failed, c: failed } });
  assert.deepEqual([none.winner, none.bordaWinner, none.split, none.uplift], [null, null, false, null]);
});

void test('まとめ: 機械の門の結果が無い・同じ採点者が 2 枚・版が違う時は誤り', () => {
  const one = board(['a', 'b', 'c']);
  const sheets = handSheets(one);
  const { a: _a, ...missing } = one.machine;
  assert.throws(() => one.run(sheets, { machine: missing }), code('MACHINE'));
  assert.throws(() => one.run(sheets, { machine: { ...one.machine, a: [] } }), code('MACHINE'));
  assert.throws(() => one.run([sheets[0], sheets[0]]), code('SHEETS'));
  assert.throws(() => one.run([]), code('SHEETS'));
  assert.throws(() => one.run(sheets, { rubric: { ...PROPOSAL_RUBRIC_V1, version: 2 } }), code('RUBRIC_VERSION'));
});

void test('一致: 同じ順は 1、逆の順は −1 で割れた印。順位と点の食い違いも出す', () => {
  const one = board(['a', 'b', 'c']);
  const same = one.run([one.sheet('judge-one', { a: 5, b: 3, c: 1 }, ['a', 'b', 'c']), one.sheet('judge-two', { a: 4, b: 3, c: 2 }, ['a', 'b', 'c'])]);
  assert.deepEqual([same.agreement, same.split], [1, false]);
  const opposite = one.run([one.sheet('judge-one', { a: 5, b: 3, c: 1 }, ['a', 'b', 'c']), one.sheet('judge-two', { a: 1, b: 3, c: 5 }, ['c', 'b', 'a'])]);
  assert.deepEqual([opposite.agreement, opposite.split], [-1, true]);
  const crossed = one.run([one.sheet('judge-one', { a: 5, b: 3, c: 1 }, ['c', 'b', 'a'])]);
  assert.deepEqual(crossed.inconsistentJudges, ['judge-one']);
  assert.deepEqual([crossed.winner, crossed.bordaWinner, crossed.agreement, crossed.split], ['a', 'c', null, true]);
});

const EMPTY_FACTS = { allowedPhrases: [] };
const gatesOf = (text, facts = EMPTY_FACTS, more = {}, questions) => Object.fromEntries(machineGates({ text, ...more }, { questions }, facts).map((item) => [item.gate, item]));

void test('機械の門: いつも 5 つを同じ順で返す。長さ', () => {
  assert.deepEqual(machineGates({ text: '作り物です。' }, {}, EMPTY_FACTS).map((item) => [item.gate, item.ok]), [['length', true], ['off_platform', true], ['unsupported_claims', true], ['ai_denial', true], ['questions', true]]);
  assert.equal(gatesOf('あ'.repeat(5000)).length.ok, true);
  assert.equal(gatesOf('あ'.repeat(5001)).length.ok, false);
  assert.equal(gatesOf('  ').length.ok, false);
});

void test('機械の門: 売り場の外の連絡', () => {
  for (const text of [
    "Let's hop on a quick call.", 'We can hop on a call.', 'Please schedule a call.', 'Two phone calls are enough.', 'Find me on WhatsApp.', 'My whats app is open.', 'Use Google Meet.', 'Write to someone@example.com today.',
    'Reach me at +00 (000) 000-0000.', '０００-００００-００００ です。', 'お電話ください。', '面談できます。', 'LINEで話しましょう。',
  ]) assert.equal(gatesOf(text).off_platform.ok, false, text);
  for (const text of [
    'A clear call to action.', 'The so-called fix.', 'I recall the brief.', 'I will call the API.', 'You get 28 slides within 24 hours.', 'onlineで納品します。', 'I deliver by 2027-01-10 10:00.', 'Budget 10,000 and 3 pages.',
  ]) assert.equal(gatesOf(text).off_platform.ok, true, text);
});

void test('機械の門: 経歴に無い実績', () => {
  const claim = 'I have 10+ years of experience.';
  const failed = gatesOf(claim).unsupported_claims;
  assert.equal(failed.ok, false);
  assert.match(failed.detail, /10\+ years/u);
  assert.equal(gatesOf(claim, { allowedPhrases: ['10+ Years of Experience'] }).unsupported_claims.ok, true);
  for (const text of ['Hello,12 clients trust me.', '1,000 projects done.', 'A 5-star seller.', 'Top rated.', '100% job success.', 'An award-winning team.', '10年以上の経験があります。', '実績 300件です。', '満足度 98%です。']) assert.equal(gatesOf(text).unsupported_claims.ok, false, text);
  for (const text of ['You get 28 slides.', 'It has 3 pages.', 'I reply within 24 hours.', 'Work can start in 5 starting steps.']) assert.equal(gatesOf(text).unsupported_claims.ok, true, text);
  // 数の一部だけが同じ言い回しは、裏付けにならない。
  assert.equal(gatesOf('5 years of work', { allowedPhrases: ['15 years of work'] }).unsupported_claims.ok, false);
  assert.equal(gatesOf('9,000 clients', { allowedPhrases: ['1,000 clients'] }).unsupported_claims.ok, false);
  // 1 つに裏付けがあっても、もう 1 つに無ければ通らない。
  assert.equal(gatesOf('10+ years and 40 clients', { allowedPhrases: ['10+ years of experience'] }).unsupported_claims.ok, false);
});

void test('機械の門: AI を使わないと言う文', () => {
  for (const text of ["I don't use AI.", 'I don’t use AI.', 'No AI here.', 'Made without using AI.', 'We will not use AI.', '100% human work.', 'Hand-written copy.', 'Done entirely by hand.', 'AIは使いません。', '手作業のみです。']) assert.equal(gatesOf(text).ai_denial.ok, false, text);
  for (const text of ['I use AI and check each number.', 'AIを使い、人が確かめます。', 'A rain-proof plan.']) assert.equal(gatesOf(text).ai_denial.ok, true, text);
});

void test('機械の門: 質問の数と答え。答えと見本の説明の中も見る', () => {
  const answers = (list) => gatesOf('作り物です。', EMPTY_FACTS, { answers: list }, ['いつ？', 'いくら？']).questions.ok;
  assert.equal(answers(['明日です。']), false);
  assert.equal(answers(['明日です。', ' ']), false);
  assert.equal(answers(['明日です。', '1 万円です。']), true);
  assert.equal(gatesOf('作り物です。', EMPTY_FACTS, {}, []).questions.ok, true);
  assert.equal(gatesOf('作り物です。', EMPTY_FACTS, { answers: ['zoom で話します。'] }, ['方法は？']).off_platform.ok, false);
  assert.equal(gatesOf('作り物です。', EMPTY_FACTS, { attachments: [{ name: '見本', note: '40 clients が使いました。' }] }).unsupported_claims.ok, false);
});

const SENT = '2027-01-01T00:00:00.000Z';
const later = (days, extra = 0) => new Date(Date.parse(SENT) + days * 86_400_000 + extra).toISOString();
const details = { date: '2027-01-01', venue: 'made-up-venue', postingRef: 'ref-001', category: '表づくり' };
function recorded() {
  const one = board(['a', 'b', 'c'], { baseline: 'b' });
  const result = one.run(handSheets(one));
  return { result, ledger: recordRun(emptyLedger(), { result, ...details }) };
}

void test('台帳: 同じ回は 1 行。送った後に中身が違えば誤り。文は入らない', () => {
  const { result, ledger } = recorded();
  assert.deepEqual(ledger.rows.map((row) => [row.candidateId, row.meanWeighted, row.baselineMeanWeighted, row.uplift, row.sentAt, row.outcome]), [['a', 90, 50, 1.8, null, 'pending']]);
  const sent = markSent(ledger, 'run-001', SENT);
  assert.equal(recordRun(sent, { result, ...details }), sent);
  assert.throws(() => recordRun(sent, { result, ...details, category: '別の種類' }), code('RUN_CONFLICT'));
  assert.throws(() => recordRun(emptyLedger(), { result: { ...result, winner: null }, ...details }), code('NO_WINNER'));
  assert.throws(() => recordRun(emptyLedger(), { result, ...details, postingRef: '募集の文を そのまま' }), code('POSTING_REF'));
  assert.throws(() => recordRun(emptyLedger(), { result, ...details, date: '2027-02-30' }), code('DATE'));
  assert.ok(!JSON.stringify(ledger).includes('作り物の文'));
});

void test('台帳: 人が 2 位を選んだら、その案の値が入る。門で外れた案と知らない案は誤り', () => {
  const one = board(['a', 'b', 'c'], { baseline: 'b' });
  // c は 1 人目 1 点・2 人目 4 点。平均の点は (20 + 80) ÷ 2 = 50、基準の平均は 2.5。出発点の b は (40 + 40) ÷ 2 = 40。倍率は 50 ÷ 40 = 1.25。
  const sheets = [one.sheet('judge-one', { a: 5, b: 2, c: 1 }, ['a', 'b', 'c']), one.sheet('judge-two', { a: 5, b: 2, c: 4 }, ['a', 'c', 'b'])];
  const result = one.run(sheets);
  assert.deepEqual(order(result), ['a', 'c', 'b']);
  const [row] = recordRun(emptyLedger(), { result, ...details, chosen: 'c' }).rows;
  assert.deepEqual([row.candidateId, row.approach, row.author, row.meanWeighted, row.baselineMeanWeighted, row.uplift, row.chosenBy], ['c', 'c-way', 'c-writer', 50, 40, 1.25, 'person']);
  assert.deepEqual(row.criteria, flat(2.5));
  assert.equal(recordRun(emptyLedger(), { result, ...details, chosen: 'a' }).rows[0].chosenBy, 'score');
  assert.equal(recordRun(emptyLedger(), { result, ...details }).rows[0].chosenBy, 'score');
  assert.throws(() => recordRun(emptyLedger(), { result, ...details, chosen: 'unknown' }), code('CHOSEN'));
  const failed = okGates().map((item) => (item.gate === 'off_platform' ? { ...item, ok: false } : item));
  assert.throws(() => recordRun(emptyLedger(), { result: one.run(sheets, { machine: { ...one.machine, c: failed } }), ...details, chosen: 'c' }), code('CHOSEN'));
  const alone = board(['a', 'b']);
  assert.equal(recordRun(emptyLedger(), { result: alone.run([alone.sheet('judge-one', { a: 5, b: 2 }, ['a', 'b'])]), ...details, chosen: 'b' }).rows[0].uplift, null);
});

void test('台帳: 送る前なら選び直せる。送った後は書き換えない', () => {
  const { result, ledger } = recorded();
  const again = recordRun(ledger, { result, ...details, chosen: 'c' });
  assert.deepEqual(again.rows.map((row) => [row.candidateId, row.meanWeighted, row.chosenBy]), [['c', 40, 'person']]);
  assert.deepEqual(recordRun(again, { result, ...details }), ledger);
  const sent = markSent(again, 'run-001', SENT);
  assert.equal(recordRun(sent, { result, ...details, chosen: 'c' }), sent);
  assert.throws(() => recordRun(sent, { result, ...details }), code('RUN_CONFLICT'));
  // まだ送っていない行は、人が選んだ数に入れない。
  assert.deepEqual([summarize(again).chosenByPerson, summarize(sent).chosenByPerson, summarize(markSent(ledger, 'run-001', SENT)).chosenByPerson], [0, 1, 0]);
});

void test('台帳: 送る前に結果は入らない。進む向きだけ変えられる', () => {
  const { ledger } = recorded();
  assert.throws(() => setOutcome(ledger, 'run-001', 'replied', later(1)), code('NOT_SENT'));
  const sent = markSent(ledger, 'run-001', SENT);
  assert.equal(markSent(sent, 'run-001', '2027-01-01T09:00:00+09:00'), sent);
  assert.throws(() => markSent(sent, 'run-001', later(1)), code('SENT_CONFLICT'));
  assert.throws(() => markSent(sent, 'run-999', SENT), code('RUN_NOT_FOUND'));
  const none = setOutcome(sent, 'run-001', 'none', later(15));
  assert.equal(setOutcome(none, 'run-001', 'none', later(16)), none);
  const replied = setOutcome(none, 'run-001', 'replied', later(17));
  assert.deepEqual([replied.rows[0].outcome, replied.rows[0].outcomeAt], ['replied', later(17)]);
  assert.throws(() => setOutcome(replied, 'run-001', 'viewed', later(18)), code('OUTCOME_ORDER'));
  assert.throws(() => setOutcome(replied, 'run-001', 'replied', later(18), { minor: 1, currency: 'JPY' }), code('INCOME'));
  const hired = setOutcome(replied, 'run-001', 'hired', later(18));
  assert.throws(() => setOutcome(hired, 'run-001', 'none', later(19)), code('OUTCOME_ORDER'));
  // 金額は後から 1 回だけ入れられる。違う金額で上書きしない。
  const paid = setOutcome(hired, 'run-001', 'hired', later(20), { minor: 10000, currency: 'JPY' });
  assert.deepEqual([paid.rows[0].incomeMinor, paid.rows[0].currency, paid.rows[0].outcomeAt], [10000, 'JPY', later(18)]);
  assert.throws(() => setOutcome(paid, 'run-001', 'hired', later(21), { minor: 20000, currency: 'JPY' }), code('INCOME'));
  assert.throws(() => setOutcome(sent, 'run-001', 'hired', later(1), { minor: 1.5, currency: 'JPY' }), code('INCOME'));
});

void test('台帳: 14 日ちょうどでは締めない。過ぎたら「返事なし」', () => {
  const { ledger } = recorded();
  assert.equal(expireStale(ledger, later(100)), ledger);
  const sent = markSent(ledger, 'run-001', SENT);
  assert.equal(expireStale(sent, later(14)), sent);
  const closed = expireStale(sent, later(14, 1));
  assert.deepEqual([closed.rows[0].outcome, closed.rows[0].outcomeAt], ['none', later(14, 1)]);
  assert.equal(expireStale(setOutcome(sent, 'run-001', 'viewed', later(1)), later(15)).rows[0].outcome, 'none');
  const replied = setOutcome(sent, 'run-001', 'replied', later(1));
  assert.equal(expireStale(replied, later(100)), replied);
});

/** 作り物の台帳の行。 */
const ledgerRow = (index, outcome, criteria, more = {}) => ({
  runId: `made-up-${index}`, date: '2027-01-01', venue: 'made-up-venue', postingRef: `ref-${index}`, category: '表づくり', rubricVersion: 1, candidateId: 'a', approach: 'plain', author: 'writer', meanWeighted: 60,
  criteria: { ...flat(3), ...criteria }, baselineMeanWeighted: null, uplift: null, agreement: null, judges: ['judge-one'], split: false, chosenBy: 'score', sentAt: outcome === 'pending' ? null : SENT, outcome, outcomeAt: outcome === 'pending' ? null : later(15), incomeMinor: null, currency: null, ...more,
});
const near6 = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} と ${expected}`);

void test('返事の割合: 何も無い時は 1/10。幅は閉じた形の式と合う', () => {
  const empty = summarize(emptyLedger());
  assert.equal(empty.replyRate.mean, 0.1);
  near6(empty.replyRate.low, 1 - 0.95 ** (1 / 9));
  near6(empty.replyRate.high, 1 - 0.05 ** (1 / 9));
  assert.deepEqual([empty.runs, empty.sent, empty.resolved, empty.byApproach, empty.meanUplift], [0, 0, 0, [], null]);
  near6(betaQuantile(0.5, 2, 2), 0.5);
  // Beta(a, 1) の分位点は p^(1/a)。Beta(2, 2) の分布関数は 3x² − 2x³。
  near6(betaQuantile(0.3, 40, 1), 0.3 ** (1 / 40));
  const x = betaQuantile(0.2, 2, 2);
  near6(3 * x ** 2 - 2 * x ** 3, 0.2);
});

void test('返事の割合: 解決 10・返事 3。やり方ごとの数は辞書順', () => {
  const rows = Array.from({ length: 10 }, (_, index) => ledgerRow(index, index < 2 ? 'replied' : index === 2 ? 'hired' : 'none', {}, { approach: index % 2 ? 'beta-way' : 'alpha-way', uplift: index < 2 ? 1 + index : null }));
  const result = summarize({ version: 1, rows: [...rows, ledgerRow(10, 'viewed', {}, { approach: 'beta-way' }), ledgerRow(11, 'pending', {}, { approach: 'gamma-way' })] });
  assert.deepEqual([result.runs, result.sent, result.resolved, result.positives, result.hired, result.meanUplift], [12, 11, 10, 3, 1, 1.5]);
  assert.equal(result.replyRate.mean, 4 / 20);
  assert.ok(result.replyRate.low < 0.2 && 0.2 < result.replyRate.high);
  // 返事は 0・1・2 番目。alpha-way は偶数（0 と 2）、beta-way は奇数（1）。
  assert.deepEqual(result.byApproach.map((row) => [row.approach, row.sent, row.resolved, row.positives]), [['alpha-way', 5, 5, 2], ['beta-way', 6, 5, 1], ['gamma-way', 0, 0, 0]]);
});

/** 試験の中の、別の道の AUC。全部の組を数えるだけ（点は整数なので、そのまま比べられる）。 */
function countAuc(rows, weights) {
  const score = (row) => CRITERIA.reduce((total, id) => total + weights[id] * row.criteria[id], 0);
  let wins = 0, pairs = 0;
  for (const up of rows.filter((row) => row.outcome === 'replied')) for (const down of rows.filter((row) => row.outcome === 'none')) {
    pairs += 1;
    wins += score(up) > score(down) ? 1 : score(up) === score(down) ? 0.5 : 0;
  }
  return wins / pairs;
}
/** 今の重みだと順番を間違える台帳: 返事あり 310 点、返事なしの半分 320 点・半分 300 点。 */
const learnable = () => ({ version: 1, rows: Array.from({ length: 30 }, (_, index) => (index % 3 === 0 ? ledgerRow(index, 'replied', { proof: 5, understanding: 2, risk: 2 }) : index % 3 === 1 ? ledgerRow(index, 'none', { risk: 4 }) : ledgerRow(index, 'none', {}))) });

void test('基準の直し方: 足りない時は直さない', () => {
  const few = calibrate({ version: 1, rows: learnable().rows.slice(0, 19) }, PROPOSAL_RUBRIC_V1);
  assert.deepEqual([few.proposal, few.reason, few.n, few.need], [null, 'not_enough', 19, { resolved: 20, positives: 3, negatives: 3 }]);
  const twoReplies = { version: 1, rows: Array.from({ length: 25 }, (_, index) => ledgerRow(index, index < 2 ? 'replied' : 'none', {})) };
  assert.deepEqual([calibrate(twoReplies, PROPOSAL_RUBRIC_V1).reason, calibrate(twoReplies, PROPOSAL_RUBRIC_V1).positives], ['not_enough', 2]);
  assert.equal(calibrate(emptyLedger(), PROPOSAL_RUBRIC_V1).aucCurrent, null);
});

void test('基準の直し方: 返事と関係のある台帳では、新しい重みが順番を直す', () => {
  const ledger = learnable();
  assert.equal(countAuc(ledger.rows, WEIGHTS), 0.5);
  const result = calibrate(ledger, PROPOSAL_RUBRIC_V1);
  assert.equal(result.reason, 'improved');
  assert.deepEqual([result.n, result.positives, result.aucCurrent], [30, 10, 0.5]);
  assert.equal(result.proposal.version, 2);
  const weights = Object.fromEntries(result.proposal.criteria.map((item) => [item.id, item.weight]));
  // 手計算: 25×1.2=30、20×0.8=16、16、15、10、10 で合計 97。100 にそろえると 30.93・16.49・16.49・15.46・10.31・10.31。足りない 3 は、剰余の大きい順に配る。
  assert.deepEqual(weights, { understanding: 17, proof: 31, risk: 17, effort: 15, trust: 10, next: 10 });
  assert.ok(weights.proof > 25);
  assert.ok(Object.values(weights).every((weight) => Number.isInteger(weight) && weight >= 5 && weight <= 40));
  assert.equal(Object.values(weights).reduce((total, weight) => total + weight, 0), 100);
  assert.equal(countAuc(ledger.rows, weights), 1);
  assert.equal(auc(ledger.rows, weights), 1);
  // 1 つ抜いても、平均の差は大きいままなので、重みは同じになる。だから、1 つ抜きの当たりも 1。
  assert.equal(result.aucProposedLoo, 1);
  assert.ok(result.aucProposedLoo - result.aucCurrent >= 0.05);
  validateRubric(result.proposal);
  assert.equal(PROPOSAL_RUBRIC_V1.version, 1);
});

void test('基準の直し方: 返事が点と無関係なら、直さない', () => {
  // 5 種類の点を、返事あり・返事なしの両方に同じ割合で置く。
  const kinds = [{ proof: 5 }, { risk: 1 }, { effort: 4, next: 2 }, { trust: 5, understanding: 2 }, {}];
  const ledger = { version: 1, rows: Array.from({ length: 30 }, (_, index) => ledgerRow(index, index < 10 ? 'replied' : 'none', kinds[index % 5])) };
  assert.equal(countAuc(ledger.rows, WEIGHTS), 0.5);
  const result = calibrate(ledger, PROPOSAL_RUBRIC_V1);
  assert.deepEqual([result.proposal, result.reason, result.aucCurrent], [null, 'no_gain', 0.5]);
});

void test('重みの案: 端に当たっても 5〜40 と合計 100 を守る', () => {
  const shape = (weights) => ({ ...PROPOSAL_RUBRIC_V1, criteria: weights.map((weight, index) => ({ id: `c${index}`, label: '名前', question: '問い', weight })) });
  const point = (weights, up) => Object.fromEntries(weights.map((_, index) => [`c${index}`, up(index) ? 5 : 1]));
  for (const weights of [[40, 40, 5, 5, 5, 5], [40, 30, 25, 5], [40, 40, 20], [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 10, 40]]) {
    for (const lead of [0, 1, weights.length - 1]) {
      const rubric = shape(weights);
      const rows = [{ ...ledgerRow(0, 'replied', {}), criteria: point(weights, (index) => index === lead) }, { ...ledgerRow(1, 'none', {}), criteria: point(weights, (index) => index !== lead) }];
      const values = Object.values(proposeWeights(rows, rubric));
      assert.ok(values.every((value) => Number.isInteger(value) && value >= 5 && value <= 40), String(values));
      assert.equal(values.reduce((total, value) => total + value, 0), 100, String(values));
    }
  }
});

// ---------- コマンド ----------

const cli = (...args) => spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', SCRIPT, ...args], { encoding: 'utf8' });
const ok = (...args) => { const out = cli(...args); assert.equal(out.status, 0, out.stderr); return out.stdout; };
const bad = (pattern, ...args) => { const out = cli(...args); assert.equal(out.status, 1, out.stdout); assert.match(out.stderr, pattern); };
const write = (file, value) => writeFileSync(file, JSON.stringify(value));
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
function folder(t) {
  const base = mkdtempSync(path.join(tmpdir(), 'proposal-scoring-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const run = path.join(base, 'made-up-run');
  mkdirSync(run);
  write(path.join(run, 'posting.json'), posting);
  write(path.join(run, 'candidates.json'), ['alpha', 'bravo', 'charlie'].map((id) => candidate(id, { baseline: id === 'bravo' })));
  return { base, run };
}

void test('コマンド: 隠す → 採点表 2 枚 → まとめ → 記録 → 送った → 結果 → 集計', (t) => {
  const { base, run } = folder(t);
  const ledger = path.join(base, 'ledger.json');
  ok('blind', '--run', run);
  const key = read(path.join(run, 'key.json'));
  assert.equal(key.runId, 'made-up-run');
  if (process.platform !== 'win32') assert.equal(statSync(path.join(run, 'key.json')).mode & 0o777, 0o600);
  bad(/key\.json がもうあります/u, 'blind', '--run', run);
  assert.deepEqual(read(path.join(run, 'key.json')), key);

  const labelOf = Object.fromEntries(Object.entries(key.map).map(([label, id]) => [id, label]));
  const sheet = (judge, points) => ({
    runId: 'made-up-run', judge, ranking: Object.entries(points).sort(([, a], [, b]) => b - a).map(([id]) => labelOf[id]),
    scores: Object.entries(points).map(([id, value]) => ({ label: labelOf[id], criteria: flat(value), gates: pass(), evidence: '' })),
  });
  const file = path.join(base, 'sheet.json');
  bad(/採点表が 1 枚以上/u, 'aggregate', '--run', run);
  write(file, sheet('../key', { alpha: 5, bravo: 3, charlie: 1 }));
  bad(/採点者の名前/u, 'check-sheet', '--run', run, '--sheet', file);
  for (const [judge, points] of [['judge-one', { alpha: 5, bravo: 3, charlie: 1 }], ['judge-two', { alpha: 4, bravo: 2, charlie: 3 }]]) {
    write(file, sheet(judge, points));
    ok('check-sheet', '--run', run, '--sheet', file);
  }
  assert.deepEqual(readdirSync(path.join(run, 'sheets')).sort(), ['judge-one.json', 'judge-two.json']);
  write(file, sheet('judge-two', { alpha: 0, bravo: 5, charlie: 3 }));
  bad(/別の中身/u, 'check-sheet', '--run', run, '--sheet', file);

  assert.match(ok('aggregate', '--run', run), /一番良い案: alpha/u);
  assert.equal(read(path.join(run, 'result.json')).uplift, 1.8);
  const recordArgs = ['record', '--run', run, '--ledger', ledger, '--date', '2027-01-01', '--venue', 'made-up-venue', '--posting-ref', 'ref-001', '--category', '表づくり'];
  assert.equal(JSON.parse(ok(...recordArgs, '--json')).added, true);
  assert.equal(JSON.parse(ok(...recordArgs, '--json')).added, false);
  // 送る前に、人が 2 位の案へ選び直す。
  const second = read(path.join(run, 'result.json')).table[1].candidateId;
  assert.deepEqual(JSON.parse(ok(...recordArgs, '--candidate', second, '--json')), { added: false, replaced: true, runs: 1 });
  assert.equal(read(ledger).rows[0].candidateId, second);
  bad(/選んだ案がありません/u, ...recordArgs, '--candidate', 'unknown');
  bad(/まだ送っていない/u, 'outcome', '--ledger', ledger, '--run-id', 'made-up-run', '--outcome', 'replied', '--at', later(1));
  ok('sent', '--ledger', ledger, '--run-id', 'made-up-run', '--at', SENT);
  assert.match(ok('expire', '--ledger', ledger, '--now', later(14)), /ありませんでした/u);
  bad(/両方/u, 'outcome', '--ledger', ledger, '--run-id', 'made-up-run', '--outcome', 'hired', '--at', later(1), '--income', '10000');
  ok('outcome', '--ledger', ledger, '--run-id', 'made-up-run', '--outcome', 'hired', '--at', later(1), '--income', '10000', '--currency', 'JPY');
  const summary = JSON.parse(ok('summary', '--ledger', ledger, '--json'));
  assert.deepEqual([summary.runs, summary.sent, summary.positives, summary.hired, summary.chosenByPerson], [1, 1, 1, 1, 1]);
  assert.equal(readdirSync(base).concat(readdirSync(run)).filter((name) => name.endsWith('.tmp')).length, 0);
});

void test('コマンド: 基準を直す。--write の時だけ書き、古い版を残す', (t) => {
  const { base } = folder(t);
  const ledger = path.join(base, 'ledger.json'), rubric = path.join(base, 'rubric.json');
  write(ledger, learnable());
  write(rubric, PROPOSAL_RUBRIC_V1);
  assert.equal(JSON.parse(ok('calibrate', '--ledger', ledger, '--rubric', rubric, '--json')).written, false);
  assert.equal(read(rubric).version, 1);
  ok('calibrate', '--ledger', ledger, '--rubric', rubric, '--write');
  assert.equal(read(rubric).version, 2);
  assert.deepEqual(read(`${rubric}.v1.json`), PROPOSAL_RUBRIC_V1);
});

void test('コマンド: リポジトリの中へは書かない（リンクを通しても）。--allow-inside-repo の時だけ書く', (t) => {
  const { base } = folder(t);
  const inside = mkdtempSync(path.join(ROOT, 'tests', '.proposal-scoring-'));
  t.after(() => rmSync(inside, { recursive: true, force: true }));
  write(path.join(inside, 'posting.json'), posting);
  write(path.join(inside, 'candidates.json'), [candidate('alpha'), candidate('bravo')]);
  const link = path.join(base, 'linked-run');
  symlinkSync(inside, link);
  // 回の番号はフォルダの名前なので、リンクの名前で始める。
  bad(/リポジトリの中には書きません/u, 'blind', '--run', link);
  assert.equal(existsSync(path.join(inside, 'packet.json')), false);
  ok('blind', '--run', link, '--allow-inside-repo');
  assert.equal(existsSync(path.join(inside, 'key.json')), true);
  bad(/使い方/u, 'unknown');
  bad(/--run/u, 'blind');
});
