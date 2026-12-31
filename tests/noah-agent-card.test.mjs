// Agent のカード（作業票 400）。言葉の 3 段・札・棒・折り方・タグ・型 a〜d の絵。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  NOAH_AGENT_CARD_DEFAULT, NOAH_AGENT_CARD_TYPES, noahAgentCard, noahAgentCardParam, noahAgentCardTags, noahAgentShareCardOf, noahCardFacts, noahCardFit,
  noahCardHash, noahCardOneLine, noahCardPath, noahCardTitle, noahCardWidth, noahCardWords, noahCardWrap,
} from '../lib/noah-agent-card.ts';
import { noahAgentCardView } from '../lib/noah-agent-card-view.ts';
import { noahAgentShareMetadata } from '../lib/noah-agent-share.ts';
import { noahPhrases } from '../lib/noah-phrase.ts';

const file = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const json = (path) => JSON.parse(file(path));
const parts = json('data/noah-part-cards.json').cards;
const sample = (key) => { const d = json(`docs/noah/assets/agent-card-20261225/reference/data/${key}.json`); return { ...d, summary: d.summaryJa, provider: d.host, explanation: { steps: d.steps } }; };
const fit = sample('fitcard'), part = parts.find((c) => c.server === fit.id);
const line = { pain: 'ネットで買うシャツ、どのサイズか迷う。', give: '持っていて合うシャツ', get: '買うサイズ' };

void test('言葉の 3 段: 書いた言葉 → 部品の困りごと → 説明の最初の 1 文。長い時だけ切る', () => {
  assert.deepEqual(noahCardWords(fit, { line, partCard: part }), { tier: 1, ...line, does: '持っていて合うシャツを入れると、買うサイズが返る。' });
  const two = noahCardWords(fit, { partCard: part });
  assert.equal(two.tier, 2); assert.equal(two.pain, part.pain); assert.equal(two.give, 'ブランドと商品'); assert.equal(two.get, 'シャツの寸法を調べる');
  assert.equal(noahCardWords(fit, { partCard: { ...part, pain: null } }).tier, 3);
  const said = (summaryJa) => noahCardWords({ ...fit, summaryJa }).pain;
  assert.equal(said('あ'.repeat(43) + '。後ろの文。'), 'あ'.repeat(43) + '。');
  assert.equal(said('あ'.repeat(44) + '。'), 'あ'.repeat(44) + '…');
  assert.equal(said('句点の無い説明'), '句点の無い説明');
  const bare = noahCardWords({ ...fit, summaryJa: null, summary: 'English only', explanation: null });
  assert.equal(bare.pain, 'English only'); assert.equal(bare.give, '依頼'); assert.equal(bare.get, '成果'); assert.equal(bare.does, '');
});

void test('お金の約束・お礼に読める言葉は、元の文にあっても出さない', () => {
  const bad = { ...fit, summaryJa: '毎月稼げる。', summary: '特典がもらえる', explanation: { steps: [{ id: 'tool:0', kind: 'auto', label: 'x', labelJa: 'お礼を見る', plainJa: 'ニューロンを入れると、増えます。', after: [] }] } };
  for (const words of [{}, { line: { ...line, get: 'お礼' } }, { partCard: { tool: 'x', pain: '稼げない人の手間' } }]) {
    const card = noahAgentCard(bad, words), tags = noahAgentCardTags(card);
    assert.doesNotMatch(JSON.stringify([card.words, card.facts, tags.title, tags.description, tags.alt]), /ニューロン|お礼|特典|もらえ|稼げ/u);
  }
});

void test('札: 10 人から出す。取れない数は札ごと出さない。入力・有料・確かめた日', () => {
  const texts = (patch) => noahCardFacts({ ...fit, ...patch }).map((f) => f.text);
  assert.deepEqual(texts({ pass: { holders: 9 } }), ['道具 3', '1 タップでつながる', '無料', '動く事を確かめた日 11/25']);
  assert.equal(texts({ pass: { holders: 10 } })[0], 'つないだ人 10');
  assert.deepEqual(texts({ pass: null, users: null, tools: 0, checkedAt: null, connect: { taps: 0, typed: 2, price: { model: 'one_time', amountMinor: 12800 } } }), ['入力 2 つでつながる', '¥12,800']);
});

