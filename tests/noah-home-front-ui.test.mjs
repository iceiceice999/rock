// 仕様書 251 の 1 章の画面: 一覧に言葉を渡す・小さな Agent のカード・動画の日本語の題・「紹介」の札・スマホの 1 枚ずつの並び。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import { noahWishCastDirectory } from '../lib/noah-wish-cast-directory.ts';
import { noahAssignedPinVideoLabels, withNoahAssignedPinVideo } from '../lib/noah-assigned-pin-videos.ts';

const instants = noahWishCastDirectory().map(entry => entry.card);
const [videoId, videoLabel] = [...noahAssignedPinVideoLabels].find(([, label]) => label.titleJa);
const video = withNoahAssignedPinVideo({ id: 'family-video', feedbackId: videoId, name: 'Dream Agent', summary: 'Dreams', provider: 'maker', host: null, users: 0,
  oneTap: true, topic: 'life', shape: 0, savedIn: [] });
const introduced = { id: 'project-intro', feedbackId: 'project-intro', name: 'Found Agent', summary: 'Found on GitHub', provider: 'maker', host: 'github.com', users: 0,
  oneTap: false, topic: 'work', shape: 1, savedIn: [], external: true, introduced: true, sources: [] };
const plainCard = { id: 'family-plain', name: 'Plain Agent', summary: 'Plain', provider: 'maker', host: 'plain.example', users: 0, oneTap: true, topic: 'work', shape: 1, savedIn: [] };

function home({ items, search, locale = 'ja', matchMedia, props = {}, nextCursor = null }) {
  const ui = screen({
    locale, search,
    matchMedia,
    modules: {
      './noah-home-signals': {
        NoahHomeSignals: () => ({ type: 'i', props: {}, key: null }),
        noahSearchSettled: () => {},
      },
    },
    fetch: async ({ url }) => {
      if (url === '/api/noah/combinations') return { body: [] };
      if (url === '/api/noah/profile/companion') return { body: { ownerScope: null, available: false } };
      return { body: { items, nextCursor, total: items.length + (nextCursor ? 20 : 0), ownerScope: null } };
    },
  });
  const page = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, ...props });
  return { ui, page };
}
const discover = ui => ui.calls.filter(call => call.url.startsWith('/api/noah/discover?')).map(call => new URL(call.url, 'https://noah.test').searchParams);

void test('一覧の API に、今の言葉をいつも渡す（続きの頁も同じ言葉）', async () => {
  for (const locale of ['ja', 'en', 'ar']) {
    const { ui, page } = home({ items: [plainCard], locale, nextCursor: '20.' + 'a'.repeat(64) });
    await page.flush();
    const calls = discover(ui);
    assert.ok(calls.length >= 1);
    assert.ok(calls.every(params => params.get('lang') === locale), locale);
  }
});

void test('小さな Agent のカード: 押すと /noah?helper=<id>。表紙は顔。「登録なし・その場で答えます」。保存と「表示しない」は出さない', async () => {
  const { page } = home({ items: [...instants.slice(0, 2), plainCard] });
  await page.flush();
  const pin = page.find('li').find(node => node.props['data-agent-pin-id'] === instants[0].id);
  assert.ok(pin, 'the instant card is in the grid');
  assert.equal(pin.props['data-noah-instant'], '');
  const [link] = page.nodes(pin).filter(node => node.type === 'a');
  assert.equal(link.props.href, `/noah?helper=${instants[0].instant}`);
  assert.match(page.text(pin), /登録なし・その場で答えます/);
  assert.equal(page.nodes(pin).filter(node => node.type === 'button' || node.type === 'details').length, 0);
  // 表紙の絵は、小さな Agent の顔（NoahHelperPage と同じ部品）。
  assert.equal(page.nodes(pin).filter(node => node.props?.['data-size'] === 'page').length, 1, 'the face is drawn when there is no cover');
  // ふつうのカードには、今と同じく保存がある。
  const plain = page.find('li').find(node => node.props['data-agent-pin-id'] === plainCard.id);
  assert.ok(page.nodes(plain).some(node => node.type === 'details'));
});

