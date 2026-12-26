// 負から道を出し、Eve に頼み、使い始めるまでの受入の条件（R-eve-need-resolution-01・02・04・07・09・12）。
// 画面は、試験の台（tests/fixtures/noah/screen.mjs）で本物の部品を動かす。ここでは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { screen } from './fixtures/noah/screen.mjs';
import { evePainCards } from '../lib/eve-pain-intake.ts';
import { eveNeedSentText } from '../lib/eve-need-offer.ts';
import { NOAH_RURI_MODEL, noahHashEmbedder, noahRuriEmbedder, noahUnpackVectors } from '../lib/noah-need-embed.ts';
import { noahNeedRun } from '../lib/noah-need-engine.ts';
import { noahCardProfiles, noahEmbeddingFits, noahLexicalFits } from '../lib/noah-need-route.ts';
import { NOAH_NEED_EVENT_SOURCES, noahNeedEvents } from '../lib/noah-need-sources.ts';
import * as needStore from '../lib/noah-need-store.ts';
import { engineeringEveHref } from '../lib/noah-engineering-eve.ts';
import { NOAH_WISH_EVE_KEY } from '../lib/noah-wish-store.ts';

const data = (path) => JSON.parse(readFileSync(new URL(`../data/${path}`, import.meta.url), 'utf8'));
const cards = data('noah-part-cards.json').cards;
const painCards = evePainCards(cards);
const profiles = noahCardProfiles(cards);
const vectorFile = data('noah-part-card-vectors.json');
/** 合うカードがある 35 問（カードの言葉をそのまま使わない言い方）。 */
const questions = data('noah-need-eval.json').queries.filter((query) => query.expect.length)
  .map((query) => ({ text: query.text, expect: query.expect.map((index) => profiles.find((profile) => profile.card === painCards[index]).key) }));

const DAY = 86_400_000, NOW = Date.parse('2026-12-08T15:00:00Z'), TZ = 540;
const ALL = Object.fromEntries(NOAH_NEED_EVENT_SOURCES.map((source) => [source, true]));
const ID = '0f0e0d0c-1111-4222-a333-444455556666';
const DUBAI = 'ドバイの不動産の相場を知りたい', MENU = '毎週日曜の夜に献立が決まらない', MONEY = 'お金が足りない';
const told = (text, days = 1) => ({ source: 'pain-entrance', text, at: NOW - days * DAY });
const opened = (events, consent = ALL) => ({ ...needStore.noahNeedInitialStore(), consent: { ...needStore.noahNeedInitialStore().consent, ...consent }, events: noahNeedEvents(events, consent, NOW) });

/** ホームの箱を開く。offline の時は、意味の近さのモデルを取りに行かない（言葉の重なりで合わせる）。 */
async function panel(state, { reply = () => ({ builder: false }), ownerScope = 'me', offline = true } = {}) {
  let held = state;
  const view = screen({
    navigator: { onLine: !offline },
    fetch: async (request) => ({ body: { ownerScope, ...reply(request) } }),
    modules: {
      '@/lib/noah-need-store': {
        ...needStore, noahNeedClock: () => NOW, noahNeedTimezoneOffset: () => TZ,
        noahNeedStoreLoad: async () => held,
        noahNeedStoreUpdate: async (operation) => { held = operation(held); return { state: held, saved: true }; },
        noahNeedRemember: async () => ({ state: held, accepted: [], stored: [] }),
      },
    },
  });
  const page = view.mount('components/noah-need-panel.tsx', { ownerScope });
  await page.flush();
  return { page, calls: view.calls, storage: view.storage };
}
const headings = (page) => page.nodes().filter((node) => node.type === 'h3').map((node) => page.text(node));
const posts = (calls) => calls.filter((call) => call.method !== 'GET');

