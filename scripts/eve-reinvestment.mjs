// A read-only consumer of the Mac order journal. No provider, browser or network.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  day,
  digest,
  numeric,
  orderRequest,
  orderRoot,
  privateDir,
  readInput,
  save,
  trustFor,
  validatePayment,
  verifiedBody,
} from './eve-revenue-evidence.mjs';

const names = { own: '個人', company: '会社' };
const routes = Object.keys(names);
const money = (n) =>
  Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000_000;
// Kinds of payment that count as money put back into the business. A line
// without a kind is "other" and never counts.
const returnKinds = ['salary', 'equipment', 'development', 'creator'];
const kinds = [...returnKinds, 'other'];
// The owner's own example ("90 of 100"). A guide to compare with, not a promise.
const RETURN_GUIDE_BPS = 9000;
const validDay = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const at = Date.parse(value + 'T00:00:00Z');
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(value);
};
// The last day of the month before the given one.
const lastDayBefore = (month) =>
  new Date(Date.parse(month + '-01T00:00:00Z') - 86_400_000)
    .toISOString()
    .slice(0, 10);
const validId = (id) =>
  typeof id === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(id);
function requireMatch(ok) {
  if (!ok) throw Error('照合が必要です');
}
function total(items, value) {
  return items.reduce((sum, item) => {
    const result = sum + value(item);
    requireMatch(Number.isSafeInteger(result));
    return result;
  }, 0);
}

export function verifyEntry(root, row, device, trust, now) {
  const r = JSON.parse(row.record);
  requireMatch(
    numeric(row.id) &&
      row.id === r.id &&
      row.deposit === r.deposit &&
      row.state === 'paid' &&
      r.state === 'paid' &&
      device === r.device &&
      row.revision === r.revision &&
      row.room === r.room &&
      numeric(r.room),
  );
  const dir = join(root, r.id);
  requireMatch(lstatSync(dir).isDirectory());
  const work = { room: r.room, order: r.order, artifact: r.artifact };
  const evidence = (step, fields) =>
    verifiedBody(
      readInput(join(dir, step + '.proof.json')),
      orderRequest(r, trust, step, { ...work, ...fields }),
      trust,
    );
  const accepted = evidence('accepted', { requestId: r.deliver });
  requireMatch(
    accepted.status === 'accepted' &&
      Number.isSafeInteger(accepted.acceptedAt) &&
      accepted.acceptedAt > 0 &&
      accepted.acceptedAt === r.acceptedAt &&
      digest(accepted) === r.acceptance,
  );
  const p = evidence('paid', { acceptance: r.acceptance });
  validatePayment(p, r, now);
  const month = day(p.postedAt).slice(0, 7);
  requireMatch(
    digest(p) === r.reference &&
      p.deposit === r.deposit &&
      month === r.month &&
      p.bank === r.bank &&
      p.direct === r.direct &&
      p.fee === r.fee &&
      p.bank - p.direct === r.net,
  );
  return { month, deposit: p.deposit, bank: p.bank, direct: p.direct };
}

function readJournal(root, expected, now) {
  const path = join(root, 'orders.sqlite');
  if (!existsSync(path)) return null;
  const st = lstatSync(root);
  requireMatch(
    st.isDirectory() &&
      st.uid === process.getuid() &&
      !(st.mode & 0o077) &&
      lstatSync(path).isFile(),
  );
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=3000; BEGIN');
    const setting = (name) =>
      db.prepare('SELECT value FROM settings WHERE name=?').get(name)?.value;
    const pin = setting('identity'),
      device = setting('device');
    const rows = db
      .prepare(
        "SELECT id,state,record,deposit,room,revision FROM jobs WHERE state='paid' OR deposit IS NOT NULL OR json_extract(record,'$.state')='paid'",
      )
      .all();
    if (!pin && !rows.length) return null;
    const trust = trustFor(readInput(join(root, 'keys.json')));
    requireMatch(device && pin === trust.pin);
    // "own" in the order protocol describes where work ran. It does not
    // identify the legal owner of the receiving account.
    const scope = digest([trust.pin, device]);
    const binding = readInput(join(root, 'reinvestment-owner.json'));
    if (binding)
      requireMatch(
        binding.scope === scope &&
          routes.includes(binding.owner) &&
          (!expected || expected === binding.owner) &&
          (trust.route !== 'company' || binding.owner === 'company'),
      );
    return {
      route: binding?.owner,
      seller: trust.seller,
      scope,
      stopped: existsSync(join(root, 'STOP')),
      entries: rows.map((row) => verifyEntry(root, row, device, trust, now)),
    };
  } finally {
    db.close();
  }
}

