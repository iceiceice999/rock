#!/usr/bin/env node
// 稼ぎ方の設計図ごとに「本人が触る工程の数」を数える（作業票 294。設計は docs/noah/dove-and-registration-20261214.md の 7.3）。
// 今（印が auto ではない工程）と、委任状（段）と手と決まりで auto に変わった後の数、残る理由の内訳を出す。読むだけで、何も実行しない。
//
// 使い方: node --experimental-strip-types scripts/noah-blueprint-touch.mjs [--json] [--level document] [--hands a,b,c] [--route own] [--ack-silent] [--today 2026-12-14]
//   既定: 段は document（本人確認の書類まで渡す）、手は今ある 3 つ（NOAH_TOUCH_HANDS_NOW）、道はその売り場で今使える道の最初、同意の仮定は無し、今日は UTC の日付。
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { NOAH_TOUCH_HANDS_NOW, NOAH_TOUCH_WHY_LABELS, noahBlueprintTouch, noahBlueprints } from '../lib/noah-business.ts';

const WHYS = /** @type {const} */ (['rule', 'live', 'no-hand', 'judgment']);

/** 全部の設計図を数える。同じ入力なら、いつも同じ答え。 */
export function touchReport({ level = 'document', hands = NOAH_TOUCH_HANDS_NOW, route, ackSilent = false, today }) {
  const options = { level, hands: new Set(hands), ...(route ? { route } : {}), ackSilent, today };
  const rows = noahBlueprints().map((b) => {
    const t = noahBlueprintTouch(b, options);
    const why = Object.fromEntries(WHYS.map((w) => [w, t.left.filter((l) => l.why === w).length]));
    return { id: b.id, label: b.label, now: t.now, after: t.after, why, left: t.left };
  });
  const why = Object.fromEntries(WHYS.map((w) => [w, rows.reduce((sum, r) => sum + r.why[w], 0)]));
  // 「手がまだ無い」で残る工程を、工程の名前（id）ごとに数える。多い順が、次に作る手の順。
  const noHand = new Map();
  for (const r of rows) for (const l of r.left) if (l.why === 'no-hand') {
    const hit = noHand.get(l.step) ?? { step: l.step, reason: l.reason, blueprints: 0 };
    hit.blueprints++;
    noHand.set(l.step, hit);
  }
  const nextHands = [...noHand.values()].sort((a, b) => b.blueprints - a.blueprints || a.step.localeCompare(b.step)).slice(0, 10);
  const total = { blueprints: rows.length, now: rows.reduce((sum, r) => sum + r.now, 0), after: rows.reduce((sum, r) => sum + r.after, 0), why, zero: rows.filter((r) => r.after === 0).length };
  return { schema: 'noah-blueprint-touch/1', options: { level, hands: [...options.hands].sort((a, b) => a.localeCompare(b)), route: route ?? null, ackSilent, today }, total, nextHands, rows };
}

export function touchText(report) {
  const why = (w) => WHYS.map((k) => `${NOAH_TOUCH_WHY_LABELS[k]} ${w[k]}`).join('・');
  const lines = report.rows.map((r) => `${r.id}\t今 ${r.now} → 委任の後 ${r.after}\t${why(r.why)}`);
  const t = report.total;
  return [
    ...lines,
    '',
    `合計（設計図 ${t.blueprints}）: 今 ${t.now} → 委任の後 ${t.after}（減る ${t.now - t.after}）。触る工程が 0 の設計図: ${t.zero}`,
    `残る理由: ${why(t.why)}`,
    `前提: 段 ${report.options.level}・手 ${report.options.hands.join(', ') || '無し'}・道 ${report.options.route ?? '売り場の最初'}・同意の仮定 ${report.options.ackSilent ? 'あり' : '無し'}・今日 ${report.options.today}`,
    '「手がまだ無い」が多い工程（次に作る手の順）:',
    ...report.nextHands.map((h, i) => `  ${i + 1}. ${h.step}（設計図 ${h.blueprints}）: ${h.reason}`),
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values } = parseArgs({ options: { json: { type: 'boolean' }, level: { type: 'string' }, hands: { type: 'string' }, route: { type: 'string' }, 'ack-silent': { type: 'boolean' }, today: { type: 'string' } } });
  const level = values.level ?? 'document';
  if (!['none', 'contact', 'payout', 'document'].includes(level)) throw Error(`--level は none・contact・payout・document のどれか（${level}）`);
  if (values.route && !['company', 'agent', 'own'].includes(values.route)) throw Error(`--route は company・agent・own のどれか（${values.route}）`);
  const report = touchReport({
    level,
    hands: values.hands === undefined ? NOAH_TOUCH_HANDS_NOW : values.hands.split(',').map((h) => h.trim()).filter(Boolean),
    route: values.route,
    ackSilent: !!values['ack-silent'],
    today: values.today ?? new Date().toISOString().slice(0, 10),
  });
  process.stdout.write(`${values.json ? JSON.stringify(report, null, 2) : touchText(report)}\n`);
}
