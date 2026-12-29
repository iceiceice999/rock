// 公式の X に出す、今日の下書き（作業票 403 の、X の鍵が要らない所）。通信しない。投稿しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import { createNoahOperatorDesk } from '../lib/noah-operator-desk.ts';
import { noahPinTopic } from '../lib/noah-pins.ts';
import { noahXCandidates, noahXDay, noahXDenied, noahXDraft, noahXPool, noahXPost, noahXPostProblem, noahXPostUrl, NOAH_X_REPEAT_DAYS } from '../lib/noah-x-agent-post.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const PARTS = JSON.parse(read('../data/noah-part-cards.json')).cards;
const NOW = Date.UTC(2026, 11, 29, 0, 0, 0);
const card = (id, over = {}) => ({ id, name: 'FitCard', words: { tier: 2, pain: 'シャツの実寸を知りたい人の手間', does: '', give: '依頼', get: '成果' }, facts: [{ key: 'tools', label: '道具', value: '8', text: '道具 8' }], ...over });

void test('候補: お金の分野・出さない語・困りごとの無い物は入らない。いつも同じ順で、重なりが無い', () => {
  const pool = noahXPool(PARTS), by = new Map(PARTS.map((part) => [part.server, part]));
  assert.ok(pool.length >= NOAH_X_REPEAT_DAYS * 2 + 10, `候補が ${pool.length} 件`);
  assert.equal(new Set(pool).size, pool.length);
  assert.deepEqual(noahXPool([...PARTS].reverse()), pool);
  for (const id of pool) {
    const part = by.get(id);
    assert.ok(part.pain);
    assert.notEqual(noahPinTopic(part.name, part.description), 'money');
    assert.equal(noahXDenied(`${part.name}\n${part.description}\n${part.pain}`), false);
  }
});

void test('出さない語: 当たる語と、似ているだけの語', () => {
  for (const word of ['生命保険の比較', 'サプリを探す', 'Bitcoin price', 'sports betting', 'US elections', 'crypto wallet', 'がんの患者']) assert.equal(noahXDenied(word), true, word);
  for (const word of ['investigate a bug', 'better assistant', 'alphabet', 'stockpot', '株分けの仕方', 'latency', 'update the date']) assert.equal(noahXDenied(word), false, word);
});

void test('順番: 1 年を通して、同じ Agent は 30 日以内に 2 回出ない（代わりが出た日も）', () => {
  const pool = noahXPool(PARTS), start = noahXDay(NOW);
  // 代わりが最も多く要る時も含めて、どの組み合わせでも 30 日以上あく。
  const last = new Map();
  for (let n = 0; n < 365; n += 1) {
    const picks = noahXCandidates(pool, start + n);
    assert.equal(picks.length, 4);
    assert.equal(new Set(picks).size, 4);
    const id = picks[n % 7 === 3 ? 1 + (n % 3) : 0];
    if (last.has(id)) assert.ok(n - last.get(id) >= NOAH_X_REPEAT_DAYS, `${id} が ${n - last.get(id)} 日で 2 回`);
    last.set(id, n);
  }
});

void test('候補が 30 件より少ない時は、出さない日を作る。代わりは出さない。0 件でも落ちない', () => {
  const small = ['a-1', 'a-2', 'a-3'], days = Array.from({ length: 60 }, (_, day) => noahXCandidates(small, day));
  assert.deepEqual(days.filter((picks) => picks.length).length, 6);
  assert.ok(days.every((picks) => picks.length <= 1));
  assert.deepEqual(noahXCandidates([], 5), []);
});

void test('日は、日本時間の 0 時に変わる', () => {
  const midnight = Date.UTC(2026, 11, 28, 15, 0, 0);
  assert.equal(noahXDay(midnight) - noahXDay(midnight - 1), 1);
});

void test('文: 困りごと・名前と事実・URL の 3 行。URL は決めた形で 1 つだけ', () => {
  const post = noahXPost(card('mcp-registry:ai.fitcard/fitcard'));
  assert.equal(post.text, `シャツの実寸を知りたい人の手間を減らす Agent です。\nFitCard・道具 8\nhttps://avoado.si/noah/ready/agent?id=mcp-registry%3Aai.fitcard%2Ffitcard&src=x`);
  assert.ok(post.length <= 280);
  assert.match(noahXPost(card('abc', { words: { tier: 2, pain: '詐欺を見分けたい人の手間（スペイン語）' } })).text, /^詐欺を見分けたい人の手間を減らす Agent です（スペイン語）。\n/);
  assert.match(noahXPost(card('abc', { words: { tier: 1, pain: 'シャツ、サイズを間違えた。' } })).text, /^シャツ、サイズを間違えた。\n/);
});

void test('文: サイトの形の名前は書かない（X が別のリンクにするため）。@ と # も同じ', () => {
  for (const name of ['haggl.ai', 'firmy.ai: Polish registers', '@someone', 'C#']) assert.match(noahXPost(card('abc', { name })).text, /です。\n道具 8\nhttps/, name);
  assert.match(noahXPost(card('abc', { name: 'robots.txt の見張り' })).text, /robots\.txt の見張り・道具 8/);
});

