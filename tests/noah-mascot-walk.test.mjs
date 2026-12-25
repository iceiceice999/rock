import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { startNoahMascotWalk } from '../lib/noah-mascot-walk.ts';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { screen } from './fixtures/noah/screen.mjs';

void test('the walk sheets contain two rows of sixteen transparent poses', () => {
  for (const [name, frameWidth, frameHeight] of [['byakko', 112, 108], ['eve', 152, 184]]) {
    const bytes = readFileSync(new URL(`../public/noah/mascots/${name}-walk.png`, import.meta.url));
    assert.equal(bytes.readUInt32BE(16), 16 * frameWidth);
    assert.equal(bytes.readUInt32BE(20), 2 * frameHeight);
    assert.equal(bytes[25], 6);
  }
});

void test('Eve opens a public consultation and Silva shows the supplied timeline details', async () => {
  const card = { id: 'test-catalog', name: 'Catalog Agent', summary: 'Published description',
    summaryJa: '一覧の説明', host: 'catalog.example', href: '/noah/agents/test-catalog' };
  let opened = false;
  const view = screen({ hostElement: (type, props) => type === 'dialog' ? {
    showModal() { opened = true; }, close() { opened = false; props.onClose(); },
  } : null }).mount('components/noah-home-mascots.tsx', {
    eraParam: null, cards: [card], loading: false, loadingMore: false,
  });
  await view.tick(1500);
  const eveHref = view.find('a', 'Eve')[0].props.href;
  assert.equal(mainPageStatus(new URL(eveHref, 'https://avoado.si').pathname), 200);
  assert.equal(eveHref, '/noah/engineering');
  const silva = view.find('button', 'シルバ')[0];
  assert.equal(silva.props['aria-label'], 'シルバとタイムラインの銘柄を見る');
  await view.press(silva);
  assert.equal(opened, true);
  const dialog = view.find('dialog')[0];
  assert.match(view.text(dialog), /タイムラインの銘柄.*Catalog Agent.*一覧の説明.*catalog\.example/);
  assert.equal(view.find('a', 'Catalog Agent')[0].props.href, card.href);
  assert.equal(view.find('a', '活動記録')[0].props.href, '/noah?tab=activity#noah-activity');
  await view.press(view.find('button').find(button => button.props['aria-label'] === '閉じる'));
  assert.equal(opened, false);
  assert.doesNotMatch(view.text(), /Catalog Agent/);
});