// Payments made in the month for salary, equipment, development and creators.
// A line counts only once it carries the day it was paid (paidOn).
function returned({ month, today }, committed) {
  for (const { kind, paidOn } of committed)
    requireMatch(
      (kind === undefined || kinds.includes(kind)) &&
        (paidOn === undefined || validDay(paidOn)),
    );
  return total(
    committed.filter(
      ({ kind, paidOn }) =>
        returnKinds.includes(kind) &&
        paidOn?.slice(0, 7) === month &&
        (!today || paidOn <= today),
    ),
    (item) => item.costYen,
  );
}

// Returned money / verified deposits after refunds, in 1/10,000 (integer).
// null means "cannot be calculated"; it is never reported as 0%.
export function returnRatio({ bankYen, adjustmentsYen, returnedYen }) {
  if (![bankYen, adjustmentsYen, returnedYen].every(Number.isSafeInteger))
    return null;
  const received = bankYen - adjustmentsYen;
  if (received <= 0) return null;
  return Number((BigInt(returnedYen) * 10_000n) / BigInt(received));
}

// Monthly cap applies to commitments as well as proposals. freeCashYen is the
// owner's additional cash ceiling AFTER holds and existing spending.
export function allocate(account, policy) {
  const { month, scope, netYen } = account;
  requireMatch(
    policy.month === month &&
      policy.owner === account.route &&
      policy.scope === scope &&
      [
        policy.reserveYen,
        policy.adjustmentsYen,
        policy.monthLimitYen,
        policy.freeCashYen,
      ].every(money) &&
      Array.isArray(policy.committed) &&
      Array.isArray(policy.candidates) &&
      policy.candidates.length <= 12,
  );
  const ids = new Set();
  for (const item of [...policy.committed, ...policy.candidates]) {
    requireMatch(
      validId(item.id) &&
        !ids.has(item.id) &&
        money(item.costYen) &&
        item.costYen > 0,
    );
    ids.add(item.id);
  }
  const returnedYen = returned(account, policy.committed);
  const committedYen = total(policy.committed, (item) => item.costYen);
  const surplusYen =
    netYen - policy.reserveYen - policy.adjustmentsYen - committedYen;
  requireMatch(Number.isSafeInteger(surplusYen));
  const budgetYen = Math.max(
    0,
    Math.min(
      surplusYen,
      policy.monthLimitYen - committedYen,
      policy.freeCashYen,
    ),
  );
  const candidates = policy.candidates.map(
    ({ id, costYen, benefitYen, basis }) => {
      requireMatch(
        money(benefitYen) &&
          typeof basis === 'string' &&
          basis.trim().length > 0 &&
          basis.length <= 200 &&
          !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(basis),
      );
      return { id, costYen, estimatedNetYen: benefitYen - costYen, basis };
    },
  );

  // At most 4096 combinations. Prefer lower exposure on equal estimates.
  let best = { cost: 0, gain: 0, mask: 0 };
  for (let mask = 1; mask < 1 << candidates.length; mask++) {
    let cost = 0,
      gain = 0;
    for (const [i, item] of candidates.entries())
      if (mask & (1 << i)) {
        cost += item.costYen;
        gain += item.estimatedNetYen;
      }
    if (
      cost <= budgetYen &&
      (gain > best.gain || (gain === best.gain && cost < best.cost))
    )
      best = { cost, gain, mask };
  }
  return {
    ...account,
    status: 'review',
    returnedYen,
    returnBps: returnRatio({
      bankYen: account.bankYen,
      adjustmentsYen: policy.adjustmentsYen,
      returnedYen,
    }),
    reserveYen: policy.reserveYen,
    adjustmentsYen: policy.adjustmentsYen,
    monthLimitYen: policy.monthLimitYen,
    freeCashYen: policy.freeCashYen,
    committedYen,
    surplusYen,
    budgetYen,
    proposedYen: best.cost,
    estimatedNetYen: best.gain,
    remainingYen: netYen - policy.adjustmentsYen - committedYen - best.cost,
    candidates: candidates.map((item, i) => ({
      ...item,
      selected: Boolean(best.mask & (1 << i)),
      reason:
        best.mask & (1 << i)
          ? '予算内で合計増益の見込みが最大'
          : item.estimatedNetYen <= 0
            ? '費用を回収できない見込み'
            : item.costYen > budgetYen
              ? '予算を超過'
              : '別の組み合わせを優先',
    })),
  };
}

