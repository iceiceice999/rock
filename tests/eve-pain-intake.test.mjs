// 話から道を出す口（task 148。lib/eve-pain-intake.ts）と、困りごとを書いた部品のカード（data/noah-part-cards.json）。ここでは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EVE_PAIN_MAX_CHARS, eveMatchPainCards, eveParsePainSpeech, evePainCardKey, evePainCards, evePainPlan, evePainTerms } from '../lib/eve-pain-intake.ts';

const cards = JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards;
const key = (plan) => (plan.chosen ? evePainCardKey(plan.chosen) : null);

void test('困りごとを書いたカードが 100 枚以上あり、空の文字は 0 枚', () => {
  const written = cards.filter((card) => typeof card.pain === 'string');
  assert.ok(written.length >= 100, `pain を書いたカードは ${written.length} 枚`);
  for (const card of cards) {
    for (const field of ['pain', 'evidence']) {
      assert.ok(card[field] === null || (typeof card[field] === 'string' && card[field].trim().length > 0), `${card.server}#${card.tool} の ${field} が空の文字`);
    }
  }
  // 並べるのは、困りごとが書かれ、読み取りだけと宣言された物だけ。
  const pool = evePainCards(cards);
  assert.equal(pool.length, written.filter((card) => card.readOnly).length);
  assert.ok(pool.every((card) => card.pain && card.readOnly));
});

void test('話した文を読む: 分数（時間・半・漢数字）、回数、自分でやりたい事', () => {
  assert.equal(eveParsePainSpeech('毎回30分くらいかかってる').selfMinutes, 30);
  assert.equal(eveParsePainSpeech('探すのに1時間半かかる').selfMinutes, 90);
  assert.equal(eveParsePainSpeech('2時間15分かけて作っている').selfMinutes, 135);
  assert.equal(eveParsePainSpeech('三十分かかる').selfMinutes, 30);
  assert.equal(eveParsePainSpeech('半日つぶれる').selfMinutes, 240);
  assert.equal(eveParsePainSpeech('It takes 45 minutes every time').selfMinutes, 45);
  assert.equal(eveParsePainSpeech('時間は言わない').selfMinutes, null);
  assert.equal(eveParsePainSpeech('毎日やってる').repeatsPerMonth, 30);
  assert.equal(eveParsePainSpeech('週に2回ある').repeatsPerMonth, 8);
  assert.equal(eveParsePainSpeech('月に3回くらい').repeatsPerMonth, 3);
  assert.equal(eveParsePainSpeech('今回だけ知りたい').repeatsPerMonth, 1);
  assert.equal(eveParsePainSpeech('twice? 3 times a week').repeatsPerMonth, 12);
  assert.equal(eveParsePainSpeech('いつかやる').repeatsPerMonth, null);
  assert.deepEqual(eveParsePainSpeech('メールの返事は自分で書きたい').keepForSelf, ['メールの返事']);
  assert.deepEqual(eveParsePainSpeech('I want to choose the colors myself').keepForSelf, ['the colors']);
});

void test('1,000 文字を越えた分は読まない', () => {
  const long = 'あ'.repeat(EVE_PAIN_MAX_CHARS + 500);
  assert.equal(eveParsePainSpeech(long).text.length, EVE_PAIN_MAX_CHARS);
});

void test('同じ文なら、同じ道を返す（LLM・時計・通信を使わない）', () => {
  const text = 'スイスの取引先が本当に登記されている会社か確かめたい。毎回30分くらいかかってる。月に3回くらい。';
  assert.deepEqual(evePainPlan(text, cards), evePainPlan(text, cards));
  assert.deepEqual(evePainPlan(text, [...cards].reverse()), evePainPlan(text, cards), 'カードの並びで結果が変わらない');
});

