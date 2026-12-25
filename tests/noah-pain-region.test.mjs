// 困りごとから選ぶ: 道を選ぶ時に、国と言葉を見る（docs/noah/spec-250-first-look.md の 3.2・3.3・3.6 の 2〜3）。
// 本物の部品のカード（data/noah-part-cards.json）で確かめる。見本の文は、ここで確かめた道具に着く物だけ。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evePainCards, evePainPlan, evePainScopedCards } from '../lib/eve-pain-intake.ts';
import { noahCardLanguages, noahRegions, NOAH_REGION_LABEL } from '../lib/noah-need-concepts.ts';
import { NOAH_PAIN_EXAMPLES } from '../lib/noah-pain-words.ts';
import { engineeringEveHref } from '../lib/noah-engineering-eve.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as painIntake from '../lib/eve-pain-intake.ts';
import * as engineeringEve from '../lib/noah-engineering-eve.ts';
import * as partCards from '../lib/noah-part-cards.ts';
import * as painWords from '../lib/noah-pain-words.ts';
import * as localSpeech from '../lib/mini-local-speech.ts';
import * as makeEntry from '../lib/noah-make-entry.ts';

const cards = evePainCards(JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards);
const JAPAN = { region: 'jp', language: 'ja' };
const cardRegions = (card) => [...new Set([...noahRegions(card.pain ?? ''), ...noahRegions(card.name)])];
const cardLanguages = (card) => noahCardLanguages(`${card.pain ?? ''} ${card.name} ${card.description} ${card.tool} ${card.consumes.join(' ')}`);
/** 日本語の人に合う道具か（国が無いか日本、言葉が無いか日本語か英語を含む）。 */
const fitsJapan = (card) => {
  const regions = cardRegions(card), languages = cardLanguages(card);
  return (!regions.length || regions.includes('jp')) && (!languages.length || languages.includes('ja') || languages.includes('en'));
};
/** 道に出る全部のカード（決まった道と、候補。聞く時の選択肢も、候補の中から作る）。 */
const routeCards = (plan) => [plan.chosen, ...plan.matches.map((match) => match.card)].filter(Boolean);

void test('a Japanese reader asking about a scam SMS is not sent to a Spanish-only tool or to Kenyan and Nigerian bank tools', () => {
  const text = '届いたSMSが詐欺かどうか分からない';
  const before = evePainPlan(text, cards);
  // 国と言葉を見ない時（引数を渡さない時）は、今までと同じ: スペイン語の道具が 1 番目。
  assert.equal(before.chosen?.name, 'AIM SHIELD');
  assert.deepEqual(evePainPlan(text, cards, null), before);
  const plan = evePainPlan(text, cards, JAPAN);
  for (const card of routeCards(plan)) {
    assert.notEqual(card.name, 'AIM SHIELD');
    assert.notEqual(card.name, 'Africa Contacts');
    assert.doesNotMatch(`${card.pain} ${card.tool}`, /スペイン語|comprobar|ケニア|ナイジェリア/u);
  }
  // 外した結果、合う物が無い時は、今の「まだ合う道具がありません」（Eve への相談）になる。外した物は戻さない。
  assert.equal(plan.matches.length, 0);
  assert.equal(plan.chosen, null);
  // 4 つ目の引数で渡しても、同じ。答えの鍵と一緒に渡せる。
  assert.deepEqual(evePainPlan(text, cards, null, JAPAN), plan);
});

void test('a country named in the problem itself keeps that country’s tools', () => {
  const text = 'スイスの取引先が本当に登記された会社か確かめたい。毎回30分かかる。月に3回くらい。';
  const plan = evePainPlan(text, cards, JAPAN);
  assert.equal(plan.chosen?.name, 'BUMIT');
  // 国の名前が無ければ、スイスの道具は外れる。
  assert.ok(!evePainPlan('取引先が本当に登記された会社か確かめたい', cards, JAPAN).matches.some((match) => match.card.name === 'BUMIT'));
});

void test('scoped cards: tools with no country are kept, foreign-country tools and other-language-only tools are dropped', () => {
  const scoped = evePainScopedCards('', cards, JAPAN);
  assert.ok(scoped.length > 0 && scoped.length < cards.length);
  for (const card of scoped) assert.ok(fitsJapan(card), card.name);
  for (const card of cards.filter((item) => !scoped.includes(item))) assert.ok(!fitsJapan(card), card.name);
  assert.ok(scoped.some((card) => card.name === 'Loafy: Sourdough Bread Baking'), 'a tool with no country stays');
  assert.ok(scoped.some((card) => cardRegions(card).includes('jp')), 'a Japanese tool stays');
  assert.ok(!scoped.some((card) => card.name === 'Multiservicios services'), 'a Spanish-only tool goes');
  // 英語の言葉がある道具は、言葉では外さない（英語・中国語の両方で探せる道具）。
  assert.ok(scoped.some((card) => card.name === 'Agenlify AI Agent Directory'));
  // 何も渡さない時は、全部を残す。
  assert.equal(evePainScopedCards('', cards).length, cards.length);
});

void test('the new country rules read Sweden, Turkey, Spain and Mexico, and Kenya and Nigeria stay under Africa once', () => {
  assert.deepEqual(noahRegions('スウェーデンの会社'), ['se']);
  assert.deepEqual(noahRegions('トルコの祝日'), ['tr']);
  assert.deepEqual(noahRegions('スペインの宿'), ['es']);
  assert.deepEqual(noahRegions('メキシコの天気'), ['mx']);
  assert.deepEqual(noahRegions('Kenya and Nigeria banks'), ['africa']);
  assert.deepEqual(noahRegions('ケニアやナイジェリアの銀行'), ['africa']);
  // 「スペイン語」は国ではなく言葉（言葉は noahCardLanguages が読む）。
  assert.deepEqual(noahRegions('届いた SMS が詐欺か（スペイン語）'), []);
  for (const region of ['se', 'tr', 'es', 'mx']) assert.ok(NOAH_REGION_LABEL[region], region);
});

