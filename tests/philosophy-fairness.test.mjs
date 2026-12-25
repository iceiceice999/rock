// 理念の決まりのうち、機械で見られる所（docs/precedents/rulings/philosophy.md の 8 章の 8 と 10）。
// - R-philosophy-06: Agent と仕事を並べる・割り当てる入力に、性別の項目が無い。渡されても、結果が変わらない。
// - R-philosophy-08: 何も選んでいない人のホームと通知に、ほかの人の順位と稼ぎが出ない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

import * as companyTimeline from '../lib/noah-company-timeline.ts';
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
  'lib/noah-work-share-store.ts', 'lib/noah-agent-directory.ts', 'lib/noah-home-front.ts', 'lib/noah-search-score.ts',
  'lib/eve-combination-score.ts', 'lib/eve-discover.ts', 'lib/campus.ts', 'lib/legal-intake.ts',
];

/** 性別の項目・値と見なす語。英語は、つながった名前（sexId・sex_code・isFemale）も見る。漢字 1 文字は、ほかの漢字とつながらない時だけ見る（'男'・女: など。「彼女」は見ない）。 */
const SEX_WORDS = [
  /gender|\bsex\b|female|\bmale\b|性別|男性|女性|男女|男子|女子/iu,
  /sex[A-Z_]|(?<![A-Za-z])(?:sex|Sex|SEX|male|Male|MALE)(?![a-z])|[a-z](?:Sex|Male)(?![a-z])/u,
  /(?<!\p{Script=Han})[男女](?!\p{Script=Han})/u,
];
const sexWord = (code) => SEX_WORDS.map((pattern) => pattern.exec(code)?.[0]).find(Boolean) ?? null;