void test('困りごとに合う部品を選び、「自分でやると 1 回◯分 → この道だと◯分」を 1 行で出す', () => {
  const swiss = evePainPlan('スイスの取引先が本当に登記されている会社か確かめたい。毎回30分くらいかかってる。月に3回くらい。', cards);
  assert.equal(key(swiss), 'mcp-registry:ai.bumit/verify-business#search_companies');
  assert.match(swiss.verdictLine, /自分でやると 1 回 30 分 → この道だと 0 分/);
  assert.equal(swiss.mvp, true);
  assert.deepEqual(swiss.inputs, ['name']);
  assert.deepEqual(swiss.defaulted, [], '回数を言ったので、既定は置かない');

  assert.equal(key(evePainPlan('届いたSMSが詐欺かどうか分からない', cards)), 'mcp-registry:ai.aim-shield/mcp#comprobar_mensaje');
  assert.equal(key(evePainPlan('サワードウのパンを焼くとき、粉と水の量を毎回計算するのが面倒。1回15分。', cards)), 'mcp-registry:ai.loafy/loafy#calculate_bread_dough');
  assert.equal(key(evePainPlan('障害福祉の加算の単位数を調べたい', cards)), 'mcp-registry:ai.fukushi/dictionary#search_articles');
});

void test('分数が分からない時は聞かず、言えば得かどうかを出すと伝える', () => {
  const plan = evePainPlan('届いたSMSが詐欺かどうか分からない', cards);
  assert.equal(plan.question, null);
  assert.equal(plan.mvp, null);
  assert.match(plan.verdictLine, /自分でやると何分かかるかを言うと、得かどうかを出します/);
  assert.match(plan.defaulted.join(''), /回数は聞かずに/);
});

void test('道が変わらない時は聞かない（聞いた回数 0）。道が 2 つに分かれる時だけ、1 つ聞く', () => {
  const clear = [
    'スイスの取引先が本当に登記されている会社か確かめたい',
    '届いたSMSが詐欺かどうか分からない',
    'サワードウのパンの粉と水の量を計算したい',
    '輸出する物の関税の番号を探すのに1時間半かかる',
    '障害福祉の加算の単位数を調べたい',
    'ホームページの PDF が読み上げで読めるか確かめたい',
    '会社の名前を決めたいけど商標がかぶってないか不安',
  ];
  const asked = clear.map((text) => evePainPlan(text, cards)).filter((plan) => plan.question !== null);
  assert.equal(asked.length, 0, '1 つの道に決まる時に聞いた');

  const both = evePainPlan('今日の星の位置が知りたい。毎朝見てる', cards);
  assert.ok(both.question, '星の位置を出す部品が 2 つあり、どちらかで道が変わるので聞く');
  assert.ok(both.question.options.length >= 2);
  assert.equal(both.chosen, null);
  const pick = both.question.options[1].key;
  const answered = evePainPlan('今日の星の位置が知りたい。毎朝見てる', cards, pick);
  assert.equal(key(answered), pick);
  assert.equal(answered.question, null, '答えた後は、もう聞かない');
});

void test('合う物が無い時は、道も質問も出さない（推測で選ばない）', () => {
  const plan = evePainPlan('猫がかわいい', cards);
  assert.equal(plan.matches.length, 0);
  assert.equal(plan.chosen, null);
  assert.equal(plan.question, null);
  assert.equal(evePainPlan('', cards).matches.length, 0);
});

void test('困りごとが null のカードは選ばない', () => {
  const withoutPain = cards.map((card) => ({ ...card, pain: null }));
  assert.equal(eveMatchPainCards({ text: 'スイスの会社の登記を確かめたい' }, withoutPain).length, 0);
});

void test('語の分け方: 英語は語、日本語は 2 文字ずつ。ひらがなだけの 2 文字は捨てる', () => {
  const terms = evePainTerms('Search the Swiss register 登記を確かめたい');
  assert.ok(terms.has('swiss') && terms.has('register') && terms.has('search'));
  assert.ok(terms.has('登記'));
  assert.ok(!terms.has('たい'), 'ひらがなだけの 2 文字');
  assert.ok(!terms.has('the'), '英語の小さい語');
});
