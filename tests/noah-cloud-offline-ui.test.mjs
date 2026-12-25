// 圏外の間のクラウドの依頼を、実際の画面の部品で確かめる（ブラウザなしの台。本物のブラウザでの通しは scripts/test-noah-offline-browser.mjs）。
// 送信待ち → つながる → クラウド受付済み、応答が失われた時の同じ依頼 ID、オフラインの間に進んだ段、開き直した時に進んだ段、オフラインの画面（点のトラ）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as workPanels from '../lib/noah-work-panels.ts';
import * as cloudContract from '../lib/noah-cloud-contract.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import * as offlineModule from '../components/noah-cloud-offline.ts';

const project = 'project-' + 'c'.repeat(64), connection = 'cc111111-1111-4111-8111-111111111111', job = 'dd111111-1111-4111-8111-111111111111';
const prompt = '春の展示会は田中さんが会場、森さんが招待状を担当。人と担当の関係をまとめて。';
function memoryStorage() { const map = new Map(); return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, String(value)); } }; }
const lost = () => new TypeError('Failed to fetch');

/** 模擬のクラウド（Noah の /api/noah/cloud-agents）。up=false の間は応答しない（圏外）。 */
function cloud() {
  const s = { up: true, owner: 'scope-a', confirm: false, dropNextPost: false, readStatus: 0, jobs: [], calls: [],
    connection: { id: connection, profile: 'memory', state: 'connected', revision: 1, probeId: 'probe', activeJob: null, jobs: [] } };
  s.handle = request => {
    s.calls.push(request);
    if (!s.up) throw lost();
    const url = new URL(request.url, 'https://noah.test');
    if (request.method === 'GET') {
      if (s.readStatus) return { status: s.readStatus, body: { error: '接続を確認できません。' } };
      const id = url.searchParams.get('jobId');
      return { body: id ? { ownerScope: s.owner, job: s.jobs.find(entry => entry.id === id) } : { ownerScope: s.owner, connection: s.connection, jobs: s.jobs } };
    }
    if (request.body.action === 'start') {
      if (s.dropNextPost) { s.dropNextPost = false; throw lost(); }
      if (s.confirm && !request.body.confirm) return { status: 409, body: { error: '毎回確認してください', confirmationRequired: true } };
      let entry = s.jobs.find(item => item.id === request.body.jobId);
      if (!entry) { entry = { id: request.body.jobId, revision: 1, state: 'queued', prompt: request.body.prompt, files: [], calls: 0 }; s.jobs.unshift(entry); }
      return { status: 202, body: { ownerScope: s.owner, job: entry } };
    }
    return { body: { ownerScope: s.owner, connection: s.connection } };
  };
  s.posts = () => s.calls.filter(call => call.method === 'POST');
  return s;
}
/** 画面の台を 1 つ（1 つのタブ）。端末の記録（storage）は、渡せば別の画面と共有する（閉じて開き直した時）。 */
function tab(server, { storage = memoryStorage(), navigator = { onLine: true }, now, extra = {} } = {}) {
  const modules = { '@/lib/noah-work-panels': workPanels, '@/lib/noah-cloud-contract': cloudContract, '@/lib/owner-intent': ownerIntent, './noah-ready-detail': { default: () => null }, './noah-workspace-panel': { default: () => null }, './noah-schedules': { default: () => null }, ...extra };
  const ui = screen({ navigator, modules, fetch: request => server.handle(request), ...(now ? { now } : {}) });
  const book = offlineModule.createNoahCloudOffline({
    storage: () => storage, now: () => ui.time(), online: () => navigator.onLine !== false, locks: () => undefined, listen: () => () => {},
    fetch: async (url, init = {}) => { const reply = server.handle({ url, method: init.method ?? 'GET', headers: Object.fromEntries(new Headers(init.headers)), body: init.body ? JSON.parse(init.body) : undefined }); return Response.json(reply.body ?? {}, { status: reply.status ?? 200 }); },
  });
  modules['./noah-cloud-offline'] = { ...offlineModule, noahCloudOffline: () => book };
  return { ui, book, storage, navigator };
}
/** 端末の記録の送信は、台の通信の数に入らないので、画面に出るまで待つ。 */
async function until(page, check, label) {
  for (let round = 0; round < 200; round++) { await page.flush(); if (check()) return; await new Promise(resolve => setTimeout(resolve, 2)); }
  assert.fail(`not shown: ${label}\n${page.text()}`);
}
const panel = t => t.ui.mount('components/noah-cloud-agent.tsx', { projectId: project, profile: 'memory', providerFamilyId: null });
const field = page => page.find('textarea').find(node => node.props.id === 'cloud-prompt-memory');

