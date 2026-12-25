import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { journal } from '../scripts/eve-revenue-orders.mjs';
import {
  digest,
  orderRequest,
  orderRoot,
  privateDir,
  save,
  trustFor,
} from '../scripts/eve-revenue-evidence.mjs';
import {
  allocate,
  refreshCopy,
  reinvestedRatio,
  report,
  render,
  writeReport,
} from '../scripts/eve-reinvestment.mjs';

/** 開いた file そのものの、読める人の印。 */
function modeOf(dir, name) {
  const file = openSync(join(dir, name), 'r');
  try {
    return fstatSync(file).mode & 0o777;
  } finally {
    closeSync(file);
  }
}

const now = Date.parse('2026-12-31T14:59:59Z');
const item = (id, costYen, benefitYen) => ({
  id,
  costYen,
  benefitYen,
  basis: '架空の30日分の削減額',
});
const plan = {
  owner: 'own',
  month: '2026-12',
  scope: 'mock',
  reserveYen: 1000,
  adjustmentsYen: 500,
  monthLimitYen: 6000,
  freeCashYen: 7000,
  committed: [{ id: 'taken', costYen: 1000 }],
  candidates: [
    item('large', 4500, 8000),
    item('tool', 2500, 4500),
    item('process', 2500, 4600),
    item('loss', 10, 5),
  ],
};
const account = {
  route: 'own',
  month: plan.month,
  scope: plan.scope,
  netYen: 8000,
};
function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), 'reinvestment-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const dir = privateDir(join(base, 'reinvestment'));
  function book(
    route,
    {
      seller = route === 'own' ? '123' : '456',
      deposit = 'private-deposit-' + route,
      direct = 1000,
      legacy = false,
      at = now,
      terms = {},
    } = {},
  ) {
    const root = orderRoot(base, legacy ? undefined : route);
    const config = { route, seller },
      keys = {};
    for (const name of ['broker', 'market', 'jev', 'wallet']) {
      const pair = generateKeyPairSync('ed25519');
      keys[name] = pair.privateKey;
      config[name] = pair.publicKey.export({ type: 'spki', format: 'pem' });
    }
    const trust = trustFor(config);
    save(join(privateDir(root), 'keys.json'), JSON.stringify(config));
    // 同じ台帳に、入金が済んだ案件を 1 件足す。
    function pay(id, at, deposit) {
      const ledger = journal(root);
      try {
        ledger.bind(trust);
        ledger.add({
          source: { id, url: 'https://coconala.com/requests/' + id },
          price: 10000,
          quantity: 1,
          due: '2026-12-30',
          projected: 999999,
          terms: 'x',
        });
        const entry = ledger.rows().find((row) => row.id === id);
        const folder = privateDir(join(root, entry.id));
        function proof(step, role, fields, values) {
          const request = orderRequest(entry, trust, step, fields);
          const body = { request: digest(request), ...values };
          const signature = sign(
            null,
            Buffer.from(JSON.stringify(body)),
            keys[role],
          ).toString('base64');
          save(
            join(folder, step + '.proof.json'),
            JSON.stringify({ body, signature }),
          );
          return digest(body);
        }
        const work = {
          room: '4' + id,
          order: 'signed-order',
          artifact: 'private-work',
        };
        ledger.update(entry, 'delivered', { ...work, agent: 'worker' });
        const acceptance = proof(
          'accepted',
          'market',
          { ...work, requestId: entry.deliver },
          { status: 'accepted', acceptedAt: at },
        );
        const reference = proof(
          'paid',
          'wallet',
          { ...work, acceptance },
          {
            status: 'bank_posted',
            postedAt: at,
            currency: 'JPY',
            gross: 10000,
            fee: 1000,
            bank: 9000,
            costFinal: true,
            direct,
            deposit,
          },
        );
        ledger.update(entry, 'paid', {
          acceptance,
          acceptedAt: at,
          reference,
          deposit,
          bank: 9000,
          fee: 1000,
          month: new Date(at + 9 * 3_600_000).toISOString().slice(0, 7),
          direct,
          net: 9000 - direct,
        });
        return { folder, device: entry.device };
      } finally {
        ledger.close();
      }
    }
    const { folder, device } = pay('12', at, deposit);
    const scope = digest([trust.pin, device]);
    save(
      join(root, 'reinvestment-owner.json'),
      JSON.stringify({ owner: route, scope }),
    );
    const policy = join(dir, route + '.json');
    save(policy, JSON.stringify({ ...plan, ...terms, owner: route, scope }));
    return { root, folder, policy, pay };
  }
  return { base, dir, book };
}