void test('Eveに頼んだ事の続きを同じ本人の一覧に追加し、別人の返事は出さない', async () => {
  const build = index => ({ id: `build-${index}`, text: `試運転記録 ${index}`, state: 'offered', agentId: null, solved: false,
    createdAt: NOW, signature: [], coarse: null, sensitive: false });
  const nextBuild = 'opaque-v1+20/last';
  let wrongOwner = false;
  const reply = ({ url }) => {
    const after = new URL(url, 'https://avoado.si').searchParams.get('after');
    if (!after) return { builder: true, builds: Array.from({ length: 20 }, (_, index) => build(index + 1)), nextBuild };
    assert.equal(after, nextBuild);
    return { ...(wrongOwner ? { ownerScope: 'someone-else' } : {}), builder: true, builds: [build(20), build(21)] };
  };
  const { page, calls } = await panel(opened([]), { reply });
  assert.equal(page.find('button', '使う').length, 20);
  await page.click('続きを読む');
  assert.equal(page.find('button', '使う').length, 21);
  assert.equal(page.find('button', '続きを読む').length, 0);
  assert.equal(calls.every(call => call.method === 'GET' && call.headers['X-Rock-Owner-Scope'] === 'me'), true);

  wrongOwner = true;
  const later = await panel(opened([]), { reply });
  await later.page.click('続きを読む');
  assert.equal(later.page.find('button', '使う').length, 0);
  assert.equal(later.page.find('button', '続きを読む').length, 0);

  const thirdCursor = 'opaque-v1+40/last';
  const ranged = (start, count) => Array.from({ length: count }, (_, index) => build(start + index));
  const history = await panel(opened([]), { reply: ({ url }) => {
    const after = new URL(url, 'https://avoado.si').searchParams.get('after');
    if (!after) return { builder: true, builds: ranged(1, 20), nextBuild };
    if (after === nextBuild) return { builder: true, builds: [build(20), ...ranged(21, 20)], nextBuild: thirdCursor };
    assert.equal(after, thirdCursor);
    return { builder: true, builds: [build(1), build(41)] };
  } });
  await history.page.click('続きを読む');
  assert.equal(history.page.find('button', '使う').length, 40);
  await history.page.click('続きを読む');
  assert.equal(history.page.find('button', '使う').length, 41);
  assert.equal(history.page.find('button', '続きを読む').length, 0);
});

void test('作る処理が閉じている間: 頼んだ後の文と、Eve の相談画面へ行くボタンが出て、直した 1 文だけが渡る（R-02）', async () => {
  const { page, calls, storage } = await panel(opened([told(MENU)]), { reply: (request) => request.method === 'POST' ? { recorded: true } : { builder: false } });
  assert.equal(page.find('a', 'Eve の画面で続ける').length, 0, '頼む前は出ない');
  await page.change(page.find('textarea')[0], '日曜の献立を考えてほしい');
  await page.click('Eveに作ってもらう');
  assert.ok(page.text().includes('頼みを受け付けました。まだ自動では作れません。今すぐ作る時は、Eve の画面で続けられます。'));
  assert.equal(page.text().includes('試運転まで作り'), false);
  const [link, ...others] = page.find('a', 'Eve の画面で続ける');
  assert.equal(others.length, 0);
  assert.equal(link.props.href, engineeringEveHref('create', 'ja'), '行き先は、今ある Eve の相談画面');
  assert.equal(storage.has(NOAH_WISH_EVE_KEY), false, '押すまで渡さない');
  await page.press(link);
  assert.equal(storage.get(NOAH_WISH_EVE_KEY), '日曜の献立を考えてほしい');
  assert.equal(posts(calls).length, 1);
});

void test('負が出てから使い始めるまでに、本人が押すのは 2 回（作ってもらう・使う）（R-12）', async () => {
  let state = null;
  const build = () => ({ id: ID, state, text: state === 'offered' ? '「献立の係」を、試しに作っておきました。使う？' : `「献立の係」（${state}）`, agentId: 'agent-1', solved: false, createdAt: NOW, signature: ['献立'], coarse: { kind: 'decide', stage: null, domain: 'food', period: 'weekly', bucket: null }, sensitive: false });
  const { page, calls } = await panel(opened([told(MENU)]), {
    reply: ({ method, body }) => {
      if (method === 'POST') state = body.action === 'accept' ? 'accepted' : 'offered';
      return { builder: true, builds: state ? [build()] : [] };
    },
  });
  let presses = 0;
  const press = async (label) => { presses += 1; await page.click(label); };
  // 1 文は下書きが入っているので、直さなくても頼める。
  await press('Eveに作ってもらう');
  assert.ok(page.text().includes(eveNeedSentText('building')));
  assert.equal(page.find('a', 'Eve の画面で続ける').length, 0, '開いている時は、Eve の画面へ回さない');
  await press('使う');
  assert.equal(presses, 2);
  assert.equal(page.find('button', '使う').length, 0, '押した後に、もう 1 回の確認が出ない');
  assert.equal(page.find('a', 'この Agent を開く').length, 1, 'もう使える');
  assert.equal(page.nodes().some((node) => node.type === 'dialog' || node.type === 'input' || node.props.role === 'dialog'), false, '確認の箱・同意の欄が無い');
  assert.deepEqual(posts(calls).map((call) => call.body.action ?? 'ask'), ['ask', 'accept'], '押した 2 回の分だけ送る');
  assert.deepEqual(posts(calls)[1].body, { id: ID, action: 'accept' });
});