void test('in airplane mode the request waits on this device; reconnecting sends it once with the same Job ID and shows it accepted by the cloud', async () => {
  const server = cloud(), t = tab(server), page = panel(t);
  await page.tick(0);
  assert.doesNotMatch(page.text(), /通信が無い間にためた物/, 'nothing saved, no line');
  t.navigator.onLine = false; server.up = false;
  await page.change(field(page), prompt);
  await page.submit(page.find('form')[0]);
  assert.equal(server.posts().length, 0, 'nothing leaves the device while offline');
  const [waiting] = t.book.queued('scope-a', project);
  assert.equal(waiting.prompt, prompt); assert.equal(waiting.uncertain, false);
  assert.match(page.text(), /送信待ち/);
  assert.match(page.text(), /まだこの端末の中にあります。つながっている時にNoahを開くと、同じ依頼IDで送ります。同じ依頼が2回動くことはありません。/);
  assert.match(page.text(), /オフラインです。依頼は送信待ちとしてこの端末に残り、つながっている時にNoahを開くと送ります。/);
  assert.equal(field(page).props.value, '');
  assert.equal(page.find('button', '依頼する')[0].props.disabled, true, 'one request at a time');
  await page.tick(5000);
  assert.equal(server.posts().length, 0, 'still offline: the retry timer does not send');
  assert.match(page.text(), /通信が無い間にためた物 1 件/);

  t.navigator.onLine = true; server.up = true;
  await page.tick(5000);
  await until(page, () => /クラウド受付済み/.test(page.text()), 'accepted');
  assert.deepEqual(server.posts().map(call => call.body.jobId), [waiting.jobId]);
  assert.equal(server.posts()[0].body.prompt, prompt);
  assert.match(page.text(), /全3段のうち1段目/);
  assert.match(page.text(), /端末がオフラインでも、画面を閉じても、クラウドで続きます。進み具合と成果は、つながっている時に見られます。/);
  assert.doesNotMatch(page.text(), /送信待ち|オフラインです/);
  assert.deepEqual(t.book.queued('scope-a', project), []);
  await page.tick(30_000);
  assert.equal(server.posts().length, 1, 'never sent twice');
});

void test('when the answer is lost, the request stays waiting and is sent again with the same Job ID and body', async () => {
  const server = cloud(), t = tab(server), page = panel(t);
  await page.tick(0);
  server.dropNextPost = true;
  await page.change(field(page), prompt);
  await page.submit(page.find('form')[0]);
  assert.match(page.text(), /送信待ち/);
  assert.match(page.text(), /クラウドの受付を、まだ確かめられていません。この端末に残し、同じ依頼IDで確かめ直します。/);
  await page.tick(5000);
  await until(page, () => /クラウド受付済み/.test(page.text()), 'accepted after retry');
  const [first, second] = server.posts();
  assert.equal(second.body.jobId, first.body.jobId);
  assert.deepEqual(second.body, first.body);
  assert.equal(server.jobs.length, 1);
});

