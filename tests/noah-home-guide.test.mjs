// ホームの「場所を見る」案内（docs/precedents/rulings/noah-home.md の R-noah-home-05・受入 5）。
// 4 段がホームの本物の部品を指す・部品が無い段を飛ばす・閉じたら自動で出ない・開き直せる・管理者画面 Eye のコードを読み込まない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import { NOAH_GUIDE_PARTS, NOAH_GUIDE_TEXT, NOAH_HOME_GUIDE_HREF, noahGuideStep, noahGuideTarget } from '../lib/noah-home-guide.ts';
import { noahWishCastDirectory } from '../lib/noah-wish-cast-directory.ts';
import { NOAH_HOWTO_MESSAGES } from '../lib/noah-i18n-howto.ts';

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const [helper] = noahWishCastDirectory().map(entry => entry.card);
const plain = { id: 'family-plain', name: 'Plain Agent', summary: 'Plain', provider: 'maker', host: 'plain.example', users: 0, oneTap: true, topic: 'work', shape: 1, savedIn: [] };
const outside = { ...plain, id: 'project-outside', name: 'Outside Agent', external: true, introduced: true };

function home({ items = [outside, plain, helper], search = '', howto = false, props = {} } = {}) {
  const pointed = [];
  // 台の木の中の印を、document の代わりに探す。
  const marked = part => page.nodes().filter(node => node.props?.['data-noah-guide']?.split(' ').includes(part));
  const ui = screen({
    search,
    document: {
      hidden: false, cookie: howto ? '' : 'noah_howto=closed',
      querySelector: () => null,
      querySelectorAll: selector => {
        const part = selector.match(/^\[data-noah-guide~="(\w+)"\]$/)?.[1];
        return part ? marked(part).map(node => ({ style: {}, getClientRects: () => [{}], scrollIntoView: () => pointed.push(node) })) : [];
      },
    },
    modules: { './noah-home-signals': { NoahHomeSignals: () => null, noahSearchSettled: () => {} } },
    fetch: async ({ url }) => url === '/api/noah/combinations' ? { body: [] }
      : url === '/api/noah/profile/companion' ? { body: { ownerScope: null, available: false } }
        : { body: { items, total: items.length, nextCursor: null, ownerScope: null } },
  });
  const page = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, mobileHome: true, view: 'discover', ...props });
  const settle = async () => { await page.flush(); await page.tick(1); await page.flush(); };
  const press = async node => { node.props.onClick({ preventDefault() {}, currentTarget: { closest: () => null } }); page.render(); await settle(); };
  return { ui, page, pointed, marked, settle, press, guide: () => page.nodes().find(node => node.props?.['data-noah-home-guide'])?.props['data-noah-home-guide'] };
}

void test('4 段が、ホームの本物の部品を順に指す。案内の間も、ホームの操作は止まらない', async () => {
  const { page, ui, pointed, guide, settle, press } = home();
  await settle();
  assert.equal(guide(), undefined, '自動では開かない');
  await press(page.find('button', '場所を見る')[0]);
  const seen = [guide()];
  for (let n = 0; n < 3; n++) { await page.click('次の場所へ'); seen.push(guide()); }
  assert.deepEqual(seen, [...NOAH_GUIDE_PARTS]);
  assert.match(page.text(), /4 \/ 4 · 受け取る/);
  assert.deepEqual(pointed.map(node => node.type), ['fieldset', 'li', 'li', 'section']);
  assert.equal(pointed[1].props['data-agent-pin-id'], plain.id, '「接続する」は、Noah からつなげるカード（外で見つかっただけの物は指さない）');
  assert.equal(pointed[2].props['data-agent-pin-id'], helper.id, '「頼む」は、その場で頼める小さな Agent');
  assert.equal(pointed[3].props.id, 'noah-results');
  await page.click('稼ぎたい');
  assert.ok(ui.calls.some(call => call.url.includes('topic=greed')), '案内を出したまま、絞り込みが動く');
  assert.equal(page.find('dialog').length, 0);
});