function hold(route, month, status) {
  return {
    route,
    month,
    status,
    confirmed: null,
    netYen: null,
    budgetYen: 0,
    proposedYen: 0,
    returnBps: null,
    previousReturnBps: null,
    previousCopy: null,
    previousSavedOn: null,
  };
}

function monthAccount(base, entries, month) {
  const current = entries.filter((e) => e.month === month);
  const bankYen = total(current, (e) => e.bank),
    directYen = total(current, (e) => e.direct);
  return {
    ...base,
    month,
    confirmed: current.length,
    bankYen,
    directYen,
    netYen: bankYen - directYen,
  };
}

// Recalculated from the journal and the conditions kept for that month, so the
// same records always give the same number. The day the copy was saved stands
// in for "today": a payment dated after it was only a plan at that time.
// A copy without a usable save date cannot confirm any payment, so the ratio is
// "cannot be calculated" rather than a guess or 0%.
function previousRatio(dir, { route, scope, month, today }, entries) {
  const result = {
    previousReturnBps: null,
    previousCopy: 'unreadable',
    previousSavedOn: null,
  };
  try {
    const lastDay = lastDayBefore(month);
    const before = lastDay.slice(0, 7);
    const policy = readInput(join(dir, route + '-' + before + '.json'));
    if (!policy) return { ...result, previousCopy: 'missing' };
    const { savedOn } = policy;
    if (!validDay(savedOn) || savedOn > today)
      return { ...result, previousCopy: 'undated' };
    const account = monthAccount(
      { route, scope, today: savedOn },
      entries,
      before,
    );
    return {
      previousReturnBps: allocate(account, policy).returnBps,
      previousCopy: savedOn < lastDay ? 'partial' : 'full',
      previousSavedOn: savedOn,
    };
  } catch {
    return result;
  }
}

