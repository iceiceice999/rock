import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTimelinePoll, receivedJobs, resultExcerpt } from '../lib/noah-result-timeline.ts';
import { screen as baseScreen } from './fixtures/noah/screen.mjs';
import * as workPanels from '../lib/noah-work-panels.ts';
import { MARKET_MODULES, marketDetail } from './fixtures/noah/market-detail.mjs';

/** 画面の試験の台に、コマの lib の本物を足す（通信も保存もしない式だけ）。 */
const screen = options => baseScreen({ ...options, modules: { '@/lib/noah-work-panels': workPanels, ...options.modules } });

const ownerScope = 'owner-v1:' + 'a'.repeat(64);
const job = (n, extra = {}) => ({ id: 'job-' + n, finishedAt: 1000 * n, tool: 'lookup', mode: 'cloud',
  host: 'example.test', state: 'succeeded', stopRequested: false, ...extra });
const jobs = [job(1), job(3), job(2)];
function timeline(overrides = {}, scope = ownerScope) {
  const ui = screen({ fetch: async ({ url }) => {
    if (overrides[url]) return overrides[url];
    if (url === '/api/noah/ask') return { body: { asks: jobs, ownerScope } };
    const item = jobs.find(j => url.endsWith('/' + j.id));
    return { body: { ...item, ownerScope, result: { text: '成果 ' + item.id } } };
  } });
  return { ui, page: ui.mount('components/noah-result-timeline.tsx', { ownerScope: scope }) };
}

void test('only received, dated, unique results appear, ordered by finish time', () => {
  const inputs = [...jobs, job(1), job(4, { state: 'failed' }), job(5, { state: 'queued' }),
    job(6, { delivery: 'missing_image' }), job(7, { finishedAt: undefined }), job(8, { stopRequested: true })];
  assert.deepEqual(receivedJobs(inputs).map(j => j.id), ['job-3','job-2','job-1']);
  assert.equal(resultExcerpt(job(1)), null);
  assert.equal(resultExcerpt(job(1, { cloudFiles: [{ name: 'notes.txt' }] })).text, 'notes.txt');
  const standing = text => resultExcerpt(job(1, { standing: true, result: { text } }));
  assert.equal(standing('変化なし\n@@noah\nsay:no'), null);
  assert.equal(standing('次の提案\n@@noah\nremember:secret||private').text, '次の提案');
  assert.equal(resultExcerpt(job(1, { result: { text: '文中の@@noah' } })).text,'文中の@@noah');
});
void test('guest and owner changes never disclose previous results', async () => {
  const guest = timeline({}, null);
  await guest.page.flush();
  assert.equal(guest.ui.calls.length, 0);
  for (const path of ['/api/noah/ask', '/api/noah/ask/job-2']) {
    const { page } = timeline({ [path]: { body: { ownerScope: 'owner-v1:' + 'b'.repeat(64) } } });
    await page.flush();
    assert.match(page.text(), /利用者が変わりました/);
    assert.doesNotMatch(page.text(), /成果 job-/);
  }
});
void test('read-only first page, earlier results, return to original job and work planner', async () => {
  const { page, ui } = timeline();
  await page.flush();
  assert.deepEqual(ui.calls.map(c=>c.url),['/api/noah/ask','/api/noah/ask/job-3','/api/noah/ask/job-2']);
  assert.match(page.text(), /成果 job-3.*成果 job-2/s);
  assert.doesNotMatch(page.text(), /成果 job-1/);
  await page.click('前の成果を見る');
  await page.flush();
  assert.match(page.text(), /成果 job-1/);
  assert.ok(page.find('a').some(n => n.props.href === '/noah/tasks/job-1?from=results'));
  assert.ok(page.find('a').some(n => n.props.href === '/noah/engineering?starter=work-planner'));
  assert.ok(ui.calls.every(c => c.method === 'GET'));
});
void test('partial failure keeps good results and offers refresh', async () => {
  const { page } = timeline({ '/api/noah/ask/job-2': { status: 503 } });
  await page.flush();
  assert.match(page.text(), /成果 job-3/);
  assert.match(page.text(), /読み込めませんでした/);
});
void test('before connecting, show an example, destination, and how to start', async () => {
  const detail = marketDetail(true, { pin: { give:'駅名',get:'発車時刻',title:'時刻表',scene:'sort' } });
  const ui = screen({ modules: MARKET_MODULES, fetch:async ({url})=>url.startsWith('/api/noah/intake?') ? {body:detail}:{status:404} });
  const page = ui.mount('components/noah-ready-detail.tsx', { id: detail.id, initialDetail: detail });
  await page.flush();
  const receipt = page.nodes().find(n=>n.props['data-noah-delivery']==='work');
  assert.ok(receipt);
  assert.match(page.text(receipt),/発車時刻.*受け取る場所.*成果のタイムライン.*依頼を送る/s);
  assert.ok(ui.calls.every(c => c.method === 'GET'));
});