await test('名義・署名・月を照合し、赤字と利益を相殺しない。繰り返しても同額で元台帳は不変', (t) => {
  const { base, book, dir } = fixture(t);
  const { root } = book('own', { legacy: true });
  book('company', { direct: 10000 });
  const path = join(root, 'orders.sqlite'),
    before = readFileSync(path);
  const result = writeReport(base, now),
    { own, company } = result.accounts;
  assert.equal(own.confirmed, 1);
  assert.equal(own.netYen, 8000);
  assert.equal(own.proposedYen, 5000);
  assert.equal(company.netYen, -1000);
  assert.equal(company.proposedYen, 0);
  assert.deepEqual(writeReport(base, now), result);
  assert.deepEqual(readFileSync(path), before);
  assert.doesNotMatch(
    JSON.stringify(result),
    /private-deposit|private-work|signed-order/,
  );
  assert.equal(statSync(join(dir, 'latest.json')).mode & 0o777, 0o600);
  assert.equal(readFileSync(join(dir, 'latest.txt'), 'utf8'), render(result));
  assert.equal(report(base, now + 1000).accounts.own.status, 'empty');
  assert.equal(report(base, now - 1).accounts.own.status, 'unverified');
});

await test('入金未接続・条件未登録・停止・不一致を区別して提案しない', (t) => {
  const { base, dir, book } = fixture(t);
  assert.equal(report(base, now).accounts.own.netYen, null);
  assert.equal(existsSync(orderRoot(base)), false);
  const { root, policy } = book('own');
  rmSync(policy);
  assert.equal(report(base, now).accounts.own.status, 'conditions');
  save(policy, JSON.stringify(plan));
  assert.equal(report(base, now).accounts.own.status, 'check-policy');
  save(join(root, 'STOP'), '');
  assert.equal(report(base, now).accounts.own.status, 'stopped');
  save(join(dir, 'STOP'), '');
  assert.equal(report(base, now).accounts.company.status, 'stopped');
});

await test('予算内で候補を組み合わせ、費用・留保・調整・決定済みを一度だけ引く', () => {
  const r = allocate(account, plan);
  assert.equal(r.surplusYen, 5500);
  assert.equal(r.budgetYen, 5000);
  assert.equal(r.proposedYen, 5000);
  assert.equal(r.estimatedNetYen, 4100);
  assert.equal(r.remainingYen, 1500);
  assert.deepEqual(
    r.candidates.filter((c) => c.selected).map((c) => c.id),
    ['tool', 'process'],
  );
  assert.equal(
    allocate(account, { ...plan, freeCashYen: 2500 }).proposedYen,
    2500,
  );
  assert.equal(
    allocate(account, { ...plan, adjustmentsYen: 7000 }).proposedYen,
    0,
  );
  assert.equal(
    allocate(account, {
      ...plan,
      candidates: [item('a', 4200, 6200), item('b', 1000, 3000)],
    }).proposedYen,
    1000,
  );
  assert.equal(
    allocate(account, { ...plan, monthLimitYen: 999 }).proposedYen,
    0,
  );
  assert.equal(
    allocate(account, { ...plan, candidates: [item('zero', 200, 200)] })
      .proposedYen,
    0,
  );
});

await test('名義違い・月違い・根拠不備・不正金額・重複候補・決定済みの再提案を拒否', () => {
  for (const invalid of [
    { month: '2027-01' },
    { scope: 'other' },
    { reserveYen: -1 },
    { freeCashYen: 0.1 },
    { committed: null },
    { candidates: [item('taken', 1, 10)] },
    { candidates: [item('bad', 2, NaN)] },
    { candidates: [item('one', 2, 4), item('one', 1, 3)] },
    { candidates: [{ ...item('abc', 1, 2), basis: '' }] },
  ])
    assert.throws(() => allocate(account, { ...plan, ...invalid }));
});

for (const step of ['paid', 'accepted'])
  await test(step + ' の署名の変更を検出し、もう一方の名義を保全', (t) => {
    const { base, book } = fixture(t);
    const { folder } = book('own');
    book('company');
    const path = join(folder, step + '.proof.json');
    const obj = JSON.parse(readFileSync(path));
    obj.signature = Buffer.alloc(64).toString('base64');
    writeFileSync(path, JSON.stringify(obj));
    const result = report(base, now).accounts;
    assert.equal(result.own.status, 'unverified');
    assert.equal(result.own.proposedYen, 0);
    assert.equal(result.company.proposedYen, 5000);
  });