void test('offline while the cloud works: the last confirmed state stays, and reconnecting shows how many steps it moved', async () => {
  const server = cloud();
  server.jobs = [{ id: job, revision: 2, state: 'running', prompt, files: [], calls: 1 }];
  const t = tab(server), page = panel(t);
  await page.tick(0);
  assert.match(page.text(), /実行中/); assert.match(page.text(), /全3段のうち2段目/);
  server.up = false;
  await page.tick(2000);
  assert.match(page.text(), /オフラインです。最後に確かめた状態を出しています。つながると自動で確かめ直します。/);
  assert.match(page.text(), /実行中/, 'the accepted request stays visible while offline');
  assert.match(page.text(), /端末がオフラインでも、画面を閉じても、クラウドで続きます。/);
  server.jobs[0] = { ...server.jobs[0], revision: 3, state: 'returned', result: { text: '田中さん: 会場、森さん: 招待状' }, calls: 2 };
  server.up = true;
  await page.tick(2000);
  await until(page, () => /結果を受け取りました/.test(page.text()), 'result');
  assert.match(page.text(), /田中さん: 会場、森さん: 招待状/);
  assert.match(page.text(), /オフラインの間に1段進みました（全3段のうち3段目まで）/);
  assert.match(page.text(), /全3段のうち3段目/);
  assert.doesNotMatch(page.text(), /最後に確かめた状態/);
});

void test('after closing the page, the cloud finishes; reopening shows the result and the steps it moved since last checked', async () => {
  const server = cloud(), storage = memoryStorage();
  server.jobs = [{ id: job, revision: 1, state: 'queued', prompt, files: [], calls: 0 }];
  const first = tab(server, { storage }), before = panel(first);
  await before.tick(0);
  assert.match(before.text(), /クラウド受付済み/); assert.match(before.text(), /全3段のうち1段目/);
  // 画面を閉じた後に、クラウドだけで終わる。
  server.jobs[0] = { ...server.jobs[0], revision: 3, state: 'returned', result: { text: '担当の一覧を保存しました' }, files: [{ name: 'memory.jsonl', base64: 'e30K', bytes: 3, sha256: 'x' }], calls: 2 };
  const reopened = tab(server, { storage, now: first.ui.time() + 600_000 }), after = panel(reopened);
  await after.tick(0);
  assert.match(after.text(), /結果を受け取りました/);
  assert.match(after.text(), /担当の一覧を保存しました/);
  assert.match(after.text(), /前に確かめた時から2段進みました（全3段のうち3段目まで）/);
  assert.equal(after.find('button', 'memory.jsonlを保存').length, 1);
  assert.equal(server.posts().length, 0, 'reading the result never starts work');
});

void test('the steps-moved notice is about the gap only: it goes away once the request moves on while watched', async () => {
  const server = cloud(), storage = memoryStorage();
  server.jobs = [{ id: job, revision: 1, state: 'queued', prompt, files: [], calls: 0 }];
  const first = tab(server, { storage }), before = panel(first);
  await before.tick(0);
  server.jobs[0] = { ...server.jobs[0], revision: 2, state: 'running' };
  const reopened = tab(server, { storage, now: first.ui.time() + 600_000 }), after = panel(reopened);
  await after.tick(0);
  assert.match(after.text(), /前に確かめた時から1段進みました（全3段のうち2段目まで）/);
  assert.match(after.text(), /全3段のうち2段目/);
  server.jobs[0] = { ...server.jobs[0], revision: 3, state: 'returned', result: { text: '担当の一覧を保存しました' }, calls: 2 };
  await after.tick(2000);
  await until(after, () => /結果を受け取りました/.test(after.text()), 'finished while watched');
  assert.match(after.text(), /全3段のうち3段目/);
  assert.doesNotMatch(after.text(), /段進みました/, 'a live step is not reported as a gap');
});