void test('動画の日本語の題は、日本語の表示の時だけ、動画の上に重なる', async () => {
  const ja = home({ items: [video, plainCard] });
  await ja.page.flush();
  const titled = ja.page.nodes().filter(node => node.props?.['data-title-ja'] !== undefined);
  assert.equal(titled.length, 1);
  assert.equal(ja.page.text(titled[0]), videoLabel.titleJa);
  const en = home({ items: [video, plainCard], locale: 'en' });
  await en.page.flush();
  assert.equal(en.page.nodes().filter(node => node.props?.['data-title-ja'] !== undefined).length, 0);
  assert.doesNotMatch(en.page.text(), new RegExp(videoLabel.titleJa));
});

void test('「紹介」の札は、紹介のカードだけに、説明の title 付きで出る', async () => {
  const { page } = home({ items: [introduced, plainCard] });
  await page.flush();
  const marks = page.nodes().filter(node => node.props?.['data-noah-introduced'] !== undefined);
  assert.equal(marks.length, 1);
  assert.equal(page.text(marks[0]), '紹介のみ');
  assert.equal(marks[0].props.title, 'Noah の中では、まだ頼めません。配布元で使えます。');
  // ほかの言葉では、訳した札。
  const en = home({ items: [introduced], locale: 'en' });
  await en.page.flush();
  const [mark] = en.page.nodes().filter(node => node.props?.['data-noah-introduced'] !== undefined);
  assert.equal(en.page.text(mark), 'Listing only');
  assert.equal(mark.props.title, 'You can’t use this inside Noah yet. You can use it where it is distributed.');
});

void test('スマホの 1 枚ずつの並び: 小さな Agent は小さな Agent の頁になり、同じ物が 2 回出ない', async () => {
  const matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  // 並びは、近くの 5 枚だけを描く（components/noah-deck.tsx）。小さな Agent 1 枚とふつうの 2 枚で、全部が描かれる。
  const { page } = home({ items: [plainCard, instants[0], { ...plainCard, id: 'family-plain-2', name: 'Plain Agent 2' }], matchMedia });
  await page.flush();
  const helpers = page.nodes().filter(node => node.props?.['data-noah-helper-page'] !== undefined).map(node => node.props['data-noah-helper-page']);
  const swipes = page.nodes().filter(node => node.props?.['data-noah-swipe-card'] !== undefined).map(node => node.props['data-noah-swipe-card']);
  assert.deepEqual(helpers, [instants[0].instant]);
  assert.ok(!swipes.some(id => id.startsWith('noah-wish:')));
  assert.deepEqual(swipes, ['family-plain', 'family-plain-2']);
  // 一覧に小さな Agent が無い時は、今と同じく、2 枚ごとに小さな Agent の頁を入れる。
  const old = home({ items: [plainCard, { ...plainCard, id: 'family-plain-2', name: 'Plain Agent 2' }], matchMedia });
  await old.page.flush();
  assert.ok(old.page.nodes().some(node => node.props?.['data-noah-helper-page'] !== undefined));
  const filtered = home({items:[],matchMedia,search:'?collectionTopic=lust'});
  await filtered.page.flush();
  assert.ok(!filtered.page.nodes().some(node => node.props?.['data-noah-helper-page'] !== undefined));
});