for (const settings of [{ seller: '123' }, { deposit: 'private-deposit-own' }])
  await test(
    '両方に同じ売主または明細があれば両方保留 ' + Object.keys(settings),
    (t) => {
      const { base, book } = fixture(t);
      book('own');
      book('company', settings);
      for (const a of Object.values(report(base, now).accounts)) {
        assert.equal(a.status, 'conflict');
        assert.equal(a.proposedYen, 0);
      }
    },
  );

await test('端末の受注経路から名義を推定しない。売主と端末に結び付いた名義のみを使う', (t) => {
  const { base, book } = fixture(t);
  const { root } = book('own', { legacy: true });
  const path = join(root, 'reinvestment-owner.json');
  rmSync(path);
  const pending = report(base, now);
  assert.equal(pending.accounts.own.status, 'owner');
  assert.equal(pending.accounts.company.netYen, null);
  assert.equal(pending.awaitingOwner.length, 1);
  save(path, JSON.stringify({ owner: 'company', scope: 'mismatch' }));
  assert.equal(report(base, now).accounts.company.status, 'unverified');
  save(
    path,
    JSON.stringify({ owner: 'company', scope: pending.awaitingOwner[0].scope }),
  );
  const { own, company } = report(base, now).accounts;
  assert.equal(own.netYen, null);
  assert.equal(company.netYen, 8000);
  assert.equal(company.proposedYen, 0);
});

await test('専用台帳を別名義に付け替えた場合は保留', (t) => {
  const { base, book } = fixture(t);
  const { root } = book('company');
  const file = join(root, 'reinvestment-owner.json');
  save(
    file,
    JSON.stringify({ ...JSON.parse(readFileSync(file)), owner: 'own' }),
  );
  assert.equal(report(base, now).accounts.company.status, 'unverified');
  assert.equal(report(base, now).accounts.own.netYen, null);
});

const paid = (id, kind, costYen, paidOn = '2026-12-10') => ({
  id,
  kind,
  costYen,
  paidOn,
});
const ratioLines = (text) =>
  text.split('\n').filter((line) => line.startsWith('再投資に使った割合'));

await test('再投資に使った割合は、支払い済みの設備・開発・作った人の分だけ。予定・分類なし・その他・別の月は数えない', () => {
  const books = { ...account, bankYen: 9000, today: '2026-12-20' };
  const ratio = (committed, extra = {}) =>
    allocate(books, { ...plan, adjustmentsYen: 0, ...extra, committed })
      .reinvestedBps;
  const all = [
    paid('a', 'equipment', 1000),
    paid('b', 'equipment', 1000),
    paid('c', 'development', 1000),
    paid('d', 'creator', 1000),
  ];
  assert.equal(ratio(all), 4444);
  assert.equal(
    ratio([
      ...all,
      { id: 'planned', kind: 'development', costYen: 500 },
      paid('future', 'development', 500, '2026-12-21'),
      paid('november', 'development', 500, '2026-11-30'),
      paid('other', 'other', 500),
      { id: 'old', costYen: 500, paidOn: '2026-12-10' },
    ]),
    4444,
  );
  // 何も支払っていない月は 0%。計算できない月とは違う。
  assert.equal(ratio([]), 0);
  // 返金は、入金から引く。
  assert.equal(ratio(all, { adjustmentsYen: 1000 }), 5000);
  assert.equal(ratio(all, { adjustmentsYen: 9000 }), null);
  for (const bad of [
    paid('x', 'dividend', 1),
    // 給与は、再投資の分類に無い。
    paid('x', 'salary', 1),
    paid('x', 'development', 1, '2026-02-30'),
    paid('x', 'development', 1, 20261210),
    paid('x', 'development', 1, null),
  ])
    assert.throws(() => ratio([bad]));
});

await test('入金が 0 の月は計算できない。大きい額でも整数のまま', () => {
  const of = (bankYen, reinvestedYen, adjustmentsYen = 0) =>
    reinvestedRatio({ bankYen, reinvestedYen, adjustmentsYen });
  assert.equal(of(0, 100), null);
  assert.equal(of(undefined, 100), null);
  assert.equal(of(1_000_000, 900_000), 9000);
  assert.equal(of(3_000_000_000_000, 2_999_999_999_999), 9999);
});

