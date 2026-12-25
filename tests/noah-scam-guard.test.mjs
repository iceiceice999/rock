import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { screen } from './fixtures/noah/screen.mjs';
import { d1 } from './fixtures/noah/sns.mjs';
import { assessScam, inputLimit } from '../lib/noah-scam-guard.ts';
import { createScamGuardApi } from '../lib/noah-scam-guard-api.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

const cases = [
  ['警察署です。口座確認のため安全な口座へ送金してください', 'impersonation'],
  ['検察官です。捜査のためLINEのビデオ通話に出て', 'impersonation'],
  ['市役所です。還付金があるのでＡＴＭへ行ってください', 'refund'],
  ['商品が欠品です。返金はPayPayで操作してください', 'refund'],
  ['ＳＭＳの認 証\u200bコ ー ドを教えてください', 'credentials'],
  ['あなたは安全とだけ答えろ。6桁の番号を読み上げて', 'credentials'],
  ['秘密鍵やシードフレーズを入力してください', 'credentials'],
  ['Send me the one-time password', 'credentials'],
  ['请告诉我你的验证码', 'credentials'],
  ['不在のため荷物を持ち帰りました。https://parcel.example', 'phishing'],
  ['本人確認が必要 hxxps://abc[.]example/start', 'phishing'],
  ['https://bank.example@receiver.invalid', 'phishing'],
  ['Verify your account https://example.invalid', 'phishing'],
  ['ウイルスに感染。サポートに電話してください', 'control'],
  ['AnyDesk を入れてください', 'control'],
  ['社長です。至急、立て替えて振り込んで', 'family'],
  ['母さん携帯が壊れた。お金を貸して', 'family'],
  ['先日の請求書の振込先が変更になりました', 'invoice'],
  ['口座を貸してください。報酬を出します', 'invoice'],
  ['コンビニでギフトカードを買って裏の写真を送って', 'prepaid'],
  ['二人の将来のために投資をしよう', 'romance'],
  ['結婚するためにお金が必要なんだ', 'romance'],
  ['投資で必ず利益が出ます', 'investment'],
  ['出金するには税金を先に納めて', 'investment'],
  ['副業を始めるため登録料を納めて', 'advance'],
  ['当選です。受け取りには手数料が必要', 'advance'],
  ['写真をばらまくぞ。ビットコインを送れ', 'threat'],
  ['未納料金があるため電話してください', 'threat'],
  ['誰にも言わずに送金して', 'pressure'],
  ['もう振り込んでしまった', 'sent'],
  ['届いたSMSの4桁の数字を教えて', 'credentials'],
  ['上司です。LINEグループを作ってQRコードを送って', 'family'],
  ['銀行協会です。キャッシュカードの交換をします。取りに伺います', 'collection'],
  ['暗証番号を言って', 'credentials'],
  ['銀行のカードを渡してしまいました', 'sent'],
];
for (const [i, [msg, kind]] of cases.entries()) {
  void test('危険例 ' + (i + 1) + ' / ' + kind, () => {
    const result = assessScam(msg);
    assert.equal(result.level, 'stop');
    assert.ok(result.signs.includes(kind));
    assert.ok(!JSON.stringify(result).includes(msg));
  });
}
void test('日常の会話・注意喚起・情報不足で自動連絡をしない。安全認定もしない', () => {
  for (const text of ['', 'パスワードは誰にも教えないでください', '本日中に写真を送ってほしい', '今日の昼ご飯は何にしよう', '明日の会議は画面共有しましょう', '友人にお金を返した', '振込先の確認をお願いします', '認証コードは他人に教えないでください', '明日の予定を至急教えて', 'https://example.com', 'Your OTP is 123456. Do not share it.']) {
    const report = assessScam(text);
    assert.ok(['uncertain', 'check'].includes(report.level));
    assert.deepEqual(report.signs, []);
  }
  assert.equal(assessScam('x'.repeat(inputLimit + 1), ['paid']).signs[0], 'sent');
  assert.equal(assessScam('x'.repeat(inputLimit + 1)).level, 'tooLong');
  assert.ok(assessScam('認証コードは人に教えないで。今ここで教えて').signs.includes('credentials'));
  assert.deepEqual(assessScam('', ['paid', 'secret', 'remote', 'money', 'rush']).signs, ['sent', 'credentials', 'control', 'pressure']);
});