void test('a request written offline survives closing the page and is sent when Noah is opened online', async () => {
  const server = cloud(), storage = memoryStorage();
  const offline = tab(server, { storage }), page = panel(offline);
  await page.tick(0);
  offline.navigator.onLine = false;
  await page.change(field(page), prompt);
  await page.submit(page.find('form')[0]);
  const [waiting] = offline.book.queued('scope-a', project);
  assert.ok(waiting);
  const reopened = tab(server, { storage, now: offline.ui.time() + 3600_000 }), again = panel(reopened);
  await again.tick(0);
  await until(again, () => /クラウド受付済み/.test(again.text()), 'sent after reopening');
  assert.deepEqual(server.posts().map(call => call.body.jobId), [waiting.jobId]);
});

void test('when the owner must confirm, the waiting request asks first and then sends the same Job ID with confirm', async () => {
  const server = cloud(), t = tab(server), page = panel(t);
  server.confirm = true;
  await page.tick(0);
  t.navigator.onLine = false;
  await page.change(field(page), prompt);
  await page.submit(page.find('form')[0]);
  t.navigator.onLine = true;
  await page.tick(5000);
  await until(page, () => /送る前の確認/.test(page.text()), 'confirmation');
  assert.match(page.text(), /表示中の入力と送信先を確認して、この操作を実行します。/);
  assert.equal(server.posts().length, 1);
  await page.click('確認して送る');
  await until(page, () => /クラウド受付済み/.test(page.text()), 'accepted after confirmation');
  const [asked, confirmed] = server.posts();
  assert.equal(confirmed.body.jobId, asked.body.jobId); assert.equal(asked.body.confirm, false); assert.equal(confirmed.body.confirm, true);
});

void test('a waiting request can be deleted without sending; a rejected one keeps its text and can be moved back', async () => {
  const server = cloud(), t = tab(server), page = panel(t);
  await page.tick(0);
  t.navigator.onLine = false;
  await page.change(field(page), prompt);
  await page.submit(page.find('form')[0]);
  const cards = () => page.find('article').filter(node => node.props['data-noah-cloud-queued']);
  assert.equal(cards().length, 1);
  await page.click('送らずに消す');
  await until(page, () => cards().length === 0, 'deleted');
  t.navigator.onLine = true;
  await page.tick(10_000);
  assert.equal(server.posts().length, 0, 'a deleted request is never sent');

  t.book.put({ jobId: job, ownerScope: 'scope-a', projectId: project, connectionId: connection, prompt: '戻す依頼', confirm: false, queuedAt: 1, attempts: 1, nextAt: 0, state: 'rejected', uncertain: false, error: '依頼と接続を確認してください。' });
  await until(page, () => /送れませんでした/.test(page.text()), 'rejected');
  assert.match(page.text(), /クラウドが受け付けなかったので、実行していません。入力は、この端末に残しています。/);
  assert.match(page.text(), /依頼と接続を確認してください。/);
  assert.equal(page.find('button', '依頼する')[0].props.disabled, true, 'empty input');
  await page.click('入力欄に戻す');
  await until(page, () => field(page).props.value === '戻す依頼', 'moved back');
  assert.deepEqual(t.book.queued('scope-a', project), []);
});

void test('an HTTP read failure still hides private results (only a missing answer keeps the last state)', async () => {
  const server = cloud();
  server.jobs = [{ id: job, revision: 3, state: 'returned', prompt, files: [], calls: 1, result: { text: '本人だけの結果' } }];
  const t = tab(server), page = panel(t);
  await page.tick(0);
  assert.match(page.text(), /本人だけの結果/);
  server.readStatus = 503;
  const again = panel(t);
  await again.tick(0);
  assert.doesNotMatch(again.text(), /本人だけの結果/);
  assert.equal(again.find('button', '再確認').length, 1);
  assert.doesNotMatch(again.text(), /最後に確かめた状態/);
});