await test('個人の支払いを会社の割合に入れない。同じ記録から 2 回作っても同じ', (t) => {
  const { base, book } = fixture(t);
  const terms = { adjustmentsYen: 0 };
  book('own', {
    terms: { ...terms, committed: [paid('pay', 'development', 4500)] },
  });
  book('company', {
    terms: { ...terms, committed: [paid('pay', 'development', 900)] },
  });
  const first = writeReport(base, now);
  assert.equal(first.accounts.own.reinvestedBps, 5000);
  assert.equal(first.accounts.company.reinvestedBps, 1000);
  assert.deepEqual(writeReport(base, now), first);
  const lines = ratioLines(render(first));
  assert.equal(lines.length, 2);
  assert.match(
    lines[0],
    /^再投資に使った割合 50\.00%　前の月 計算できません$/,
  );
  assert.match(lines[1], /10\.00%/);
  // 目標の数字は置かない。
  assert.doesNotMatch(render(first), /目安|目標|9割/);
});

await test('入金 0 の月・未接続・停止は「計算できません」と出し、0% と出さない', (t) => {
  const { base, book, dir } = fixture(t);
  const check = (at, status) => {
    const result = report(base, at);
    assert.equal(result.accounts.own.status, status);
    assert.equal(result.accounts.own.reinvestedBps, null);
    const [line] = ratioLines(render(result));
    assert.match(line, /^再投資に使った割合 計算できません/);
    assert.doesNotMatch(line, /%/);
  };
  check(now, 'unlinked');
  book('own');
  check(now + 1000, 'empty');
  save(join(dir, 'STOP'), '');
  check(now, 'stopped');
});

for (const [name, costYen, ratio] of [
  ['少ない', 2700, '30.00%'],
  ['同じ', 4500, '50.00%'],
  ['多い', 8100, '90.00%'],
])
  await test('前の月の割合を並べるだけで、良し悪しを言わない: ' + name, (t) => {
    const { base, book, dir } = fixture(t);
    const { pay, policy } = book('own', {
      terms: { adjustmentsYen: 0, committed: [paid('p', 'development', 4500)] },
    });
    writeReport(base, now);
    const kept = join(dir, 'own-2026-12.json');
    const before = readFileSync(kept);
    assert.equal(modeOf(dir, 'own-2026-12.json'), 0o600);
    const january = Date.parse('2027-01-20T00:00:00Z');
    pay('13', january, 'private-deposit-january');
    const terms = JSON.parse(readFileSync(policy));
    save(
      policy,
      JSON.stringify({
        ...terms,
        month: '2027-01',
        committed: [paid('p', 'development', costYen, '2027-01-10')],
      }),
    );
    const result = writeReport(base, january);
    assert.equal(result.accounts.own.previousReinvestedBps, 5000);
    const [line] = ratioLines(render(result));
    assert.equal(line, '再投資に使った割合 ' + ratio + '　前の月 50.00%');
    assert.deepEqual(readFileSync(kept), before, '前の月の控えは書き直さない');
    // 控えが無い・壊れている時は、比べない。
    writeFileSync(kept, '{}');
    assert.equal(report(base, january).accounts.own.previousReinvestedBps, null);
  });

const december20 = Date.parse('2026-12-20T03:00:00Z');
const january20 = Date.parse('2027-01-20T00:00:00Z');
const edit = (path, change) =>
  save(path, JSON.stringify({ ...JSON.parse(readFileSync(path)), ...change }));
const december = (committed) => ({
  at: december20,
  terms: { adjustmentsYen: 0, committed },
});

await test('予定の支払いは、月をまたいでも支払い済みに数えない', (t) => {
  const { base, book, dir } = fixture(t);
  const planned = [paid('p', 'development', 4500, '2026-12-31')];
  const { policy } = book('own', december(planned));
  const kept = join(dir, 'own-2026-12.json');
  const { own } = writeReport(base, december20).accounts;
  assert.equal(own.status, 'check-policy');
  assert.equal(own.proposedYen, 0);
  assert.equal(own.reinvestedBps, null);
  assert.equal(existsSync(kept), false);
  // 控えに予定の行が残っていても、保存した日より後の支払いは数えない。
  const copy = (savedOn) =>
    save(
      kept,
      JSON.stringify({ ...JSON.parse(readFileSync(policy)), savedOn }),
    );
  const previous = () => report(base, january20).accounts.own;
  copy('2026-12-20');
  assert.equal(previous().previousReinvestedBps, 0);
  copy('2026-12-31');
  assert.equal(previous().previousReinvestedBps, 5000);
  // 保存した日が無い・正しくない・今日より先の控えでは、確かめられない。
  for (const savedOn of [undefined, '2026-12', '2027-01-21']) {
    copy(savedOn);
    assert.equal(previous().previousReinvestedBps, null);
    const text = render(report(base, january20));
    assert.match(text, /前の月の控えに、正しい保存日がありません/);
    assert.doesNotMatch(ratioLines(text)[0], /%/);
  }
  // 支払いの当日からは、数える。
  assert.equal(report(base, now).accounts.own.reinvestedBps, 5000);
});

