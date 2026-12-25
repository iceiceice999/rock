// ホームの「場所を見る」案内（docs/precedents/rulings/noah-home.md の R-noah-home-05・受入 5）。
// 初めての人には 1 つ目が自動で出る・4 段がホームの本物の部品を指す・部品が無い段を飛ばす・閉じたら自動で出ない・開き直せる・管理者画面 Eye のコードを読み込まない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import { NOAH_GUIDE_STEPS, NOAH_GUIDE_TEXT, NOAH_HOME_GUIDE_HREF, noahGuideStep, noahGuideTarget } from '../lib/noah-home-guide.ts';
import { NOAH_HOWTO_MESSAGES } from '../lib/noah-i18n-howto.ts';

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const plain = { id: 'family-plain', name: 'Plain Agent', summary: 'Plain', provider: 'maker', host: 'plain.example', users: 0, oneTap: true, topic: 'work', shape: 1, savedIn: [] };
const cover = { ...plain, id: 'family-cover', name: 'Cover Agent', homeVideo: true, pinVideo: { url: 'https://media.test/a.mp4', poster: 'https://media.test/a.jpg', width: 576, height: 324, seconds: 6, source: 'other', sourceId: 'a', sourceUrl: 'https://media.test/a', ai: false } };
const outside = { ...plain, id: 'project-outside', name: 'Outside Agent', external: true, introduced: true };

function home({ items = [outside, cover, plain], search = '', howto = false, blind = false, props = {} } = {}) {
  const pointed = [], outlined = [];
  // 台の木の中の印を、document の代わりに探す。
  const marked = part => page.nodes().filter(node => node.props?.['data-noah-guide'] === part);
  const ui = screen({
    search,
    document: {
      hidden: false, cookie: howto ? '' : 'noah_howto=closed',
      querySelector: () => null,
      querySelectorAll: selector => {
        const part = selector.match(/^\[data-noah-guide="(\w+)"\]$/)?.[1];
        return part && !blind ? marked(part).map(node => ({ style: { set outline(value) { if (value) outlined.push(node); } }, getClientRects: () => [{}], scrollIntoView: () => pointed.push(node) })) : [];
      },
    },
    modules: { './noah-home-signals': { NoahHomeSignals: () => null, noahSearchSettled: () => {} } },
    fetch: async ({ url }) => url === '/api/noah/combinations' ? { body: [] }
      : url === '/api/noah/profile/companion' ? { body: { ownerScope: null, available: false } }
        : { body: { items, total: items.length, nextCursor: null, ownerScope: null } },
  });
  const page = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, mobileHome: true, view: 'discover', mascotEra: null, ...props });
  const settle = async () => { await page.flush(); await page.tick(2000); await page.flush(); };
  const press = async node => { node.props.onClick({ preventDefault() {}, currentTarget: { closest: () => null } }); page.render(); await settle(); };
  return { ui, page, pointed, outlined, settle, press, guide: () => page.nodes().find(node => node.props?.['data-noah-home-guide'])?.props['data-noah-home-guide'] };
}

void test('初めて開いた時は、何も押さずに 1 つ目が囲まれる。画面を動かさない。閉じたら、ホームを開き直しても自動で出ない', async () => {
  const { page, ui, pointed, outlined, guide, settle, press } = home({ howto: true });
  await settle();
  assert.equal(guide(), 'card');
  assert.equal(outlined.at(-1).props['data-agent-pin-id'], cover.id, '一番上の動く表紙');
  assert.equal(pointed.length, 0, '自動の時は、画面を動かさない');
  await page.click('稼ぎたい');
  assert.ok(ui.calls.some(call => call.url.includes('topic=greed')), '案内の間も、ホームの操作は動く');
  await settle();
  assert.ok(guide());
  await page.press(page.find('button').find(node => node.props['aria-label'] === '案内を閉じる'));
  await settle();
  assert.equal(guide(), undefined);
  const again = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, mobileHome: true, view: 'discover' });
  await again.flush(); await again.tick(1); await again.flush();
  assert.equal(again.nodes().filter(node => node.props?.['data-noah-home-guide']).length, 0);
  // 使い方のカードと、一覧の表示設定の「場所を見る」から、もう一度開ける。
  await page.click('すべて');
  await settle();
  const buttons = () => page.find('button', '場所を見る');
  assert.equal(buttons().length, 2);
  for (const index of [0, 1]) {
    await press(buttons()[index]);
    assert.equal(guide(), 'card');
    await page.press(page.find('button').find(node => node.props['aria-label'] === '案内を閉じる'));
    assert.equal(guide(), undefined);
  }
});