// ここから W-noah-home-1・2（docs/precedents/rulings/noah-home.md の R-noah-home-02・03）。
void test('待つ仕事が同じ間は 30 秒 → 60 秒 → 120 秒と延ばす。仕事が変わったら 30 秒へ戻し、待つ仕事が無ければ読まない', () => {
  const asks = (...rows) => rows.map(([id, state]) => ({ id, state }));
  let poll = null;
  const delays = [];
  // 待つ → 動く、に変わっても、同じ仕事と数える。並びの順が変わっても同じ。
  for (const list of [asks(['a', 'queued'], ['b', 'running']), asks(['b', 'running'], ['a', 'running']), asks(['a', 'running'], ['b', 'running']), asks(['a', 'running'], ['b', 'running'])]) {
    poll = nextTimelinePoll(poll, list);
    delays.push(poll.delay);
  }
  assert.deepEqual(delays, [30_000, 60_000, 120_000, 120_000]);
  assert.equal(nextTimelinePoll(poll, asks(['a', 'running'], ['b', 'succeeded'])).delay, 30_000);
  assert.equal(nextTimelinePoll(poll, asks(['a', 'succeeded'], ['b', 'failed'])), null);
  assert.equal(nextTimelinePoll(null, []), null);
});
void test('動いている仕事がある間だけ、延ばした間で読み直す。画面を隠している間は読まない', async () => {
  const running = job(9, { state: 'running', finishedAt: undefined });
  const listeners = new Map(), document = { hidden: false, addEventListener: (type, run) => listeners.set(type, run), removeEventListener: () => {} };
  let asks = [...jobs, running];
  const ui = screen({ document, fetch: async ({ url }) => url === '/api/noah/ask' ? { body: { asks, ownerScope } }
    : { body: { ...jobs.find(j => url.endsWith('/' + j.id)), ownerScope, result: { text: '成果' } } } });
  const page = ui.mount('components/noah-result-timeline.tsx', { ownerScope });
  const reads = () => ui.calls.filter(call => call.url === '/api/noah/ask').length;
  await page.flush();
  assert.equal(reads(), 1);
  for (const [wait, total] of [[29_999, 1], [1, 2], [59_999, 2], [1, 3], [119_999, 3], [1, 4], [120_000, 5]]) { await page.tick(wait); assert.equal(reads(), total, String(wait)); }
  document.hidden = true;
  listeners.get('visibilitychange')();
  await page.flush();
  assert.doesNotMatch(page.text(), /成果のタイムライン/, '隠している間は、成果を画面に残さない');
  await page.tick(600_000);
  assert.equal(reads(), 5);
  document.hidden = false;
  asks = jobs;
  listeners.get('visibilitychange')();
  await page.flush();
  assert.equal(reads(), 6);
  await page.tick(600_000);
  assert.equal(reads(), 6, '待つ仕事が無ければ、読み直さない');
});
void test('時間で読み直す間は、成果を出したまま。その間に利用者が変わったら・失敗したら、前の人の成果を消す', async () => {
  for (const [reply, text] of [
    [{ body: { asks: [], ownerScope: 'owner-v1:' + 'b'.repeat(64) } }, /利用者が変わりました/],
    [{ status: 401 }, /接続を確認する/],
    [{ status: 503 }, /読み込めませんでした/],
  ]) {
    let release, count = 0;
    const told = [];
    const ui = screen({ fetch: async ({ url }) => {
      if (url !== '/api/noah/ask') return { body: { ...jobs.find(j => url.endsWith('/' + j.id)), ownerScope, result: { text: '前の人の中身' } } };
      if (++count === 1) return { body: { asks: [...jobs, job(9, { state: 'running' })], ownerScope } };
      await new Promise(resolve => { release = resolve; });
      return reply;
    } });
    const page = ui.mount('components/noah-result-timeline.tsx', { ownerScope, onResults: scope => told.push(scope) });
    await page.flush();
    const ticking = page.tick(30_000);
    while (!release) await new Promise(resolve => setImmediate(resolve));
    page.render();
    assert.match(page.text(), /前の人の中身/, '同じ本人の間は、読み直しで縮まない');
    release();
    await ticking;
    await page.flush();
    assert.match(page.text(), text);
    assert.doesNotMatch(page.text(), /前の人の中身/);
    assert.equal(told.at(-1), null);
  }
});
void test('成果が 0 件・読み込みの間・つないでいない時は、同じ文の 1 行だけ。枠の見出しを出さない', async () => {
  const line = page => page.nodes().filter(node => node.props['data-noah-results'] !== undefined).map(node => node.props['data-noah-results']);
  const loading = timeline({ '/api/noah/ask': { body: { asks: [], ownerScope } } });
  const before = loading.page.text();
  assert.deepEqual(line(loading.page), ['line']);
  await loading.page.flush();
  assert.equal(loading.page.text(), before, '読み終わっても、文も高さも変わらない');
  assert.equal(before, 'Agent に頼んだ仕事の成果が、ここに届きます');
  assert.deepEqual(loading.page.find('a').map(node => node.props.href), ['/noah?tab=activity#noah-activity'], '1 行を押すと、受け取った仕事へ行く');
  const guest = timeline({}, null);
  assert.equal(guest.page.text(), before);
  const full = timeline();
  await full.page.flush();
  assert.deepEqual(line(full.page), ['list']);
});
void test('「届いた」と「入金した」を同じ言葉で書かない。届いた成果に、入金・着金と書かない', async () => {
  for (const result of [{ text: 'できました' }, { text: '', images: [{ mimeType: 'image/png', data: 'AA==' }] }]) {
    assert.doesNotMatch(resultExcerpt(job(1, { result })).title, /入金|着金|振込/);
  }
  assert.equal(resultExcerpt(job(1, { mode: 'revenue' })).title, '収益記録を作成済み');
  const { page } = timeline();
  await page.flush();
  assert.doesNotMatch(page.text(), /入金|着金|振込|円/);
});
void test('前に成果があった同じ本人には、読む間、同じ高さを取っておく。中身は覚えない。別の本人・違う幅・壊れた記憶では取らない', async () => {
  const saved = new Map(), localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) };
  const mount = (props, asks = jobs, width = 390) => {
    const ui = screen({ localStorage, width, hostElement: type => type === 'section' ? { offsetHeight: 380 } : null, fetch: async ({ url }) => url === '/api/noah/ask' ? { body: { asks, ownerScope } }
      : { body: { ...jobs.find(j => url.endsWith('/' + j.id)), ownerScope, result: { text: '秘密の中身' } } } });
    const page = ui.mount('components/noah-result-timeline.tsx', props);
    return { page, held: () => page.nodes().find(node => node.props.id === 'noah-results').props.style?.minHeight };
  };
  const first = mount({ ownerScope });
  assert.equal(first.held(), undefined, '初めての時は、1 行の高さ');
  await first.page.flush();
  assert.deepEqual(JSON.parse(saved.get('noah-results-space')), { scope: ownerScope, height: 380, narrow: true });
  assert.equal(mount({ ownerScope }).held(), 380);
  assert.equal(mount({ ownerScope: null, waiting: true }).held(), undefined, '本人の印を待つ間は、まだ取らない');
  assert.equal(saved.size, 1, '待つ間は、消さない');
  assert.equal(mount({ ownerScope }, jobs, 1280).held(), undefined);
  const none = mount({ ownerScope }, []);
  await none.page.flush();
  assert.equal(none.held(), undefined);
  assert.equal(saved.size, 0, '成果が無くなったら忘れる');
  for (const broken of ['x', 'null', '{"scope":1}', JSON.stringify({ scope: ownerScope, height: 1e9, narrow: true })]) { saved.set('noah-results-space', broken); assert.equal(mount({ ownerScope }).held(), undefined, broken); }
});
void test('前の人の記憶がある端末を、未サインインの人・別の人が開いても、空きを取らず、記憶を消す。401 と利用者の変更でも消す', async () => {
  const other = 'owner-v1:' + 'b'.repeat(64), memory = JSON.stringify({ scope: ownerScope, height: 380, narrow: true });
  for (const [name, props, reply] of [
    ['未サインイン', { ownerScope: null }, null],
    ['別の人', { ownerScope: other }, { body: { asks: [], ownerScope: other } }],
    ['別の人（読めない時）', { ownerScope: other }, { status: 503 }],
    ['401', { ownerScope }, { status: 401 }],
    ['利用者の変更', { ownerScope }, { body: { asks: [], ownerScope: other } }],
  ]) {
    const saved = new Map([['noah-results-space', memory]]);
    const ui = screen({ localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) }, fetch: async () => reply });
    const page = ui.mount('components/noah-result-timeline.tsx', props);
    const held = () => page.nodes().find(node => node.props.id === 'noah-results').props.style?.minHeight;
    if (props.ownerScope !== ownerScope) assert.equal(held(), undefined, name);
    await page.flush();
    assert.equal(held(), undefined, name);
    assert.equal(saved.size, 0, name);
  }
});