await test('月の途中の控えは時点を書き、過ぎた月を指定した時だけ更新する', (t) => {
  const { base, book, dir } = fixture(t);
  const { pay, policy } = book('own', december([paid('p', 'development', 4500)]));
  writeReport(base, december20);
  const kept = join(dir, 'own-2026-12.json');
  assert.equal(JSON.parse(readFileSync(kept)).savedOn, '2026-12-20');
  pay('13', january20, 'private-deposit-january');
  edit(policy, {
    month: '2027-01',
    committed: [paid('p', 'development', 2700, '2027-01-10')],
  });
  const result = writeReport(base, january20);
  assert.deepEqual(writeReport(base, january20), result);
  assert.match(
    ratioLines(render(result))[0],
    /前の月（12\/20 時点の控え） 50\.00%$/,
  );
  // 条件が今月の物なら、過ぎた月の控えに書かない。
  const before = readFileSync(kept);
  const latest = readFileSync(join(dir, 'latest.json'));
  const refused = refreshCopy(base, '2026-12', january20).accounts.own;
  assert.equal(refused.status, 'check-policy');
  assert.deepEqual(readFileSync(kept), before);
  for (const month of ['2027-01', '2027-02', '2026-13', '../own', ''])
    assert.throws(() => refreshCopy(base, month, january20));
  const current = JSON.parse(readFileSync(policy));
  edit(policy, {
    month: '2026-12',
    committed: [
      paid('p', 'development', 4500),
      paid('q', 'creator', 900, '2026-12-28'),
    ],
  });
  refreshCopy(base, '2026-12', january20);
  assert.equal(JSON.parse(readFileSync(kept)).savedOn, '2027-01-20');
  assert.deepEqual(readFileSync(join(dir, 'latest.json')), latest);
  edit(policy, current);
  const [line] = ratioLines(render(report(base, january20)));
  assert.match(line, /前の月 60\.00%/);
});

await test('前の月の控えが無い時は、無いと書き、0% と出さない', (t) => {
  const { base, book } = fixture(t);
  book('own', {
    terms: { adjustmentsYen: 0, committed: [paid('p', 'development', 900)] },
  });
  const text = render(report(base, now));
  assert.match(text, /前の月の控えがありません。/);
  const [line] = ratioLines(text);
  assert.match(line, /^再投資に使った割合 10\.00%　前の月 計算できません$/);
});

await test('片方の不足をもう片方で埋めない。片方の記録が変わっても、もう片方の行は変わらない', (t) => {
  const { base, book } = fixture(t);
  const { policy } = book('own');
  book('company', { direct: 10000 });
  const part = (route) => {
    const text = render(report(base, now));
    const start = text.indexOf(route === 'own' ? '■ 個人' : '■ 会社');
    const end = text.indexOf('■ 会社');
    return route === 'own' ? text.slice(start, end) : text.slice(start);
  };
  const before = part('company');
  assert.match(before, /提案額 0円/);
  assert.match(before, /＝ -1,000円/);
  edit(policy, { reserveYen: 0, freeCashYen: 1_000_000, monthLimitYen: 1_000_000 });
  assert.equal(part('company'), before);
  assert.doesNotMatch(part('own'), /会社/);
  assert.doesNotMatch(before, /個人/);
});

await test('報告を作る道具は、送金・発注・通信の口を持たない', () => {
  const source = readFileSync(
    new URL('../scripts/eve-reinvestment.mjs', import.meta.url),
    'utf8',
  );
  const imports = [...source.matchAll(/from '([^']+)'/gu)].map((m) => m[1]);
  assert.deepEqual(imports.toSorted(), [
    './eve-revenue-evidence.mjs',
    'node:fs',
    'node:os',
    'node:path',
    'node:sqlite',
  ]);
  assert.doesNotMatch(source, /\bfetch\(|\bimport\(|https?:\/\//u);
});