void test('型からすぐ届いた時は、「作る」と言う文を出さず、届いた物の文と「使う」だけを出す（R-03・R-12）', async () => {
  for (const [state, mine] of [['offered', true], ['queued', true], ['offered', false]]) {
    const { page } = await panel(opened([told(MENU)]), {
      reply: ({ method, body }) => ({ builder: true, builds: method === 'POST' ? [{ id: ID, state, text: state === 'offered' ? '「献立の係」を、試しに作っておきました。使う？' : '順番を待っています。', agentId: null, solved: false, createdAt: NOW,
        // サーバーは、負の印の重なりを除いて並べ直してから返す。
        signature: mine ? [...new Set(body.signature)].sort((a, b) => (a < b ? 1 : -1)) : ['別の負'], coarse: null, sensitive: false }] : [] }),
    });
    await page.click('Eveに作ってもらう');
    const arrived = state === 'offered' && mine;
    assert.equal(page.text().includes(eveNeedSentText('building')), !arrived, `${state} ${mine}`);
    assert.equal(page.find('button', '使う').length, state === 'offered' ? 1 : 0);
  }
});

void test('「お金が足りない」の負: 1 つ目に「稼ぎたいの一言」の入口が出る。ほかの負の道は、その下（R-01）', async () => {
  const { page, storage } = await panel(opened([told(DUBAI, 1), told(DUBAI, 3), told(DUBAI, 5), told(MONEY)]));
  const [first, ...rest] = headings(page);
  assert.equal(first, '「稼ぎたい」と、Eve に頼めます');
  assert.ok(rest.includes('この道が合いそうです'), 'ほかの負の道は残る');
  assert.ok(page.text().includes('「お金が足りない」が困りごとから選ぶに出ていて、稼ぎたい、と読みました。Eve に一言で頼めます。'));
  await page.press(page.find('a', 'Eve の画面で頼む')[0]);
  assert.equal(storage.get(NOAH_WISH_EVE_KEY), '稼ぎたい', '元の文は渡さない');
});

void test('本人が開けた入口からだけ読む。15 の入口のどれも、開けていなければ 0 件（R-04・R-07）', async () => {
  assert.equal(NOAH_NEED_EVENT_SOURCES.length, 15);
  const raw = NOAH_NEED_EVENT_SOURCES.map((source) => ({ source, text: `${source} で献立が決まらない`, at: NOW - DAY }));
  assert.deepEqual(noahNeedEvents(raw, {}, NOW), []);
  assert.deepEqual(needStore.noahNeedApplyEvents(needStore.noahNeedInitialStore(), raw, NOW).state.events, []);
  assert.equal(noahNeedEvents(raw, ALL, NOW).length, 15, '全部開ければ、全部の入口から読む');
  for (const source of NOAH_NEED_EVENT_SOURCES) {
    assert.deepEqual(noahNeedEvents(raw, { [source]: true }, NOW).map((event) => event.source), [source]);
    assert.equal(noahNeedEvents(raw, { ...ALL, [source]: false }, NOW).some((event) => event.source === source), false, source);
  }
  const { page, calls } = await panel(opened(raw, {}));
  assert.equal(page.text(), '', '開けていない人のホームには、箱も出ない');
  assert.equal(posts(calls).length, 0);
});

void test('ホームに出す道は 3 つまでで、その全部に理由の文がある（R-04・R-07）', async () => {
  // 相手の違う道具に確かに合う負を 6 つ。
  const servers = new Set(), texts = [];
  for (const { text } of questions) {
    const [fit] = noahLexicalFits(text, profiles);
    const server = fit?.tier === 'sure' && profiles.find((profile) => profile.key === fit.key).card.server;
    if (server && !servers.has(server) && texts.length < 6) { servers.add(server); texts.push(text); }
  }
  assert.equal(texts.length, 6);
  const state = { ...opened(texts.map((text) => told(text))), homeRegions: ['jp', 'us', 'ae', 'de', 'gb', 'fr', 'ca', 'au'] };
  const result = await noahNeedRun({ events: state.events, embedder: noahHashEmbedder(), profiles, now: NOW, tzOffsetMinutes: TZ, options: { homeRegions: state.homeRegions } });
  assert.ok(result.routes.filter(({ route }) => route.tier !== 'none').length > 3, '合う道は 3 つより多い');
  assert.equal(result.feed.length, 3);
  const { page } = await panel(state);
  const shown = page.nodes().filter((node) => node.type === 'li' && node.props.className === 'card');
  assert.equal(shown.length, 3);
  shown.forEach((node, index) => {
    const reason = page.text(page.nodes(node).find((child) => child.props.className === 'reason'));
    assert.equal(reason, result.feed[index].reason);
    assert.match(reason, /出ていて.*。.+。/u, '何を読んだかと、どの道かの 2 文');
  });
});