void test('スマホの格子の数え方は、「使い方」のカードを数えない。「使い方」は 2 列分。小さな Agent の絵はそろえる', () => {
  const css = readFileSync(new URL('../components/noah-agent-pin.module.css', import.meta.url), 'utf8');
  const mobile = css.slice(css.indexOf('.mobileVideoName { display: none; }'));
  assert.match(mobile, /li:nth-child\(-n\+4 of :not\(\[data-noah-howto\]\)\) \.face\[data-noah-wide-cover\]/);
  assert.match(mobile, /li:nth-child\(5 of :not\(\[data-noah-howto\]\)\):has\(\.face\[data-noah-wide-cover\]\) \{ grid-column: 1 \/ -1; \}/);
  assert.match(mobile, /li:nth-child\(5 of :not\(\[data-noah-howto\]\)\) \.face\[data-noah-wide-cover\]/);
  assert.doesNotMatch(css, /li:nth-child\(-n\+4\)|li:nth-child\(5\)/);
  assert.match(mobile, /\.grid\[data-mobile-home-grid\] > li\[data-noah-howto\] \{ grid-column: 1 \/ -1; \}/);
  assert.match(mobile, /\.grid\[data-mobile-home-grid\] > li\[data-noah-instant\] \.face > span:first-child \{ aspect-ratio: 4 \/ 5; \}/);
  assert.match(mobile, /\.grid\[data-mobile-home-grid\] \.videoTitle\[data-title-ja\] \{ display: grid; \}/);
  // 「使い方」の 2 列分は、スマホの格子だけ（PC の格子の決まりには無い）。
  const desktop = css.slice(0, css.indexOf('.mobileVideoName { display: none; }'));
  assert.doesNotMatch(desktop, /data-noah-howto/);
});

void test('LLMタブから一覧を開き、すべてに戻るとLLM検索を解除する。Eveへの戻り先は維持する', async () => {
  const start = home({ items: [plainCard], search: '?collectionSource=noah&evePick=example' });
  await start.page.flush();
  await start.page.click('LLM');
  assert.equal(start.ui.visits.at(-1), '/noah?q=LLM&evePick=example#timeline-llm');
  const { page, ui } = home({ items: [plainCard], search: '?q=LLM&evePick=example', props: { searchQuery: 'LLM', mobileHome: true } });
  await page.flush();
  assert.equal(page.find('button','LLM')[0].props['aria-pressed'], true);
  assert.equal(page.find('button','すべて')[0].props['aria-pressed'], false);
  assert.doesNotMatch(page.text(), /Buildに使うLLM|タイムラインの候補/);
  assert.equal(page.find('button','LLM')[0].props.popoverTarget, 'noah-llm-choices');
  assert.equal(page.find('button', plainCard.name).length, 1);
  await page.click(plainCard.name);
  assert.equal(page.find('dialog').length, 1);
  assert.equal(discover(ui)[0].get('q'), 'LLM');
  await page.click('すべて');
  assert.equal(ui.visits.at(-1), '/noah?evePick=example#timeline');
});