void test('both walkers stay inside the home layer, turn, and stop in a hidden tab', () => {
  const originals = new Map();
  const listeners = new Map();
  let queued;
  const fakeDocument = {
    hidden: false,
    addEventListener(type, callback) { listeners.set(type, callback); },
    removeEventListener(type) { listeners.delete(type); },
  };
  const globals = {
    document: fakeDocument,
    requestAnimationFrame(callback) { queued = callback; return 1; },
    cancelAnimationFrame() { queued = undefined; },
    ResizeObserver: class { observe() {} disconnect() {} },
  };
  for (const [name, value] of Object.entries(globals)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }

  try {
    for (const [width, height] of [[390, 510], [1280, 600]]) {
      let focused = false;
      const elements = Array.from({ length: 2 }, () => {
        const sprite = { style: {} };
        return { style: {}, sprite, hidden: true, querySelector: () => sprite, matches: () => focused };
      });
      const layer = {
        clientWidth: width,
        clientHeight: height,
        querySelector: selector => elements[selector.includes('byakko') ? 0 : 1],
      };
      const stop = startNoahMascotWalk(layer);
      try {
        const turns = elements.map(() => new Set());
        const poses = elements.map(() => new Set());
        const positions = elements.map(() => new Set());
        for (let frame = 0; frame < 1800; frame++) {
          queued(frame * 1000 / 60);
          for (const [i, el] of elements.entries()) {
            const match = el.style.transform.match(/^translate3d\(([^,]+)px, ([^,]+)px, 0\)$/);
            assert.ok(match);
            const [, x, y] = match.map(Number);
            assert.ok(!el.hidden && x >= 0 && y >= 0);
            assert.ok(x + parseFloat(el.style.width) <= width);
            assert.ok(y + parseFloat(el.style.height) <= height);
            positions[i].add(Math.round(x));
            turns[i].add(el.sprite.style.transform);
            poses[i].add(el.sprite.style.backgroundPosition.split(' ')[0]);
          }
        }
        for (const i of [0, 1]) {
          assert.ok(positions[i].size > width / 5);
          assert.equal(turns[i].size, 2);
          assert.equal(poses[i].size, 16);
        }
        const positionsBeforeFocus = elements.map(el => el.style.transform);
        focused = true;
        queued(1800 * 1000 / 60);
        queued(1801 * 1000 / 60);
        assert.deepEqual(elements.map(el => el.style.transform), positionsBeforeFocus);
        focused = false;
        fakeDocument.hidden = true;
        listeners.get('visibilitychange')();
        assert.equal(queued, undefined);
        fakeDocument.hidden = false;
        listeners.get('visibilitychange')();
        assert.equal(typeof queued, 'function');
      } finally {
        stop();
      }
      assert.equal(queued, undefined);
      assert.equal(listeners.size, 0);
      const stopStill = startNoahMascotWalk(layer, true);
      try {
        assert.equal(queued, undefined);
        assert.ok(elements.every(el => !el.hidden && el.style.transform.startsWith('translate3d(')));
      } finally {
        stopStill();
      }
    }
  } finally {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});

// ここから W-noah-home-9（docs/precedents/rulings/noah-home.md の R-noah-home-11・R-noah-home-07。受入 7）:
// 昭和の画面でも 2027 の画面でも、シルバの入口（銘柄情報）と Eve の入口（Eve の画面）が必ずある。2 体が出ない時は、文字の入口から同じ所へ行ける。
const homeCards = [1, 2].map(n => ({ id: 'home-card-' + n, name: 'Home Agent ' + n, summary: 'Agent purpose', summaryJa: '一覧の説明 ' + n, provider: 'maker', host: 'home.example', users: 0,
  oneTap: true, topic: 'work', shape: 1, savedIn: [] }));
function mascotHome({ era, matchMedia } = {}) {
  const sheet = { opened: 0, open: false };
  const ui = screen({ matchMedia,
    hostElement: (type, props) => type === 'dialog' ? { get open() { return sheet.open; }, showModal() { sheet.opened += 1; sheet.open = true; }, close() { sheet.open = false; props.onClose(); } } : null,
    modules: { './noah-home-signals': { NoahHomeSignals: () => null, noahSearchSettled: () => {} } },
    fetch: async ({ url }) => url === '/api/noah/combinations' ? { body: [] } : url === '/api/noah/ask' ? { body: { asks: [], ownerScope: null } }
      : { body: { items: homeCards, nextCursor: null, total: homeCards.length, ownerScope: null } } });
  const page = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, mobileHome: true, view: 'discover', mascotEra: era ?? null, initialHowto: false });
  const mascots = () => page.nodes().filter(node => node.props?.['data-noah-mascot']).map(node => node.props['data-noah-mascot']);
  const entrances = () => { const box = page.nodes().find(node => node.props?.['data-noah-text-entrances'] !== undefined); return box ? page.nodes(box).filter(node => node.type === 'button' || node.type === 'a') : []; };
  const press = async node => { node.props.onClick({ preventDefault() {}, currentTarget: { closest: () => null } }); page.render(); await page.flush(); };
  return { ui, page, sheet, mascots, entrances, press };
}
const describeEntrances = (page, nodes) => nodes.map(node => [node.type, page.text(node), node.props.href ?? null]);
const TEXT_ENTRANCES = [['button', 'シルバ: 銘柄情報', null], ['a', 'Eve を開く', '/noah/engineering']];

