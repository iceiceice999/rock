// 新しい商売を考える（lib/eve-invent.ts と、その画面）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { INVENT_FORMS, INVENT_PAYERS, INVENT_TERMS, inventIdeas, inventKey, inventNext, inventPick, inventRequest } from '../lib/eve-invent.ts';
import { NOAH_CAPABILITIES } from '../lib/noah-business.ts';
import { screen } from './fixtures/noah/screen.mjs';

const { verified } = JSON.parse(readFileSync(new URL('../data/noah-business-capabilities.json', import.meta.url), 'utf8'));
const now = Date.parse('2026-12-28T00:00:00Z'), problem = '小さな店が、同じ質問に毎日答えている';
const day = (n) => new Date(now - n * 86_400_000).toISOString();
const all = (extra = {}) => inventIdeas({ problem, now, ...extra }, verified);

void test('困りごと 1 つから、払う人・成果・払う時が違う案を広く作る。同じ商売は 1 回だけ', () => {
  const ideas = all();
  assert.ok(ideas.length >= 50, String(ideas.length));
  assert.equal(new Set(ideas.map(inventKey)).size, ideas.length);
  assert.equal(new Set(ideas.map((i) => i.form)).size, Object.keys(INVENT_FORMS).length);
  assert.equal(new Set(ideas.map((i) => i.payer)).size, Object.keys(INVENT_PAYERS).length);
  assert.equal(new Set(ideas.map((i) => i.term)).size, Object.keys(INVENT_TERMS).length);
  for (const idea of ideas) {
    assert.ok(idea.offer.includes(problem) && idea.trial && idea.stop && idea.ownerSteps.length >= 3 && idea.unknowns.length);
    assert.ok(idea.needs.every((c) => Object.hasOwn(NOAH_CAPABILITIES, c)));
    assert.doesNotMatch(JSON.stringify(idea), /[0-9０-９,]+ *円|必ず売|保証|儲か/u);
  }
  assert.deepEqual(all(), ideas, '同じ入力なら、同じ答え');
  for (const bad of ['', '  ', 'あ'.repeat(201)]) assert.deepEqual(all({ problem: bad }), []);
});

void test('名前や SNS を出さない人には、公開の要る道を出さない。それでも案は残る', () => {
  const quiet = all({ avoid: ['public-account', 'sns'] });
  assert.ok(quiet.length >= 30);
  assert.ok(quiet.every((i) => ['request', 'client'].includes(i.route) && !i.ownerSteps.includes('公開する前の確かめ')));
  assert.ok(!quiet.some((i) => i.form === 'curate'));
});

void test('困っている声は、何件あっても、払われた証拠にならない。古い物・先の日付・https でない物・払う人が違う物も使わない', () => {
  const voice = Array.from({ length: 100 }, (_, i) => ({ kind: 'voice', payer: 'shop', url: 'https://example.test/' + i, seenAt: day(1) }));
  assert.ok(all({ observations: voice }).every((i) => i.evidence === 'hypothesis'));
  for (const bad of [{ seenAt: day(91) }, { seenAt: day(-1) }, { url: 'http://example.test' }, { seenAt: 'いつか' }, { payer: undefined }]) {
    assert.ok(all({ observations: [{ kind: 'paid', payer: 'shop', url: 'https://example.test/a', seenAt: day(1), ...bad }] }).every((i) => i.evidence === 'hypothesis'), JSON.stringify(bad));
  }
  const paid = all({ observations: [{ kind: 'request', payer: 'school', url: 'https://example.test/r', seenAt: day(2) }, { kind: 'paid', payer: 'maker', url: 'https://example.test/p', seenAt: day(2) }] });
  assert.equal(paid[0].payer, 'maker');
  assert.ok(paid.filter((i) => i.payer === 'maker').every((i) => i.evidence === 'paid' && !i.unknowns.some((u) => u.includes('払った記録'))));
  assert.ok(paid.filter((i) => i.payer === 'school').every((i) => i.evidence === 'request'));
  assert.ok(paid.filter((i) => i.payer === 'shop').every((i) => i.evidence === 'hypothesis'));
});