void test('意味の近さのモデルが読めない端末でも、言葉の一致で出る道は減らない（R-09）', async () => {
  const state = opened([told(DUBAI, 1), told(DUBAI, 3)]);
  const { page: words } = await panel(state);
  assert.ok(headings(words).includes('この道が合いそうです'));
  // この台には Worker が無いので、モデルを読もうとして失敗する。
  const { page: failed } = await panel(state, { offline: false });
  assert.equal(failed.text(), words.text());
});

void test('カードの数がある時は、言葉ではなく意味の近さで 1 番を選ぶ（言葉の一致では 1 番に出ない問い）（R-09）', async () => {
  const vectors = noahUnpackVectors(vectorFile, NOAH_RURI_MODEL);
  const missed = questions.filter(({ text, expect }) => !expect.includes(noahLexicalFits(text, profiles)[0]?.key));
  assert.ok(missed.length > 0);
  const homeRegions = [...new Set(profiles.flatMap((profile) => profile.regions))];
  for (const { text, expect } of missed) {
    // モデルの代わりに、合うカードと同じ向きを返す。ここで確かめるのは、選び方が数の近さを使う事だけ。
    const embedder = { id: NOAH_RURI_MODEL.id, dims: NOAH_RURI_MODEL.dims, sameThreshold: 0.83, embed: async (items) => items.map(() => vectors.get(expect[0])) };
    const input = { events: noahNeedEvents([told(text)], ALL, NOW), profiles, now: NOW, tzOffsetMinutes: TZ, options: { homeRegions } };
    const top = (result) => result.routes[0].route.steps.find((step) => step.key)?.key ?? null;
    assert.equal(expect.includes(top(await noahNeedRun({ ...input, embedder: noahHashEmbedder(), cardVectors: null }))), false, text);
    const keys = (await noahNeedRun({ ...input, embedder, cardVectors: vectors })).routes[0].route.steps.map((step) => step.key);
    assert.ok(keys.includes(expect[0]), text);
  }
});

void test('35 問の試し: 言葉の一致だけの時に 1 番に出る数は 29（比べる元の数）', () => {
  assert.equal(questions.length, 35);
  const words = questions.filter(({ text, expect }) => expect.includes(noahLexicalFits(text, profiles)[0]?.key)).length;
  assert.equal(words, 29, '変わった時は、scripts/noah-need-eval.mjs で意味の近さの方も測り直す');
});

// 本物のモデル（37MB）はリポジトリに無い。NOAH_TRANSFORMERS（scripts/noah-need-eval.mjs と同じ）を渡した時だけ、取り寄せて測る。
void test('35 問の試し: 意味の近さで 1 番に出る数は、言葉の一致だけの時より減らない（R-09）', { skip: process.env.NOAH_TRANSFORMERS ? false : 'モデルが手元に無い（NOAH_TRANSFORMERS を渡すと測る）' }, async () => {
  const { pipeline } = await import(pathToFileURL(process.env.NOAH_TRANSFORMERS).href);
  const extract = await pipeline('feature-extraction', NOAH_RURI_MODEL.source, { dtype: 'q8' });
  const embedder = noahRuriEmbedder((texts, options) => extract(texts, options));
  const vectors = noahUnpackVectors(vectorFile, embedder);
  const asked = await embedder.embed(questions.map(({ text }) => text), 'query');
  const meaning = questions.filter(({ expect }, index) => expect.includes(noahEmbeddingFits(asked[index], vectors)[0].key)).length;
  const words = questions.filter(({ text, expect }) => expect.includes(noahLexicalFits(text, profiles)[0]?.key)).length;
  assert.ok(meaning >= words, `意味 ${meaning}・言葉 ${words}`);
});
