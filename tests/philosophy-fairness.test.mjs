// 理念の決まりのうち、機械で見られる所（docs/precedents/rulings/philosophy.md の 8 章の 8 と 10）。
// - R-philosophy-06: Agent と仕事を並べる・割り当てる入力に、性別の項目が無い。渡されても、結果が変わらない。
// - R-philosophy-08: 何も選んでいない人のホームと通知に、ほかの人の順位と稼ぎが出ない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

import { scoreNoahRecommendation } from '../lib/noah-recommendation-policy.ts';
import { rankNoahShelf } from '../lib/noah-shelf.ts';
import * as shelfView from '../lib/noah-shelf-view.ts';
import { assignJudgmentTasks } from '../lib/sky-gig-desk.ts';
import { screen } from './fixtures/noah/screen.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

/** 並べる・割り当てる関数があるファイル。増えたら、ここに足す。 */
const ORDERING = [
  'lib/sky-gig-desk.ts', 'lib/noah-work-share.ts', 'lib/sky-compute-grid.ts', 'lib/eve-earn-plan.ts', 'lib/noah-reward-lens.ts',
  'lib/noah-shelf.ts', 'lib/noah-shelf-assembly.ts', 'lib/noah-directory-ranking.ts', 'lib/noah-recommendation-policy.ts', 'lib/noah-recommendations.ts',
  'lib/noah-feed.ts', 'lib/noah-need-route.ts', 'lib/noah-intent-match.ts', 'lib/eve-combination-search.ts', 'lib/sky-feed-ranking.ts', 'lib/sky-continuous-ranking.ts',
];

void test('並べる・割り当てる入力に、性別の項目が無い（注釈は除く）', () => {
  for (const file of ORDERING) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\//gu, '').replace(/^\s*\/\/.*$/gmu, '');
    assert.doesNotMatch(code, /gender|\bsex\b|性別|男性|女性/iu, file);
  }
});

void test('人への仕事の割り当ては、性別を渡されても変わらない', () => {
  const tasks = ['a', 'b', 'c'].map((id) => ({ taskId: `order:${id}`, orderId: 'order', itemId: id, question: '合っていますか', options: ['はい', 'いいえ'], quorum: 2, rateYen: 0 }));
  const members = ['member-1', 'member-2', 'member-3'].map((ref) => ({ ref, capacity: 2, insideCompany: true }));
  const placement = { placement: 'grid_allowed' };
  const plain = assignJudgmentTasks(tasks, members, placement);
  assert.equal(plain.assignments.length, 6);
  for (const order of [['女性', '男性', '女性'], ['男性', '女性', '男性']])
    assert.deepEqual(assignJudgmentTasks(tasks, members.map((member, index) => ({ ...member, gender: order[index] })), placement), plain);
});

void test('Agent の並びとおすすめは、性別を渡されても変わらない', () => {
  const cards = ['one', 'two', 'three'].map((id, index) => ({ pkg: { id, topic: 'work', position: index + 1 }, evidence: null }));
  for (const opts of [{ byEvidence: false, personal: false }, { byEvidence: true, personal: true }])
    assert.deepEqual(rankNoahShelf(cards.map((card, index) => ({ ...card, gender: index % 2 ? '女性' : '男性' })), opts), rankNoahShelf(cards, opts));
  const context = { enabled: true, fingerprint: '', interests: ['work'], followed: [], hidden: [], historyTags: [], runtime: 'any' };
  const input = { id: 'one', author: 'maker', tags: ['work'] };
  const plain = scoreNoahRecommendation(input, context);
  assert.ok(plain.score > 0);
  for (const gender of ['女性', '男性']) assert.deepEqual(scoreNoahRecommendation(input, { ...context, gender }), plain);
});

// ほかの人の順位と稼ぎを、どの返事にも混ぜる。ホームがそれを読んで出したら、下の印が画面に出る。
const EARNED = 7_654_321;
const OTHERS = {
  rank: { score: 0.987, count: 4321, tier: 3 }, ranking: [{ rank: 1, name: 'ほかの人の名前', earnedYen: EARNED }],
  prizes: { rank: 4321, provisional: true, first: { neurons: EARNED, eggTickets: 9 } }, top: [{ rank: 1, gainMilli: EARNED, neurons: EARNED, eggTickets: 9 }],
  leaders: [{ rank: 1, name: 'ほかの人の名前', earnedYen: EARNED }],
};
const LEAK = /順位|ランキング|\d+\s*位|予測リーグ|ほかの人の名前|7,?654,?321|4,?321|0\.987/u;
const card = (id) => ({ id, name: `Agent ${id}`, summary: 'Plain', provider: 'maker', host: 'plain.example', users: 0, oneTap: true, topic: 'work', shape: 1, savedIn: [],
  rank: 4321, earnedYen: EARNED, ownerEarnedYen: EARNED });

/** 本物のホーム（components/noah-home.tsx）と同じく、mobileHome は PC でも true。幅だけを変える。 */
function home({ ownerScope, phone }) {
  const ui = screen({
    locale: 'ja',
    matchMedia: () => ({ matches: phone, addEventListener() {}, removeEventListener() {} }),
    modules: { './noah-home-signals': { NoahHomeSignals: () => ({ type: 'i', props: {}, key: null }), noahSearchSettled: () => {} } },
    fetch: async ({ url }) => {
      if (url === '/api/noah/combinations') return { body: [] };
      if (url === '/api/noah/profile/companion') return { body: { ownerScope, available: false, ...OTHERS } };
      const items = ['a', 'b', 'c'].map(card);
      return { body: { items, nextCursor: null, total: items.length, ownerScope, ...OTHERS } };
    },
  });
  return { ui, page: ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, mobileHome: true }) };
}

