// 公開への同意の印と、取り消し（W-noah-data-commons-2 の画面の側。決まり R-noah-data-commons-02）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import * as painIntake from '../lib/eve-pain-intake.ts';
import * as partCards from '../lib/noah-part-cards.ts';
import * as painWords from '../lib/noah-pain-words.ts';
import * as localSpeech from '../lib/mini-local-speech.ts';
import { noahPainInput } from '../lib/noah-pain-ledger.ts';
import { NOAH_OPEN_DATA_LIMITS } from '../lib/noah-open-data.ts';
import { NOAH_OPEN_CONSENT_MESSAGES } from '../lib/noah-i18n-open-consent.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const cards = painIntake.evePainCards(JSON.parse(read('data/noah-part-cards.json')).cards);
const modules = { '@/lib/eve-pain-intake': painIntake, '@/lib/noah-part-cards': partCards, '@/lib/noah-pain-words': painWords, '@/lib/mini-local-speech': localSpeech };
const SCOPE = 'owner-v1:test';
const LIMIT = '1 日に記録できるのは 50 道までです。明日また押せます。';

/** 困りごとの見本を押して、「消えた」「消えなかった」が出た所まで進める。 */
async function pain(props, { ledger = { body: { recorded: true, rows: [] } }, locale } = {}) {
  const ui = screen({ modules, locale, fetch: async ({ url }) => (url === '/api/noah/profile' ? { body: { ownerScope: SCOPE } } : ledger) });
  const page = ui.mount('components/noah-pain-entrance.tsx', { cards, ...props });
  await page.click(painWords.NOAH_PAIN_EXAMPLES[0]);
  const box = () => page.find('input').find((node) => node.props.type === 'checkbox');
  const check = (checked) => { box().props.onChange({ target: { checked } }); page.render(); };
  const sent = () => ui.calls.filter((call) => call.url === '/api/noah/pain-ledger').map((call) => bodyOf(call));
  return { ui, page, box, check, sent };
}
const bodyOf = (call) => (typeof call.body === 'string' ? JSON.parse(call.body) : call.body);

void test('印は初めは入っていない。印なしでも記録でき、同意は送らない', async () => {
  const { page, box, sent } = await pain({ openData: true });
  assert.equal(box().props.checked, false);
  await page.click('消えた');
  assert.equal(sent().length, 1);
  assert.notEqual(sent()[0].openConsent, true);
  assert.equal(noahPainInput(sent()[0]).accepted, true, 'サーバーが受ける形');
  assert.match(page.text(), /「消えた」と記録しました/u);
});

void test('印を入れた時だけ openConsent: true を送る。外せば送らない', async () => {
  const { page, box, check, sent } = await pain({ openData: true });
  check(true);
  assert.equal(box().props.checked, true);
  await page.click('消えなかった');
  check(false);
  await page.click('消えた');
  assert.deepEqual(sent().map((body) => [body.accepted, body.openConsent === true]), [[false, true], [true, false]]);
  assert.equal(noahPainInput(sent()[0]).openConsent, true, 'サーバーが受ける形');
});

void test('別の困りごとに移ったら、印は外れる', async () => {
  const { page, box, check } = await pain({ openData: true });
  check(true);
  await page.click(painWords.NOAH_PAIN_EXAMPLES[1]);
  assert.equal(box().props.checked, false);
});

void test('設定が閉の時は、印も同意の文も出ない。記録は今までどおり', async () => {
  for (const props of [{}, { openData: false }]) {
    const { page, box, sent } = await pain(props);
    assert.equal(box(), undefined);
    assert.doesNotMatch(page.text(), /みんなの表/u);
    await page.click('消えた');
    assert.deepEqual(Object.keys(sent()[0]).sort(), ['accepted', 'expectedMinor', 'routeKey', 'want']);
  }
});

