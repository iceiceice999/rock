// Business planning only. The journal alone records verified payments.
import { COCONALA_DESK_POLICY as policy, proposalWinRate } from '../lib/sky-gig-desk.ts';
import { join } from 'node:path';
import { day, readInput, save } from './eve-revenue-evidence.mjs';
import { feedbackText } from './eve-revenue-feedback.mjs';
import { progressText } from './eve-revenue-unattended.mjs';
import { servicePlan } from './eve-revenue-scheme.mjs';

export const monthlyTarget = 700_000;

export function quote(estimate, quantity) {
  const winRate = proposalWinRate();
  const saleCost = policy.ownerMinuteValueYen *
    (policy.ownerMinutesPerOrder + Math.ceil(policy.ownerMinutesPerProposal / winRate));
  const unitCost = estimate.minutes * estimate.minuteYen + estimate.work;
  const { platformFeeBps: feeBps, reserveBps } = policy;
  const minimum = (saleCost + unitCost + policy.minimumMarginYen) * 10000 /
    (10000 - feeBps - reserveBps);
  const price = quantity * Math.max(estimate.price, Math.ceil(minimum / 500) * 500);
  const projected = price - saleCost - quantity * unitCost -
    Math.ceil(price * feeBps / 10000) - Math.ceil(price * reserveBps / 10000);
  return { price, projected, assumptions: { winRate, saleCost, unitCost, feeBps, reserveBps } };
}

export function monthlyPlan(now, basis, usedToday) {
  const [year, month, date] = day(now).split('-').map(Number);
  const daysLeft = new Date(Date.UTC(year, month, 0)).getUTCDate() - date + 1;
  const available = Math.max(0, daysLeft * policy.dailyProposalLimit - usedToday);
  const { estimate } = servicePlan('copy');
  const scenarios = [10, 8, 1].map(quantity => {
    const { price, projected, assumptions } = quote(estimate, quantity);
    const orders = Math.ceil(basis / projected);
    const proposals = Math.ceil(orders / assumptions.winRate);
    const minutes = proposals * policy.ownerMinutesPerProposal +
      orders * (policy.ownerMinutesPerOrder + quantity * estimate.minutes);
    return {
      quantity, price, projected, orders, proposals, minutes,
      daily: Math.ceil(proposals / daysLeft), overLimit: proposals > available,
    };
  });
  return { daysLeft, available, basis, assumptions: quote(estimate, 1).assumptions, scenarios };
}

// Keep the last 100 distinct referrals across hourly refreshes, not the ads.
export function rememberLeads(root, leads, now) {
  const file = join(root, 'development.json');
  const previous = readInput(file) ?? [];
  const ids = new Set(leads.map(item => item.id));
  const known = new Set(previous.map(item => item.id));
  const records = [
    ...leads.map(({ id, ceiling, applicants }) => ({
      id, ceiling, applicants, observedAt: now, url: 'https://coconala.com/requests/' + id,
    })),
    ...previous.filter(item => !ids.has(item.id)),
  ].slice(0, 100);
  save(file, JSON.stringify(records, null, 2) + '\n');
  return [...ids].filter(id => !known.has(id));
}

const yen = value => value.toLocaleString('ja-JP') + '円';
export function monthlyText(report, now) {
  const { plan, discovery: scan, jobs } = report;
  const { feeBps, reserveBps, winRate, unitCost, saleCost } = plan.assumptions;
  const ready = jobs.filter(job => job.state === 'proposal' &&
    !(report.unattended && report.held.some(h => h.id === job.id)));
  const lines = [
    report.month + '　案件の月次報告　' + new Date(now).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }) + ' JST',
    '目標　' + yen(report.target) + '（手数料控除後の着金から確定直接費を引く）',
    report.linked
      ? '登録台帳の照合分のみ（現在の接続や口座残高は別途確認） ' + report.confirmed + '件　差引 ' + yen(report.net) + '　残り ' + yen(report.gap)
      : '入金照合が未接続。実額と残額は不明のため、試算は目標全額で計算。',
    scan?.error ?? (scan
      ? '今回の一覧 ' + scan.scanned + '件　分野が一致 ' + scan.candidates + '件　詳細取得失敗 ' + scan.failures.length + '件　新規登録 ' + report.added.length + '件'
      : '今回は検索なし'),
    ...(report.unattended ? progressText(report) : []),
    ...(report.cardputer ? ['本体への転送　' + report.cardputer] : []),
    '提案の確認待ち ' + ready.length + '件　処理保留 ' + report.held.length + '件',
    ...feedbackText(report.feedback),
    ...ready.map(job => 'https://coconala.com/requests/' + job.id + '　' + yen(job.price) + '　' + job.id + '/proposal.txt'),
    '開発の個別見積候補 ' + (scan?.development?.length ?? 0) + '件（一覧のみ。本文、対象範囲、納期、利用条件は未確認）',
    report.leadHistoryHeld ? '候補の履歴保存を保留' : '過去の開発候補は development.json に最大100件。受付状況は原文で再確認。',
    ...(scan?.development ?? []).map(lead => 'https://coconala.com/requests/' + lead.id +
      '　応募' + lead.applicants + '人　' + (lead.ceiling ? '表示予算上限 ' + yen(lead.ceiling) : '予算要確認')),
    ...report.skipped.map(item => '見送り #' + item.id + '　' + item.reasons.join('。')),
    '',
    '商品名とコピーの試算　商品点数を明示した募集が必要。各行は別々の仮定。',
    '受注率 ' + winRate * 100 + '%、手数料 ' + feeBps / 100 + '%、予備費 ' + reserveBps / 100 +
      '%、制作と確認 ' + yen(unitCost) + '/点、営業 ' + yen(saleCost) + '/件。税と固定費は別。',
    '今日を含めて残り' + plan.daysLeft + '日。応募規則上の残り枠は最大' + plan.available +
      '件。募集数、受注、納品、月内着金は未確定。',
    ...plan.scenarios.map(s =>
      s.quantity + '点　' + yen(s.price) + '/件　差引見込 ' + yen(s.projected) +
      '/件　必要 ' + s.orders + '受注・' + s.proposals + '提案（1日約' + s.daily +
      '件）　確認と営業 ' + Math.ceil(s.minutes / 60) + '時間' + (s.overLimit ? '　応募上限超過' : '')),
    '',
  ];
  return lines.join('\n');
}