void test('棒: 道具は 1 つにまとめる。一番長い道を取る。工程が無い時・輪の時も止まらない', () => {
  assert.deepEqual(noahCardPath(fit.explanation.steps).map((s) => s.label), ['サインイン', '接続', '依頼する', 'Agent が動く']);
  const s = (id, after = [], kind = 'tap') => ({ id, label: id, kind, after });
  assert.deepEqual(noahCardPath([s('a'), s('b', ['a']), s('c', ['a']), s('d', ['c'])]).map((x) => x.label), ['a', 'c', 'd']);
  assert.equal(noahCardPath([s('a'), s('tool:0', ['a'], 'auto'), s('tool:1', ['tool:0'], 'auto')]).length, 2);
  assert.deepEqual(noahCardPath([]), []);
  assert.ok(noahCardPath([s('a', ['b']), s('b', ['a'])]).length <= 2);
});

void test('折り方: 文節で折り、字を失わない。2 行の長さをそろえる。どの長さでも枠に収まる', () => {
  assert.deepEqual(noahPhrases('ネットで買うシャツ、どのサイズか迷う。'), ['ネットで', '買う', 'シャツ、', 'どの', 'サイズか', '迷う。']);
  assert.deepEqual(noahPhrases(''), []);
  const two = noahCardFit(line.pain, { boxWidth: 712, maxLines: 2, sizes: [74, 68] });
  assert.deepEqual(two.lines, ['ネットで買うシャツ、', 'どのサイズか迷う。']);
  for (const text of [...parts.flatMap((c) => c.pain ?? []), 'W'.repeat(300), 'long english words only '.repeat(12), '😀'.repeat(80)]) {
    assert.equal(noahCardWrap(text, 20).join('').replace(/\s/gu, ''), text.replace(/\s/gu, ''));
    const got = noahCardFit(text, { boxWidth: 1086, maxLines: 3, sizes: [50, 46, 42, 38] });
    assert.ok(got.lines.length <= 3 && got.lines.every((l) => noahCardWidth(l) * got.size <= 1086.01), text);
  }
  const name = noahCardOneLine('N'.repeat(60), 214, [28, 24, 21, 19]);
  assert.ok(name.text.endsWith('…') && noahCardWidth(name.text) * 1.14 * name.size <= 214);
});

void test('タグ: 題にサイトの名前を入れない。住所に型と版を入れない。中身が変わると、絵の URL が変わる', () => {
  const card = noahAgentCard(fit, { line }), agent = { id: fit.id, name: fit.name, summary: 's', provider: 'p' };
  const meta = noahAgentShareMetadata(agent, noahAgentCardTags(card, 'c'));
  assert.equal(meta.title, 'FitCard：ネットで買うシャツ、どのサイズか迷う');
  assert.equal(meta.description, '持っていて合うシャツを入れると、買うサイズが返ります。道具 3・1 タップでつながる・無料');
  assert.match(meta.openGraph.images[0].alt, /^FitCard。.+が返る。$/u);
  const image = new URL(meta.twitter.images[0].url).searchParams;
  assert.deepEqual([image.get('v'), image.get('card'), image.get('h')], ['3', 'c', noahCardHash(card)]);
  assert.equal(new URL(noahAgentShareMetadata(agent, noahAgentCardTags(card)).openGraph.images[0].url).searchParams.has('card'), false);
  for (const url of [meta.alternates.canonical, meta.openGraph.url]) assert.deepEqual([...new URL(url).searchParams.keys()], ['id']);
  assert.ok(Array.from(noahCardTitle(noahAgentCard({ ...fit, name: 'N'.repeat(80) }, { line }))).length <= 61);
  assert.match(noahCardHash(card), /^[0-9a-f]{8}$/u); assert.equal(noahCardHash(card), noahCardHash(noahAgentCard(fit, { line })));
  assert.notEqual(noahCardHash(card), noahCardHash(noahAgentCard(fit, { line: { ...line, pain: '別の困りごと。' } })));
  assert.equal(noahAgentShareMetadata(agent).title, 'FitCard — Noah', '設定が閉じている時は、今までのタグ');
});