void test('card languages: language names and a small table of Spanish and Portuguese words; English and Japanese are read too', () => {
  assert.deepEqual(noahCardLanguages('AIM SHIELD comprobar_mensaje texto').sort(), ['es', 'pt']);
  assert.deepEqual(noahCardLanguages('詐欺を見分けたい人の手間（スペイン語）'), ['es']);
  assert.deepEqual(noahCardLanguages('Busca leis: pesquisar'), ['pt']);
  assert.deepEqual(noahCardLanguages('Search by English or Chinese task').sort(), ['en', 'zh']);
  assert.deepEqual(noahCardLanguages('日本語の文を読む'), ['ja']);
  // 国の名前（Germany）は、言葉（German）と読まない。
  assert.deepEqual(noahCardLanguages('Shopping assistant for Germany'), []);
  assert.deepEqual(noahCardLanguages('checkDomain domain'), []);
  assert.deepEqual(noahCardLanguages('search_companies query'), []);
});

void test('the three examples reach a tool a Japanese reader can use, each in a different field', () => {
  assert.equal(NOAH_PAIN_EXAMPLES.length, 3);
  const expected = ['FitCard', 'Life Scenario', 'IDPhoto.ai Passport & Visa Photos'];
  NOAH_PAIN_EXAMPLES.forEach((example, index) => {
    const plan = evePainPlan(example, cards, JAPAN);
    assert.ok(plan.matches.length > 0, example);
    assert.ok(plan.chosen, example);
    assert.equal(plan.chosen.name, expected[index], example);
    assert.ok(fitsJapan(plan.chosen), example);
    assert.ok(evePainScopedCards(example, cards, JAPAN).includes(plan.chosen), example);
    // 見本は、自分でやると何分かを言っているので、得かどうかの 1 行が出る。
    assert.match(plan.verdictLine ?? '', /自分でやると 1 回/u, example);
  });
  assert.equal(new Set(expected).size, 3);
});

const painModules = {
  '@/lib/eve-pain-intake': painIntake, '@/lib/noah-engineering-eve': engineeringEve, '@/lib/noah-part-cards': partCards,
  '@/lib/noah-pain-words': painWords, '@/lib/mini-local-speech': localSpeech, '@/lib/noah-make-entry': makeEntry,
};

void test('the problem page: the examples are the three, Japanese readers get the scoped route, the back link says ホームへ戻る', async () => {
  const ui = screen({ modules: painModules });
  const page = ui.mount('components/noah-pain-entrance.tsx', { cards });
  assert.equal(page.find('a').filter((node) => node.props.href === '/noah' && page.text(node) === 'ホームへ戻る').length, 1);
  assert.doesNotMatch(page.text(), /Noahに戻る/);
  for (const example of NOAH_PAIN_EXAMPLES) assert.equal(page.find('button', example).length, 1, example);
  const [field] = page.nodes().filter((node) => node.type === 'textarea');
  assert.match(field.props.placeholder, /^例：ネットでシャツを買う時/u);
  await page.click(NOAH_PAIN_EXAMPLES[0]);
  assert.match(page.text(), /FitCard/);
  // 日本語の人には、スペイン語だけの道具が出ない。
  await page.change(field, '届いたSMSが詐欺かどうか分からない');
  await page.submit(page.find('form')[0]);
  assert.doesNotMatch(page.text(), /AIM SHIELD|Africa Contacts/);
  assert.match(page.text(), /まだ合う道具がありません/);
  assert.equal(page.nodes().filter((node) => node.props?.['data-noah-make-answer'] === 'wait').length, 1);
  assert.equal(page.find('a').filter((node) => node.props.href === engineeringEveHref('create', 'ja')).length, 1);
  // 道を出すだけでは、何も送らない。記録の枠を出した時に、自分の記録の番号（epoch）を 1 回読むだけ（R-noah-data-commons-13）。困りごとの文は載せない。
  assert.deepEqual(ui.calls.map((call) => [call.method, call.url, call.body]), [['GET', '/api/noah/pain-ledger?view=mine', undefined]]);
});

void test('the problem page shares the official-endpoint refusal only after the person declines the existing path', async () => {
  const ui = screen({ modules: painModules });
  const page = ui.mount('components/noah-pain-entrance.tsx', { cards });
  const [field] = page.nodes().filter((node) => node.type === 'textarea');
  await page.change(field, 'Instagram の保存済み投稿を一覧にする');
  await page.submit(page.find('form')[0]);
  assert.equal(page.nodes().filter((node) => node.props?.['data-noah-make-answer']).length, 0);
  await page.click('どれも違う');
  assert.equal(page.nodes().filter((node) => node.props?.['data-noah-make-answer'] === 'unavailable').length, 1);
  assert.match(page.text(), /受け取り箱/u);
  assert.equal(page.find('a').filter((node) => node.props.href === engineeringEveHref('create', 'ja')).length, 0);
  assert.equal(page.find('a').filter((node) => node.props.href === '/noah/inbox').length, 1);
  assert.equal(page.find('button', '候補に戻る').length, 1);
  assert.equal(page.find('button', '困りごとの文を写す').length, 1);
  assert.equal(ui.calls.length, 0);
});
