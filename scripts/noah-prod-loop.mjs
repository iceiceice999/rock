// スマホ幅でホームと、未登録のブラウザの「接続 → 道具の表示 → 切る」を実際に操作する。
// 詳細の接続は 2026-12-04 の決定に従う。無料・追加の入力不要の接続だけを選ぶ。道具の実行は accept で確かめる。
import assert from 'node:assert/strict';

export async function noahProdLoop({ origin, outDir, playwright, measure }) {
  const { chromium, devices } = playwright;
  const rows = {};
  const notes = [];
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices['iPhone 13'], locale: 'ja-JP' });
  const page = await context.newPage();
  const shot = async (name) => { if (outDir) await page.screenshot({ path: `${outDir}/loop-${name}.png` }).catch(() => undefined); };
  const settle = async () => { await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined); };
  const get = async (path) => {
    const response = await context.request.get(origin + path, { headers: { Accept: 'application/json' } });
    assert.equal(response.status(), 200, `GET ${path}`);
    return response.json();
  };
  let agentId, ownerScope, connectionId, cleaned = false;
  // 応答が失われても、この試験が作った ID だけを片付けられるよう、送信時に控える。
  page.on('request', (request) => {
    if (request.method() !== 'POST' || request.url() !== origin + '/api/noah/connect') return;
    const body = request.postDataJSON();
    if (body?.agentId === agentId && typeof body.id === 'string') connectionId = body.id;
  });
  try {
    await page.goto(origin + '/noah', { waitUntil: 'domcontentloaded' });
    await settle();
    const first = await page.evaluate(measure);
    rows[1] = { overflow: first.overflow, small: first.small, ok: first.overflow === 0 && first.small.length === 0 };
    await shot('r1');

    const listed = await get('/api/noah/discover?source=noah&firstJobs=1');
    const id = listed.items?.find((item) => item.oneTap && !item.external)?.id;
    assert.ok(id, '押すだけで試せる Agent が一覧にある');
    agentId = id;
    const query = encodeURIComponent(id);
    const detail = origin + '/noah/ready/agent?id=' + query;
    await page.goto(detail, { waitUntil: 'domcontentloaded' });
    const connect = page.getByRole('button', { name: '接続', exact: true }).first();
    await connect.waitFor();
    const initial = await get('/api/noah/intake?id=' + query);
    assert.equal(initial.id, id);
    assert.equal(initial.accountSignedIn, false, '未登録のブラウザ');
    assert.ok(initial.ownerScope && !initial.connection, '新しいブラウザで、既存の接続がない');
    ownerScope = initial.ownerScope;
    const plan = await get('/api/noah/connect-plan?agent=' + query);
    assert.ok(plan.agentId === id && plan.price?.model === 'free' && plan.cost?.taps === 0 && plan.cost?.typed === 0, '入力・支払不要の接続');

    const needsConfirmation = await connect.getAttribute('aria-expanded') === 'false';
    await connect.click();
    if (needsConfirmation) {
      await page.locator('[data-noah-connect-confirmation]').getByRole('button', { name: '接続', exact: true }).click();
    }
    const tools = page.locator('#noah-agent-request [data-tool-name], #noah-agent-request form button[type=submit]');
    await tools.first().waitFor({ timeout: 60_000 });
    assert.equal(page.url(), detail, '登録へ移動せず、選んだ Agent の詳細にいる');
    const cut = page.getByRole('region', { name: 'この接続' }).getByRole('button', { name: '切る' });
    await cut.waitFor();
    const active = (await get('/api/noah/intake?id=' + query)).connection;
    assert.ok(connectionId && active?.state === 'connected' && active.id === connectionId, '押した接続 ID が保存済み');
    await settle();
    const connected = await page.evaluate(measure);
    rows[8] = { agent: id, page: new URL(page.url()).pathname, accountSignedIn: false, connectionId, state: active.state,
      toolsShown: await tools.count(), overflow: connected.overflow, small: connected.small,
      ok: connected.overflow === 0 && connected.small.length === 0 };
    await shot('r8');

    await cut.click();
    await connect.waitFor();
    const saved = await get('/api/noah/connect/' + encodeURIComponent(connectionId));
    assert.equal(saved.id, connectionId);
    assert.equal(saved.state, 'disconnected', '同じ接続が解除されている');
    cleaned = true;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await connect.waitFor();
    assert.equal(await page.locator('#noah-agent-request').count(), 0, '再読込後は道具を使えない');
    assert.equal((await get('/api/noah/intake?id=' + query)).connection, null, '詳細に有効な接続がない');
    rows[10] = { connectionId, state: saved.state, canConnectAfterReload: true, ok: true };
    await shot('r10');
  } catch (error) {
    notes.push(`error: ${String(error?.message ?? error).slice(0, 300)}`);
    await shot('error');
  } finally {
    if (connectionId && !cleaned) {
      try {
        const path = '/api/noah/connect/' + encodeURIComponent(connectionId);
        const current = await get(path);
        if (current.state !== 'disconnected') {
          const reply = await context.request.post(origin + path, {
            headers: { Origin: origin, 'X-Rock-Owner-Scope': ownerScope }, data: { action: 'disconnect', revision: current.revision },
          });
          assert.equal(reply.status(), 200);
          assert.equal((await reply.json()).state, 'disconnected');
        }
      } catch (error) { notes.push(`cleanup: ${String(error?.message ?? error).slice(0, 180)}`); }
    }
    await browser.close();
  }
  return {
    ok: !!rows[1]?.ok && !!rows[8]?.ok && !!rows[10]?.ok && notes.length === 0, rows, notes,
    notRun: {
      '2〜7': '依頼と成果は accept で別途確認。画面での入力・確認・閉じた後の挙動は未測定',
      '10 の成果保持': 'この一周は道具を実行しないため未測定',
      9: '審査者', 11: '3 種の Agent（本人の端末）', 12: '実機', 13: '開けた直後の別のスマホ',
    },
  };
}