void test('Eveから開くモデルの一覧: 大きな選択枠は 0。候補の名前は、一覧にも、押した後の確認にも 1 回だけ', async () => {
  const owner = 'owner-v1:' + 'e'.repeat(64);
  const visit = { token: 'example', owner, chat: 'chat-example', expires: Date.now() + 60000,
    available: [{ id: 'model-a', label: 'Model A' }, { id: 'model-b', label: 'Model B' }] };
  const linked = { ...plainCard, id: 'family-linked', name: 'Linked Agent' };
  const connection = (state, over = {}) => ({ id: 'connection-' + state, agentId: linked.id, name: linked.name, state, revision: 1, ...over });
  const phone = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  // 同じ接続先の名前と、掲載の名前と違う接続先の名前。違う時は、どこへつなぐかが分かるように、名前も出す。
  for (const [matchMedia, detailName] of [[undefined, plainCard.name], [phone, plainCard.name], [undefined, 'Resolved Agent']]) {
    const ui = screen({
      search: '?q=LLM&evePick=example', matchMedia, storage: { 'noah.eve.timeline-model': JSON.stringify(visit) },
      modules: {
        './noah-home-signals': { NoahHomeSignals: () => null, noahSearchSettled: () => {} },
        './noah-connect-button': { default: () => null },
      },
      fetch: async ({ url }) => {
        if (url === '/api/noah/combinations') return { body: [] };
        if (url === '/api/noah/connect') return { body: { ownerScope: owner, connections: [connection('connected'), connection('failed', { agentId: plainCard.id, name: plainCard.name })] } };
        if (url.startsWith('/api/noah/intake?')) return { body: { id: plainCard.id, name: detailName, host: plainCard.host, listed: true, ownerScope: owner, connection: null } };
        return { body: { items: [plainCard, linked], nextCursor: null, total: 2, ownerScope: owner } };
      },
    });
    const page = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, searchQuery: 'LLM', mobileHome: true });
    await page.flush();
    const count = (node, text) => page.text(node).split(text).length - 1;
    // モデルの一覧は 1 つだけ。押すまで開かない popover で、開く所は「LLM」の 1 つだけ。
    const panels = page.nodes().filter(node => node.props?.id === 'noah-llm-choices');
    assert.equal(panels.length, 1);
    assert.equal(panels[0].props.popover, 'auto');
    assert.equal(page.find('button').filter(node => node.props.popoverTarget === 'noah-llm-choices').length, 1);
    // 一覧の外に、大きな選択枠（Eve の画面の枠と同じ見た目）も、候補の名前も出さない。
    assert.equal(page.nodes().filter(node => /\btimelineModels\b/.test(node.props?.className ?? '')).length, 0);
    for (const { label } of visit.available) {
      assert.equal(count(panels[0], label), 1, label);
      assert.equal(page.text().split(label).length - 1, 1, label);
    }
    assert.equal(count(panels[0], linked.name), 1);
    assert.equal(count(panels[0], plainCard.name), 0, 'つながっていない接続は、一覧に出さない');
    // 並びのカードも、候補 1 つに 1 枚。
    for (const card of [plainCard, linked]) assert.equal(page.find('li').filter(node => node.props['data-agent-pin-id'] === card.id).length, 1);
    // カードを押した後の確認。
    await page.click(plainCard.name);
    await page.flush();
    const [dialog] = page.find('dialog');
    assert.equal(count(dialog, plainCard.name), 1);
    assert.equal(count(dialog, plainCard.host), 1);
    assert.equal(count(dialog, 'Resolved Agent'), detailName === plainCard.name ? 0 : 1);
  }
});

void test('一覧は七つの目的で絞り込み、活動記録を同じ画面で開く。LLMの選択はEveからだけ',async()=>{
  const list = home({items:[plainCard],props:{mobileHome:true,activity:'本人の活動'}});
  await list.page.flush();
  assert.equal(list.page.find('a','Agent会社').length,0);
  assert.equal(list.page.find('button','LLM').length,0);
  assert.doesNotMatch(list.page.text(), /本人の活動/);
  await list.page.click('活動記録');
  assert.match(list.page.text(), /本人の活動/);
  await list.page.click('活動記録');
  const labels = ['認められたい','稼ぎたい','憧れに近づきたい','モヤモヤを晴らしたい','恋をしたい','おいしく食べたい','手間を減らしたい'];
  for (const label of labels) assert.equal(list.page.find('button',label).length,1,label);
  await list.page.click('おいしく食べたい');
  assert.equal(discover(list.ui).at(-1).get('topic'),'gluttony');
  assert.equal(list.page.find('button','おいしく食べたい')[0].props['aria-pressed'],true);
  await list.page.click('すべて');
  assert.equal(discover(list.ui).at(-1).has('topic'),false);
  const legacy = home({items:[plainCard],search:'?tab=companies',props:{mobileHome:true,activity:'本人の活動'}});
  await legacy.page.flush();
  assert.match(legacy.page.text(), /本人の活動/);
  assert.equal(legacy.page.find('button','すべて').length,1);
  const picking = home({items:[plainCard],search:'?q=LLM&evePick=example',props:{searchQuery:'LLM',mobileHome:true}});
  await picking.page.flush();
  assert.equal(picking.page.find('a','Agent会社').length,0);
});