void test('部品が無い段は飛ばす。小さな Agent が無い時の「頼む」は、つなげるカード。1 つも無い時は、そう伝えて閉じられる', async () => {
  const none = home({ items: [outside] });
  await none.settle();
  await none.press(none.page.find('button', '場所を見る')[0]);
  assert.equal(none.guide(), 'find');
  await none.page.click('次の場所へ');
  assert.equal(none.guide(), 'receive', '「接続する」と「頼む」を飛ばす');
  await none.page.click('前の場所へ');
  assert.equal(none.guide(), 'find');
  const [only] = home({ items: [plain] }).marked('ask');
  assert.equal(only, undefined, '一覧を読む前は、印が無い');
  const one = home({ items: [plain] });
  await one.settle();
  assert.equal(one.marked('ask')[0], one.marked('connect')[0]);
  assert.equal(noahGuideStep(-1, 1, () => false), null);
  assert.equal(noahGuideStep(3, 1, () => true), null);
  assert.equal(noahGuideTarget('find', { querySelectorAll: () => [{ hidden: true }, { hidden: false }] }, element => !element.hidden).hidden, false, '見えない部品は指さない');
});

void test('閉じたら消え、描き直しても自動で出ない。使い方のカードと一覧の表示設定から、もう一度開ける', async () => {
  const { page, guide, settle, press } = home({ howto: true });
  await settle();
  const buttons = () => page.find('button', '場所を見る');
  assert.equal(buttons().length, 2, '使い方のカードと、一覧の表示設定');
  for (const index of [0, 1]) {
    await press(buttons()[index]);
    assert.equal(guide(), 'find');
    await page.press(page.find('button').find(node => node.props['aria-label'] === '案内を閉じる'));
    await settle();
    page.render();
    assert.equal(guide(), undefined);
  }
  await press(buttons()[0]);
  for (let n = 0; n < 4; n++) await page.click('次の場所へ');
  assert.equal(guide(), undefined, '最後の段の次は、閉じる');
});

void test('/noah/help から開く入口は ?guide=1。開いたら URL から外す。検索の結果では開かない', async () => {
  assert.equal(NOAH_HOME_GUIDE_HREF, '/noah?guide=1');
  const entry = screen().mount('components/noah-home-guide.tsx#NoahHomeGuideEntry');
  assert.equal(entry.find('a')[0].props.href, NOAH_HOME_GUIDE_HREF);
  assert.match(source('app/noah/help/page.tsx'), /<NoahHomeGuideEntry \/>/);
  const { ui, guide, settle } = home({ search: '?guide=1' });
  await settle();
  assert.equal(guide(), 'find');
  assert.equal(ui.location().search, '', '読み直しても、案内が自動で出ない');
  const searching = home({ search: '?guide=1&q=a', props: { showFirstJobs: false, searchQuery: 'a' } });
  await searching.settle();
  assert.equal(searching.guide(), undefined);
  assert.equal(searching.page.find('button', '場所を見る').length, 0);
});

void test('普通のホームに、管理者画面 Eye のコードを読み込まない。画面をおおわない。押す所は 44px', () => {
  for (const file of ['components/noah-pin-home.tsx', 'components/noah-home-guide.tsx', 'lib/noah-home-guide.ts', 'components/noah-howto-card.tsx', 'components/noah-pin-grid.tsx', 'components/noah-agent-pin.tsx']) {
    assert.doesNotMatch(source(file), /(?:from|import\()\s*['"][^'"]*\/eye(?:\/|['"])/, file);
  }
  const css = source('components/noah-home-guide.module.css');
  assert.doesNotMatch(css, /backdrop|inset:\s*0/);
  assert.match(css, /width: min\(420px, calc\(100% - 24px\)\)/, '390px の幅でも、はみ出さない');
  assert.match(css, /\.buttons button \{ min-width: 44px; min-height: 44px;/);
  assert.match(source('components/noah-howto-card.module.css'), /\.places \{[^}]*min-height: 44px/);
});

void test('案内とホームの新しい言葉は、5 つの言葉に訳がある。金額の約束を書かない', () => {
  const keys = [...Object.values(NOAH_GUIDE_TEXT), '場所を見る', '前の場所へ', '次の場所へ', '案内を閉じる', 'ホームで場所を見る', 'ホームで、押す所を 1 つずつ見られます。',
    '今の画面には、指せる場所がありません。', 'この 1 か月', 'Agent に頼んだ仕事の成果が、ここに届きます。', 'やってほしい事を選ぶと、Agent が仕事をして、成果をここに届けます。'];
  for (const key of keys) {
    assert.equal(NOAH_HOWTO_MESSAGES[key]?.length, 5, key);
    for (const value of NOAH_HOWTO_MESSAGES[key]) assert.ok(value.trim() && value !== key, key);
    assert.doesNotMatch(key, /円|万|¥|\$|必ず|稼げ/);
  }
});