void test('the offline tiger screen counts waiting and continuing requests and can return to Noah', async () => {
  const server = cloud(), t = tab(server);
  t.book.seen('scope-a', [{ id: job, state: 'running' }]);
  t.book.put({ jobId: 'ee111111-1111-4111-8111-111111111111', ownerScope: 'scope-a', projectId: project, connectionId: connection, prompt, confirm: false, queuedAt: 1, attempts: 0, nextAt: 0, state: 'waiting', uncertain: false });
  let returned = 0;
  const page = t.ui.mount('components/noah-tiger-game.tsx#NoahTigerOffline', { onReturn: () => { returned++; } });
  await page.tick(0);
  assert.match(page.text(), /送信待ちの依頼が1件あります。つながっている時にNoahを開くと、同じ依頼IDで送ります。/);
  assert.match(page.text(), /クラウドが受け付けた依頼が1件あります。端末がオフラインでも、クラウドで続きます。進み具合と成果は、つながった後に見られます。/);
  await page.click('Noahの画面に戻る');
  assert.equal(returned, 1);
  assert.equal(page.find('button', '再読み込み').length, 1);
  assert.equal(server.calls.length, 0, 'the offline screen reads only this device');

  const empty = tab(cloud()), plain = empty.ui.mount('components/noah-tiger-game.tsx#NoahTigerOffline', {});
  await plain.tick(0);
  assert.equal(plain.find('section').length, 0);
  assert.equal(plain.find('button', 'Noahの画面に戻る').length, 0, 'the static offline page has no loaded Noah to return to');
});

void test('the Noah frame shows the tiger offline, can return to the loaded page with a bar, and sends waiting requests when online', async () => {
  const server = cloud(), navigator = { onLine: true };
  const element = (type, props) => ({ type, props, key: null });
  const t = tab(server, { navigator, extra: {
    'next/navigation': { usePathname: () => '/noah' },
    '@/lib/noah-browser-start': { startNoahBrowser: async () => {}, markNoahBrowserStarted() {} },
    './noah-tiger-game': {
      NoahTigerOffline: props => element('button', { onClick: props.onReturn, disabled: !props.onReturn, children: 'tiger' }),
      NoahOfflineBar: props => element('button', { onClick: props.onPlay, children: 'offline bar' }),
    },
  } });
  t.book.put({ jobId: job, ownerScope: 'scope-a', projectId: project, connectionId: connection, prompt, confirm: false, queuedAt: 1, attempts: 0, nextAt: 0, state: 'waiting', uncertain: false });
  const page = t.ui.mount('components/noah-browser-access.tsx', { children: 'Agent page' });
  await page.tick(0);
  await until(page, () => server.posts().length === 1, 'sent by the frame on any Noah page');
  assert.equal(server.posts()[0].body.jobId, job);
  assert.deepEqual(t.book.queued('scope-a', project), []);
  const wrapper = () => page.find('div').find(node => node.props.style);
  assert.equal(wrapper().props.style.display, 'contents');

  navigator.onLine = false;
  await page.tick(0);
  assert.equal(wrapper().props.style.display, 'none', 'offline shows the tiger, as before');
  assert.equal(page.find('button', 'offline bar').length, 0);
  await page.click('tiger');
  assert.equal(wrapper().props.style.display, 'contents', 'the loaded page is usable offline');
  assert.equal(page.find('button', 'offline bar').length, 1);
  await page.click('offline bar');
  assert.equal(wrapper().props.style.display, 'none', 'back to the tiger');
  navigator.onLine = true;
  await page.tick(0);
  assert.equal(wrapper().props.style.display, 'contents');
  assert.equal(page.find('button', 'tiger').length, 0);
});

