// 項目を見つける Agent（R-noah-eye-15・W-noah-eye-8・docs/services/noah-eye-field-finder.md）の、提案の確かめ方の試験。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EYE_FIELD_PROPOSAL_LIMIT, EYE_FIELD_TEXT_LIMITS, chooseEyeFieldProposal, eyeFieldKey, eyeFieldMayStart, reviewEyeFieldProposals } from '../lib/noah-eye-field-finder.ts';

const AGENT = 'agent-1';
const item = (field, over = {}) => ({ agentId: AGENT, field, reason: '直す所が分かるため', source: 'record', where: '仕事の記録の件数', aboutPerson: false, needsConsent: false, consentDraft: null, ...over });
const review = (items, ledger = []) => reviewEyeFieldProposals(items, AGENT, ledger);
const reasons = result => result.dropped.map(({ index, reason }) => [index, reason]);

void test('1 回に 5 つまで。落とした物は、上限の数に入れない', () => {
  assert.equal(EYE_FIELD_PROPOSAL_LIMIT, 5);
  const result = review([null, ...Array.from({ length: 7 }, (_, i) => item('項目' + i))]);
  assert.deepEqual(result.proposals.map(p => p.field), ['項目0', '項目1', '項目2', '項目3', '項目4']);
  assert.deepEqual(reasons(result), [[0, 'shape'], [6, 'over-limit'], [7, 'over-limit']]);
});

void test('人のデータを新しく集める提案は、同意の文の案が無ければ落とす。モデルが「要らない」と言っても同じ', () => {
  const risky = [{ source: 'person' }, { source: 'usage' }, { aboutPerson: true }, { needsConsent: true }];
  for (const over of risky) {
    for (const consentDraft of [null, undefined, '', '   ', 3]) assert.deepEqual(reasons(review([item('困った所', { ...over, consentDraft })])), [[0, 'consent-draft']]);
    const [kept] = review([item('困った所', { ...over, consentDraft: '困った所を、直すために集めてよいですか。' })]).proposals;
    assert.equal(kept.needsConsent, true);
    assert.equal(kept.consentDraft, '困った所を、直すために集めてよいですか。');
  }
});

void test('台帳にもうある項目と、同じ回の中の重なりは出さない。別の Agent の行では落とさない', () => {
  const ledger = [{ agentId: AGENT, field: '完了した 仕事の数' }, { agentId: '*', field: 'Error Rate' }, { agentId: 'agent-2', field: '待ち時間' }];
  const result = review([item('完了した仕事の数'), item('ｅｒｒｏｒ－ｒａｔｅ'), item('待ち時間'), item('待ち 時間'), item('やり直しの数')], ledger);
  assert.deepEqual(result.proposals.map(p => p.field), ['待ち時間', 'やり直しの数']);
  assert.deepEqual(reasons(result), [[0, 'already-collected'], [1, 'already-collected'], [3, 'duplicate']]);
  assert.notEqual(eyeFieldKey('★'), eyeFieldKey('☆'));
});

void test('形が違う返事・別の Agent の提案・長すぎる文・決めていない欄は落とす。並びでない返事は 0 件', () => {
  const bad = [item(''), item('x'.repeat(EYE_FIELD_TEXT_LIMITS.field + 1)), item('a', { reason: ' ' }), item('b', { where: 1 }), item('c', { source: 'secret' }),
    item('d', { needsConsent: 'no' }), item('e', { aboutPerson: undefined }), item('f\n'), item('g', { collecting: 'may-start' }), item('h', { state: 'chosen' }), [], 'text'];
  const result = review(bad);
  assert.equal(result.proposals.length, 0);
  assert.ok(result.dropped.every(row => row.reason === 'shape'));
  assert.equal(result.dropped.length, bad.length);
  assert.deepEqual(reasons(review([item('a', { agentId: 'agent-2' })])), [[0, 'agent']]);
  for (const value of [null, {}, 'x', { proposals: [item('a')] }]) assert.deepEqual(review(value), { proposals: [], dropped: [] });
});

void test('運営者が「使う」を押すまで集め始めない。人のデータは、押した後も許可を待つ', () => {
  const { proposals: [plain, personal] } = review([item('やり直しの数'), item('困った所', { source: 'person', consentDraft: '集めてよいですか。' })]);
  for (const proposal of [plain, personal]) {
    assert.deepEqual([proposal.state, proposal.collecting, eyeFieldMayStart(proposal)], ['proposed', 'off', false]);
    assert.equal(chooseEyeFieldProposal(proposal, { operator: false, at: 1 }), null);
  }
  const chosen = chooseEyeFieldProposal(plain, { operator: true, at: 7 });
  assert.deepEqual([chosen.state, chosen.collecting, chosen.chosenAt, eyeFieldMayStart(chosen)], ['chosen', 'may-start', 7, true]);
  const waiting = chooseEyeFieldProposal(personal, { operator: true, at: 7 });
  assert.deepEqual([waiting.state, waiting.collecting, waiting.consentDraft, eyeFieldMayStart(waiting)], ['chosen', 'waiting-permission', '集めてよいですか。', false]);
  assert.equal(plain.state, 'proposed', '元の提案は変えない');
});

void test('提案を出しただけでは、集める行が 0。台帳も元の返事も変えず、選んだ印や「集めてよい」を返事に混ぜても通らない', () => {
  const freeze = rows => Object.freeze(rows.map(row => Object.freeze(row)));
  const ledger = freeze([{ agentId: AGENT, field: '完了した仕事の数' }]);
  const answer = freeze([
    ...['declared', 'public', 'record'].map(source => item('項目 ' + source, { source })),
    ...['usage', 'person'].map(source => item('項目 ' + source, { source, consentDraft: '集めてよいですか。' })),
    item('まぎれた物', { state: 'chosen', chosenAt: 1, collecting: 'may-start' }),
  ]);
  const result = review(answer, ledger);
  assert.equal(result.proposals.length, 5);
  assert.deepEqual(reasons(result), [[5, 'shape']]);
  assert.deepEqual(Object.keys(result).sort((a, b) => a.localeCompare(b)), ['dropped', 'proposals'], '集めた行を返す所が無い');
  assert.equal(result.proposals.filter(p => eyeFieldMayStart(p) || p.collecting !== 'off' || p.state !== 'proposed' || 'chosenAt' in p).length, 0);
  assert.equal(ledger.length, 1);
  // 運営者でない人が押しても、集める行は 0。運営者かどうかがはっきりしない値も通さない。
  for (const operator of [false, undefined, null, 1, 'true']) assert.equal(result.proposals.filter(p => chooseEyeFieldProposal(p, { operator, at: 1 })).length, 0);
  // 運営者が 1 つだけ押した時、集めてよいのはその 1 つだけ。
  const chosen = chooseEyeFieldProposal(result.proposals[0], { operator: true, at: 1 });
  assert.equal([chosen, ...result.proposals].filter(eyeFieldMayStart).length, 1);
  assert.deepEqual(review(answer, ledger), result, 'もう一度確かめても、前に押した事が残らない');
});

void test('純粋な関数だけ: 何も import せず、通信も保存もしない', () => {
  const code = readFileSync(new URL('../lib/noah-eye-field-finder.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(code, /^\s*import\s/m);
  assert.doesNotMatch(code, /import\(|fetch\(|process\.env|localStorage|\.prepare\(/);
});