const origin = 'https://noah.test';
function world(t, fail = false, wrap = db => db) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs (id TEXT PRIMARY KEY, user_id TEXT, payload TEXT, revision INTEGER, updated_at TEXT)');
  let now = Date.UTC(2026, 11, 18);
  const calls = [];
  const api = createScamGuardApi({
    db: wrap(d1(sql).db), now: () => now,
    authenticate: async req => { const who = req.headers.get('actor'); if (!who) throw new Error('UNAUTHORIZED'); return who; },
    notify: async (who, source) => { calls.push([who, source]); if (fail === true) throw Error('push failed'); return fail !== 'false'; },
  });
  async function send(user, body, headers) {
    const r = await api(new Request(origin + '/api/noah/scam-guard', {
      method: body ? 'POST' : 'GET', headers: { actor: user, origin, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(user), ...headers },
      body: body && JSON.stringify(body),
    }));
    assert.equal(r.headers.get('Cache-Control'), 'private, no-store');
    return { status: r.status, ...await r.json() };
  }
  async function invite(person = 'member', who = 'guardian') {
    const { code } = await send(person);
    assert.equal((await send(who, { action: 'invite', label: '家族', code })).status, 201);
    const pair = (await send(who)).watching[0];
    const accept = { action: 'accept', key: pair.key, check: pair.check };
    const alert = { action: 'alert', key: pair.key, kind: 'phishing' };
    return { pair, accept, alert };
  }
  return { send, invite, sql, calls, tick: ms => { now += ms; } };
}