// 2026-12-05: Eve で作った本人用の Agent（main の #199・#200）の画面でも、圏外の依頼は送信待ちになり、その Agent の ID を付けて送る。
void test('a personal Agent request made offline waits under that Agent and is sent with its personalAgentId when back online', async () => {
  const personalId = 'b535ad77-8070-4019-9ed6-ba9ba224cd03', server = cloud(), reads = [];
  const answer = server.handle;
  server.handle = request => { if (request.method === 'GET') reads.push(new URL(request.url, 'https://noah.test').searchParams.get('personalAgentId')); return answer(request); };
  const t = tab(server);
  const props = { projectId: cloudContract.NOAH_EVE_HERMES_PROJECT, profile: 'hermes', providerFamilyId: null, personal: { id: personalId, ownerScope: 'scope-a', input: '引き継ぎメモ' } };
  const page = t.ui.mount('components/noah-cloud-agent.tsx', props);
  await page.tick(0);
  assert.match(page.text(), /Noahで仕事を頼む/);
  t.navigator.onLine = false; server.up = false;
  await page.change(page.find('textarea')[0], '今日の引き継ぎ');
  await page.submit(page.find('form')[0]);
  assert.equal(server.posts().length, 0);
  const [waiting] = t.book.queued('scope-a', cloudContract.NOAH_EVE_HERMES_PROJECT, undefined, personalId);
  assert.equal(waiting.personalAgentId, personalId);
  assert.deepEqual(t.book.queued('scope-a', cloudContract.NOAH_EVE_HERMES_PROJECT), [], 'not shown on the plain Hermes page');
  assert.match(page.text(), /届いた成果と依頼履歴/);
  assert.match(page.text(), /送信待ち/);
  t.navigator.onLine = true; server.up = true;
  await page.tick(5000);
  await until(page, () => /クラウド受付済み/.test(page.text()), 'accepted');
  const [post] = server.posts();
  assert.equal(post.body.personalAgentId, personalId);
  assert.equal(post.body.jobId, waiting.jobId);
  assert.equal(post.body.prompt, '今日の引き継ぎ');
  assert.ok(reads.length > 0 && reads.every(value => value === personalId), 'every read asks for that Agent history');
  assert.equal(page.find('article').filter(node => node.props['data-job-id'] === waiting.jobId).length, 1);
});

void test('押した直後、返事が来る前に「始めた」のコマが出て、記録が届くと記録のコマに替わる（R-eve-work-panels-10）', async () => {
  const server = cloud(), t = tab(server), page = panel(t), handle = server.handle;
  let release; const gate = new Promise(resolve => { release = resolve; });
  server.handle = async request => { if (request.method === 'POST') await gate; return handle(request); };
  await page.tick(0);
  await page.change(field(page), prompt);
  const figures = () => page.find('figure');
  assert.equal(figures().length, 0);
  const sending = page.submit(page.find('form')[0]);
  assert.deepEqual(figures().map(node => node.props['data-state']), ['now']);
  assert.match(page.text(figures()[0]), /始めた/);
  // 時刻の差は比べない（偽の時計は進まず、差がいつも 0 になるため）。確かめるのは、返事を止めたまま、押す 1 回だけで最初のコマが出る事。
  release(); await sending;
  assert.doesNotMatch(page.text(), /始めた/);
  assert.equal(figures().length, 1, '記録のコマだけになる');
  assert.equal(server.posts().length, 1);
});

void test('クラウドが受け付けなかった時・届いたか分からない時は、「始めた」のコマを残さない', async () => {
  for (const setup of [server => { server.confirm = true; }, server => { server.dropNextPost = true; }]) {
    const server = cloud(), t = tab(server), page = panel(t), handle = server.handle;
    let release; const gate = new Promise(resolve => { release = resolve; });
    server.handle = async request => { if (request.method === 'POST') await gate; return handle(request); };
    setup(server);
    await page.tick(0);
    await page.change(field(page), prompt);
    const sending = page.submit(page.find('form')[0]);
    assert.match(page.text(), /始めた/);
    release(); await sending;
    assert.doesNotMatch(page.text(), /始めた/);
    assert.equal(page.find('figure').length, 0);
  }
});