void test('初期ページを使ったホームでジャンルからすべてに戻ると一覧を再取得する', async () => {
  const initialPage = {key:'q=&source=&order=hot&cursor=0&lang=ja&firstJobs=1&homeVideos=1',
    page:{items:[plainCard],total:1,nextCursor:null,ownerScope:null}};
  const {page,ui} = home({items:[plainCard],props:{mobileHome:true,initialPage,packages:'特集パッケージ'}});
  await page.flush();
  assert.equal(discover(ui).length,0);
  await page.click('稼ぎたい');
  assert.equal(discover(ui).at(-1).get('topic'),'greed');
  assert.doesNotMatch(page.text(), /特集パッケージ/);
  await page.click('すべて');
  assert.equal(discover(ui).at(-1).toString(),initialPage.key);
  assert.match(page.text(), /Plain Agent/);
});

void test('目的に合うカードがない時はその目的と戻り方を示し、収益パックがある時は空表示を出さない', async () => {
  const {page,ui} = home({items:[],props:{mobileHome:true}});
  await page.flush();
  await page.click('恋をしたい');
  assert.match(page.text(),/「恋をしたい」に合う/);
  await page.click('検索条件をクリア');
  assert.equal(discover(ui).at(-1).has('topic'),false);
  await page.click('稼ぎたい');
  assert.doesNotMatch(page.text(),/まだありません/);
});

// ここから docs/precedents/rulings/noah-home.md の W-noah-home-1・3・5。
const ownerA = 'owner-v1:' + 'a'.repeat(64);
const covers = [1, 2].map(n => ({ ...video, id: 'cover-' + n, feedbackId: 'cover-' + n, name: 'Cover ' + n, homeVideo: true }));
function resultsHome({ ownerScope = null, asks = [], askStatus = 200, props = {}, askOwner = ownerScope, matchMedia } = {}) {
  const items = [...covers, plainCard];
  const ui = screen({ matchMedia, modules: { './noah-home-signals': { NoahHomeSignals: () => null, noahSearchSettled: () => {} } },
    fetch: async ({ url }) => {
      if (url === '/api/noah/combinations') return { body: [] };
      if (url === '/api/noah/profile/companion') return { body: { ownerScope: null, available: false } };
      if (url === '/api/noah/ask') return { status: askStatus, body: { asks, ownerScope: askOwner } };
      if (url.startsWith('/api/noah/ask/')) return { body: { ...asks.find(ask => url.endsWith('/' + ask.id)), ownerScope: askOwner, result: { text: '届いた中身' } } };
      return { body: { items, nextCursor: null, total: items.length, ownerScope } };
    } });
  const page = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, mobileHome: true, view: 'discover', packages: 'PACKAGE ROW', ...props });
  const mark = () => page.nodes().find(node => node.props?.['data-noah-results'])?.props['data-noah-results'];
  return { ui, page, mark };
}
const done = { id: 'job-1', state: 'succeeded', finishedAt: 1000, tool: 'lookup', mode: 'cloud', host: 'example.test', stopRequested: false };
const inOrder = (text, words) => { const at = words.map(word => text.indexOf(word)); assert.ok(at.every((value, n) => value >= 0 && (n === 0 || value > at[n - 1])), JSON.stringify([words, at])); };

void test('つないでいない人・成果 0 件・読めない時は、成果の枠を出さず 1 行だけで、動く表紙が先。一覧と検索は使える', async () => {
  for (const options of [{}, { ownerScope: ownerA }, { ownerScope: ownerA, askStatus: 503 }, { ownerScope: ownerA, asks: [done], askOwner: 'owner-v1:' + 'b'.repeat(64) }]) {
    const { ui, page, mark } = resultsHome(options);
    await page.flush();
    assert.equal(mark(), 'line', JSON.stringify(options));
    assert.doesNotMatch(page.text(), /成果のタイムライン|すべての仕事|届いた中身/);
    inOrder(page.text(), ['Cover 1', 'Cover 2', 'Plain Agent']);
    await page.click('稼ぎたい');
    assert.equal(discover(ui).at(-1).get('topic'), 'greed');
  }
});