void test('困りごとに合う形を、先に出す。合う言葉が無い時も、3 つ出す', () => {
  for (const [text, form] of [[problem, 'desk'], ['引っ越しで、棚の寸法が合うか分からない', 'calculator'], ['締め切りを、いつも見逃してしまう', 'watch'], ['売り場の情報が、ばらばらで一覧にならない', 'cleanup'], ['英語の説明しか無い', 'localize'], ['試験の前に、同じ所を間違える', 'practice']]) {
    const forms = inventPick(all({ problem: text })).map((i) => i.form);
    assert.equal(forms.length, 3); assert.ok(forms.includes(form), text + ': ' + forms.join());
  }
  // 形を消さない。順番だけが変わる。
  assert.equal(all({ problem: 'zzz' }).length, all().length);
});

void test('見せる 3 つは、成果の形が重ならない。合う言葉が無い時は、払う人も重ならない。前にやめた商売は、もう出さない', () => {
  assert.equal(new Set(inventPick(all({ problem: 'zzz' })).map((i) => i.payer)).size, 3);
  const ideas = all(), first = inventPick(ideas);
  assert.equal(first.length, 3);
  assert.equal(new Set(first.map((i) => i.form)).size, 3);
  const dropped = first.map((i) => i.key), next = inventPick(all({ dropped }));
  assert.ok(next.every((i) => !dropped.includes(i.key)));
  assert.deepEqual(inventPick([]), []);
  // 全部やめたら、空になる（言い替えで増やさない）。
  assert.deepEqual(all({ dropped: ideas.map((i) => i.key) }), []);
});

void test('足りない工程は隠さない。確かめた部品が増えると、足りない数が減る', () => {
  const none = inventIdeas({ problem, now }, {}), some = all();
  assert.ok(none.every((i) => i.gaps.length === i.needs.length));
  assert.ok(some.reduce((n, i) => n + i.gaps.length, 0) < none.reduce((n, i) => n + i.gaps.length, 0));
});

void test('結果の次の一手: 1 つだけ替える。止めた時は最優先。測れない時を失敗にしない。検収だけでは売上にしない', () => {
  const r = { measured: true, reached: true, replied: true, accepted: false, paid: false };
  assert.equal(inventNext({ ...r, paid: true, stopped: true }).act, 'stop');
  assert.equal(inventNext({ ...r, paid: true }).act, 'repeat');
  assert.equal(inventNext({ ...r, accepted: true }).act, 'collect');
  assert.equal(inventNext({ ...r, measured: false, reached: false, replied: false }).act, 'measure');
  assert.equal(inventNext({ ...r, reached: false, replied: false }).act, 'route');
  assert.equal(inventNext({ ...r, replied: false }).act, 'payer');
  assert.equal(inventNext(r).act, 'offer');
});

void test('画面: 案を出しても送らない。選ぶと、Eve への頼みの文だけを渡す。ほかの案は、前の案と重ならない', async () => {
  const used = [], stage = screen({});
  const page = stage.mount('components/eve-invent.tsx', { onUse: (text) => used.push(text) });
  assert.equal(page.find('textarea').length, 0);
  await page.click('新しい商売を考える');
  assert.equal(page.find('button', '案を出す')[0].props.disabled, true);
  await page.change(page.find('textarea')[0], problem);
  await page.click('案を出す');
  const titles = () => page.find('li').length;
  assert.equal(titles(), 3);
  const before = page.text();
  assert.match(before, /まだ仮説/); assert.match(before, /まだ確かめていません/);
  await page.press(page.find('button', 'この案でAgentを作る')[0]);
  assert.equal(used.length, 1);
  assert.match(used[0], /小さな店が、同じ質問に毎日答えている/); assert.match(used[0], /本人がする/);
  await page.click('ほかの案を見る');
  assert.notEqual(page.text(), before);
  assert.equal(stage.calls.length, 0);
  assert.ok(all().every((i) => inventRequest(i).length <= 3000));
});