void test('2 回目に来た人には自動で出さない。開くと、表の 4 つの本物の部品を、上から順に指す', async () => {
  const { page, pointed, guide, settle, press } = home();
  await settle();
  assert.equal(guide(), undefined);
  await press(page.find('button', '場所を見る')[0]);
  const seen = [guide()];
  for (let n = 0; n < 3; n++) { await page.click('次の場所へ'); seen.push(guide()); }
  assert.deepEqual(seen, ['card', 'genre', 'results', 'eve']);
  assert.match(page.text(), /4 \/ 4/);
  assert.deepEqual(pointed.map(node => node.type), ['li', 'fieldset', 'section', 'a']);
  assert.equal(pointed[0].props['data-agent-pin-id'], cover.id);
  assert.equal(pointed[2].props.id, 'noah-results');
  assert.equal(page.nodes(pointed[2]).find(node => node.type === 'a').props.href, '/noah?tab=activity#noah-activity');
  assert.equal(pointed[3].props.href, '/noah/engineering');
  assert.equal(page.find('dialog').filter(node => node.props['data-noah-home-guide']).length, 0, '画面を止める窓ではない');
  await page.click('次の場所へ');
  assert.equal(guide(), undefined, '最後の段の次は、閉じる');
});

void test('部品が無い時: 動く表紙が無ければ最初のカード。Eve が居なければ、その段を飛ばす。1 つも無ければ、そう伝えて閉じられる', async () => {
  const none = home({ items: [outside, plain], props: { mascotEra: undefined } });
  await none.settle();
  await none.press(none.page.find('button', '場所を見る')[0]);
  assert.equal(none.pointed[0].props['data-agent-pin-id'], outside.id);
  const seen = [none.guide()];
  for (let n = 0; n < 2; n++) { await none.page.click('次の場所へ'); seen.push(none.guide()); }
  assert.deepEqual(seen, ['card', 'genre', 'results']);
  await none.page.click('前の場所へ');
  assert.equal(none.guide(), 'genre');
  const only = mark => ({ querySelectorAll: selector => selector === `[data-noah-guide="${mark}"]` ? [{ hidden: true }, { hidden: false }] : [] });
  const visible = element => !element.hidden;
  assert.deepEqual(noahGuideTarget(1, only('settings'), visible), { mark: 'settings', element: { hidden: false } }, 'ジャンルの列が無ければ、一覧の表示設定。見えない部品は指さない');
  assert.equal(noahGuideTarget(2, only('settings'), visible), null);
  assert.equal(noahGuideStep(-1, 1, () => false), null);
  assert.equal(noahGuideStep(NOAH_GUIDE_STEPS.length - 1, 1, () => true), null);
  const blank = home({ blind: true });
  await blank.settle();
  await blank.press(blank.page.find('button', '場所を見る')[0]);
  assert.equal(blank.guide(), 'none');
  await blank.page.press(blank.page.find('button').find(node => node.props['aria-label'] === '案内を閉じる'));
  assert.equal(blank.guide(), undefined);
});

void test('/noah/help から開く入口は ?guide=1。開いたら URL から外す。検索の結果では開かない', async () => {
  assert.equal(NOAH_HOME_GUIDE_HREF, '/noah?guide=1');
  const entry = screen().mount('components/noah-home-guide.tsx#NoahHomeGuideEntry');
  assert.equal(entry.find('a')[0].props.href, NOAH_HOME_GUIDE_HREF);
  assert.match(source('app/noah/help/page.tsx'), /<NoahHomeGuideEntry \/>/);
  const { ui, guide, settle } = home({ search: '?guide=1' });
  await settle();
  assert.equal(guide(), 'card');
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
    '今の画面には、指せる場所がありません。', 'この 1 か月', 'Agent に頼んだ仕事の成果が、ここに届きます', '頼むと、Agent が仕事をして、成果がここに届く。'];
  for (const key of keys) {
    assert.equal(NOAH_HOWTO_MESSAGES[key]?.length, 5, key);
    for (const value of NOAH_HOWTO_MESSAGES[key]) assert.ok(value.trim() && value !== key, key);
    assert.doesNotMatch(key, /円|万|¥|\$|必ず|稼げ/);
  }
});