void test('頁は、入口と同じ読み方で設定を読み、開くたびに渡す', () => {
  const page = read('app/noah/pain/page.tsx');
  assert.match(page, /noahOpenDataEnabled\(env /u);
  assert.match(page, /openData=\{openData\}/u);
  assert.match(page, /export const dynamic = 'force-dynamic'/u);
});

void test('同意の前の文: 出る物・人数の下限・外し方・写された表からは消せない事が、印より前にある', async () => {
  const { page, box } = await pain({ openData: true });
  const nodes = page.nodes();
  const note = nodes.find((node) => node.props.id === box().props['aria-describedby']);
  const text = page.text(note);
  assert.match(text, /型・使った道・「消えた」と「消えなかった」の数だけ/u);
  assert.ok(text.includes(`${NOAH_OPEN_DATA_LIMITS.minPeople} 人以上`));
  assert.match(text, /いつでも、「成果データ」の画面から外せます/u);
  assert.match(text, /すでに人が写した表からは消せません/u);
  assert.ok(nodes.indexOf(note) < nodes.indexOf(box()));
  // 案内の行き先に、外すボタンの節がある。
  assert.equal(page.find('a', '「成果データ」の画面を開く')[0].props.href, '/noah/saved?tab=results#noah-open-consent');
  assert.match(read('components/noah-open-consent-withdraw.tsx'), /id="noah-open-consent"/u);
  assert.match(read('components/noah-saved.tsx'), /<NoahOpenConsentWithdraw \/>/u);
});

void test('1 日の上限（429）の文を、そのまま出す', async () => {
  const { page } = await pain({ openData: true }, { ledger: { status: 429, body: { error: LIMIT } } });
  await page.click('消えた');
  assert.ok(page.find('p').some((node) => node.props.role === 'alert' && page.text(node) === LIMIT));
});

const withdraw = (fetch, locale) => { const ui = screen({ fetch, locale }); return { ui, page: ui.mount('components/noah-open-consent-withdraw.tsx') }; };

void test('外すボタン: 押すまで通信せず、決まった本文と見出しを送り、済んだ事を出す。もう一度押せる', async () => {
  const { ui, page } = withdraw(async ({ url }) => ({ body: url === '/api/noah/profile' ? { ownerScope: SCOPE } : { withdrawn: true } }));
  await page.flush();
  assert.equal(ui.calls.length, 0);
  await page.click('みんなの表から外す');
  const post = ui.calls.at(-1);
  assert.deepEqual([post.method, post.url, bodyOf(post)], ['POST', '/api/noah/pain-ledger', { action: 'withdraw-open-consent' }]);
  assert.equal(post.headers['X-Rock-Owner-Scope'], SCOPE);
  assert.equal(post.headers['Content-Type'], 'application/json');
  const done = page.text(page.find('output'));
  assert.match(done, /次の集計から消えます（ふつう 10 分以内）/u);
  assert.match(done, /すでに人が写した表からは消せません/u);
  await page.click('みんなの表から外す');
  assert.equal(ui.calls.filter((call) => call.method === 'POST').length, 2);
});

void test('外せなかった時は、済んだと言わない', async () => {
  const cases = [
    [async ({ url }) => (url === '/api/noah/profile' ? { body: { ownerScope: SCOPE } } : { status: 503, body: { error: '負の台帳を開けません。' } }), /負の台帳を開けません/u, 1],
    [async () => ({ body: { ownerScope: null } }), /Noah を開き直して/u, 0],
    [async () => { throw Error('offline'); }, /通信を確かめて/u, 0],
  ];
  for (const [fetch, message, posts] of cases) {
    const { ui, page } = withdraw(fetch);
    await page.click('みんなの表から外す');
    assert.match(page.text(), message);
    assert.doesNotMatch(page.text(), /外しました/u);
    assert.equal(ui.calls.filter((call) => call.method === 'POST').length, posts);
  }
});

void test('画面の文は、対応している 5 つの言葉の全部にある', async () => {
  for (const [ja, words] of Object.entries(NOAH_OPEN_CONSENT_MESSAGES)) {
    assert.equal(words.length, 5, ja);
    assert.ok(words.every(Boolean), ja);
    assert.equal(noahTranslate('en', ja), words[0], ja);
  }
  // 画面に書いた文が、辞書に全部ある（書きまちがいで日本語のまま残らない）。
  const { page, box } = await pain({ openData: true }, { locale: 'en' });
  const block = page.find('div').filter((node) => page.nodes(node).includes(box())).at(-1);
  assert.doesNotMatch(page.text(block), /[\u3040-\u30ff]/u);
  const { page: remove } = withdraw(async ({ url }) => ({ body: url === '/api/noah/profile' ? { ownerScope: SCOPE } : { withdrawn: true } }), 'en');
  await remove.click('Remove from the public table');
  assert.doesNotMatch(remove.text(), /[\u3040-\u30ff]/u);
});
