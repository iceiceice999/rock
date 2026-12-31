// カードの「書いた言葉」（作業票 401）。規則・読み手・道具・入っている全部の行。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { noahCardLineProblem, noahCardLineSensitive } from '../lib/noah-card-line-rules.ts';
import { noahBundledCardLine } from '../lib/noah-card-lines.ts';
import { noahAgentCard, noahCardFit } from '../lib/noah-agent-card.ts';
import { cardLineCheck, cardLineMerge, cardLineSample, cardLineSources } from '../scripts/noah-card-lines.mjs';

const { lines } = JSON.parse(readFileSync(new URL('../data/noah-card-lines.json', import.meta.url), 'utf8'));
const sources = cardLineSources(), id = 'mcp-registry:ai.fitcard/fitcard', source = sources.get(id);
const good = { summary: source.summary, pain: 'ネットで買うシャツ、どのサイズか迷う。', give: '候補と手持ちのシャツ', get: 'おすすめのサイズ', tool: 'size_me' };

void test('入っている全部の行が、規則に通る。人が見るまで書かない分野は 0。カードの見出しは 2 行に収まる', () => {
  assert.ok(Object.keys(lines).length >= 80);
  for (const [key, line] of Object.entries(lines)) {
    const from = sources.get(key);
    assert.ok(from, key); assert.equal(noahCardLineProblem(line, from), null, key); assert.equal(from.sensitive, false, key);
    const fitted = noahCardFit(line.pain, { boxWidth: 1086, maxLines: 2, sizes: [58, 54, 50] });
    assert.ok(fitted.lines.length <= 2 && !fitted.lines.at(-1).endsWith('…'), key);
  }
  assert.equal(new Set(Object.values(lines).map((l) => l.summary)).size, Object.keys(lines).length);
});

void test('規則: 1 つずつ、通る物と落ちる物', () => {
  const why = (patch, from = source) => noahCardLineProblem({ ...good, ...patch }, from);
  assert.equal(why({}), null);
  assert.equal(why({ pain: 'あ'.repeat(25) + '。' }), null); assert.match(why({ pain: 'あ'.repeat(26) + '。' }), /27 字/u);
  assert.equal(why({ pain: 'あ'.repeat(7) + '。' }), null); assert.match(why({ pain: 'あ'.repeat(6) + '。' }), /7 字/u);
  assert.match(why({ pain: '終わりに点が無い困りごと' }), /pain/u); assert.match(why({ pain: 'english only here。' }), /pain/u);
  assert.equal(why({ give: 'あ'.repeat(12) }), null); assert.match(why({ give: 'あ'.repeat(13) }), /give/u); assert.match(why({ get: '物。' }), /get/u); assert.match(why({ get: 'あ' }), /get/u);
  for (const [text, reason] of [['必ずサイズが分かるようになる。', /約束/u], ['誰でもサイズが分かるようになる。', /約束/u], ['今すぐサイズを知らないと困る。', /あおる/u], ['着るだけで痩せて見えるシャツ。', /言い切る/u], ['いつも使うシャツのサイズ表。', /AI に/u],
    ['シャツのサイズが 999 通りもある。', /数「999」/u], ['シャツの Tailor が見つからない。', /英字の語「tailor」/u], ['シャツのサイズはどれ？迷う。', /記号/u], ['シャツのサイズに迷う😀。', /絵文字/u]]) assert.match(why({ pain: text }), reason, text);
  assert.match(why({ tool: 'gone' }), /道具/u); assert.match(why({ summary: source.summary + ' ' }), /説明/u);
  const base = { name: 'x', summary: 'y', summaryJa: null, topic: 'other' };
  assert.equal(noahCardLineSensitive(base), false);
  for (const patch of [{ topic: 'money' }, { summary: 'Health records' }, { summary: 'US Law Text' }, { summaryJa: '血液検査の項目' }, { summaryJa: '保険の見積もり' }]) assert.equal(noahCardLineSensitive({ ...base, ...patch }), true);
  assert.equal(noahCardLineSensitive({ ...base, summary: 'Lawn mowing and tasty snacks' }), false);
});

void test('読み手: 説明が 1 字違う・道具が無い・知らない ID では、使わない。使えない時は、部品の困りごとで出る', () => {
  const read = (summary, tools, key = id) => noahBundledCardLine(key, summary, tools);
  assert.deepEqual(read(source.summary, ['size_me']), { pain: good.pain, give: good.give, get: good.get });
  assert.equal(read(source.summary + '.', ['size_me']), null); assert.equal(read(source.summary, ['other']), null);
  for (const key of ['none', 'toString', '__proto__']) assert.equal(read(source.summary, ['size_me'], key), null);
  const detail = { id, name: 'FitCard', summary: source.summary, summaryJa: null, host: null, provider: 'p', tools: 1, users: 0, checkedAt: null, connect: { taps: 1, typed: 0, price: { model: 'free' } } };
  assert.equal(noahAgentCard(detail, { line: read('changed', []), partCard: { tool: 'x', pain: source.pain } }).words.tier, 2);
});

void test('道具: 落ちた行を入れない。人の確かめが要る分野は --reviewed の物だけ。同じ seed は同じ行。ID の順', () => {
  const held = [...sources].find(([, one]) => one.sensitive), draft = { [id]: { ...good }, bad: { ...good }, [held[0]]: { pain: '内容が難しくて、読みきれない。', give: '知りたい事', get: '合う説明', tool: held[1].tools[0].label } };
  assert.deepEqual(cardLineCheck(draft, sources).map((p) => p.id), ['bad']);
  const once = cardLineMerge({}, draft, sources);
  assert.deepEqual(Object.keys(once.lines), [id]); assert.deepEqual(once.held, [held[0]]); assert.equal(once.lines[id].summary, source.summary);
  assert.deepEqual(Object.keys(cardLineMerge({}, draft, sources, [held[0]]).lines), id < held[0] ? [id, held[0]] : [held[0], id]);
  assert.deepEqual(Object.keys(cardLineMerge({ zzz: good }, draft, sources).lines), [id, 'zzz']);
  const picked = cardLineSample(lines, 30, 20261225);
  assert.equal(new Set(picked).size, 30); assert.deepEqual(picked, cardLineSample(lines, 30, 20261225)); assert.notDeepEqual(picked, cardLineSample(lines, 30, 7));
});