void test('文: 280 を超える時は 2 行目を落とす。まだ超える時と、説明から取っただけの時は、出さない', () => {
  const long = (n) => ({ tier: 2, pain: `${'あ'.repeat(n)}` });
  assert.equal(noahXPost(card('abc', { words: long(125) })).text.split('\n').length, 2);
  assert.equal(noahXPost(card('abc', { words: long(140) })), null);
  assert.equal(noahXPost(card('abc', { words: { tier: 3, pain: '説明の文' } })), null);
  assert.equal(noahXPost(card('abc', { words: { tier: 2, pain: 'お礼がもらえる' } })), null);
});

void test('門: URL の形・2 つ目の URL・お礼の言葉を通さない', () => {
  const url = noahXPostUrl('abc');
  assert.equal(noahXPostProblem(`よい Agent です。\n${url}`, 'abc'), null);
  assert.equal(noahXPostProblem(`よい Agent です。\n${url}&r=ABCDEFGHJK`, 'abc'), 'url');
  assert.equal(noahXPostProblem(`よい Agent です。\n${noahXPostUrl('other')}`, 'abc'), 'url');
  assert.equal(noahXPostProblem(`https://example.com\n${url}`, 'abc'), 'link');
  assert.equal(noahXPostProblem(`稼げます。\n${url}`, 'abc'), 'reward');
  assert.equal(noahXPostProblem(url, 'abc'), 'empty');
});

void test('本物の候補の全部で、文が門を通る（一覧の名前と困りごとで）', () => {
  const by = new Map(PARTS.map((part) => [part.server, part]));
  const failed = noahXPool(PARTS).filter((id) => !noahXPost(card(id, { name: by.get(id).name, words: { tier: 2, pain: by.get(id).pain } })));
  // 困りごとの中に、サイトの名前などがある物だけが飛ばされる。
  assert.ok(failed.length <= 3, failed.join('\n'));
});

void test('今日の 1 本: 一覧から消えていたら代わりを出す。全部無い時は、下書きなし', async () => {
  const picks = noahXCandidates(noahXPool(PARTS), noahXDay(NOW)), asked = [];
  const image = (c) => `/img/${c.id}`;
  const second = await noahXDraft({ parts: PARTS, now: NOW, image, card: async (id) => { asked.push(id); return id === picks[1] ? card(id) : null; } });
  assert.deepEqual([second.date, second.draft.id, second.draft.image, asked], ['2026-12-29', picks[1], `/img/${picks[1]}`, picks.slice(0, 2)]);
  assert.equal(new URL(second.draft.intent).origin + new URL(second.draft.intent).pathname, 'https://x.com/intent/tweet');
  assert.equal(new URL(second.draft.intent).searchParams.get('text'), second.draft.text);
  assert.equal((await noahXDraft({ parts: PARTS, now: NOW, image, card: async () => null })).draft, null);
});

void test('入口: 運営の人だけ。ほかの人には 404 で、一覧も読まない。書き込みの頼みは受けない', async () => {
  let who = 'operator', reads = 0;
  const desk = createNoahOperatorDesk({ operator: async () => who, automation: async () => [], store: () => { throw Error('使わない'); }, listed: async () => false,
    xDraft: async () => { reads += 1; return { date: '2026-12-29', pool: 1, draft: null }; } });
  const ask = (method = 'GET') => desk(new Request('https://noah.test/api/noah/eve-revenue?view=xdraft', { method }));
  const ok = await ask();
  assert.deepEqual([ok.status, ok.headers.get('cache-control'), (await ok.json()).draft, reads], [200, 'private, no-store', null, 1]);
  assert.equal((await ask('POST')).status, 404);
  who = null;
  assert.deepEqual([(await ask()).status, reads], [404, 1]);
});

void test('画面: 文・絵・X で開く・コピーが出る。運営の人でない時は何も出ない。自動では投稿しないと書いてある', async () => {
  const styles = new Proxy({}, { get: (_, key) => String(key) });
  const mount = async (reply) => {
    const ui = screen({ modules: { '../eye.module.css': { default: styles, __esModule: true } }, fetch: async () => reply });
    const view = ui.mount('app/eye/operations/x-draft.tsx');
    await view.flush();
    return view;
  };
  assert.equal((await mount({ status: 404, body: { error: 'not_found' } })).text().trim(), '');
  const draft = { ...noahXPost(card('abc')), intent: 'https://x.com/intent/tweet?text=a', image: '/api/noah/share-image?id=abc&v=2' };
  const view = await mount({ status: 200, body: { date: '2026-12-29', pool: 100, draft } });
  assert.match(view.text(), /減らす Agent です。[\s\S]*X で開く[\s\S]*文をコピー[\s\S]*自動では投稿しません/);
  assert.equal(view.find('a')[0].props.href, draft.intent);
  assert.equal(view.find('img')[0].props.src, draft.image);
  assert.match((await mount({ status: 200, body: { date: '2026-12-29', pool: 0, draft: null } })).text(), /今日は、出せる Agent がありません/);
  assert.match(read('../app/eye/operations/page.tsx'), /<EyeXDraft \/>/);
});