for (const era of ['showa', '2027']) void test(`${era}: the home keeps both entrances, as the two placed mascots and as two text entrances to the same places`, async () => {
  const { page, sheet, mascots, entrances, press } = mascotHome({ era });
  await page.flush();
  await page.tick(1500);
  // 2 体は、昭和の画面でも置かれたまま出る（PR #425 の動きのまま）。
  assert.deepEqual(mascots(), ['byakko', 'eve']);
  // 文字の入口は 2 つ。行き先は、2 体と同じ。
  assert.deepEqual(describeEntrances(page, entrances()), TEXT_ENTRANCES);
  const eveMascot = page.nodes().find(node => node.props?.['data-noah-mascot'] === 'eve');
  assert.equal(entrances()[1].props.href, eveMascot.props.href);
  assert.equal(mainPageStatus(new URL(entrances()[1].props.href, 'https://avoado.si').pathname), 200);
  await press(entrances()[0]);
  assert.equal(sheet.opened, 1);
  const dialog = page.find('dialog')[0];
  assert.match(page.text(dialog), /タイムラインの銘柄.*Home Agent 1.*一覧の説明 1.*Home Agent 2/);
  // シルバを押した時と、同じ画面（同じ銘柄情報）。
  await press(page.find('button').find(button => button.props['aria-label'] === '閉じる'));
  const fromText = page.text(page.find('dialog')[0]);
  await press(page.nodes().find(node => node.props?.['data-noah-mascot'] === 'byakko'));
  assert.equal(sheet.opened, 2);
  assert.match(page.text(page.find('dialog')[0]), /タイムラインの銘柄.*Home Agent 1.*一覧の説明 1.*Home Agent 2/);
  assert.doesNotMatch(fromText, /Home Agent/, '閉じたら、中身を消す');
});

void test('when the two mascots are not shown, the two text entrances still lead to the same places (showa and 2027)', async () => {
  const media = matches => () => ({ matches, addEventListener() {}, removeEventListener() {} });
  const reduced = media(true);
  for (const era of ['showa', '2027']) {
    // 散歩を切った人（一覧の表示設定の「キャラクターの散歩」を外す）: 2 体は出ない。文字の入口は、ある。
    const off = mascotHome({ era, matchMedia: media(false) });
    await off.page.flush();
    await off.page.tick(1500);
    assert.deepEqual(off.mascots(), ['byakko', 'eve'], era);
    const walk = off.page.nodes().find(node => node.type === 'label' && node.props['aria-label'] === 'キャラクターの散歩');
    off.page.nodes(walk).find(node => node.type === 'input').props.onChange({ target: { checked: false } });
    off.page.render();
    await off.page.flush();
    assert.deepEqual(off.mascots(), [], era);
    assert.deepEqual(describeEntrances(off.page, off.entrances()), TEXT_ENTRANCES, era);
    await off.press(off.entrances()[0]);
    assert.equal(off.sheet.opened, 1, era);
    assert.match(off.page.text(off.page.find('dialog')[0]), /タイムラインの銘柄.*Home Agent 1.*Home Agent 2/, era);
    // 続けて 2 回押しても、開いている画面を開き直さない（エラーにしない）。
    await off.press(off.entrances()[0]);
    assert.equal(off.sheet.opened, 1, era);
    // 手が止まる前（2 体がまだ出ていない間）も、文字の入口は使える。
    const early = mascotHome({ era });
    await early.page.flush();
    assert.deepEqual(early.mascots(), [], era);
    assert.deepEqual(describeEntrances(early.page, early.entrances()), TEXT_ENTRANCES, era);
    await early.press(early.entrances()[0]);
    assert.equal(early.sheet.opened, 1, era);
    // 動きを減らす設定の人: 2 体は置かれたまま出て、文字の入口もある。
    const still = mascotHome({ era, matchMedia: reduced });
    await still.page.flush();
    await still.page.tick(1500);
    assert.deepEqual(still.mascots(), ['byakko', 'eve'], era);
    assert.deepEqual(describeEntrances(still.page, still.entrances()), TEXT_ENTRANCES, era);
  }
});

