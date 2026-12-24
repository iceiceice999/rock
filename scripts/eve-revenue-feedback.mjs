// Only choose between two local, reviewed recipes. No customer text, generated
// code, price, permission or funds can enter the policy from the results.
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha } from '../toolkits/noah-coconala/jobs.mjs';
import { applyAction, deliverAction } from './eve-revenue-actions.mjs';
import { digest, numeric, orderRequest, readInput, trustFor, verifiedBody } from './eve-revenue-evidence.mjs';
import { verifyEntry } from './eve-reinvestment.mjs';
import { copyPolicy, delegatedCopyReview } from './eve-revenue-unattended.mjs';
import { workerRules } from './eve-revenue-scheme.mjs';
import { NOAH_SOURCE_LIMIT } from '../lib/noah-agent-upload.ts';
import { readNoahArchive } from '../lib/noah-source-archive.ts';

const base = 'standard', alternative = 'specific-v1';
const windowSize = 50;
function check(ok) {
  if (!ok) throw Error('案件の根拠を再確認してください');
}

// Change the emphasis, never the scope or the terms. Reconstruct the same
// proposal at the pre-send check, even if the preferred recipe has changed.
export function specificOffer(offer) {
  const [price, deliverable, ...rest] = offer.message.split('\n');
  return {
    ...offer,
    scheme: { ...offer.scheme, method: alternative },
    message: [deliverable, price, ...rest].join('\n'),
  };
}

function cohort(o) {
  check(o.worker === o.scheme.key + '-' + o.scheme.variant &&
    /^[a-z]+-[a-z]+$/u.test(o.worker) && Number.isSafeInteger(o.price) && o.price > 0 &&
    Number.isInteger(o.quantity) && o.quantity >= 1 && o.quantity <= 10);
  return digest([o.worker, o.scheme.instruction, o.quantity, o.price]);
}

function evidence(root, row, r, device, trust, now) {
  const o = r.offer;
  const dir = join(root, r.id);
  check(lstatSync(dir).isDirectory() && r.device === device && row.revision === r.revision);
  const proof = (step, fields) => verifiedBody(
    readInput(join(dir, step + '.proof.json')), orderRequest(r, trust, step, fields), trust);
  const action = applyAction(r);
  const line = o.scheme.method === alternative ? 1 : 0;
  check(o.message.split('\n')[line] === 'avokadoです。' + o.unit + 'を' + o.price + '円でご提案します。');
  check(digest(action) === r.proposal);
  const approval = proof('apply', { action, requestId: r.apply, source: o.source.url });
  check(approval.allowed === true && approval.ownerApproved === true && approval.platformPermitted === true);
  // ZIP timestamps vary across time zones. Check the original signed bytes,
  // then compare the recipe as data. Never run anything from the archive.
  const file = join(dir, 'agent.zip');
  const stat = lstatSync(file);
  check(stat.isFile() && stat.size <= NOAH_SOURCE_LIMIT);
  const bytes = readFileSync(file);
  check(sha(bytes) === r.agent);
  const rules = readNoahArchive(bytes).find(item => item.name === 'agent-rules.json');
  const correction = r.checks.length === 2 ? r.checks[0].join('。') : '';
  check(digest(JSON.parse(new TextDecoder().decode(rules.bytes))) === digest(workerRules(o.scheme, correction)));
  const order = proof('order', { requestId: r.apply, proposal: r.proposal });
  if (row.state === 'declined') {
    check(!row.deposit && !r.deposit && order.status === 'declined');
    return null;
  }
  check(order.status === 'funded' && digest(order) === r.order && order.room === r.room &&
    order.gross === o.price && order.scopeAccepted && order.aiAllowed && order.redacted);
  const review = proof('review', {
    room: r.room, order: r.order, artifact: r.artifact, fields: o.scheme.acceptance,
  });
  const delivery = proof('deliver', {
    room: r.room, order: r.order, artifact: r.artifact, review: digest(review),
    requestId: r.deliver, action: deliverAction(r),
  });
  check(delivery.allowed === true && delivery.ownerApproved === true && delivery.platformPermitted === true);
  check((review.pass === true && review.humanReviewed === true) ||
    (r.delegation === digest(approval) && delivery.unattended === true && delivery.reviewPolicy === copyPolicy &&
      delegatedCopyReview(o, trust.route, approval, order, review)));
  const paid = verifyEntry(root, row, device, trust, now);
  return paid.bank - paid.direct;
}

function summary(outcomes) {
  const paid = outcomes.filter(value => value !== null);
  const net = paid.reduce((sum, value) => sum + value, 0);
  return {
    decided: outcomes.length, paid: paid.length, declined: outcomes.length - paid.length,
    netYen: net, perProposalYen: outcomes.length ? Math.floor(net / outcomes.length) : null,
  };
}