export function report(base, now = Date.now(), month = day(now).slice(0, 7)) {
  const dir = join(base, 'reinvestment');
  const accounts = Object.fromEntries(
    routes.map((route) => [route, hold(route, month, 'unlinked')]),
  );
  const result = {
    asOf: new Date(now).toISOString(),
    month,
    mode: 'proposal-only',
    accounts,
    awaitingOwner: [],
  };
  if (existsSync(join(dir, 'STOP'))) {
    for (const route of routes) accounts[route] = hold(route, month, 'stopped');
    return result;
  }
  const deposits = new Set(),
    sellers = new Set();
  for (const expected of [undefined, ...routes]) {
    let book;
    try {
      book = readJournal(orderRoot(base, expected), expected, now);
    } catch {
      for (const route of expected ? [expected] : routes)
        accounts[route] = hold(route, month, 'unverified');
      continue;
    }
    if (!book) continue;
    const { route, entries, scope, seller } = book;
    if (
      sellers.has(seller) ||
      new Set(entries.map((e) => e.deposit)).size !== entries.length ||
      entries.some((e) => deposits.has(e.deposit))
    ) {
      for (const key of routes) accounts[key] = hold(key, month, 'conflict');
      return result;
    }
    sellers.add(seller);
    for (const e of entries) deposits.add(e.deposit);
    if (!route) {
      result.awaitingOwner.push({ source: expected ?? 'legacy', scope });
      for (const k of expected ? [expected] : routes)
        accounts[k] = hold(k, month, 'owner');
      continue;
    }
    if (accounts[route].status !== 'unlinked') {
      accounts[route] = hold(route, month, 'conflict');
      continue;
    }
    if (book.stopped) {
      accounts[route] = hold(route, month, 'stopped');
      continue;
    }
    const account = monthAccount(
      { ...accounts[route], scope, today: day(now) },
      entries,
      month,
    );
    account.status = account.confirmed ? 'conditions' : 'empty';
    Object.assign(account, previousRatio(dir, account, entries));
    accounts[route] = account;
    if (!account.confirmed) continue;
    try {
      const policy = readInput(join(dir, route + '.json'));
      if (!policy) continue;
      const proposal = allocate(account, policy);
      // paidOn is the day a payment was made, so it cannot be in the future.
      requireMatch(
        policy.committed.every(
          ({ paidOn }) => !paidOn || paidOn <= account.today,
        ),
      );
      accounts[route] = proposal;
    } catch {
      account.status = 'check-policy';
    }
  }
  return result;
}

const states = {
  owner: '入金先の名義を確認するまで保留します。',
  unlinked: '入金照合が未接続です。着金額は不明です。',
  stopped: '停止中です。',
  unverified: '名義・台帳・署名・着金を再確認してください。',
  conflict: '名義または入金明細が重複しています。照合が済むまで保留します。',
  empty: '当月の照合済み着金はありません。',
  conditions: '留保額・月上限・使える現金と事業候補の設定を待っています。',
  'check-policy': '設定の対象月・名義・金額・支払日・候補を確認してください。',
  review: '事業への再投資案です。支出前に本人の判断が必要です。',
};
const percent = (bps) => (bps / 100).toFixed(2) + '%';
const copyNotes = {
  missing: '前の月の控えがありません。前の月とは比べていません。',
  undated:
    '前の月の控えに、正しい保存日がありません。支払い済みか確かめられないため、比べていません。',
  unreadable: '前の月の控えを読めません。前の月とは比べていません。',
};
function returnLine({
  returnBps: now,
  previousReturnBps: before,
  previousCopy,
  previousSavedOn,
}) {
  return (
    '回した割合 ' +
    (now === null ? '計算できません' : percent(now)) +
    '　前の月' +
    (previousCopy === 'partial'
      ? '（' + previousSavedOn.slice(5).replace('-', '/') + ' 時点の控え）'
      : '') +
    ' ' +
    (before === null ? '計算できません' : percent(before)) +
    '　目安 ' +
    RETURN_GUIDE_BPS / 1000 +
    '割（本人の例の数字）' +
    (now !== null && before !== null && now < before ? '　下がりました' : '')
  );
}
const yen = (n) => n.toLocaleString('ja-JP') + '円';
export function render(result) {
  const when = new Date(result.asOf).toLocaleString('ja-JP', {
    timeZone: 'Asia/Tokyo',
  });
  const lines = [
    '事業への再投資　' + result.month + '　' + when + '（日本時間）',
    '試算のみ。送金・購入・発注は行いません。金額は当月の案件分です。',
  ];
  for (const a of Object.values(result.accounts)) {
    lines.push(
      '',
      '■ ' + names[a.route] + '　提案額 ' + yen(a.proposedYen),
      states[a.status],
    );
    if (a.netYen !== null)
      lines.push(
        '着金 ' +
          a.confirmed +
          '件 ' +
          yen(a.bankYen) +
          ' − 直接費 ' +
          yen(a.directYen) +
          ' ＝ ' +
          yen(a.netYen),
      );
    lines.push(returnLine(a));
    if (copyNotes[a.previousCopy]) lines.push(copyNotes[a.previousCopy]);
    if (a.status !== 'review') continue;
    lines.push(
      '返金・調整 ' +
        yen(a.adjustmentsYen) +
        '　留保 ' +
        yen(a.reserveYen) +
        '　決定済み ' +
        yen(a.committedYen),
      '月上限 ' +
        yen(a.monthLimitYen) +
        '　使える現金の上限 ' +
        yen(a.freeCashYen) +
        '　今回の予算 ' +
        yen(a.budgetYen),
      '提案後の残り（留保を含む） ' +
        yen(a.remainingYen) +
        '　増益見込み ' +
        yen(a.estimatedNetYen),
    );
    if (!a.candidates.length) lines.push('事業の候補が届くまで保留します。');
    for (const c of a.candidates)
      lines.push(
        (c.selected ? '候補　' : '見送り　') +
          c.id +
          '　費用 ' +
          yen(c.costYen) +
          '　増益見込み ' +
          yen(c.estimatedNetYen) +
          '　' +
          c.reason +
          '（' +
          c.basis +
          '）',
      );
  }
  return lines.join('\n') + '\n';
}