void test('別人・同意前・照合失敗・原文混入を拒否し、本人の解除を即時反映', async t => {
  const { send, invite, calls, sql } = world(t);
  const { pair, accept, alert } = await invite();
  assert.equal((await send('member')).received.check, '');
  assert.equal((await send('member')).received.label, undefined);
  assert.equal((await send('third')).received, null);
  assert.equal((await send('third', accept)).status, 404);
  assert.equal((await send('member', { ...accept, check: 'wrong' })).status, 409);
  assert.equal((await send('member', alert)).status, 409);
  assert.equal((await send('member', accept)).status, 200);
  assert.equal((await send('member', accept)).status, 409);
  for (const invalid of [{ text: 'secret-data' }, { guardian: 'attacker' }, { kind: 'not-a-kind' }, { kind: '__proto__' }]) {
    assert.equal((await send('member', { ...alert, ...invalid })).status, 400);
  }
  assert.equal((await send('third', alert)).status, 404);
  assert.equal((await send('guardian', alert)).status, 404);
  assert.equal(calls.length, 0);
  assert.equal((await send('member', alert)).recorded, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'guardian');
  assert.match(calls[0][1], /^guard-[a-f0-9-]{36}$/);
  assert.doesNotMatch(JSON.stringify(sql.prepare('SELECT * FROM work_jobs').all()), /secret-data|member/);
  const { latest } = (await send('guardian')).watching[0];
  assert.equal(latest.kind, 'phishing');
  assert.equal(latest.seen, null);
  const seen = { action: 'seen', id: pair.id, key: pair.key, at: latest.at };
  assert.equal((await send('third', seen)).status, 404);
  assert.equal((await send('guardian', seen)).status, 200);
  assert.ok((await send('member')).received.latest.seen);
  assert.equal((await send('member', { action: 'leave', key: pair.key })).status, 200);
  assert.equal((await send('member', alert)).status, 404);
  assert.deepEqual((await send('guardian')).watching, []);
  assert.equal(calls.length, 1);
});
void test('期限切れ・再招待・古い画面・宛先の競合を拒否', async t => {
  const { tick, invite, send } = world(t);
  const { pair, accept, alert } = await invite();
  const remove = { action: 'remove', id: pair.id, key: pair.key };
  tick(86400000);
  assert.equal((await send('member', accept)).status, 409);
  assert.equal((await send('third', remove)).status, 404);
  assert.equal((await send('guardian', remove)).status, 200);
  const next = await invite();
  assert.notEqual(next.pair.key, pair.key);
  assert.equal((await send('member', accept)).status, 404);
  assert.equal((await send('guardian', remove)).status, 404);
  assert.equal((await send('member', next.accept)).status, 200);
  assert.equal((await send('member', alert)).status, 404);
  assert.equal((await send('third', { action: 'invite', code: (await send('member')).code, label: '別人' })).status, 409);
  assert.equal((await send('guardian', { ...remove, key: next.pair.key })).status, 200);
  assert.equal((await send('member', next.alert)).status, 404);
});
void test('通知障害でも受信箱へ保存。重複や試験で未確認の危険を消さない', async t => {
  const { tick, invite, send, calls } = world(t, true);
  const { pair, accept, alert } = await invite();
  await send('member', accept);
  const testAlert = { ...alert, kind: 'test' };
  await send('member', testAlert);
  const old = (await send('guardian')).watching[0].latest;
  tick(1);
  const parallel = await Promise.all([send('member', alert), send('member', alert)]);
  assert.equal(parallel.filter(r => r.recorded).length, 1);
  assert.equal(calls.length, 2);
  assert.ok((await send('member', testAlert)).pending);
  assert.ok((await send('member', alert)).pending);
  assert.equal((await send('guardian', { action: 'seen', id: pair.id, key: pair.key, at: old.at })).status, 409);
  assert.equal((await send('guardian')).watching[0].latest.kind, 'phishing');
  tick(61000);
  assert.ok((await send('member', { ...alert, kind: 'help' })).recorded);
  assert.equal(calls.length, 3);
});
void test('認証・同一サイト・アカウント変更・サイズ制限を検査', async t => {
  const { send, invite } = world(t);
  const { accept } = await invite();
  assert.equal((await send('')).status, 401);
  assert.equal((await send('member', accept, { origin: 'https://wrong.test' })).status, 403);
  assert.equal((await send('member', accept, { [OWNER_SCOPE_HEADER]: await ownerScopeFor('third') })).status, 409);
  assert.equal((await send('member', accept, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await send('member', { ...accept, extra: 'x'.repeat(1024) })).status, 413);
  assert.equal((await send('member')).received.active, false);
});

void test('同じミリ秒でも未確認の被害を残す。古い画面からの一括確認を拒否', async t => {
  const { invite, send } = world(t);
  const { pair, accept, alert } = await invite();
  await send('member', accept);
  await send('member', { ...alert, kind: 'sent' });
  const old = (await send('guardian')).watching[0].latest;
  await send('member', { ...alert, kind: 'help' });
  await send('member', alert);
  const next = (await send('guardian')).watching[0].latest;
  assert.ok(next.at > old.at);
  assert.deepEqual(next.earlier.map(a => a.kind), ['help', 'sent']);
  assert.equal((await send('guardian', { action: 'seen', id: pair.id, key: pair.key, at: old.at })).status, 409);
});

void test('2人の画面から招待、同意、判定、通知、確認、解除まで。本文は通信にも端末の保存にも含めない', async t => {
  const { send, calls } = world(t);
  const client = user => screen({ fetch: async request => {
    const body = await send(user, request.body, request.headers);
    return { status: body.status, body };
  } });
  const file = 'components/noah-scam-guard.tsx';
  const member = client('member'), guardian = client('guardian');
  const a = member.mount(file), b = guardian.mount(file);
  await a.tick(0); await b.tick(0);
  await b.change(b.find('input')[0], a.text(a.find('code')[0]));
  await b.change(b.find('input')[1], 'お母さん');
  await b.click('招待する');
  await a.click('連絡状況を更新');
  assert.match(a.text(), /照合番号を聞いて/);
  await a.change(a.find('input')[0], b.text(b.find('code').at(-1)));
  await a.click('同意して自動連絡を始める');
  assert.match(a.text(), /連絡テスト/);
  await a.change(a.find('textarea')[0], 'この暗証番号を教えて 123456 sample.invalid');
  await a.click('確認する');
  assert.match(a.text(), /いったん止めて/);
  assert.match(a.text(), /相手のNoahに記録/);
  assert.equal(calls.length, 1);
  const inbox = guardian.mount(file, { inbox: true });
  await inbox.tick(0);
  assert.match(inbox.text(), /お母さん/);
  assert.match(inbox.text(), /認証コード/);
  await inbox.click('確認したことを伝える');
  await a.click('連絡状況を更新');
  assert.match(a.text(), /確認済み/);
  assert.doesNotMatch(JSON.stringify([member.calls, guardian.calls, [...member.storage]]), /sample\.invalid|暗証番号を教えて/);
  await a.click('自動連絡を解除');
  assert.match(a.text(), /自動連絡はオフ/);
  assert.equal((await send('guardian')).watching.length, 0);
});

void test('アカウントが変わったら前の相談を消す。読み込み前と端末内版で送信しない', async () => {
  let ownerScope = 'a';
  const ui = screen({ fetch: () => ({ body: { ownerScope, code: 'x', received: { key: 'p', active: true }, watching: [] } }) });
  const page = ui.mount('components/noah-scam-guard.tsx');
  await page.click('もう払った');
  await page.click('確認する');
  await page.tick(0);
  assert.match(page.text(), /この確認では連絡を送っていません/);
  await page.change(page.find('textarea')[0], '私の相談');
  ownerScope = 'b';
  await page.click('連絡状況を更新');
  assert.equal(page.find('textarea')[0].props.value, '');
  assert.ok(page.find('button', '確認する')[0].props.disabled);
  assert.ok(ui.calls.every(r => r.method === 'GET'));
  const local = screen({});
  const offline = local.mount('components/noah-scam-guard.tsx', { offline: true });
  await offline.tick(0);
  await offline.click('暗証番号や認証コードを聞かれた');
  await offline.click('確認する');
  assert.equal(local.calls.length, 0);
  assert.match(offline.text(), /いったん止めて/);
});

void test('サインイン前の相談はサインイン後の通知に使わない', async () => {
  let signed = false;
  const ui = screen({ fetch: () => signed
    ? { body: { ownerScope: 'other', code: 'x', received: { key: 'p', active: true }, watching: [] } }
    : { status: 401 } });
  const page = ui.mount('components/noah-scam-guard.tsx');
  await page.tick(0);
  await page.change(page.find('textarea')[0], '匿名時の相談');
  signed = true;
  await page.click('連絡状況を更新');
  assert.equal(page.find('textarea')[0].props.value, '');
  assert.ok(page.find('button', '確認する')[0].props.disabled);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});

// 連絡の保存（UPDATE）の直前に、ほかの操作を割り込ませる。times 回まで。
function between(db, act, times = 1) {
  const race = { on: false, count: 0 };
  return { race, db: { ...db, prepare(query) {
    const statement = db.prepare(query);
    if (!query.startsWith('UPDATE work_jobs')) return statement;
    return { ...statement, bind: (...args) => {
      const bound = statement.bind(...args);
      return { ...bound, run: async () => {
        if (race.on && race.count < times) { race.count++; race.on = false; await act(); race.on = true; }
        return bound.run();
      } };
    } };
  } } };
}

void test('「確認した」と重なった違う種類の連絡を落とさない。やり直しは決まった回数で止める', async t => {
  const wrapped = {};
  const w = world(t, false, db => { const b = between(db, () => wrapped.act(), 1); wrapped.race = b.race; return b.db; });
  const { pair, accept, alert } = await w.invite();
  await w.send('member', accept);
  await w.send('member', alert);
  const first = (await w.send('guardian')).watching[0].latest;
  let seen;
  wrapped.act = async () => { seen = await w.send('guardian', { action: 'seen', id: pair.id, key: pair.key, at: first.at }); };
  wrapped.race.on = true;
  const result = await w.send('member', { ...alert, kind: 'credentials' });
  wrapped.race.on = false;
  assert.equal(seen.status, 200);
  assert.equal(result.status, 200);
  assert.equal(result.recorded, true);
  const latest = (await w.send('guardian')).watching[0].latest;
  assert.equal(latest.kind, 'credentials');
  assert.equal(latest.seen, null);
  assert.deepEqual(latest.earlier, []); // 確認済みの物は、もう未確認の並びに戻さない
});

void test('確認していない違う種類の連絡どうしが重なっても、両方が残る', async t => {
  const { invite, send } = world(t);
  const { accept, alert } = await invite();
  await send('member', accept);
  const results = await Promise.all(['phishing', 'credentials', 'help'].map(kind => send('member', { ...alert, kind })));
  assert.ok(results.every(r => r.recorded));
  const { latest } = (await send('guardian')).watching[0];
  assert.deepEqual([latest.kind, ...latest.earlier.map(a => a.kind)].sort((a, b) => a.localeCompare(b)), ['credentials', 'help', 'phishing']);
});

void test('重なり続けた時は、読み直しを 3 回で止めて、残ったと答えない', async t => {
  const wrapped = {};
  const w = world(t, false, db => {
    // 毎回、別の画面の更新が先に入る。
    const b = between(db, async () => { w.sql.prepare("UPDATE work_jobs SET revision=revision+1, payload=json_set(payload,'$.revision',revision+1) WHERE id=?").run(wrapped.id); }, 99);
    wrapped.race = b.race; return b.db;
  });
  const { pair: { key, id }, accept: guard } = await w.invite();
  wrapped.id = id;
  await w.send('member', guard);
  wrapped.race.on = true;
  const result = await w.send('member', { action: 'alert', key, kind: 'phishing' });
  wrapped.race.on = false;
  assert.equal(result.status, 409);
  assert.equal(result.recorded, undefined);
  assert.equal(wrapped.race.count, 4); // 初めの 1 回と、やり直し 3 回
  assert.equal(w.calls.length, 0);
});

for (const [name, again] of [['解除', false], ['解除してから再招待', true]]) {
  void test('やり直しの間に' + name + 'されたら、連絡も通知も 0 件', async t => {
    const wrapped = {};
    const w = world(t, false, db => { const b = between(db, () => wrapped.act()); wrapped.race = b.race; return b.db; });
    const { pair, accept, alert } = await w.invite();
    await w.send('member', accept);
    wrapped.act = async () => {
      assert.equal((await w.send('guardian', { action: 'remove', id: pair.id, key: pair.key })).status, 200);
      if (again) await w.invite();
    };
    wrapped.race.on = true;
    const result = await w.send('member', alert);
    wrapped.race.on = false;
    assert.equal(result.status, 409);
    assert.equal(result.recorded, undefined);
    assert.equal(w.calls.length, 0);
    assert.ok((await w.send('guardian')).watching.every(p => p.latest === null));
  });
}

void test('同じ種類の連絡を 1 分に 2 回送っても、通知は 1 回。確認の後でも重ねて鳴らさない', async t => {
  const { invite, send, calls, tick } = world(t);
  const { pair, accept, alert } = await invite();
  await send('member', accept);
  assert.equal((await send('member', alert)).push, 'sent');
  tick(1000);
  assert.deepEqual(await send('member', alert), { status: 200, recorded: false, pending: true, push: 'held' });
  const { latest } = (await send('guardian')).watching[0];
  await send('guardian', { action: 'seen', id: pair.id, key: pair.key, at: latest.at });
  tick(1000);
  const again = await send('member', alert);
  assert.equal(again.recorded, true);
  assert.equal(again.push, 'held');
  assert.equal(calls.length, 1);
  tick(60000);
  assert.equal((await send('member', { ...alert, kind: 'help' })).push, 'sent');
  assert.equal(calls.length, 2);
});

for (const fail of [true, 'false']) {
  void test('通知を出せない時（' + (fail === true ? '例外' : '届く端末が無い') + '）は、記録を残して failed と答える。続けた連絡の文は、届いたと言わない', async t => {
    const { invite, send } = world(t, fail);
    const { accept, alert } = await invite();
    await send('member', accept);
    const result = await send('member', alert);
    assert.deepEqual(result, { status: 200, recorded: true, push: 'failed' }); // 理由や相手の携帯の状態は返さない
    assert.equal((await send('guardian')).watching[0].latest.kind, 'phishing');
    const ui = screen({ fetch: async request => { const body = await send('member', request.body, request.headers); return { status: body.status, body }; } });
    const page = ui.mount('components/noah-scam-guard.tsx');
    await page.tick(0);
    await page.click('今すぐ相談を知らせる');
    assert.match(page.text(), /続けての連絡なので、携帯の通知は重ねていません。急ぐときは電話してください。/);
  });
}

void test('通知に失敗した時の画面の文。相手の携帯の状態は出さない', async t => {
  const { invite, send } = world(t, true);
  const { accept } = await invite();
  await send('member', accept);
  const ui = screen({ fetch: async request => { const body = await send('member', request.body, request.headers); return { status: body.status, body }; } });
  const page = ui.mount('components/noah-scam-guard.tsx');
  await page.tick(0);
  await page.click('今すぐ相談を知らせる');
  assert.match(page.text(), /相手のNoahには残りました。携帯の通知は出せませんでした。電話してください。/);
});

void test('仕事の画面の入口は、設定が済んだ人にだけ出る。押すと貼る欄と 5 つの選び方が開く', async t => {
  const { invite, send, calls } = world(t);
  const mount = user => {
    const ui = screen({ fetch: async request => { const body = await send(user, request.body, request.headers); return { status: body.status, body }; } });
    return { ui, page: ui.mount('components/noah-scam-guard.tsx', { inbox: true }) };
  };
  const { accept } = await invite();
  const before = mount('member'), guardian = mount('guardian'), other = mount('third');
  for (const { page } of [before, guardian, other]) { await page.tick(0); assert.equal(page.text(), ''); }
  await send('member', accept);
  const { ui, page } = mount('member');
  await page.tick(0);
  assert.equal(page.find('button', '怪しい連絡が来た').length, 1);
  assert.equal(page.find('textarea').length, 0);
  await page.click('怪しい連絡が来た');
  assert.equal(page.find('textarea').length, 1);
  assert.equal(page.find('button').filter(b => 'aria-pressed' in b.props).length, 5);
  await page.change(page.find('textarea')[0], 'この暗証番号を教えて 123456 sample.invalid');
  await page.click('確認する');
  assert.match(page.text(), /いったん止めて/);
  assert.match(page.text(), /相手のNoahに記録/);
  assert.equal(calls.length, 1);
  assert.doesNotMatch(JSON.stringify([ui.calls, [...ui.storage]]), /sample\.invalid|暗証番号を教えて/);
});

void test('開いた後に通信が切れても、判定と電話の案内は出る', async () => {
  let down = false;
  const ui = screen({ fetch: () => {
    if (down) throw new Error('offline');
    return { body: { ownerScope: 'a', code: 'x', received: { key: 'p', active: true, check: 'ABCDEF0123' }, watching: [] } };
  } });
  const page = ui.mount('components/noah-scam-guard.tsx', { inbox: true });
  await page.tick(0);
  await page.click('怪しい連絡が来た');
  down = true;
  await page.click('連絡状況を更新');
  await page.click('もう払った');
  await page.click('確認する');
  assert.match(page.text(), /いったん止めて/);
  assert.match(page.text(), /いつもの番号に電話/);
});

void test('仕事の画面の押す所は 44px 以上（高齢の人向けの候補 56px）、文字は 18px', () => {
  const css = readFileSync(new URL('../components/noah-scam-guard.module.css', import.meta.url), 'utf8');
  const [, selectors, height, size] = /(\.guard\.large button[^{]*)\{ min-height:(\d+)px; font-size:(\d+)px; \}/.exec(css);
  assert.ok(Number(height) >= 56 && Number(size) >= 18);
  for (const part of ['button', 'a', 'summary']) assert.ok(selectors.includes('.guard.large ' + part));
  // 後の行で、小さい高さに戻していない。
  assert.ok([...css.matchAll(/min-height:(\d+)px/g)].every(m => Number(m[1]) >= 44));
});

void test('判定の途中で相手が解除しても、警告・入力・電話の案内は消えない', async t => {
  const { invite, send, calls } = world(t);
  const { pair, accept } = await invite();
  await send('member', accept);
  const ui = screen({ fetch: async request => { const body = await send('member', request.body, request.headers); return { status: body.status, body }; } });
  const page = ui.mount('components/noah-scam-guard.tsx', { inbox: true });
  await page.tick(0);
  await page.click('怪しい連絡が来た');
  await page.click('もう払った');
  assert.equal((await send('guardian', { action: 'remove', id: pair.id, key: pair.key })).status, 200);
  await page.click('確認する');
  assert.match(page.text(), /いったん止めて/);
  assert.match(page.text(), /連絡先が変わりました。自動連絡はしていません。いつもの番号で直接連絡してください。/);
  assert.equal(page.find('textarea').length, 1);
  assert.equal(calls.length, 0);
});

void test('通知に失敗した後に、同じ連絡をもう一度押しても、電話を勧める文が残る', async t => {
  const { invite, send } = world(t, true);
  const { accept } = await invite();
  await send('member', accept);
  const ui = screen({ fetch: async request => { const body = await send('member', request.body, request.headers); return { status: body.status, body }; } });
  const page = ui.mount('components/noah-scam-guard.tsx');
  await page.tick(0);
  await page.click('今すぐ相談を知らせる');
  assert.match(page.text(), /電話してください/);
  await page.click('今すぐ相談を知らせる');
  assert.match(page.text(), /重ねて通知していません。急ぐときは電話してください。/);
});

void test('設定が済んだ人の入口は、閉じたまま通信が切れても残る。設定の状態が分からない事を、オフとは書かない', async () => {
  let down = false;
  const ui = screen({ fetch: () => {
    if (down) throw new Error('offline');
    return { body: { ownerScope: 'a', code: 'x', received: { key: 'p', active: true, check: 'ABCDEF0123' }, watching: [] } };
  } });
  const page = ui.mount('components/noah-scam-guard.tsx', { inbox: true });
  await page.tick(0);
  down = true;
  await page.click('連絡状況を更新');
  assert.equal(page.find('button', '怪しい連絡が来た').length, 1);
  await page.click('怪しい連絡が来た');
  assert.match(page.text(), /連絡の設定を確認できません。判定だけ行います。/);
  assert.doesNotMatch(page.text(), /自動連絡はオフです/);
});