// Compare completed proposals in settlement order. Keep a control even
// after switching. A short-lived spike must not choose the next default.
function decide(group) {
  const a = summary(group.standard), b = summary(group.specific);
  const n = group.count;
  const sample = a.paid >= 3 && b.paid >= 3 && a.decided >= 5 && b.decided >= 5;
  const loss = group.lastSetback !== null && n - group.lastSetback < 5;
  const better = sample && b.netYen > 0 && !loss &&
    b.netYen * a.decided * 10 > Math.max(0, a.netYen) * b.decided * 11 &&
    (b.netYen - Math.max(...group.specific)) * a.decided >
      Math.max(0, a.netYen) * (b.decided - 1);
  const decision = (method, reason) => ({
    method, reason, standard: a, specific: b, pending: group.pending,
    preferred: better ? alternative : base,
  });
  if (a.paid < 3) return decision(base, '標準版の着金待ち');
  if (loss) return decision(base, '新版の赤字または試作失敗で標準に復帰');
  if (better) return group.assigned % 5 === 0
    ? decision(base, '標準版で再比較') : decision(alternative, '新版の利益が優位');
  if (group.pending) return decision(base, '新版の結果待ち');
  if (!sample && b.decided < 5 && group.assigned % 2 === 1) return decision(alternative, '新版を1件試す');
  return group.assigned % 5 === 4 && b.decided >= 5
    ? decision(alternative, '新版を再評価')
    : decision(base, sample ? '標準版を優先' : '比較データを収集中');
}

function emptyGroup(o) {
  return {
    worker: o.worker, quantity: o.quantity, price: o.price, count: 0, assigned: 0, lastSetback: null,
    standard: [], specific: [], pending: 0,
  };
}

export function profitFeedback(root, device, pin, rows, now) {
  const hold = reason => ({
    report: { state: 'held', reason, groups: [] },
    select: () => ({ method: base, reason }),
  });
  if (existsSync(join(root, 'STOP')) || existsSync(join(root, 'STOP-FEEDBACK')))
    return hold('利益による選択を停止中');
  if (!pin) return hold('署名元の登録待ち');
  try {
    const trust = trustFor(readInput(join(root, 'keys.json')));
    check(trust.pin === pin);
    const groups = new Map();
    const jobs = Array.from(rows(), row => ({ row, r: JSON.parse(row.record) }));
    // An old proposal may settle after newer ones. Legacy rows predate the
    // first alternative and can only contribute to the baseline.
    const settled = r => r.settledAt ?? r.acceptedAt ?? r.appliedAt ?? 0;
    jobs.sort((a, b) => settled(a.r) - settled(b.r));
    for (const { row, r } of jobs) {
      check(numeric(row.id) && row.id === r.id && row.state === r.state &&
        r.device === device && (!row.deposit || row.state === 'paid'));
      if (row.state === 'trial') continue;
      const o = r.offer;
      const key = cohort(o);
      const candidate = o.scheme.method === alternative;
      check(candidate || o.scheme.method === undefined);
      if (!groups.has(key)) groups.set(key, emptyGroup(o));
      const group = groups.get(key);
      group.assigned++;
      if (row.state === 'expired') continue;
      if (row.state === 'failed_trial') {
        if (candidate) group.lastSetback = group.count;
        continue;
      }
      if (!['paid', 'declined'].includes(row.state)) {
        if (candidate) group.pending++;
        continue;
      }
      const net = evidence(root, row, r, device, trust, now);
      group.count++;
      if (candidate && net !== null && net < 0) group.lastSetback = group.count;
      const list = candidate ? group.specific : group.standard;
      list.push(net);
      if (list.length > windowSize) list.shift();
    }
    return {
      report: { state: 'ready', windowSize, groups: Array.from(groups.values(), group => ({
        worker: group.worker, quantity: group.quantity, price: group.price, ...decide(group),
      })) },
      select(offer) {
        const group = groups.get(cohort(offer)) ?? emptyGroup(offer);
        const { method, reason, standard, specific } = decide(group);
        return { method, reason, standard, specific };
      },
    };
  } catch {
    return hold('署名・担当の版・着金の再照合が必要');
  }
}

export function feedbackText(report) {
  if (!report) return [];
  if (report.state === 'held') return ['利益による担当選択　標準版　' + report.reason];
  if (!report.groups.length) return ['利益による担当選択　実績待ち'];
  const rate = x => x.decided ? x.perProposalYen + '円／提案（着金' + x.paid + '・失注' + x.declined + '）' : '未確定';
  return [
    '利益による担当選択　各版の直近' + report.windowSize + '件まで。着金から確定直接費を控除。結果待ちは除外。',
    ...report.groups.map(g => g.worker + ' ' + g.quantity + '点 ' + g.price + '円　標準 ' + rate(g.standard) +
      '　新版 ' + rate(g.specific) + '　次回 ' + (g.method === alternative ? '新版' : '標準版') + '（' + g.reason + '）'),
  ];
}
