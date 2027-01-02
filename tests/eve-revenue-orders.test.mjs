import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { chmodSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { report as reinvestment } from '../scripts/eve-reinvestment.mjs';
import {
  advance,
  digest,
  journal,
  offerFor,
  trustFor,
} from '../scripts/eve-revenue-orders.mjs';
import { progressText } from '../scripts/eve-revenue-unattended.mjs';
import { cycle } from '../scripts/eve-revenue-run.mjs';

const now = Date.parse('2026-12-18T11:30:00+09:00');
const page = {
  requestId: '123',
  url: 'https://coconala.com/requests/123',
  title: '新商品の商品説明文とネーミング',
  category: '商品説明',
  open: true,
  orderRate: 50,
  applicants: 4,
  budgetText: '1万 円 〜 3万 円',
  closesText: '2026年12月24日',
  deliveryText: '',
  remarks: [],
  brief: 'ターゲットを考えてください。生成AI使用可。',
};
const today = '2026-12-18';
const offer = offerFor(page, today);
const grant = {
  ownerApproved: true,
  allowed: true,
  platformPermitted: true,
  expires: now + 60000,
};
const order = {
  status: 'funded',
  gross: offer.price,
  room: '800',
  scopeAccepted: true,
  aiAllowed: true,
  redacted: true,
  material: '架空の文具。電車内で片手で開ける青いノート。主題語「ノート」。',
};
const review = { pass: true, humanReviewed: true };
const payment = {
  status: 'bank_posted',
  currency: 'JPY',
  deposit: 'bank-entry-01',
  gross: offer.price,
  fee: 1760,
  bank: offer.price - 1760,
  costFinal: true,
  direct: 350,
  postedAt: now,
};
const sample = [
  '商品名案A　片手ノート',
  '商品名案B　朝の青',
  'キャッチコピー　片手でひらく朝のノート。',
  '選定理由　通勤中の書きやすさを押し出すならA。色と場面を印象に残すならB。',
  '確認事項　表紙の色と発売時期を確認する。',
].join('\n');
const infer = async (_, messages) =>
  messages[1].content.includes('タイマー')
    ? sample.replaceAll('ノート', 'タイマー')
    : sample;

function setup(t, plan = offer) {
  const root = mkdtempSync(join(tmpdir(), 'avokado-orders-'));
  const pairs = {},
    config = { seller: '992', route: 'own' },
    sent = [];
  for (const name of ['broker', 'market', 'jev', 'wallet']) {
    pairs[name] = generateKeyPairSync('ed25519');
    config[name] = pairs[name].publicKey.export({
      type: 'spki',
      format: 'pem',
    });
  }
  const trust = trustFor(config);
  const options = {
    root,
    trust,
    ledger: journal(root),
    clock: () => now,
    infer,
    signal: new AbortController().signal,
    refresh: async () => offer,
    connector: {
      async send(key, action, file, seller, validate) {
        validate();
        sent.push({ key, action, file, seller });
        return { state: 'completed' };
      },
    },
  };
  t.after(() => {
    options.ledger.close();
    rmSync(root, { recursive: true, force: true });
  });
  const row = () => options.ledger.rows().at(-1);
  const run = (override) => advance(row(), { ...options, ...override });
  const path = (name) => join(root, row().id, name);
  function proof(
    step,
    fields,
    role = {
      apply: 'broker',
      order: 'market',
      review: 'jev',
      deliver: 'broker',
      accepted: 'market',
      paid: 'wallet',
    }[step],
  ) {
    const request = JSON.parse(
      readFileSync(path(step + '.request.json'), 'utf8'),
    );
    const body = { request: digest(request), ...fields };
    const signature = sign(
      null,
      Buffer.from(JSON.stringify(body)),
      pairs[role].privateKey,
    ).toString('base64');
    writeFileSync(
      path(step + '.proof.json'),
      JSON.stringify({ body, signature }),
      { mode: 0o600 },
    );
  }
  async function next(step, fields) {
    proof(step, fields);
    await run();
  }
  options.ledger.add(plan);
  return { options, sent, config, row, run, proof, next, path };
}

await test('採算は1件分。応募過多・AI禁止・低予算は送信候補にしない', () => {
  assert.ok(offer.projected > 0 && offer.price < 10000);
  assert.equal(offer.jobsForTarget, Math.ceil(700000 / offer.projected));
  assert.match(offer.message, /生成AI/);
  assert.ok(offerFor({ ...page, applicants: 127 }, today).skip);
  assert.ok(offerFor({ ...page, budgetText: '5000円未満' }, today).skip);
  assert.equal(offerFor({ ...page, brief: 'AIの使用禁止' }, today), null);
});

await test('信頼先の分離。公開募集だけでは何も送信しない。台帳再開で端末と応募が重複しない', async (t) => {
  const { run, row, options, config, sent } = setup(t);
  assert.throws(() => trustFor({ ...config, jev: config.broker }));
  await run({ trust: null, connector: undefined });
  const first = row();
  assert.equal(first.state, 'proposal');
  options.ledger.close();
  options.ledger = journal(options.root);
  assert.equal(options.ledger.add(offer), false);
  assert.equal(first.device, options.ledger.report(now).device);
  await run();
  assert.equal(sent.length, 0);
  assert.throws(() =>
    options.ledger.bind(trustFor({ ...config, seller: '334' })),
  );
});

await test('応募・仮払い・制作・独立検収・納品・購入者検収・着金を分け、銀行の差引額を日本時間で一度だけ計上', async (t) => {
  const { run, row, next, sent, options, proof, config } = setup(t);
  await run();
  await next('apply', grant);
  assert.equal(row().state, 'applied');
  assert.equal(sent[0].action.target, '123');
  assert.equal(sent[0].seller, '992');
  proof('order', { ...order, status: 'pending' });
  await assert.rejects(run(), /仮払い/);
  proof('order', { ...order, aiAllowed: false });
  await assert.rejects(run(), /仮払い/);
  await next('order', order);
  assert.equal(row().state, 'draft');
  proof('review', review, 'broker');
  await assert.rejects(run(), /署名/);
  await next('review', review);
  assert.equal(sent.length, 1);
  await next('deliver', grant);
  assert.equal(sent[1].action.target, '800');
  assert.equal(sent[1].action.sha256, row().artifact);
  assert.equal(row().state, 'delivered');
  proof('accepted', { status: 'accepted', acceptedAt: now - 1 });
  await assert.rejects(run(), /取引先/);
  await next('accepted', { status: 'accepted', acceptedAt: now });
  assert.equal(options.ledger.report(now).confirmed, 0);
  for (const bad of [
    { status: 'requested' },
    { bank: 1 },
    { direct: -1 },
    { costFinal: false },
    { postedAt: now + 1 },
    { postedAt: now - 1 },
  ]) {
    proof('paid', { ...payment, ...bad });
    await assert.rejects(run(), /着金/);
  }
  await next('paid', payment);
  await run();
  assert.equal(sent.length, 2);
  const total = options.ledger.report(now);
  assert.equal(total.confirmed, 1);
  assert.equal(total.net, payment.bank - payment.direct);
  const base = mkdtempSync(join(tmpdir(), 'order-handoff-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const copy = join(base, 'avokado-orders');
  cpSync(options.root, copy, { recursive: true });
  // cpSync は SQLite と台帳ディレクトリの mode を 0644/0755 にするため、
  // 本番と同じ readJournal の所有者限定チェックを満たす mode に戻す。
  chmodSync(copy, 0o700);
  chmodSync(join(copy, 'orders.sqlite'), 0o600);
  writeFileSync(join(copy, 'keys.json'), JSON.stringify(config), {
    mode: 0o600,
  });
  const pending = reinvestment(base, now);
  assert.equal(pending.accounts.own.status, 'owner');
  writeFileSync(
    join(copy, 'reinvestment-owner.json'),
    JSON.stringify({ owner: 'own', scope: pending.awaitingOwner[0].scope }),
    { mode: 0o600 },
  );
  const report = reinvestment(base, now);
  assert.equal(report.accounts.own.netYen, total.net);
  assert.equal(report.accounts.own.status, 'conditions');
  assert.equal(report.accounts.company.netYen, null);
  assert.equal(total.gap, 700000 - total.net);
  assert.equal(
    options.ledger.report(Date.parse('2026-12-31T15:00:00Z')).net,
    0,
  );
  const other = offerFor(
    { ...page, requestId: '124', url: 'https://coconala.com/requests/124' },
    today,
  );
  options.ledger.add(other);
  assert.throws(
    () => options.ledger.update(row(), 'paid', { deposit: payment.deposit }),
    /UNIQUE/,
  );
});

await test('許可が別の案件、期限切れ、条件変更、送信結果不明の場合は一度も再送しない', async (t) => {
  const { run, proof, row, sent } = setup(t);
  await run();
  proof('apply', { ...grant, request: 'wrong' });
  await assert.rejects(run(), /署名/);
  proof('apply', { ...grant, expires: now });
  await assert.rejects(run(), /有効期限/);
  proof('apply', grant);
  await assert.rejects(
    run({ refresh: async () => ({ ...offer, terms: 'changed' }) }),
    /募集条件/,
  );
  let calls = 0;
  await run({
    connector: {
      send: async () => {
        calls++;
        return { state: 'unknown' };
      },
    },
  });
  await run();
  assert.equal(calls, 1);
  assert.equal(row().state, 'apply_check');
  assert.equal(sent.length, 0);
});

await test('納品ファイルの変更は送信前に停止。募集サイトの障害でも既存案件の照合を継続', async (t) => {
  const { run, next, options, path, sent } = setup(t);
  await run();
  await next('apply', grant);
  await next('order', order);
  writeFileSync(path('avokado-123.txt'), 'tampered');
  const summary = await cycle({
    ...options,
    read: async () => {
      throw Error('offline');
    },
  });
  assert.ok(summary.discovery.error);
  assert.deepEqual(summary.held, [{ id: '123', state: 'draft' }]);
  assert.equal(sent.length, 1);
});
await test('送信直前で権限の撤回、注文取消、検収の変更を検出する', async (t) => {
  for (const step of ['apply', 'order', 'review', 'deliver']) {
    const { run, next, proof, sent } = setup(t);
    await run();
    if (step !== 'apply') {
      await next('apply', grant);
      await next('order', order);
      await next('review', review);
    }
    proof(step === 'apply' ? 'apply' : 'deliver', grant);
    const connector = {
      async send(_key, _action, _file, _seller, validate) {
        proof(step, { status: 'revoked' });
        validate();
        assert.fail('撤回済みの操作');
      },
    };
    await assert.rejects(run({ connector }), /撤回|変更/);
    assert.equal(sent.length, step === 'apply' ? 0 : 1);
  }
});

await test('送信の直後に中断すると再起動時は送信結果だけを照合する', async (t) => {
  const { run, row, proof, sent } = setup(t);
  await run();
  proof('apply', grant);
  await assert.rejects(
    run({
      connector: {
        send: async () => {
          throw Error('interrupted');
        },
      },
    }),
  );
  assert.equal(row().state, 'applying');
  const key = row().apply;
  await run({
    connector: {
      status: (id) => {
        assert.equal(id, key);
        return { state: 'completed' };
      },
    },
  });
  assert.equal(row().state, 'applied');
  assert.equal(sent.length, 0);
});

await test('商品数が明示された一括提案だけを積算し、素材数不足・原稿の重複を止める', async (t) => {
  const many = (n) =>
    offerFor(
      {
        ...page,
        brief: '商品' + n + '点のコピーをお願いします。生成AI使用可。',
        budgetText: '5万 円 〜 10万 円',
      },
      today,
    );
  const eight = many(8);
  assert.equal(eight.quantity, 8);
  assert.equal(eight.price, 8 * offer.price);
  assert.equal(eight.jobsForTarget, 23);
  assert.equal(eight.applicationsForTarget, 230);
  assert.ok(many(11).skip);
  const two = many(2);
  const { run, next, proof, options, row, path } = setup(t, two);
  options.refresh = async () => two;
  await run();
  await next('apply', grant);
  proof('order', { ...order, gross: two.price });
  await assert.rejects(run(), /素材/);
  proof('order', {
    ...order,
    gross: two.price,
    material: [order.material, '主題語「タイマー」。'],
  });
  await assert.rejects(
    run({
      infer: async () =>
        sample.replace('朝のノート。', '朝のノートとタイマー。'),
    }),
    /同じ原稿/,
  );
  await run();
  assert.equal(row().state, 'draft');
  assert.match(
    readFileSync(path('avokado-123.txt'), 'utf8'),
    /【商品2】\n商品名案A　片手タイマー/,
  );
});

await test('生成文の「主題語＋できる」は納品候補にせず修正を要求する', async (t) => {
  const { run, next, row, proof } = setup(t);
  await run();
  await next('apply', grant);
  proof('order', order);
  await assert.rejects(
    run({
      infer: async () => sample.replace('朝のノート。', '朝のノートできる。'),
    }),
    /主題語の直後/,
  );
  assert.equal(row().state, 'ordered');
});

await test('会社受注・外部分配の根拠を確認できない間は、事業者本人の経路に切り替えない', async (t) => {
  const { options, config, sent, run, proof } = setup(t);
  options.trust = trustFor({ ...config, route: 'company' });
  await run();
  proof('apply', grant);
  await assert.rejects(run(), /利用条件/);
  assert.equal(sent.length, 0);
});

await test('3回の連続失敗後には別の募集でも送信を停止し、再起動しても解除しない', async (t) => {
  const { options, row, run, proof, sent } = setup(t);
  const desk = options.ledger;
  for (let i = 0; i < 3; i++) {
    desk.update(row(), 'apply_check', { appliedAt: now - i, applied: today });
    const id = String(901 + i);
    desk.add(
      offerFor(
        { ...page, requestId: id, url: 'https://coconala.com/requests/' + id },
        today,
      ),
    );
  }
  desk.close();
  options.ledger = journal(options.root);
  assert.equal(options.ledger.report(now).outboundPaused, true);
  await run();
  proof('apply', grant);
  await assert.rejects(run(), /連続失敗/);
  assert.equal(sent.length, 0);
});

await test('定期検索と手動実行が重なっても同じ起動先では同時に応募せず、終了後に再開できる', async (t) => {
  const { options } = setup(t);
  const waiting = Promise.withResolvers();
  const first = cycle({ ...options, read: async () => waiting.promise });
  try {
    assert.deepEqual(await cycle({ ...options, scan: false }), { busy: true });
  } finally {
    waiting.resolve('');
    await first;
  }
  assert.equal((await cycle({ ...options, scan: false })).jobs.length, 1);
});
void test('送信開始前の添付準備の失敗からは再開し、受付不明では同じ納品を再送しない', async (t) => {
  const { run, next, row, proof } = setup(t);
  await run();
  await next('apply', grant);
  await next('order', order);
  await next('review', review);
  proof('deliver', grant);
  const broken = {
    transact: async () => {
      throw Error('stage failed');
    },
  };
  await assert.rejects(run({ connector: broken }), /stage failed/);
  assert.equal(row().state, 'draft');
  let n = 0;
  const started = {
    transact: async (_id, _action, _file, _seller, begin) => {
      n++;
      begin();
      return { state: 'unknown' };
    },
  };
  await run({ connector: started });
  assert.equal(row().state, 'deliver_check');
  await run({ connector: started });
  assert.equal(n, 1);
});

void test('署名の撤回で送信前に止まった応募は新しい許可と照合してから一度だけ進む', async (t) => {
  const { run, row, proof } = setup(t);
  await run();
  proof('apply', grant);
  let n = 0;
  const connector = {
    transact: async (_id, _a, _p, _s, begin) => {
      n++;
      if (n === 1) return { state: 'blocked' };
      begin();
      return { state: 'completed' };
    },
  };
  await run({ connector });
  assert.equal(row().state, 'proposal');
  assert.equal(row().appliedAt, undefined);
  await run({ connector });
  assert.equal(n, 1);
  proof('apply', { ...grant, expires: grant.expires + 10 });
  await run({ connector });
  assert.equal(row().state, 'applied');
  assert.equal(n, 2);
});

void test('Noahの定期運転は接続未確認の間は送信手段を開かず、照合後に準備済みの提案を引き継ぐ', async (t) => {
  const { options, config, run, row, path } = setup(t);
  await run({ trust: null, connector: undefined });
  const id = row().apply;
  const { ledger, root, signal, clock } = options;
  const common = {
    root,
    ledger,
    signal,
    clock,
    mode: 'scheduled',
    scan: false,
  };
  let opens = 0,
    closes = 0;
  const open = async () => {
    opens++;
    return {
      close: () => {
        closes++;
      },
    };
  };
  const before = await cycle({
    ...common,
    open,
    inspect: async () => ({ session: 'login_required' }),
  });
  assert.equal(before.connection, 'keys_missing');
  writeFileSync(
    join(root, 'keys.json'),
    JSON.stringify({ ...config, scheduled: true }),
    { mode: 0o600 },
  );
  await cycle({
    ...common,
    open,
    inspect: async () => ({ session: 'different_account' }),
  });
  assert.equal(opens, 0);
  ledger.bind(options.trust);
  const after = await cycle({
    ...common,
    open,
    inspect: async () => ({
      session: 'matched',
      revenue: 'reachable',
      identity: 'approved_displayed',
      bank: 'registered_displayed',
    }),
  });
  assert.equal(after.connection, 'awaiting_signed_actions');
  assert.equal(opens, 1);
  assert.equal(closes, 1);
  const req = JSON.parse(readFileSync(path('apply.request.json'), 'utf8'));
  assert.equal(req.seller, config.seller);
  assert.equal(req.requestId, id);
  assert.equal(row().state, 'proposal');
});

// Run the actual state machine with four independent test signers. No HTTP,
// personal data, real credentials, money or application submission.
function learningDesk(t) {
  const ctx = setup(t);
  const { options, row, next, run, config } = ctx;
  const keys = join(options.root, 'keys.json');
  writeFileSync(keys, JSON.stringify(config), { mode: 0o600 });
  const feedback = () => options.ledger.feedback(options.clock());
  let seq = 123;
  function add() {
    const id = String(++seq);
    const plan = offerFor({ ...page, requestId: id, url: 'https://coconala.com/requests/' + id }, today);
    assert.equal(options.ledger.add(plan), true);
    options.refresh = async () => plan;
  }
  async function finish(net) {
    if (row().state !== 'trial') add();
    const id = row().id;
    await run();
    const method = row().decision.method;
    await next('apply', grant);
    if (net === null) await next('order', { status: 'declined' });
    else {
      await next('order', { ...order, room: id });
      await next('review', review);
      await next('deliver', grant);
      await next('accepted', { status: 'accepted', acceptedAt: now });
      await next('paid', { ...payment, direct: payment.bank - net, deposit: 'bank-' + id });
    }
    assert.equal(row().state, net === null ? 'declined' : 'paid');
    assert.equal(feedback().report.state, 'ready');
    return method;
  }
  return { ...ctx, keys, feedback, add, finish };
}

await test('着金3件から新版を1件比較。失注は分母、未決着と試算は利益に含めない', async t => {
  const { finish, feedback, add, run, row, options, sent } = learningDesk(t);
  assert.equal(feedback().report.state, 'held');
  for (let i = 0; i < 3; i++) assert.equal(await finish(1000), 'standard');
  const other = { ...offer, quantity: 2, price: offer.price * 2 };
  assert.equal(feedback().select(other).method, 'standard');
  assert.equal(feedback().select(offer).method, 'specific-v1');
  const first = row();
  add();
  await run();
  assert.equal(row().decision.method, 'specific-v1');
  assert.notEqual(row().agent, first.agent);
  assert.deepEqual(row().offer.message.split('\n').sort(), offer.message.split('\n').sort());
  assert.equal(row().offer.price, offer.price);
  assert.equal(row().offer.due, offer.due);
  assert.equal(feedback().select(offer).method, 'standard');
  const entry = feedback().report.groups[0];
  assert.equal(entry.pending, 1);
  assert.equal(entry.specific.perProposalYen, null);
  assert.equal(entry.standard.netYen, 3000);
  const response = await cycle({ ...options, scan: false, connector: undefined });
  assert.deepEqual(response.feedback, feedback().report);
  assert.match(readFileSync(join(options.root, 'monthly.txt'), 'utf8'), /新版の結果待ち/);
  assert.equal(sent.length, 6);
  assert.equal(await finish(null), 'standard');
  const { standard } = feedback().select(offer);
  assert.deepEqual(standard, { decided: 4, paid: 3, declined: 1, netYen: 3000, perProposalYen: 750 });
});

await test('実益で新版を優先し対照を残す。赤字なら次の案件を標準版へ戻し再起動後も再現', async t => {
  const { finish, feedback, row, options, sent, add, run } = learningDesk(t);
  for (let i = 0; i < 12; i++) {
    const selected = feedback().select(offer).method;
    assert.equal(await finish(selected === 'standard' ? 1000 : 2500), selected);
  }
  const before = feedback().report;
  assert.equal(before.groups[0].specific.paid, 5);
  assert.equal(before.groups[0].preferred, 'specific-v1');
  assert.equal(before.groups[0].method, 'specific-v1');
  options.ledger.close();
  options.ledger = journal(options.root);
  assert.deepEqual(feedback().report, before);
  assert.doesNotMatch(JSON.stringify(before), /ノート|bank-|992|avokado-orders/);
  assert.equal(await finish(-100), 'specific-v1');
  assert.equal(row().net, -100);
  const loss = feedback().report.groups[0];
  assert.equal(loss.specific.netYen, 12400);
  assert.equal(loss.preferred, 'standard');
  assert.match(loss.reason, /赤字/);
  add();
  await run();
  assert.equal(row().decision.method, 'standard');
  assert.equal(sent.length, 26);
});

await test('標準版の実績が優位なら維持。確定前の見積りも一度の高利益も昇格根拠にならない', async t => {
  const { finish, feedback } = learningDesk(t);
  for (let i = 0; i < 12; i++) {
    const specific = feedback().select(offer).method === 'specific-v1';
    await finish(!specific ? 1000 : i === 3 ? 6000 : 700);
  }
  const g = feedback().report.groups[0];
  assert.ok(g.specific.perProposalYen > g.standard.perProposalYen);
  assert.equal(g.preferred, 'standard');
});

await test('一つでも証拠が無効、署名者変更、原本差替え、停止指定なら学習を保留する', async t => {
  const { feedback, finish, path, keys, config, options } = learningDesk(t);
  for (let i = 0; i < 3; i++) await finish(1000);
  const clean = feedback().report;
  for (const file of ['apply', 'order', 'review', 'deliver', 'accepted', 'paid'].map(x => path(x + '.proof.json')).concat(path('agent.zip'), keys)) {
    const content = readFileSync(file);
    writeFileSync(file, file === keys ? JSON.stringify({ ...config, seller: '993' }) : '{}');
    assert.equal(feedback().report.state, 'held');
    assert.equal(feedback().select(offer).method, 'standard');
    writeFileSync(file, content);
    assert.deepEqual(feedback().report, clean);
  }
  writeFileSync(join(options.root, 'STOP-FEEDBACK'), '');
  assert.equal(feedback().select(offer).method, 'standard');
  assert.match(feedback().report.reason, /停止/);
});

await test('失注の署名と台帳上の金額・版を再照合し、別の担当に実益を移さない', async t => {
  const { feedback, finish, proof, row, options } = learningDesk(t);
  await finish(null);
  proof('order', { status: 'funded' });
  assert.equal(feedback().report.state, 'held');
  proof('order', { status: 'declined' });
  await finish(1000);
  const r = row();
  options.ledger.update(r, 'paid', { net: 500000 });
  assert.equal(feedback().report.state, 'held');
  options.ledger.update(r, 'paid', { net: 1000, offer: { ...r.offer, scheme: { ...r.offer.scheme, method: 'specific-v1' } } });
  assert.equal(feedback().report.state, 'held');
});

await test('送信を無効にした定期検索でも名義の一致した着金と失注だけを取り込み、再実行で増えない', async t => {
  const { run, proof, next, options, sent, add, row } = learningDesk(t);
  const reconcile = () => cycle({
    ...options, scan: false, trust: undefined, connector: undefined,
    infer: () => assert.fail('照合中に制作を開始'),
    read: () => assert.fail('照合中に通信'),
  });
  await run();
  await next('apply', grant);
  proof('order', order);
  await reconcile();
  assert.equal(row().state, 'applied');
  await run();
  await next('review', review);
  await next('deliver', grant);
  proof('accepted', { status: 'accepted', acceptedAt: now });
  await reconcile();
  assert.equal(row().state, 'accepted');
  proof('paid', payment);
  const a = await reconcile();
  assert.equal(a.feedback.groups[0].standard.netYen, payment.bank - payment.direct);
  assert.deepEqual((await reconcile()).feedback, a.feedback);
  add();
  await run();
  await next('apply', grant);
  proof('order', { status: 'declined' });
  const final = await reconcile();
  assert.equal(final.feedback.groups[0].standard.declined, 1);
  assert.equal(sent.length, 3);
});

await test('優先後の連続受付でも対照を残し、署名後の版の付け替えは認めない', async t => {
  const { finish, feedback, row, options, add, run } = learningDesk(t);
  for (let i = 0; i < 12; i++)
    await finish(feedback().select(offer).method === 'standard' ? 1000 : 2500);
  const assigned = [];
  for (let i = 0; i < 5; i++) {
    add();
    await run();
    assigned.push(row().decision.method);
  }
  assert.equal(assigned.filter(m => m === 'standard').length, 1);
  const older = options.ledger.rows().find(r => r.offer.scheme.method && r.state === 'paid');
  // A changed version label or unsigned retry metadata cannot relabel the signed proposal.
  const unchanged = { ...older.offer.scheme, method: undefined };
  options.ledger.update(older, 'paid', { offer: { ...older.offer, scheme: unchanged } });
  assert.equal(feedback().report.state, 'held');
});

await test('古い募集の赤字確定を、その後の募集が既に5件確定していても取りこぼさない', async t => {
  const { finish, feedback, options, row, add, run, next, proof } = learningDesk(t);
  for (let i = 0; i < 3; i++) await finish(1000);
  add();
  await run();
  assert.equal(row().decision.method, 'specific-v1');
  await next('apply', grant);
  await next('order', order);
  await next('review', review);
  await next('deliver', grant);
  await next('accepted', { status: 'accepted', acceptedAt: now });
  const late = row();
  proof('paid', { ...payment, direct: payment.bank + 100, postedAt: now + 1000 });
  for (let i = 0; i < 6; i++) await finish(1000);
  options.clock = () => now + 1000;
  await advance(late, options);
  assert.equal(late.net, -100);
  assert.match(feedback().select(offer).reason, /赤字/);
});

await test('自動運転は通常の送信許可を流用せず署名済み工程だけ一度ずつ進む', async t => {
  const { options, run, row, proof, sent } = setup(t);
  const automatic = () => run({ unattended: true });
  const permit = { ...grant, unattended: true };
  await automatic();
  proof('apply', grant);
  await assert.rejects(automatic(), /自動運転/);
  proof('apply', permit);
  await assert.rejects(run({ unattended: true,
    refresh: async () => ({ ...offer, unattended: '条件変更' }) }), /募集条件/);
  assert.equal(sent.length, 0);
  await automatic();
  proof('order', order);
  await automatic();
  assert.equal(row().state, 'draft');
  proof('review', { pass: true, humanReviewed: false });
  await assert.rejects(automatic(), /独立検収/);
  proof('review', review);
  await automatic();
  proof('deliver', grant);
  await assert.rejects(automatic(), /自動運転/);
  assert.equal(sent.length, 1);
  proof('deliver', permit);
  await automatic();
  proof('accepted', { status: 'accepted', acceptedAt: now });
  await automatic();
  assert.equal(options.ledger.report(now).confirmed, 0);
  proof('paid', payment);
  await automatic();
  await automatic();
  assert.equal(row().state, 'paid');
  assert.equal(options.ledger.report(now).confirmed, 1);
  assert.equal(options.ledger.report(now).net, payment.bank - payment.direct);
  assert.deepEqual(sent.map(x => x.action.kind), ['apply', 'deliver']);
});

await test('自動運転は未確認の募集、電話、報酬条件の不一致、別の納品物と旧版を保留する', async t => {
  const { proposalHold, unattendedHold } = await import('../scripts/eve-revenue-unattended.mjs');
  for (const [brief, key] of [
    ['広告運用と記事作成。成果報酬型。生成AI使用可。', 'article'],
    ['記事本文の執筆と記事構成案。AI使用可。', 'article'],
    ['記事作成をお願いします。AI使用可。', 'article'],
    ['電話対応の上で納品。生成AI使用可。', 'copy'],
    ['ChatGPTに関する文章。', 'copy'],
    ['AI使用可否は未定', 'copy'],
    ['生成AI利用可。AI利用は事前承認。', 'copy'],
  ]) assert.ok(unattendedHold({ ...page, brief }, key));
  assert.equal(proposalHold(offer), null);
  const old = { ...offer };
  delete old.unattended;
  const { options, run, row } = setup(t, old);
  await run({ trust: null, connector: undefined });
  options.ledger.add(offerFor({ ...page, requestId: '124', url: 'https://coconala.com/requests/124' }, today));
  const result = await cycle({ ...options, mode: 'scheduled', unattended: true, scan: false,
    inspect: () => assert.fail('no login'), open: () => assert.fail('no browser') });
  assert.equal(result.connection, 'keys_missing');
  assert.equal(result.held.length, 1);
  assert.equal(result.held[0].id, '123');
  assert.equal(row().state, 'proposal');
  const report = readFileSync(join(options.root, 'monthly.txt'), 'utf8');
  assert.match(report, /#123　自動応募の条件が未確認/);
  assert.doesNotMatch(report, /123\/proposal.txt/);
  assert.match(report, /124\/proposal.txt/);
});

await test('本人照合やブラウザが故障しても新規の試作と署名済みの着金照合を止めない', async t => {
  const { options, config, run, next, proof, row, sent } = setup(t);
  writeFileSync(join(options.root, 'keys.json'), JSON.stringify({ ...config, scheduled: true }), { mode: 0o600 });
  await run();
  await next('apply', grant);
  await next('order', order);
  await next('review', review);
  await next('deliver', grant);
  await next('accepted', { status: 'accepted', acceptedAt: now });
  proof('paid', payment);
  const fail = () => { throw Error('test failure with private information'); };
  const common = { ...options, mode: 'scheduled', unattended: true, scan: false, open: fail };
  const result = await cycle({ ...common, inspect: fail });
  assert.equal(result.connection, 'connection_unavailable');
  assert.equal(row().state, 'paid');
  assert.equal(result.confirmed, 1);
  options.ledger.add(offerFor({ ...page, requestId: '125', url: 'https://coconala.com/requests/125' }, today));
  const retry = await cycle({ ...common, inspect: async () => ({ session: 'matched',
    identity: 'approved_displayed', bank: 'registered_displayed' }) });
  assert.equal(retry.connection, 'connector_unavailable');
  assert.equal(row().state, 'proposal');
  assert.equal(sent.length, 2);
  assert.doesNotMatch(readFileSync(join(options.root, 'last-run.json'), 'utf8'), /private information/);
});

await test('商品1点の自動検収は本人・売り場・購入者・独立検収の許可がすべて揃った場合だけ納品できる', async t => {
  const plan = offerFor(page, today, true);
  assert.match(plan.message, /人の確認を挟まず/);
  assert.doesNotMatch(offer.message, /人の確認を挟まず/);
  const { options, run, proof, row, sent, config } = setup(t, plan);
  writeFileSync(join(options.root, 'keys.json'), JSON.stringify({ ...config, scheduled: true }), { mode: 0o600 });
  const automatic = () => run({ unattended: true, refresh: async () => plan });
  const reviewPolicy = 'copy-review/1';
  const permit = { ...grant, unattended: true, reviewPolicy };
  const accepted = { ...order, reviewPolicy, buyerApprovedAutomatedReview: true, humanReviewRequired: false };
  const verified = { pass: true, humanReviewed: false, independent: true, contentChecked: true,
    scopeChecked: true, rightsChecked: true, reviewPolicy };
  await automatic();
  proof('apply', permit);
  await automatic();
  proof('order', accepted);
  await automatic();
  assert.equal(row().state, 'draft');
  for (const change of [{ independent: false }, { rightsChecked: false },
    { scopeChecked: false }, { contentChecked: false }, { reviewPolicy: 'different' }]) {
    proof('review', { ...verified, ...change });
    await assert.rejects(automatic(), /独立検収/);
  }
  proof('review', verified);
  await assert.rejects(run(), /独立検収/);
  proof('apply', { ...permit, ownerApproved: false });
  await assert.rejects(automatic(), /独立検収/);
  proof('apply', permit);
  await automatic();
  proof('deliver', { ...grant, unattended: true });
  await assert.rejects(automatic(), /委任範囲/);
  assert.equal(sent.length, 1);
  proof('deliver', permit);
  await automatic();
  assert.equal(row().state, 'delivered');
  proof('accepted', { status: 'accepted', acceptedAt: now });
  await automatic();
  proof('paid', payment);
  await automatic();
  await automatic();
  assert.equal(options.ledger.report(now).confirmed, 1);
  assert.equal(options.ledger.feedback(now).report.state, 'ready');
  assert.equal(sent.length, 2);
  const { delegatedCopyReview, copyShape } = await import('../scripts/eve-revenue-unattended.mjs');
  const ok = (changes, o = plan) => delegatedCopyReview(o, 'own', permit, { ...accepted, ...changes }, verified);
  assert.ok(ok({}));
  assert.equal(ok({ humanReviewRequired: true }), false);
  assert.equal(ok({ buyerApprovedAutomatedReview: false }), false);
  assert.equal(ok({}, offer), false);
  assert.equal(ok({}, { ...plan, quantity: 2 }), false);
  assert.equal(ok({}, { ...plan, scheme: { key: 'article' } }), false);
  assert.equal(copyShape(sample + '\n追記です\n', order.material), false);
  assert.equal(copyShape(sample + '\n', '説明なし'), false);
});

await test('定期運転の入口から公開募集の再取得、各署名の取込、停止と復帰、二重計上の防止まで', async t => {
  const { readCoconalaRequest } = await import('../lib/noah-coconala-pages.ts');
  const html = '<h1>' + page.title + '</h1><div class="c-detailRowContentText">' + page.brief + '</div>' +
    '<div class="c-infoRequesterTableColumn"><b class="c-infoRequesterTableColumn_heading">発注率</b>' +
    '<i class="c-infoRequesterTableColumn_body">50%</i></div>' +
    [['予算', page.budgetText], ['募集期限', 'あと 7 日 締切日 ' + page.closesText], ['応募状況', '応募人数 4']]
      .map(([k, v]) => '<div class="c-requestOutlineRow"><span class="c-requestOutlineRow_heading">' +
        k + '</span><span class="c-requestOutlineRow_content">' + v + '</span></div>').join('');
  const plan = offerFor(readCoconalaRequest(html, page.url), today, true);
  const { options, config, proof, row, sent } = setup(t, plan);
  const { root, ledger, trust } = options;
  const keyFile = join(root, 'keys.json');
  const enable = scheduled => writeFileSync(keyFile, JSON.stringify({ ...config, scheduled }), { mode: 0o600 });
  enable(true);
  ledger.bind(trust);
  const permit = { ...grant, unattended: true, reviewPolicy: 'copy-review/1' };
  const tick = () => cycle({
    root, ledger, clock: options.clock, infer, signal: options.signal,
    unattended: true, mode: 'scheduled', scan: false,
    inspect: async () => ({ session: 'matched', identity: 'approved_displayed', bank: 'registered_displayed' }),
    read: async url => { assert.equal(url, page.url); return html; },
    open: async (guard, enabled) => ({
      enabled, close() {},
      async transact(key, _action, _file, _seller, begin) {
        guard();
        begin();
        sent.push(key);
        return { state: 'completed' };
      },
    }),
  });
  await assert.rejects(cycle({ ...options, unattended: true }), /定期実行の接続照合/);
  await tick();
  assert.equal(row().state, 'proposal');
  proof('apply', permit);
  enable(false);
  await tick();
  assert.equal(sent.length, 0);
  enable(true);
  await tick();
  assert.equal(row().state, 'applied');
  proof('order', { ...order, reviewPolicy: permit.reviewPolicy, buyerApprovedAutomatedReview: true, humanReviewRequired: false });
  await tick();
  proof('review', { reviewPolicy: permit.reviewPolicy, pass: true, humanReviewed: false,
    independent: true, rightsChecked: true, contentChecked: true, scopeChecked: true });
  await tick();
  proof('deliver', permit);
  const stop = join(root, 'STOP');
  writeFileSync(stop, '');
  assert.equal((await tick()).stopped, true);
  assert.equal(sent.length, 1);
  rmSync(stop);
  await tick();
  proof('accepted', { status: 'accepted', acceptedAt: now });
  await tick();
  proof('paid', payment);
  for (let i = 0; i < 2; i++) assert.equal((await tick()).confirmed, 1);
  assert.deepEqual(sent, [row().apply, row().deliver]);
});
await test('受注の後に本人が要る条件が出たら、止めて知らせる。勝手に進めず・断らず、条件が消えたら続ける', async t => {
  const { run, next, row, proof, sent, options } = setup(t);
  await run();
  await next('apply', grant);
  const held = { ...order, material: order.material + '開始前にZoom面談をお願いします。' };
  await next('order', held);
  await run();
  assert.deepEqual([row().state, row().person, row().heldFrom], ['person_needed', 'meeting', 'applied']);
  assert.equal(sent.length, 1);
  assert.match(progressText({ held: [], jobs: options.ledger.report(now).jobs }).join('\n'), /#123　本人の対応待ち/);
  await next('order', { ...held, status: 'pending' });
  assert.equal(row().state, 'person_needed');
  // 条件が消えたら、止める前の工程から続ける。
  await next('order', order);
  assert.equal(row().state, 'draft');
  assert.equal(row().heldFrom, undefined);
  // 制作の後に条件が足されても、納品しない。相手が断った時は、閉じる。
  await next('order', held);
  assert.deepEqual([row().state, row().heldFrom], ['person_needed', 'draft']);
  proof('review', review);
  await run();
  assert.equal(sent.length, 1);
  await next('order', { status: 'declined' });
  assert.equal(row().state, 'declined');
});
