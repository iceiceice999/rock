/**
 * 圏外の間の Noah のクラウドの依頼を、本物の Chrome（タッチ・390 px と 1280 px）で通す。クラウドは API の模擬で、実際の実行の証拠ではない。
 * 機内モード（Playwright の offline）で送る → 送信待ち → 回線を戻す → クラウド受付済み → 画面を閉じる → 模擬のクラウドで完了
 * → 開き直すと成果と、止まっていた間に進んだ段が出る。オフラインの間に進んだ段と、圏外で読み直した時のオフラインの頁も確かめる。
 * Eve で作った本人用の Agent の画面（/noah/engineering?personal=…）でも、送信待ち → クラウド受付済み（personalAgentId 付き）→ 成果を開く → 別の仕事を頼む、を通す。
 * 条件: docs/services/noah-screenless.md の「タブを閉じたとき・ネットが切れたとき」。
 *
 * ローカルの Noah（本番と同じ組み立て）に対して動かす:
 *   npm run build && npx wrangler dev --config dist/server/wrangler.json --port 4391 --ip 127.0.0.1 --persist-to <Git の外>
 *   NOAH_TEST_URL=http://127.0.0.1:4391 NOAH_TEST_OUTPUT=<Git の外の dir> \
 *   NOAH_PLAYWRIGHT_PACKAGE=/絶対パス/playwright-core NOAH_CHROME_PATH=/絶対パス/chrome node scripts/test-noah-offline-browser.mjs
 * 開発用のサーバー（vinext dev）は、回線が戻ると頁を読み直すので、この試験には使わない。
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
const require = createRequire(import.meta.url), { chromium } = require(process.env.NOAH_PLAYWRIGHT_PACKAGE || 'playwright-core');
const base = process.env.NOAH_TEST_URL || 'http://127.0.0.1:4391', output = process.env.NOAH_TEST_OUTPUT;
if (!output) throw Error('NOAH_TEST_OUTPUT is required');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.NOAH_CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const report = { browser: browser.version(), base, mode: 'API fixture for the cloud; real Chrome offline switch, touch, localStorage and page close', checks: [] };
const project = 'project-' + 'e'.repeat(64), connectionId = 'cc222222-2222-4222-8222-222222222222', owner = 'scope-offline-test';
const STORE = 'noah-cloud-offline-v1';
const first = '春の展示会は田中さんが会場、森さんが招待状を担当。人と担当の関係をまとめて。';
const second = '来週の打ち合わせの持ち物を、人ごとに整理して。';

/** 模擬のクラウド（/api/noah/cloud-agents と、詳細の頁が読む物）。offline の間は、回線が無い時と同じに断る。 */
async function fixture(context) {
  const cloud = { offline: false, jobs: [], starts: [], wrongOwner: 0 };
  const connection = { id: connectionId, profile: 'memory', state: 'connected', revision: 1, probeId: 'probe', activeJob: null, jobs: [] };
  const cut = route => route.abort('internetdisconnected');
  await context.route('**/api/noah/session**', route => cloud.offline ? cut(route) : route.fulfill({ json: { connected: true, created: false } }));
  await context.route('**/api/noah/discover/project?**', route => cloud.offline ? cut(route) : route.fulfill({ json: {
    card: { id: project, name: 'Memory', summary: 'メモの人と担当の関係を整理して保存します', provider: 'modelcontextprotocol', sources: [{ source: 'github', sourceUrl: 'https://github.com/modelcontextprotocol/servers/tree/main/src/memory', observedAt: Date.now(), metrics: { stars: 1 } }] },
    connection: { kind: 'cloud', profile: 'memory', providerFamilyId: null },
  } }));
  await context.route('**/api/noah/cloud-agents**', async route => {
    if (cloud.offline) return cut(route);
    const request = route.request();
    if (request.method() === 'GET') {
      const id = new URL(request.url()).searchParams.get('jobId');
      return route.fulfill({ json: id ? { ownerScope: owner, job: cloud.jobs.find(job => job.id === id) } : { ownerScope: owner, connection, jobs: cloud.jobs } });
    }
    if (request.headers()['x-rock-owner-scope'] !== owner) cloud.wrongOwner++;
    const data = request.postDataJSON();
    if (data.action === 'start') {
      cloud.starts.push(data.jobId);
      let job = cloud.jobs.find(entry => entry.id === data.jobId);
      if (!job) { job = { id: data.jobId, revision: 1, state: 'queued', prompt: data.prompt, files: [], calls: 0 }; cloud.jobs.unshift(job); }
      return route.fulfill({ status: 202, json: { ownerScope: owner, job } });
    }
    return route.fulfill({ json: { ownerScope: owner, connection } });
  });
  return cloud;
}
/** 本人用の Agent（Eve で作って保存した物）の画面の模擬。読む時も送る時も personalAgentId が付いているかを数える。本人用の画面は owner-v1 の形の本人しか受けない。 */
const personalId = 'b535ad77-8070-4019-9ed6-ba9ba224cd03', personalOwner = 'owner-v1:' + 'f'.repeat(64);
async function personalFixture(context) {
  const cloud = { offline: false, jobs: [], starts: [], bodies: [], reads: [], wrongOwner: 0 };
  const connection = { id: connectionId, profile: 'hermes', state: 'connected', revision: 1, probeId: 'probe', activeJob: null, jobs: [] };
  const cut = route => route.abort('internetdisconnected');
  await context.route('**/api/noah/session**', route => cloud.offline ? cut(route) : route.fulfill({ json: { connected: true, created: false } }));
  await context.route('**/api/noah/personal-agents**', route => cloud.offline ? cut(route) : route.fulfill({ json: { ownerScope: personalOwner, agent: {
    id: personalId, name: '引き継ぎメモ', summary: '引き継ぎのメモから、担当と期限の一覧を作ります。', input: '引き継ぎのメモ', outcome: '担当と期限の一覧', acceptance: 'メモの全員と期限が入っている',
  } } }));
  await context.route('**/api/noah/cloud-agents**', async route => {
    if (cloud.offline) return cut(route);
    const request = route.request();
    if (request.method() === 'GET') {
      const url = new URL(request.url()), id = url.searchParams.get('jobId');
      cloud.reads.push(url.searchParams.get('personalAgentId'));
      return route.fulfill({ json: id ? { ownerScope: personalOwner, job: cloud.jobs.find(job => job.id === id) } : { ownerScope: personalOwner, connection, jobs: cloud.jobs } });
    }
    if (request.headers()['x-rock-owner-scope'] !== personalOwner) cloud.wrongOwner++;
    const data = request.postDataJSON();
    if (data.action === 'start') {
      cloud.starts.push(data.jobId); cloud.bodies.push(data);
      let job = cloud.jobs.find(entry => entry.id === data.jobId);
      if (!job) { job = { id: data.jobId, revision: 1, state: 'queued', prompt: data.prompt, files: [], calls: 0 }; cloud.jobs.unshift(job); }
      return route.fulfill({ status: 202, json: { ownerScope: personalOwner, job } });
    }
    return route.fulfill({ json: { ownerScope: personalOwner, connection } });
  });
  return cloud;
}
async function setOffline(context, cloud, value) { cloud.offline = value; await context.setOffline(value); }
/** 横にはみ出さない。見えている押す所は 44 px 以上。 */
async function layout(page, scope, label) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: horizontal overflow`);
  await page.waitForTimeout(250); // Let the existing tap-feedback transform settle before measuring.
  for (const button of await scope.getByRole('button').all()) {
    if (!(await button.isVisible())) continue;
    const rect = await button.boundingBox();
    if (rect) assert.ok(rect.height >= 43.9, `${label}: ${await button.innerText()} is ${rect.height}px`);
  }
}

try {
  for (const width of [390, 1280]) {
    const mobile = width < 500;
    const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, isMobile: mobile, hasTouch: true, locale: 'ja-JP', serviceWorkers: 'block' });
    const errors = [], steps = [];
    let page = await context.newPage(); page.setDefaultTimeout(20000); page.on('pageerror', error => errors.push(error.message));
    const cloud = await fixture(context);
    const step = name => { steps.push(name); console.log(`  ${width}px: ${name}`); };
    // 下へ送ったまま全体を撮ると、固定の見出しが写真の途中に描かれるので、上へ戻してから撮る。
    const shot = async (target, name) => { await target.evaluate(() => window.scrollTo(0, 0)); await target.screenshot({ path: `${output}/${name}-${width}.png`, fullPage: true }); };
    try {
      // 0. ふつうに開いて、接続済みのクラウドの画面を出す。
      await page.goto(`${base}/noah/discover/agent?id=${project}`, { waitUntil: 'domcontentloaded' });
      let panel = page.getByRole('region', { name: 'クラウドで使う' });
      await panel.getByText('接続済み', { exact: true }).waitFor();
      await shot(page, '1-online'); step('online panel');

      // 1. 機内モード: 点のトラが出る。読み込み済みの Noah に戻って書ける。
      await setOffline(context, cloud, true);
      const back = page.getByRole('button', { name: 'Noahの画面に戻る' });
      await back.waitFor();
      await page.getByText('Noah · オフラインです').waitFor();
      await shot(page, '2-tiger'); await layout(page, page.getByRole('main').filter({ has: back }), 'tiger'); step('airplane mode shows the tiger with a way back');
      await back.tap();
      await page.getByText('オフラインです。書いた依頼は送信待ちとして残り、つながったら送ります。').waitFor();

      // 2. 送る → 送信待ち（まだ端末の中）。何もサーバーへ行かない。
      const box = panel.locator('#cloud-prompt-memory');
      await box.tap(); await box.fill(first);
      assert.ok(await box.evaluate(element => parseFloat(getComputedStyle(element).fontSize) >= 16));
      await panel.getByRole('button', { name: '依頼する', exact: true }).tap();
      await panel.getByText('送信待ち', { exact: true }).waitFor();
      await panel.getByText('まだこの端末の中にあります。つながっている時にNoahを開くと、同じ依頼IDで送ります。同じ依頼が2回動くことはありません。').waitFor();
      assert.equal(cloud.starts.length, 0, 'nothing was sent while offline');
      const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), STORE);
      assert.equal(stored.queue.length, 1); assert.equal(stored.queue[0].prompt, first);
      const jobId = stored.queue[0].jobId;
      assert.equal(await panel.getByRole('button', { name: '依頼する', exact: true }).isDisabled(), true);
      await shot(page, '3-waiting'); await layout(page, panel, 'waiting'); step('request kept on the device as waiting to send');

      // 2b. トラの画面にも、送信待ちの数が出る。
      await page.getByRole('button', { name: 'トラで遊ぶ' }).tap();
      await page.getByText('送信待ちの依頼が1件あります。つながっている時にNoahを開くと、同じ依頼IDで送ります。').waitFor();
      await shot(page, '4-tiger-waiting'); step('tiger counts the waiting request');
      await page.getByRole('button', { name: 'Noahの画面に戻る' }).tap();

      // 3. 回線を戻す → 同じ依頼 ID で 1 回だけ送られ、クラウド受付済み。
      await setOffline(context, cloud, false);
      await panel.getByText('クラウド受付済み', { exact: true }).waitFor();
      await panel.getByText('全3段のうち1段目', { exact: true }).waitFor();
      await panel.getByText('端末がオフラインでも、画面を閉じても、クラウドで続きます。進み具合と成果は、つながっている時に見られます。').waitFor();
      assert.deepEqual(cloud.starts, [jobId], 'sent once with the same Job ID');
      assert.equal(await panel.getByText('送信待ち', { exact: true }).count(), 0);
      assert.equal((await page.evaluate(key => JSON.parse(localStorage.getItem(key)), STORE)).queue.length, 0);
      await shot(page, '5-accepted'); await layout(page, panel, 'accepted'); step('reconnected: accepted by the cloud with the same Job ID');

      // 4. 画面を閉じる → 模擬のクラウドだけで終わる。
      await page.close();
      Object.assign(cloud.jobs.find(job => job.id === jobId), { state: 'returned', revision: 3, calls: 2, result: { text: '田中さん: 会場の担当。森さん: 招待状の担当。' }, files: [{ name: 'memory.jsonl', base64: Buffer.from('{"type":"entity"}\n').toString('base64'), bytes: 18, sha256: 'fixture' }] });
      step('page closed; the mock cloud finished');

      // 5. 開き直す → 成果と、止まっていた間に進んだ段。
      page = await context.newPage(); page.setDefaultTimeout(20000); page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/noah/discover/agent?id=${project}`, { waitUntil: 'domcontentloaded' });
      panel = page.getByRole('region', { name: 'クラウドで使う' });
      await panel.getByText('結果を受け取りました', { exact: true }).waitFor();
      await panel.getByText('田中さん: 会場の担当。森さん: 招待状の担当。').waitFor();
      await panel.getByText('前に確かめた時から2段進みました（全3段のうち3段目まで）').waitFor();
      const download = page.waitForEvent('download');
      await panel.getByRole('button', { name: 'memory.jsonlを保存' }).tap();
      assert.equal((await download).suggestedFilename(), 'memory.jsonl');
      assert.deepEqual(cloud.starts, [jobId], 'reading the result never starts work');
      await shot(page, '6-reopened'); await layout(page, panel, 'reopened'); step('reopened: result and steps moved since last checked');

      // 6. 実行中にオフラインになる → 最後に確かめた状態が残る → クラウドが終わる → つながると、オフラインの間に進んだ段。
      await panel.locator('#cloud-prompt-memory').fill(second);
      await panel.getByRole('button', { name: '依頼する', exact: true }).tap();
      await panel.getByText('クラウド受付済み', { exact: true }).waitFor();
      const running = cloud.jobs.find(job => job.prompt === second);
      Object.assign(running, { state: 'running', revision: 2 });
      await panel.getByText('全3段のうち2段目', { exact: true }).waitFor();
      await setOffline(context, cloud, true);
      await page.getByText('クラウドが受け付けた依頼が1件あります。端末がオフラインでも、クラウドで続きます。進み具合と成果は、つながった後に見られます。').waitFor();
      await shot(page, '7-tiger-continuing');
      await page.getByRole('button', { name: 'Noahの画面に戻る' }).tap();
      await panel.getByText('オフラインです。最後に確かめた状態を出しています。つながると自動で確かめ直します。').waitFor();
      await panel.getByText('実行中', { exact: true }).waitFor();
      await shot(page, '8-offline-running'); await layout(page, panel, 'offline running'); step('offline while running: last confirmed state stays');
      Object.assign(running, { state: 'returned', revision: 3, calls: 2, result: { text: '佐藤さん: 資料。鈴木さん: 名札。' } });
      await setOffline(context, cloud, false);
      await panel.getByText('オフラインの間に1段進みました（全3段のうち3段目まで）').waitFor();
      await panel.getByText('佐藤さん: 資料。鈴木さん: 名札。').waitFor();
      assert.equal(await panel.getByText('最後に確かめた状態', { exact: false }).count(), 0);
      await shot(page, '9-offline-progress'); await layout(page, panel, 'offline progress'); step('reconnected: steps moved while offline');

      assert.equal(new Set(cloud.starts).size, cloud.starts.length, 'every start used a new request once');
      assert.equal(cloud.wrongOwner, 0);
      assert.deepEqual(errors, []);
      report.checks.push({ width, pass: true, steps, starts: cloud.starts.length });
      console.log(`PASS ${width}: airplane mode → waiting → reconnect → accepted → close → finished → reopen → result; offline progress`);
    } catch (error) {
      report.checks.push({ width, pass: false, steps, error: String(error), errors });
      console.error(`FAIL ${width}: ${String(error)}`);
      if (!page.isClosed()) await page.screenshot({ path: `${output}/failure-${width}.png`, fullPage: true }).catch(() => {});
    }
    await context.close();
  }

  // 2026-12-05: Eve で作った本人用の Agent の画面（main の #199・#200）でも、送信待ち → クラウド受付済み → 成果を開く → 別の仕事を頼む、が通る。
  for (const width of [390, 1280]) {
    const mobile = width < 500;
    const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, isMobile: mobile, hasTouch: true, locale: 'ja-JP', serviceWorkers: 'block' });
    const errors = [], steps = [];
    const page = await context.newPage(); page.setDefaultTimeout(20000); page.on('pageerror', error => errors.push(error.message));
    const cloud = await personalFixture(context);
    const step = name => { steps.push(name); console.log(`  ${width}px personal: ${name}`); };
    const shot = async name => { await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: `${output}/${name}-${width}.png`, fullPage: true }); };
    try {
      await page.goto(`${base}/noah/engineering?personal=${personalId}`, { waitUntil: 'domcontentloaded' });
      const panel = page.getByRole('region', { name: 'クラウドで使う' });
      await panel.getByRole('heading', { name: 'Noahで仕事を頼む' }).waitFor();
      await panel.getByText('接続済み', { exact: true }).waitFor();
      step('personal Agent panel');
      await setOffline(context, cloud, true);
      await page.getByRole('button', { name: 'Noahの画面に戻る' }).tap();
      const box = panel.locator('#cloud-prompt-hermes');
      await box.tap(); await box.fill('田中さん: 会場は金曜まで。森さん: 招待状は来週。');
      await panel.getByRole('button', { name: '依頼する', exact: true }).tap();
      await panel.getByText('送信待ち', { exact: true }).waitFor();
      assert.equal(cloud.starts.length, 0, 'nothing was sent while offline');
      const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), STORE);
      assert.equal(stored.queue.length, 1); assert.equal(stored.queue[0].personalAgentId, personalId);
      await shot('11-personal-waiting'); await layout(page, panel, 'personal waiting'); step('waiting on the device under the personal Agent');
      await setOffline(context, cloud, false);
      await panel.getByText('クラウド受付済み', { exact: true }).waitFor();
      assert.deepEqual(cloud.starts, [stored.queue[0].jobId], 'sent once with the same Job ID');
      assert.equal(cloud.bodies[0].personalAgentId, personalId);
      assert.ok(cloud.reads.length > 0 && cloud.reads.every(value => value === personalId), 'every read asks for that Agent history');
      await shot('12-personal-accepted'); await layout(page, panel, 'personal accepted'); step('reconnected: accepted with the personal Agent ID');
      Object.assign(cloud.jobs[0], { state: 'returned', revision: 3, calls: 1, result: { text: '田中さん: 会場（金曜まで）\n森さん: 招待状（来週）' } });
      await panel.getByText('結果を受け取りました', { exact: true }).waitFor();
      await panel.locator('summary', { hasText: '成果を開く' }).tap();
      await panel.getByText('森さん: 招待状（来週）', { exact: false }).waitFor();
      await panel.getByRole('button', { name: '同じAgentに別の仕事を頼む' }).tap();
      assert.ok(await box.evaluate(element => element === document.activeElement), 'the request input is focused for the next job');
      await shot('13-personal-result'); await layout(page, panel, 'personal result'); step("main's result and next-request flow still work");
      assert.equal(cloud.wrongOwner, 0);
      assert.deepEqual(errors, []);
      report.checks.push({ width, pass: true, personal: true, steps, starts: cloud.starts.length });
      console.log(`PASS ${width} personal: offline → waiting → reconnect → accepted (personalAgentId) → result → next request`);
    } catch (error) {
      report.checks.push({ width, pass: false, personal: true, steps, error: String(error), errors });
      console.error(`FAIL ${width} personal: ${String(error)}`);
      if (!page.isClosed()) await page.screenshot({ path: `${output}/failure-personal-${width}.png`, fullPage: true }).catch(() => {});
    }
    await context.close();
  }

  // 圏外で読み直した時: サービスワーカーが返すオフラインの頁（点のトラ）にも、この端末の送信待ちの数が出る。
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ja-JP' });
  const page = await context.newPage(); page.setDefaultTimeout(20000);
  try {
    await page.goto(`${base}/noah/discover/agent?id=${project}`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.evaluate(([key, scope, job, connection, target]) => localStorage.setItem(key, JSON.stringify({ scope, seen: [], queue: [{ jobId: job, ownerScope: scope, projectId: target, connectionId: connection, prompt: '圏外で書いた依頼', confirm: false, queuedAt: Date.now(), attempts: 0, nextAt: 0, state: 'waiting', uncertain: false }] })), [STORE, owner, 'ab333333-3333-4333-8333-333333333333', connectionId, project]);
    await context.setOffline(true);
    // Playwright の offline の真似は、Service Worker が自分で取りに行く通信に、まれに間に合わない（2026-12-05 の通しで 1 回、
    // サーバーに届いてふつうの頁が出た。同じ手順の 6 回の調べでは 0 回）。本物の圏外では Service Worker も通信できない。
    // だから、静的なオフラインの頁（#noah-offline。前の頁の中のトラとは別の物）が出るまで、3 回まで読み直して確かめる。
    let attempts = 0, staticPage = false;
    while (!staticPage && attempts < 3) {
      attempts++;
      await page.waitForTimeout(500);
      await page.reload({ waitUntil: 'domcontentloaded' });
      staticPage = await page.locator('#noah-offline').count() > 0;
    }
    assert.ok(staticPage, 'the service worker serves the static offline page');
    await page.getByText('送信待ちの依頼が1件あります。つながっている時にNoahを開くと、同じ依頼IDで送ります。').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Noahの画面に戻る' }).count(), 0, 'the static offline page has no loaded Noah to return to');
    await page.screenshot({ path: `${output}/10-offline-reload-390.png`, fullPage: true });
    report.checks.push({ width: 390, pass: true, steps: ['offline reload shows the waiting count on the service worker page'], offlineReloadAttempts: attempts });
    console.log(`PASS 390: offline reload shows the waiting request on the offline page (reloads: ${attempts})`);
  } catch (error) {
    report.checks.push({ width: 390, pass: false, steps: ['offline reload'], error: String(error) });
    console.error(`FAIL offline reload: ${String(error)}`);
    await page.screenshot({ path: `${output}/failure-offline-reload.png`, fullPage: true }).catch(() => {});
  }
  await context.close();
} finally { await browser.close(); await writeFile(`${output}/offline-browser-report.json`, JSON.stringify(report, null, 2) + '\n'); }
if (report.checks.some(check => !check.pass)) process.exitCode = 1;
