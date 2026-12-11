// 仕様書 250 の 2.2 と 2.4: 収益業務パックと収益の Agent は先頭から 30 枚より後ろ。準備中は出さない。
// 0 件の画面・使い方のカード・数える部品を、ホームにつなぐ。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';

const combinations = [
  { id: 'revenue-ready', title: '準備のできた収益Agent', summary: '準備票を作る', state: 'ready' },
  { id: 'revenue-preparing', title: '準備中の収益Agent', summary: 'まだ準備中', state: 'preparing' },
];
const cards = n => Array.from({ length: n }, (_, i) => ({ id: 'card-' + i, name: 'Agent ' + i, topic: 'work', external: true, savedIn: [] }));

function home({ items, nextCursor = null, search = '', props = {}, howto = false, matchMedia }) {
  const settled = [], empties = [], closed = [];
  const ui = screen({
    matchMedia,
    search,
    modules: {
      './noah-howto-card': {
        useNoahHowtoCard: () => ({ show: howto, dismiss: () => closed.push(true) }),
        default: ({ onClose }) => ({ type: 'article', props: { 'data-howto-card': '', onClose, children: '使い方' }, key: null }),
      },
      './noah-search-empty': {
        default: props => { empties.push(props); return { type: 'div', props: { 'data-search-empty': '', children: '0件' }, key: null }; },
      },
      './noah-home-signals': {
        NoahHomeSignals: () => ({ type: 'i', props: { 'data-home-signals': '' }, key: null }),
        noahSearchSettled: (query, total) => settled.push([query, total]),
      },
    },
    fetch: async ({ url }) => {
      if (url === '/api/noah/combinations') return { body: combinations };
      if (url === '/api/noah/profile/companion') return { body: { ownerScope: null, available: false } };
      return { body: { items, nextCursor, total: items.length + (nextCursor ? 100 : 0), ownerScope: null } };
    },
  });
  const page = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, ...props });
  const pinIds = () => page.find('li').filter(node => node.props['data-agent-pin-id'] || node.props['data-noah-howto'] !== undefined)
    .map(node => node.props['data-agent-pin-id'] ?? 'howto');
  return { ui, page, pinIds, settled, empties, closed };
}

void test('PC: 読み込んだカードが 30 枚より少なく続きがある間は、収益のカードを置かない', async () => {
  const { page, pinIds } = home({ items: cards(20), nextCursor: '20.' + 'a'.repeat(64) });
  await page.flush();
  assert.deepEqual(pinIds(), cards(20).map(card => card.id));
});

void test('PC: 30 枚を超えたら、30 枚目の後に収益業務パックと準備のできた Agent を置く。準備中は出さない', async () => {
  const { page, pinIds } = home({ items: cards(35), nextCursor: '35.' + 'a'.repeat(64) });
  await page.flush();
  const ids = pinIds();
  assert.deepEqual(ids.slice(0, 30), cards(30).map(card => card.id));
  assert.deepEqual(ids.slice(30, 32), ['noah-revenue-pack', 'revenue-ready']);
  assert.deepEqual(ids.slice(32), cards(35).slice(30).map(card => card.id));
  assert.ok(!ids.includes('revenue-preparing'));
});

void test('PC: 一覧が 30 枚より短く続きが無い時は、末尾に置く', async () => {
  const { page, pinIds } = home({ items: cards(8) });
  await page.flush();
  assert.deepEqual(pinIds(), [...cards(8).map(card => card.id), 'noah-revenue-pack', 'revenue-ready']);
});

void test('スマホの 1 枚ずつの並び: 30 枚目の後に収益のカードが入る。準備中は入らない', async () => {
  const matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  const short = home({ items: cards(20), nextCursor: '20.' + 'a'.repeat(64), matchMedia });
  await short.page.flush();
  assert.doesNotMatch(short.page.text(), /収益業務パック|準備のできた収益Agent/);
  const long = home({ items: cards(31), matchMedia });
  await long.page.flush();
  const text = long.page.text();
  assert.match(text, /収益業務パック/);
  assert.doesNotMatch(text, /準備中の収益Agent/);
  assert.ok(text.indexOf('Agent 29') < text.indexOf('収益業務パック'), 'the revenue pack comes after the 30th card');
  assert.ok(text.indexOf('収益業務パック') < text.indexOf('Agent 30'), 'and before the 31st card');
});

void test('使い方のカードは、ホームで見せる時だけ、一覧の 1 枚目に入る', async () => {
  const shown = home({ items: cards(3), howto: true });
  await shown.page.flush();
  assert.equal(shown.pinIds()[0], 'howto');
  assert.equal(shown.page.find('article').filter(node => node.props['data-howto-card'] !== undefined).length, 1);
  const hidden = home({ items: cards(3), howto: false });
  await hidden.page.flush();
  assert.ok(!hidden.pinIds().includes('howto'));
  const searching = home({ items: cards(3), howto: true, props: { searchQuery: '献立' } });
  await searching.page.flush();
  assert.ok(!searching.pinIds().includes('howto'));
});

void test('ホームでは数える部品を 1 つ出し、検索の最初の頁が来たら 1 回だけ知らせる', async () => {
  const front = home({ items: cards(3) });
  await front.page.flush();
  assert.equal(front.page.find('i').filter(node => node.props['data-home-signals'] !== undefined).length, 1);
  assert.deepEqual(front.settled, []);
  const searching = home({ items: cards(3), props: { searchQuery: '献立' } });
  await searching.page.flush();
  await searching.page.flush();
  assert.deepEqual(searching.settled, [['献立', 3]]);
});

void test('0 件の時は NoahSearchEmpty を出し、その外に「検索条件をクリア」を重ねない', async () => {
  const onClearQuery = () => {};
  const { page, empties } = home({ items: [], props: { searchQuery: '献立', onClearQuery } });
  await page.flush();
  assert.ok(empties.length > 0);
  assert.equal(empties.at(-1).query, '献立');
  assert.equal(empties.at(-1).onClear, onClearQuery);
  assert.equal(page.find('button', '検索条件をクリア').length, 0);
  assert.doesNotMatch(page.text(), /この条件のAgentはまだありません。/);
  const filtered = home({ items: [] });
  await filtered.page.flush();
  assert.equal(filtered.empties.at(-1).query, '');
  assert.equal(filtered.empties.at(-1).onClear, undefined);
});
