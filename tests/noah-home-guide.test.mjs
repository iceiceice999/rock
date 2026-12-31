// ホームの「場所を見る」案内（docs/precedents/rulings/noah-home.md の R-noah-home-05・受入 5）。
// 初めての人には 1 つ目が自動で出る・4 段がホームの本物の部品を指す・部品が無い段を飛ばす・閉じたら自動で出ない・開き直せる・管理者画面 Eye のコードを読み込まない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import { noahGuideAutoOnce, noahGuideBoxTop, NOAH_GUIDE_STEPS, NOAH_GUIDE_TEXT, NOAH_HOME_GUIDE_HREF, noahGuideStep, noahGuideTarget } from '../lib/noah-home-guide.ts';
import { NOAH_HOWTO_MESSAGES } from '../lib/noah-i18n-howto.ts';

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const plain = { id: 'family-plain', name: 'Plain Agent', summary: 'Plain', provider: 'maker', host: 'plain.example', users: 0, oneTap: true, topic: 'work', shape: 1, savedIn: [] };
const cover = { ...plain, id: 'family-cover', name: 'Cover Agent', homeVideo: true, pinVideo: { url: 'https://media.test/a.mp4', poster: 'https://media.test/a.jpg', width: 576, height: 324, seconds: 6, source: 'other', sourceId: 'a', sourceUrl: 'https://media.test/a', ai: false } };
const outside = { ...plain, id: 'project-outside', name: 'Outside Agent', external: true, introduced: true };

