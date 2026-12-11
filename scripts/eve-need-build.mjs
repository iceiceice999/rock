/**
 * Eve の負の頼みを、試運転用の設計図へまとめる日次の境界
 * (task 176 §8 / task 177 §3)。
 *
 * このファイルは通信・課金・登録をしない。呼び出し側が本人限定の R2
 * 読み取り結果と台帳を渡し、ここでは既存の純粋な birth/cell 関数だけを
 * 呼ぶ。実行記録には person、本人の brief、signature を入れない。
 */

import { readFile, writeFile } from 'node:fs/promises';
import { eveNeedBuildPlan, eveNeedPlanSpecs } from '../lib/eve-need-birth.ts';
import { eveCellPlan } from '../lib/eve-need-cells.ts';

/**
 * @param {{requests?: import('../lib/eve-need-birth.ts').EveNeedRequest[], leftovers?: unknown[], leftoverDeclined?: unknown[], ledger?: unknown[], now?: number, dailyBuilds?: number}} input
 */
export function eveNeedBuildRun(input = {}) {
  const now = Number.isFinite(input.now) ? input.now : Date.now();
  const requests = Array.isArray(input.requests) ? input.requests : [];
  const plan = eveNeedBuildPlan({
    requests,
    leftovers: Array.isArray(input.leftovers) ? input.leftovers : [],
    leftoverDeclined: Array.isArray(input.leftoverDeclined) ? input.leftoverDeclined : [],
    ledger: Array.isArray(input.ledger) ? input.ledger : [],
    now,
    dailyBuilds: input.dailyBuilds,
  });
  const specs = eveNeedPlanSpecs(plan);
  const cellPlan = eveCellPlan(requests, now);
  const builds = [...plan.today, ...plan.later].filter((item) => item.action !== 'reuse');
  const run = {
    schema: 'eve-need-build-run/1',
    at: now,
    day: new Date(now).toISOString().slice(0, 10),
    todayCount: plan.today.filter((item) => item.action !== 'reuse').length,
    laterCount: plan.later.filter((item) => item.action !== 'reuse').length,
    reuseCount: plan.today.filter((item) => item.action === 'reuse').length,
    sharedCount: builds.filter((item) => item.action === 'build-shared').length,
    personalCount: builds.filter((item) => item.action === 'trial-personal').length,
    cellCount: cellPlan.length,
    requestCount: requests.length,
  };
  return { run, plan, specs, cellPlan };
}

async function main() {
  const inputPath = process.argv[2];
  const outputPath = process.argv[3] ?? process.env.EVE_NEED_BUILD_OUT;
  if (!inputPath) {
    process.stdout.write('使い方: node scripts/eve-need-build.mjs <input.json> [output.json]\n');
    return;
  }
  const input = JSON.parse(await readFile(inputPath, 'utf8'));
  const result = eveNeedBuildRun(input);
  // 設計図と個人の頼みはこのプロセスのメモリ内だけで使う。Git 外の実行記録と
  // stdout は、件数と時刻だけの集計に限定する（task 176 §8 / 177 §3）。
  const record = JSON.stringify(result.run, null, 2);
  if (outputPath) {
    await writeFile(outputPath, `${record}\n`, 'utf8');
  } else {
    process.stdout.write(`${record}\n`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