void test('並べる・割り当てる入力に、性別の項目が無い（注釈は除く）', () => {
  for (const file of ORDERING) {
    const code = read(file).replace(/\/\*[\s\S]*?\*\//gu, '').replace(/^\s*\/\/.*$/gmu, '');
    assert.equal(sexWord(code), null, file);
  }
});

void test('性別の語の見分け方は、つながった名前と 1 文字の値も捕まえ、関係の無い語は捕まえない', () => {
  for (const code of ['member.gender', 'a.sex', 'sexId', 'sex_code', 'SEX_CODE', 'memberSex', 'member_sex', 'isFemale', 'FEMALE', 'male', 'isMale', 'is_male',
    '性別', '男性', '女性', '男女', "'男' | '女'", '"女"', '`男`', '{ 女: 1 }']) assert.ok(sexWord(code), code);
  for (const code of ['sextant', 'Essex', 'maleic', 'formaletter', '彼女', '長男', 'index', 'message']) assert.equal(sexWord(code), null, code);
});

/**
 * 渡した物の、読まれた項目の名前を控える（中の物は「evidence.asks」の形）。
 * 項目をまとめて写す・数える読み方（{ ...member }・Object.entries）は「*」と控える。写しの先で何を読んだかを追えないので、許す所だけ、一覧に書く。
 */
function watch(target, reads, path = '') {
  const inner = new Map();
  const note = (key) => { if (typeof key === 'string') reads.add(path + key); };
  return new Proxy(target, {
    get(held, key) {
      note(key);
      const value = held[key];
      if (typeof key !== 'string' || !value || typeof value !== 'object' || Array.isArray(value)) return value;
      if (!inner.has(key)) inner.set(key, watch(value, reads, `${path}${key}.`));
      return inner.get(key);
    },
    has(held, key) { note(key); return key in held; },
    ownKeys(held) { reads.add(`${path}*`); return Reflect.ownKeys(held); },
  });
}
const outside = (reads, allowed) => [...reads].filter((name) => !allowed.includes(name));

void test('人への仕事の割り当ては、性別を渡されても変わらない', () => {
  const tasks = ['a', 'b', 'c'].map((id) => ({ taskId: `order:${id}`, orderId: 'order', itemId: id, question: '合っていますか', options: ['はい', 'いいえ'], quorum: 2, rateYen: 0 }));
  const members = ['member-1', 'member-2', 'member-3'].map((ref) => ({ ref, capacity: 2, insideCompany: true }));
  const placement = { placement: 'grid_allowed' };
  const plain = assignJudgmentTasks(tasks, members, placement);
  assert.equal(plain.assignments.length, 6);
  for (const order of [['女性', '男性', '女性'], ['男性', '女性', '男性']])
    assert.deepEqual(assignJudgmentTasks(tasks, members.map((member, index) => ({ ...member, gender: order[index] })), placement), plain);
});

void test('人への仕事の割り当てが読む項目は、DeskMember にある物だけ（R-philosophy-06）', () => {
  const tasks = ['a', 'b', 'c'].map((id) => ({ taskId: `order:${id}`, orderId: 'order', itemId: id, question: '合っていますか', options: ['はい', 'いいえ'], quorum: 2, rateYen: 0 }));
  for (const placement of ['grid_allowed', 'company_only']) {
    const reads = new Set();
    const members = ['member-1', 'member-2', 'member-3', 'member-4'].map((ref, index) => watch({ ref, capacity: 2, insideCompany: index > 0 }, reads));
    assert.equal(assignJudgmentTasks(tasks, members, { placement }).assignments.length, 6);
    assert.ok(reads.has('ref') && reads.has('capacity'), '読まれた項目を控えられている');
    assert.deepEqual(outside(reads, ['ref', 'capacity', 'insideCompany']), []);
  }
});

void test('Agent の並びとおすすめが読む項目は、決めた一覧の中だけ（R-philosophy-06）', () => {
  const reads = new Set();
  const evidence = { people: 500, connects: 400, connected: 300, asks: 200, succeeded: 150, reviewed: 100, accepted: 80, firstUsers: 90, returned: 40, medianSeconds: 60 };
  const cards = ['one', 'two', 'three', 'four', 'five', 'six'].map((id, index) => watch({
    pkg: { id, topic: 'research', position: index + 1 }, evidence: index % 2 ? { ...evidence } : null, personalPoints: index, seen: { shown: 3, opened: 0, hidden: false },
  }, reads));
  for (const opts of [{ byEvidence: false, personal: false }, { byEvidence: true, personal: true }]) assert.equal(rankNoahShelf(cards, opts).length, 6);
  assert.ok(reads.has('pkg.position') && reads.has('evidence.asks'), '読まれた項目を控えられている');
  // evidence.* は、実績の数の検査（validateNoahEvidence）が、全部の数を 1 つずつ見る所。
  assert.deepEqual(outside(reads, ['pkg', 'pkg.id', 'pkg.topic', 'pkg.position', 'personalPoints', 'seen', 'seen.shown', 'seen.opened', 'seen.hidden',
    'evidence', 'evidence.*', ...Object.keys(evidence).map((name) => `evidence.${name}`)]), []);

  const read = { input: new Set(), context: new Set() };
  for (const runtime of ['any', 'headless', 'codex', 'local-model']) {
    const input = watch({ id: 'one', author: 'maker', tags: ['work'], runtime: 'codex' }, read.input);
    const context = watch({ enabled: true, fingerprint: '', interests: ['work'], followed: ['maker'], hidden: [], historyTags: ['work'], runtime }, read.context);
    assert.ok(scoreNoahRecommendation(input, context).score >= 70);
  }
  assert.deepEqual(outside(read.input, ['id', 'author', 'tags', 'runtime']), []);
  assert.deepEqual(outside(read.context, ['enabled', 'fingerprint', 'interests', 'followed', 'hidden', 'historyTags', 'runtime']), []);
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
  topEarners: [{ rank: 1, name: 'ほかの人の名前', earnedYen: EARNED }], leaderboard: { rank: 4321, entries: [{ rank: 1, name: 'ほかの人の名前', earnedYen: EARNED }] },
  others: [{ rank: 1, name: 'ほかの人の名前', displayName: 'ほかの人の名前', earnedYen: EARNED, amountYen: EARNED }], myRank: 4321, percentile: 0.987, averageEarnedYen: EARNED,
};
const LEAK = /順位|ランキング|\d+\s*位|予測リーグ|ほかの人の名前|7,?654,?321|4,?321|0\.987/u;
const card = (id) => ({ id, name: `Agent ${id}`, summary: 'Plain', provider: 'maker', host: 'plain.example', users: 0, oneTap: true, topic: 'work', shape: 1, savedIn: [],
  rank: 4321, earnedYen: EARNED, ownerEarnedYen: EARNED });

/** ホームが読んでよい入口。ここに無い入口を読んだら落ちる。足す時は、人どうしの順位と、ほかの人の稼ぎを返さない事を確かめる（R-philosophy-08）。 */
const HOME_READS = ['/api/noah/discover', '/api/noah/combinations', '/api/noah/ask', '/api/noah/shelf'];
const unlisted = (calls, allowed = HOME_READS) => calls.map((call) => `${call.method} ${call.url}`)
  .filter((request) => !allowed.some((path) => request === `GET ${path}` || request.startsWith(`GET ${path}?`)));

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
    assert.deepEqual(unlisted(ui.calls), []);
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

const OWNER = 'owner-v1:' + 'a'.repeat(64);
/** 公開のホーム。asks は、本人が頼んだ仕事。どの返事にも、ほかの人の順位と稼ぎを混ぜる。 */
function publicHome({ phone, asks = [], search }) {
  const ownerScope = OWNER;
  const pack = { id: 'pkg:plain', title: '調べる仕事', promise: '結果が返ります。', target: '/noah/ready/agent?id=plain', position: 1, numbers: null, steps: [], ...OTHERS, rank: 4321, earnedYen: EARNED };
  const release = { toolId: 'tool', name: '公開した Agent', publishedAt: Date.UTC(2026, 10, 20), isAgent: true, packageKey: 'plain', version: '1.0.0', ...OTHERS };
  const ui = screen({
    locale: 'ja', search,
    matchMedia: () => ({ matches: phone, addEventListener() {}, removeEventListener() {} }),
    modules: {
      'next/dynamic': { default: dynamic }, '@/lib/noah-shelf-view': shelfView, './noah-shelf-open': { useNoahShelfOpen: () => true },
      '@/lib/noah-company-timeline': companyTimeline,
      './noah-home-signals': { NoahHomeSignals: () => null, noahSearchSettled: () => {} },
    },
    fetch: async ({ url }) => {
      if (url === '/api/noah/combinations') return { body: [] };
      if (url === '/api/noah/shelf') return { body: { shelves: [{ id: 'earn', name: '稼ぐ・仕事を省く', cards: [pack] }], ...OTHERS } };
      if (url === '/api/noah/ask') return { body: { asks, ownerScope, ...OTHERS } };
      if (url.startsWith('/api/noah/feed?')) return { body: { entries: [release], nextCursor: null, ownerScope, ...OTHERS } };
      const ask = asks.find((item) => url === `/api/noah/ask/${item.id}`);
      if (ask) return { body: { ...ask, ownerScope, result: { text: '本人の成果の本文', ...OTHERS } } };
      const items = ['a', 'b', 'c'].map(card);
      return { body: { items, nextCursor: null, total: items.length, ownerScope, ...OTHERS } };
    },
  });
  return { ui, page: ui.mount('components/noah-home.tsx', { mode: 'public' }) };
}
const DONE = { id: 'job-1', agentId: 'plain', finishedAt: Date.UTC(2026, 10, 20), updatedAt: Date.UTC(2026, 10, 20), tool: 'lookup', mode: 'cloud', host: 'plain.example', state: 'succeeded', stopRequested: false,
  ...OTHERS, rank: 4321, earnedYen: EARNED };

for (const phone of [false, true]) {
  void test(`公開のホームに、一覧・成果の所・パッケージの列を組んでも、ほかの人の順位と稼ぎが出ない（${phone ? 'スマホ' : 'PC'}）`, async () => {
    const { ui, page } = publicHome({ phone });
    await page.flush();
    // 一覧・本人の成果の所・パッケージの列（PC だけ）が、本当に描かれている。
    for (const shown of [/Agent a/u, /頼んだ仕事の成果/u, ...(phone ? [] : [/調べる仕事/u])]) assert.match(page.text(), shown);
    assert.doesNotMatch(page.text(), LEAK);
    assert.deepEqual(ui.calls.map((call) => call.url).filter((url) => /\/league|\/market|point-market|prizes/u.test(url)), []);
    assert.deepEqual(unlisted(ui.calls), []);
  });

  void test(`成果が 1 件ある本人のホームに、ほかの人の順位と稼ぎが出ない（${phone ? 'スマホ' : 'PC'}）`, async () => {
    const { ui, page } = publicHome({ phone, asks: [DONE] });
    await page.flush();
    for (const shown of [/Agent a/u, /成果のタイムライン/u, /本人の成果の本文/u]) assert.match(page.text(), shown);
    assert.doesNotMatch(page.text(), LEAK);
    assert.deepEqual(unlisted(ui.calls, [...HOME_READS, '/api/noah/ask/job-1']), []);
  });
}

void test('ホームの活動記録を開いても、ほかの人の順位と稼ぎが出ない（PC。公開情報と自分の依頼）', async () => {
  const { ui, page } = publicHome({ phone: false, asks: [DONE], search: '?tab=activity' });
  await page.flush();
  assert.match(page.text(), /公開した Agent/u, '公開情報の行が描かれている');
  assert.doesNotMatch(page.text(), LEAK);
  await page.click('自分の依頼');
  assert.match(page.text(), /応答あり1/u, '自分の依頼の行が描かれている');
  assert.doesNotMatch(page.text(), LEAK);
  assert.deepEqual(unlisted(ui.calls, [...HOME_READS, '/api/noah/feed', '/api/noah/ask/job-1']), []);
});

void test('本人が自分で開く予測リーグの画面には、順位の数が残っている', async () => {
  const ui = screen({ locale: 'ja', fetch: async () => ({ body: { notice: '', agents: [], forecasts: [], rank: OTHERS.rank, ownerScope: '' } }) });
  const page = ui.mount('components/noah-forecast-league.tsx');
  await page.flush();
  assert.match(page.text(), /自分の順位の数0\.987/u);
  assert.match(page.text(), LEAK, '上の試験の印は、順位が出ている画面を見分ける');
});

/** 順位と稼ぎを、通知に使われやすい名前に入れた push の中身。知らない名前で読まれても、同じ印を返す。 */
const LEAK_TEXT = `予測リーグ 4321位 ほかの人の名前 ${EARNED}円`;
const NOTICE = { title: LEAK_TEXT, body: LEAK_TEXT, message: LEAK_TEXT, tag: LEAK_TEXT };
const PUSHED = { ...OTHERS, ...NOTICE, data: { ...OTHERS, ...NOTICE, path: `/noah/${LEAK_TEXT}` }, notification: { ...NOTICE, data: NOTICE }, options: NOTICE, payload: NOTICE };
const anyName = new Proxy(PUSHED, { get: (held, key) => (typeof key !== 'string' || key === 'then' || key === 'toJSON' || key in held ? held[key] : LEAK_TEXT) });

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
  push({ json: () => PUSHED, text: () => JSON.stringify(PUSHED) });
  push({ json: () => anyName, text: () => LEAK_TEXT });
  await Promise.all(waits);
  assert.equal(shown.length, 4);
  // 中身の無い push（最初の 1 件）と、中身のある push で、出る通知が同じ。
  for (const notice of shown) assert.deepEqual(notice, shown[0]);
  assert.doesNotMatch(JSON.stringify(shown), LEAK);
});