function home({ items = [outside, cover, plain], search = '', howto = false, blind = false, cookies = true, storage, props = {} } = {}) {
  const pointed = [], outlined = [];
  // 台の木の中の印を、document の代わりに探す。
  const marked = part => page.nodes().filter(node => node.props?.['data-noah-guide'] === part);
  // 本物の document.cookie と同じく、書くと足される（cookies: false は、cookie を止めている人）。
  let cookie = howto ? '' : 'noah_howto=closed';
  const scrolls = [];
  const page0 = { dialog: false, focused: null };
  const ui = screen({
    search, storage, scrollBy: options => scrolls.push(options),
    document: {
      hidden: false,
      get cookie() { return cookie; },
      set cookie(value) { if (cookies) cookie = [cookie, value.split(';')[0]].filter(Boolean).join('; '); },
      get activeElement() { return page0.focused; },
      querySelector: selector => selector === 'dialog[open]' && page0.dialog ? {} : null,
      querySelectorAll: selector => {
        const part = selector.match(/^\[data-noah-guide="(\w+)"\]$/)?.[1];
        return part && !blind ? marked(part).map(node => ({ style: { set outline(value) { if (value) outlined.push(node); } }, getClientRects: () => [{}], getBoundingClientRect: () => ({ top: 100, bottom: 200 }), setAttribute: () => pointed.push(node), removeAttribute() {} })) : [];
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
  return { ui, page, page0, scrolls, cookie: () => cookie, pointed, outlined, settle, press, guide: () => page.nodes().find(node => node.props?.['data-noah-home-guide'])?.props['data-noah-home-guide'] };
}

void test('初めて開いた時は、何も押さずに 1 つ目が囲まれる。画面を動かさない。閉じたら、ホームを開き直しても自動で出ない', async () => {
  const { page, ui, scrolls, outlined, guide, settle, press } = home({ howto: true });
  await settle();
  assert.equal(guide(), 'genre');
  assert.equal(outlined.at(-1).type, 'fieldset', '1 つ目は、開いてすぐ見えているジャンルの列');
  assert.equal(scrolls.length, 0, '自動の時は、画面を動かさない');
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
    assert.equal(guide(), 'genre');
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
  assert.deepEqual(seen, ['genre', 'card', 'results', 'eve']);
  assert.match(page.text(), /4 \/ 4/);
  assert.deepEqual(pointed.map(node => node.type), ['fieldset', 'li', 'section', 'a']);
  assert.equal(pointed[1].props['data-agent-pin-id'], cover.id);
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
  const seen = [none.guide()];
  for (let n = 0; n < 2; n++) { await none.page.click('次の場所へ'); seen.push(none.guide()); }
  assert.deepEqual(seen, ['genre', 'card', 'results']);
  assert.equal(none.pointed[1].props['data-agent-pin-id'], outside.id);
  await none.page.click('前の場所へ');
  assert.equal(none.guide(), 'card');
  const only = mark => ({ querySelectorAll: selector => selector === `[data-noah-guide="${mark}"]` ? [{ hidden: true }, { hidden: false }] : [] });
  const visible = element => !element.hidden;
  assert.deepEqual(noahGuideTarget(0, only('settings'), visible), { mark: 'settings', element: { hidden: false } }, 'ジャンルの列が無ければ、一覧の表示設定。見えない部品は指さない');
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

void test('自動で出すのは 1 回だけ。閉じずに別の頁へ行って戻っても・新しいタブでも・読み直しても出ない', async () => {
  const first = home({ howto: true });
  await first.settle();
  assert.equal(first.guide(), 'genre');
  assert.match(first.cookie(), /noah_guide=seen/, '閉じる前に、出した時点で印を残す');
  // 閉じずに離れ、ホームをもう一度描く。使い方のカードは出たまま、案内だけが出ない。
  const back = first.ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, mobileHome: true, view: 'discover' });
  await back.flush(); await back.tick(2000); await back.flush();
  assert.equal(back.nodes().filter(node => node.props?.['data-noah-howto-card'] !== undefined).length, 1);
  assert.equal(back.nodes().filter(node => node.props?.['data-noah-home-guide']).length, 0);
  // cookie を止めている人は、そのタブの間の保存先で 1 回だけ。
  const blocked = home({ howto: true, cookies: false });
  await blocked.settle();
  assert.equal(blocked.guide(), 'genre');
  assert.equal(blocked.ui.storage.get('noah-guide-v1'), 'seen');
  const store = (cookie, session, works = true) => ({ readCookie: () => cookie, writeCookie: () => { if (works) cookie += '; noah_guide=seen'; }, session });
  const one = store('a=1', null);
  assert.deepEqual([noahGuideAutoOnce(one), noahGuideAutoOnce(one)], [true, false]);
  assert.equal(noahGuideAutoOnce(store('my_noah_guide=seen', null)), true, '名前の一部が同じだけの cookie は、別物');
  assert.equal(noahGuideAutoOnce(store('', null, false)), false, 'どこにも書けない時は、自動では出さない');
  const throwing = () => { throw Error('blocked'); };
  assert.equal(noahGuideAutoOnce({ readCookie: throwing, writeCookie: throwing, session: { getItem: throwing, setItem: throwing } }), false);
});

void test('Esc は、案内が一番手前の時だけ閉じる。ほかの窓・ほかの部品を使っている時は残る', async () => {
  const { ui, page, page0, guide, settle } = home({ search: '?guide=1' });
  await settle();
  const escape = async () => { ui.dispatch(Object.assign(new Event('keydown'), { key: 'Escape' })); page.render(); await settle(); };
  page0.dialog = true;
  await escape();
  assert.equal(guide(), 'genre', '子画面が手前');
  page0.dialog = false;
  page0.focused = {};
  await escape();
  assert.equal(guide(), 'genre', '検索の欄など、ほかの部品を選んでいる');
  page0.focused = null;
  await escape();
  assert.equal(guide(), undefined);
});

void test('箱は、指す物を隠さない所に置く。段の番号は、右から書く言葉でも左から読む', async () => {
  const area = { top: 72, bottom: 563 };
  assert.equal(noahGuideBoxTop({ top: 80, bottom: 130 }, 110, area), 140, 'すぐ下');
  assert.equal(noahGuideBoxTop({ top: 420, bottom: 480 }, 110, area), 300, '下に入らなければ、すぐ上');
  for (let top = 60; top < 560; top += 20) for (const size of [44, 56, 200, 340]) {
    const target = { top, bottom: top + size }, box = noahGuideBoxTop(target, 110, area);
    assert.ok(box >= area.top && box + 110 <= area.bottom, '置いてよい所の中');
    const covered = Math.max(0, Math.min(target.bottom, box + 110) - Math.max(target.top, box));
    if (target.top - area.top >= 120 || area.bottom - target.bottom >= 120) assert.equal(covered, 0, JSON.stringify(target));
  }
  const { page, settle } = home({ search: '?guide=1' });
  await settle();
  assert.ok(page.find('bdi').some(node => node.props.dir === 'ltr' && page.text(node) === '1 / 4'));
});

void test('/noah/help から開く入口は ?guide=1。開いたら URL から外す。検索の結果では開かない', async () => {
  assert.equal(NOAH_HOME_GUIDE_HREF, '/noah?guide=1');
  const entry = screen().mount('components/noah-home-guide.tsx#NoahHomeGuideEntry');
  assert.equal(entry.find('a')[0].props.href, NOAH_HOME_GUIDE_HREF);
  assert.match(source('app/noah/learn/help.tsx'), /<NoahHomeGuideEntry \/>/);
  const { ui, guide, settle } = home({ search: '?guide=1' });
  await settle();
  assert.equal(guide(), 'genre');
  assert.equal(ui.location().search, '', '読み直しても、案内が自動で出ない');
  const searching = home({ search: '?guide=1&q=a', props: { showFirstJobs: false, searchQuery: 'a' } });
  await searching.settle();
  assert.equal(searching.guide(), undefined);
  assert.equal(searching.page.find('button', '場所を見る').length, 0);
});

void test('学ぶで選んだガイドは自動案内と違い、読み直し用に URL に残す', async () => {
  const learn = home({ search: '?guide=help', props: { learn: true, showFirstJobs: false } });
  await learn.settle();
  assert.equal(learn.ui.location().search, '?guide=help');
  assert.equal(learn.guide(), undefined);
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