for (const ownerScope of [null, 'owner-v1:' + 'a'.repeat(64)]) for (const phone of [false, true]) {
  void test(`何も選んでいない人のホームに、ほかの人の順位と稼ぎが出ない（${ownerScope ? '登録あり' : '登録なし'}・${phone ? 'スマホ' : 'PC'}）`, async () => {
    const { ui, page } = home({ ownerScope, phone });
    await page.flush();
    assert.match(page.text(), /Agent a/u, 'ホームの一覧は出ている');
    assert.doesNotMatch(page.text(), LEAK);
    // 順位を返す入口（予測リーグ・市場の賞）を、ホームは読まない。
    assert.deepEqual(ui.calls.map((call) => call.url).filter((url) => /\/league|\/market|prizes/u.test(url)), []);
  });
}

/** 後から読む部品（next/dynamic）も、本物を読んで描く。描かれた時に初めて読む。 */
const dynamic = (load) => {
  let Part = null, started = false;
  return function Late(props) {
    if (!started) { started = true; void load().then((unit) => { Part = unit.default; }); }
    return Part && { type: Part, props, key: null };
  };
};

for (const phone of [false, true]) {
  void test(`公開のホームを丸ごと組んでも、ほかの人の順位と稼ぎが出ない（${phone ? 'スマホ' : 'PC'}）`, async () => {
    const ownerScope = 'owner-v1:' + 'a'.repeat(64);
    const pack = { id: 'pkg:plain', title: '調べる仕事', promise: '結果が返ります。', target: '/noah/ready/agent?id=plain', position: 1, numbers: null, steps: [], ...OTHERS, rank: 4321, earnedYen: EARNED };
    const ui = screen({
      locale: 'ja',
      matchMedia: () => ({ matches: phone, addEventListener() {}, removeEventListener() {} }),
      modules: {
        'next/dynamic': { default: dynamic }, '@/lib/noah-shelf-view': shelfView, './noah-shelf-open': { useNoahShelfOpen: () => true },
        './noah-home-signals': { NoahHomeSignals: () => null, noahSearchSettled: () => {} },
      },
      fetch: async ({ url }) => {
        if (url === '/api/noah/combinations') return { body: [] };
        if (url === '/api/noah/shelf') return { body: { shelves: [{ id: 'earn', name: '稼ぐ・仕事を省く', cards: [pack] }], ...OTHERS } };
        if (url === '/api/noah/ask') return { body: { asks: [], ownerScope, ...OTHERS } };
        const items = ['a', 'b', 'c'].map(card);
        return { body: { items, nextCursor: null, total: items.length, ownerScope, ...OTHERS } };
      },
    });
    const page = ui.mount('components/noah-home.tsx', { mode: 'public' });
    await page.flush();
    // 一覧・本人の成果の所・パッケージの列（PC だけ）が、本当に描かれている。
    for (const shown of [/Agent a/u, /頼んだ仕事の成果/u, ...(phone ? [] : [/調べる仕事/u])]) assert.match(page.text(), shown);
    assert.doesNotMatch(page.text(), LEAK);
    assert.deepEqual(ui.calls.map((call) => call.url).filter((url) => /\/league|\/market|point-market|prizes/u.test(url)), []);
  });
}

void test('本人が自分で開く予測リーグの画面には、順位の数が残っている', async () => {
  const ui = screen({ locale: 'ja', fetch: async () => ({ body: { notice: '', agents: [], forecasts: [], rank: OTHERS.rank, ownerScope: '' } }) });
  const page = ui.mount('components/noah-forecast-league.tsx');
  await page.flush();
  assert.match(page.text(), /自分の順位の数0\.987/u);
  assert.match(page.text(), LEAK, '上の試験の印は、順位が出ている画面を見分ける');
});

// 通知の受け手は 2 つ（アプリ全体の public/sw.js と、Noah の public/noah-sw.js の元）。
for (const file of ['public/sw.js', 'scripts/noah-offline-worker.js']) void test(`端末への通知は、いつも同じ文。順位と稼ぎを渡されても出さない（${file}）`, async () => {
  const listeners = {}, shown = [], waits = [];
  const self = {
    addEventListener: (name, run) => { listeners[name] = run; }, location: { origin: 'https://noah.test' },
    registration: { showNotification: async (title, options) => { shown.push({ title, ...options }); } }, clients: {}, skipWaiting() {},
  };
  runInContext(read(file), createContext({ self, URL, Response, Request, Headers, fetch, caches: {}, console, setTimeout, clearTimeout }));
  const push = (data) => listeners.push({ data, waitUntil: (work) => waits.push(work) });
  push(null);
  push({ json: () => OTHERS, text: () => JSON.stringify(OTHERS) });
  await Promise.all(waits);
  assert.equal(shown.length, 2);
  assert.deepEqual(shown[1], shown[0]);
  assert.doesNotMatch(JSON.stringify(shown), LEAK);
});