// 漫画のコマの部品へ渡した値を見るための、差し替え。
const panelProps = () => { const seen = []; return { seen, './noah-work-panels': { NoahWorkPanels: props => { seen.push(props); return { type: 'work-panels', props: {}, key: null }; } } }; };
void test('成果のタイムライン: 各行に、終わりの 1 枚だけを小さく、文字とリンクより前に出す。通信は増えない', async () => {
  const { seen, ...stub } = panelProps();
  const ui = screen({ modules: stub, fetch: async ({ url }) => url === '/api/noah/ask' ? { body: { asks: jobs, ownerScope } }
    : { body: { ...jobs.find(j => url.endsWith('/' + j.id)), ownerScope, result: { text: '成果' } } } });
  const page = ui.mount('components/noah-result-timeline.tsx', { ownerScope });
  await page.flush();
  const rows = page.find('ol').flatMap(list => page.nodes(list)).filter(node => node.type === 'li');
  assert.equal(rows.length, 2);
  for (const row of rows) {
    const nodes = page.nodes(row), link = nodes.find(node => node.type === 'a');
    assert.ok(nodes.findIndex(node => node.type === 'work-panels') < nodes.indexOf(link));
    assert.ok(!page.nodes(link).some(node => node.type === 'work-panels'), '押せるコマを、リンクの中に入れない');
  }
  assert.ok(seen.length && seen.every(props => props.compact === true && props.run.state === 'succeeded' && props.sign.title));
  assert.equal(ui.calls.length, 3);
});
