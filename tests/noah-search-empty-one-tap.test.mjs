// 設定 EVE_MAKE_ONE_TAP が開いている時の、検索 0 件・近い物・困りごとの入口（W-eve-search-to-build-1・5）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import { EVE_MAKE_KEY, EVE_MAKE_TTL_MS } from '../lib/eve-make-handoff.ts';
import { NOAH_WISH_EVE_KEY } from '../lib/noah-wish-store.ts';
import { engineeringEveHref } from '../lib/noah-engineering-eve.ts';
import * as painIntake from '../lib/eve-pain-intake.ts';
import * as partCards from '../lib/noah-part-cards.ts';
import * as painWords from '../lib/noah-pain-words.ts';
import * as localSpeech from '../lib/mini-local-speech.ts';

const now = Date.UTC(2026, 11, 25);
const modules = (open) => ({ '@/components/eve-one-tap': { useEveOneTap: () => ({ open, extensionId: null }) },
  '@/lib/eve-pain-intake': painIntake, '@/lib/noah-part-cards': partCards, '@/lib/noah-pain-words': painWords, '@/lib/mini-local-speech': localSpeech });
const oneTap = (page) => page.find('a').filter(node => node.props['data-noah-make-one-tap'] !== undefined);

void test('受入 5: 押す前は、通信 0 回・保存 0 件。押した時だけ札を置き、URL に言葉を載せない', async () => {
  const query = 'スイスの商業登記を調べる';
  for (const file of ['components/noah-search-empty.tsx', 'components/noah-search-near.tsx']) {
    const ui = screen({ now, modules: modules(true) }), page = ui.mount(file, { query });
    assert.match(page.text(), /作るのに少し待つ/u);
    assert.ok(page.text().includes('この言葉を Eve のクラウドへ送って作ります。この Agent を作る'), '押す所のすぐ上に 1 文');
    assert.equal(ui.calls.length, 0); assert.equal(ui.storage.size, 0);
    const [link] = oneTap(page);
    assert.equal(link.props.href, engineeringEveHref('create', 'ja').replace('#', '&make=1#'));
    await page.press(link);
    const { token, ...ticket } = JSON.parse(ui.storage.get(EVE_MAKE_KEY));
    assert.match(token, /^[0-9a-f-]{36}$/u);
    assert.deepEqual(ticket, { words: `「${query}」に合う Agent を作りたいです。`, expiresAt: now + EVE_MAKE_TTL_MS });
    assert.equal(ui.storage.has(NOAH_WISH_EVE_KEY), false);
    assert.equal(ui.calls.length, 0);
    for (const node of page.find('a')) assert.ok(!decodeURIComponent(String(node.props.href)).includes(query));
  }
});
void test('できない物には、1 回押しのボタンを出さない', () => {
  const page = screen({ modules: modules(true) }).mount('components/noah-search-empty.tsx', { query: 'Instagram の保存済み投稿を一覧にする' });
  assert.equal(oneTap(page).length, 0);
});
void test('困りごとの入口: 貼らせずに札で渡す。写すボタンは残す。閉じている時は今の文のまま', async () => {
  const asked = '宇宙船の操縦をしたい';
  const open = async (on) => {
    const ui = screen({ now, modules: modules(on), navigator: { clipboard: { writeText: async () => {} } } });
    const page = ui.mount('components/noah-pain-entrance.tsx', { cards: [] });
    await page.flush();
    await page.change(page.find('textarea')[0], asked);
    await page.submit(page.find('form')[0]);
    return { ui, page };
  };
  const { ui, page } = await open(true);
  assert.equal(oneTap(page).length, 1);
  assert.doesNotMatch(page.text(), /貼って/u);
  assert.equal(ui.calls.length, 0); assert.equal(ui.storage.has(EVE_MAKE_KEY), false);
  await page.press(oneTap(page)[0]);
  assert.equal(JSON.parse(ui.storage.get(EVE_MAKE_KEY)).words, asked);
  const closed = await open(false);
  assert.equal(oneTap(closed.page).length, 0);
  assert.equal(closed.page.find('a', 'Eve に作ってもらう')[0].props.href, engineeringEveHref('create', 'ja'));
});
void test('困りごとで「どれも違う」を選んだ時も、写すボタンと 1 回押しが並び、貼る文は出ない', async () => {
  const { readFileSync } = await import('node:fs');
  const cards = painIntake.evePainCards(JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards);
  // 「どれも違う」が出る（聞き返しのある）困りごとを、今あるカードの文から選ぶ。
  const asked = cards.map(card => card.pain).find(pain => painIntake.evePainPlan(pain, cards, null, { region: 'jp', language: 'ja' }).question);
  const run = async (on) => {
    const ui = screen({ now, modules: modules(on), navigator: { clipboard: { writeText: async () => {} } } });
    const page = ui.mount('components/noah-pain-entrance.tsx', { cards });
    await page.flush();
    await page.change(page.find('textarea')[0], asked);
    await page.submit(page.find('form')[0]);
    const none = page.find('button', 'どれも違う');
    assert.ok(none.length, '選ぶ所が出る文で試す');
    await page.press(none[0]);
    return page;
  };
  for (const on of [true, false]) {
    const page = await run(on);
    assert.equal(/貼ってください/u.test(page.text()), !on);
    assert.equal(oneTap(page).length, on ? 1 : 0);
    await page.click('困りごとの文を写す');
    assert.equal(page.text().includes('写しました。'), true);
    assert.equal(page.text().includes('Eve の欄に貼ってください'), !on);
  }
});