// Keep the month's conditions, with the day they were saved, for the next
// month's comparison.
function keepConditions(dir, { accounts, month }, savedOn) {
  for (const { route, status } of Object.values(accounts)) {
    if (status !== 'review') continue;
    const policy = readInput(join(dir, route + '.json'));
    if (policy?.month === month)
      save(
        join(dir, route + '-' + month + '.json'),
        JSON.stringify({ ...policy, savedOn }, null, 2) + '\n',
      );
  }
}

// Only for a past month the owner names: refresh its copy, nothing else.
export function refreshCopy(base, month, now = Date.now()) {
  if (!validDay(month + '-01') || month >= day(now).slice(0, 7))
    throw Error('--save の後には、過ぎた月を 2026-12 の形で書きます。');
  const dir = privateDir(join(base, 'reinvestment'));
  const result = report(base, now, month);
  keepConditions(dir, result, day(now));
  return result;
}

export function writeReport(base, now = Date.now()) {
  const dir = privateDir(join(base, 'reinvestment'));
  const result = report(base, now);
  // Files of past months are never rewritten here.
  keepConditions(dir, result, day(now));
  save(join(dir, 'latest.json'), JSON.stringify(result, null, 2) + '\n');
  save(join(dir, 'latest.txt'), render(result));
  return result;
}

if (import.meta.main) {
  process.umask(0o077);
  const base = join(homedir(), 'Library', 'Application Support', 'Noah');
  const args = process.argv.slice(2);
  if (
    args.length > (args[0] === '--save' ? 2 : 1) ||
    (args.length && !['--save', '--json'].includes(args[0]))
  )
    throw Error(
      '引数なしで確認、--json で内訳、--save で報告書を保存します。--save 2026-12 で過ぎた月の控えを更新します。',
    );
  if (args.length === 2) {
    const { accounts } = refreshCopy(base, args[1]);
    for (const { route, status } of Object.values(accounts))
      process.stdout.write(
        names[route] +
          (status === 'review'
            ? 'の控えを更新しました。'
            : 'の控えは更新していません。' + states[status]) +
          '\n',
      );
  } else if (args[0] === '--save') writeReport(base);
  else {
    const summary = report(base);
    process.stdout.write(
      args[0] === '--json'
        ? JSON.stringify(summary, null, 2) + '\n'
        : render(summary),
    );
  }
}