void test('the text entrances sit inside the list settings, are at least 44px tall, and are translated', async () => {
  const { NOAH_HOWTO_MESSAGES } = await import('../lib/noah-i18n-howto.ts');
  const { noahTranslate } = await import('../lib/noah-i18n.ts');
  assert.equal(NOAH_HOWTO_MESSAGES['シルバ: 銘柄情報']?.length, 5);
  for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) for (const key of ['シルバ: 銘柄情報', 'Eve を開く']) assert.notEqual(noahTranslate(locale, key), key, locale + ' ' + key);
  const css = readFileSync(new URL('../components/noah-pins.module.css', import.meta.url), 'utf8');
  assert.match(css, /\.layoutSwitch \{[^}]*min-height: 44px;/);
  assert.match(css, /\.textEntrances a \{ display:flex;/);
  // 一覧より上には置かない（R-noah-home-10）: 一覧の表示設定（＋）の中。絞り込み中・検索中のように 2 体が出ない画面では、どちらも出さない。
  const { page, entrances } = mascotHome({ era: 'showa' });
  await page.flush();
  const menu = page.nodes().filter(node => node.type === 'details').find(node => page.nodes(node).some(child => child.props?.['data-noah-text-entrances'] !== undefined));
  assert.ok(menu && page.nodes(menu).some(node => node.type === 'summary' && node.props['aria-label'] === '一覧の表示設定'));
  assert.equal(entrances().length, 2);
  const searching = screen({ fetch: async () => ({ body: { items: homeCards, nextCursor: null, total: 2, ownerScope: null } }) }).mount('components/noah-pin-home.tsx', { showFirstJobs: false, mobileHome: true, searchQuery: '文章' });
  await searching.flush();
  assert.equal(searching.nodes().filter(node => node.props?.['data-noah-text-entrances'] !== undefined || node.props?.['data-noah-mascot']).length, 0);
});

void test('the card order and the directory requests are the same on the showa and 2027 screens, for every order', async () => {
  // 受入 12（R-noah-home-11）: 昭和で変えるのは見た目だけ。一覧に頼む内容も、カードの順も同じ。
  const seen = [];
  for (const era of ['showa', '2027']) {
    const requests = [];
    const mixed = ['c', 'a', 'd', 'b'].map((id, n) => ({ ...homeCards[0], id: 'order-' + id, name: 'Order ' + id, ...(n < 2 ? { homeVideo: true, pinVideo: { url: 'https://media.test/a.mp4', poster: null, width: 576, height: 324, seconds: 6, source: 'other', sourceId: 'a', sourceUrl: 'https://media.test/a', ai: false } } : {}) }));
    const ui = screen({ modules: { './noah-home-signals': { NoahHomeSignals: () => null, noahSearchSettled: () => {} } }, fetch: async ({ url }) => {
      if (url === '/api/noah/combinations') return { body: [] };
      if (url === '/api/noah/ask') return { body: { asks: [], ownerScope: null } };
      requests.push(url);
      return { body: { items: url.includes('order=new') ? [...mixed].reverse() : mixed, nextCursor: null, total: mixed.length, ownerScope: null } };
    } });
    const page = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, mobileHome: true, view: 'discover', mascotEra: era, initialHowto: false });
    await page.flush();
    const orders = [];
    for (const order of ['hot', 'new', 'month', 'rank']) {
      if (order !== 'hot') await page.change(page.find('select').find(node => node.props['aria-label'] === '並び'), order);
      orders.push(page.find('li').map(node => node.props['data-agent-pin-id']).filter(Boolean));
    }
    // 返ってきた順のまま並ぶ（組み込みのカードは、ここでは見ない。昭和と 2027 の比べ方には、全部のカードを入れる）。
    const returned = ids => ids.filter(id => id.startsWith('order-'));
    assert.deepEqual(returned(orders[0]), ['order-c', 'order-a', 'order-d', 'order-b'], era);
    assert.deepEqual(returned(orders[1]), ['order-b', 'order-d', 'order-a', 'order-c'], era);
    seen.push({ requests, orders });
  }
  assert.ok(seen[0].requests.some(url => url.includes('order=rank')));
  assert.deepEqual(seen[0], seen[1]);
});