void test('成果が 1 件ある本人は、成果 → 動く表紙 → 棚 → ほかのカードの順。スマホでも成果が先', async () => {
  const { page, mark } = resultsHome({ ownerScope: ownerA, asks: [done] });
  await page.flush();
  assert.equal(mark(), 'list');
  inOrder(page.text(), ['届いた中身', 'Cover 1', 'Cover 2', 'PACKAGE ROW', 'Plain Agent']);
  assert.equal(page.text().split('PACKAGE ROW').length, 2, '棚は 1 回だけ');
  const phone = resultsHome({ ownerScope: ownerA, asks: [done], matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) });
  await phone.page.flush();
  inOrder(phone.page.text(), ['届いた中身', 'Cover 1']);
});

const purposes = page => page.nodes().filter(node => node.props?.['data-noah-purpose'] !== undefined);
const phoneMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
for (const { name, matchMedia } of [{ name: 'PC' }, { name: 'スマホ', matchMedia: phoneMedia }]) void test(`何をするサイトかの 1 文は、使い方のカードを閉じた人にも、どの言葉でも出る（${name}）`, async () => {
  for (const [locale, text] of [['ja', '頼むと、Agent が仕事をして、成果がここに届く。'], ['en', 'Ask, and an agent delivers the results here.']]) {
    const { page } = home({ items: [plainCard], locale, matchMedia, props: { mobileHome: true, view: 'discover', initialHowto: false } });
    await page.flush();
    assert.deepEqual(purposes(page).map(node => page.text(node)), [text], locale);
  }
});

void test('成果の所が無い表示（検索・ジャンルや提供元・道具の一覧・活動記録）では、「ここに届く」の 1 文も出さない', async () => {
  const slots = page => page.nodes().filter(node => node.props?.id === 'noah-results').length;
  for (const options of [{ props: { searchQuery: '献立', mobileHome: true } }, { search: '?collectionTopic=greed', props: { mobileHome: true } }, { search: '?collectionSource=noah', props: { mobileHome: true } },
    { search: '?tab=tools', props: { mobileHome: false } }, { search: '?tab=activity', props: { mobileHome: true, activity: '本人の活動' } }]) {
    const { page } = home({ items: [plainCard], ...options });
    await page.flush();
    assert.deepEqual([purposes(page).length, slots(page)], [0, 0], JSON.stringify(options));
  }
  const { page } = home({ items: [plainCard], props: { mobileHome: true } });
  await page.flush();
  await page.click('稼ぎたい');
  assert.deepEqual([purposes(page).length, slots(page)], [0, 0]);
  await page.click('すべて');
  assert.deepEqual([purposes(page).length, slots(page)], [1, 1]);
});

void test('並びは「おすすめ順・出た順・この 1 か月」。値段の順は無い。選ぶと order=month で読み直す', async () => {
  const { ui, page } = home({ items: [plainCard], props: { mobileHome: true } });
  await page.flush();
  const sort = page.find('select').find(node => node.props['aria-label'] === '並び');
  assert.deepEqual(page.nodes(sort).filter(node => node.type === 'option').map(node => [node.props.value, page.text(node)]), [['hot', 'おすすめ順'], ['new', '出た順'], ['month', 'この 1 か月']]);
  await page.change(sort, 'month');
  assert.equal(discover(ui).at(-1).get('order'), 'month');
  assert.equal(discover(ui).at(-1).has('homeVideos'), false, '動く表紙を一番上に集めるのは、おすすめ順の時だけ');
  // 検索の結果でも、同じ並べ方を選べる。
  const searching = home({ items: [plainCard], props: { mobileHome: true, searchQuery: '文章' } });
  await searching.page.flush();
  await searching.page.change(searching.page.find('select').find(node => node.props['aria-label'] === '並び'), 'month');
  assert.equal(discover(searching.ui).at(-1).get('order'), 'month');
  assert.equal(discover(searching.ui).at(-1).get('q'), '文章');
});