void test('設定: 読む所は 1 つ。型は a〜d だけ', () => {
  assert.equal(NOAH_AGENT_CARD_DEFAULT, 'b');
  for (const value of ['e', '', null, ['a'], 'toString']) assert.equal(noahAgentCardParam(value), null);
  const route = file('app/api/noah/share-image/route.tsx').toString();
  assert.match(route, /if \(!type && !noahAgentCardOpen\(\)\) return null;/u); assert.doesNotMatch(route, /NOAH_AGENT_CARD\b/u);
  assert.match(file('lib/noah-agent-card-server.ts').toString(), /NOAH_AGENT_CARD === 'on'/u);
  // 詳細のページは、設定を直接読まない（入口の返事だけを見る）。読める鍵は 'on' だけ。
  assert.doesNotMatch(file('app/noah/ready/agent/page.tsx').toString(), /^import .*noah-agent-card/mu);
  assert.match(file('lib/noah-intake-server.ts').toString(), /noahAgentCardOpen\(\) \? \{ shareCard:/u);
  const approved = json('data/noah-card-lines.json').lines;
  assert.ok(Object.keys(approved).length >= 88);
  assert.equal(approved['mcp-registry:ai.fitcard/fitcard'].give, '候補と手持ちのシャツ');
  const share = (words) => { const { pain, io } = noahAgentShareCardOf(noahAgentCard(fit, words)); return { pain, io }; };
  assert.deepEqual(share({ line }), { pain: line.pain, io: { give: line.give, get: line.get } });
  assert.deepEqual(share({ partCard: part }), { pain: part.pain, io: null });
  assert.deepEqual(share({}), { pain: null, io: null });
});

void test('絵: 型 a〜d × 言葉の 3 段と、長い名前・工程 0・道具 0 で、1200×630 の絵ができる。字が枠の外へ出ない', async () => {
  const satori = createRequire(import.meta.url)('satori'), draw = satori.default ?? satori;
  const font = (name, weight) => ({ name: 'Noah JP', data: file(`public/fonts/noah-noto-sans-jp-${name}.ttf`), weight, style: 'normal' });
  const fonts = [font('regular', 400), font('black', 900)];
  const edge = { ...fit, name: 'Super Long Agent Name '.repeat(3).slice(0, 60), tools: 0, explanation: { steps: [] }, connect: { taps: 0, typed: 2, price: { model: 'one_time', amountMinor: 12800 } } };
  const many = { ...fit, explanation: { steps: Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, kind: 'tap', label: 'とても長い名前の工程です', after: i ? [`s${i - 1}`] : [] })) } };
  const cards = [noahAgentCard(fit, { line }), noahAgentCard(fit, { partCard: part }), noahAgentCard(sample('lifescenario')), noahAgentCard(edge, { line: { pain: 'あ'.repeat(25) + '。', give: 'い'.repeat(12), get: 'う'.repeat(12) } }), noahAgentCard(many)];
  for (const card of cards) for (const type of NOAH_AGENT_CARD_TYPES) for (const pr of [false, true]) {
    if (pr && card !== cards[0]) continue;
    const seen = [];
    const svg = await draw(noahAgentCardView(card, type, pr), { width: 1200, height: 630, fonts, onNodeDetected: (node) => { if (typeof node.textContent === 'string' && node.textContent) seen.push(node); } });
    assert.match(svg, /^<svg width="1200" height="630"/u);
    assert.ok(seen.length > 5);
    for (const node of seen) assert.ok(node.left >= 0 && node.left + node.width <= 1200 && node.top >= 0 && node.top + node.height <= 630, `${type} ${node.textContent} ${node.left} ${node.width} ${node.top}`);
  }
});
