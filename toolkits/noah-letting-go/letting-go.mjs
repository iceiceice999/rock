#!/usr/bin/env node
/**
 * Command line for the Noah "letting go" agent. The same functions as the
 * local tool, for people who use only the terminal.
 *
 *   node letting-go.mjs profile                       今のわたし を見る
 *   node letting-go.mjs profile --set card.json       今のわたし を書く
 *   node letting-go.mjs look <folder...> [--model auto|ollama:<名前>|none] [--max 2000] [--download-cloud] [--json | --counts]
 *                                                     --counts は件数だけ（名前・理由・決め手・問いを出さない。手伝う人が使う）
 *   node letting-go.mjs move <reportId> <itemId,itemId...> [--confirm "move N files"]
 *   node letting-go.mjs moves <folder...>
 *   node letting-go.mjs restore <folder> <batch> [itemId,itemId...]
 *   node letting-go.mjs restore-all <folder...>           全部戻す
 *   node letting-go.mjs bench [--model <名前>] [--json]       評価の組（40 件）で判定の AI を測る
 *   node letting-go.mjs doctor [--json]                      この PC でできる事を調べる
 */
import { readFile } from 'node:fs/promises';
import { CATEGORY_LABELS } from './record.mjs';
import { modelProblem } from './tools/files.mjs';
import { countsText, loadProfile, lookOver, publicItem, reportPage, saveProfile } from './judge.mjs';
import { DEFAULT_MODEL, modelClient } from './model.mjs';
import { listMoves, moveToCandidates, restoreAll, restoreBatch } from './move.mjs';
import { DEFAULT_LIMITS } from './scan.mjs';
import { withLock } from './lock.mjs';
import { benchText, loadCases, runBench } from './bench.mjs';
import { doctorText, runDoctor } from './doctor.mjs';

function option(args, name, fallback) {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const value = args[index + 1];
  args.splice(index, 2);
  return value;
}

function flag(args, name) {
  const index = args.indexOf(name);
  if (index < 0) return false;
  args.splice(index, 1);
  return true;
}

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function printReport(report) {
  const lines = [`判定の番号: ${report.reportId}（${report.total} 件。モデル: ${report.model?.spec ?? 'なし'}）`];
  for (const row of report.summary) lines.push(`  ${row.label}: ${row.count}`);
  let current = '';
  for (const item of report.items) {
    if (item.category !== current) {
      current = item.category;
      lines.push('', `## ${CATEGORY_LABELS[current]}`);
    }
    lines.push(`- [${item.id}] ${item.rootName}/${item.rel}`, `    ${item.reason}`);
    if (item.evidence) lines.push(`    決め手:「${item.evidence}」`);
    if (item.question) lines.push(`    問い: ${item.question}`);
  }
  if (report.bundleCount) lines.push('', `まとまり ${report.bundleCount} 個は、中を見ていません（プロジェクトや保管庫は、1 つの物として残します）。`);
  if (report.cloudOnlyCount) lines.push(`雲の上だけにある ${report.cloudOnlyCount} 件は開いていません。`);
  if (report.items.length < report.total) lines.push('', `（${report.total} 件のうち ${report.items.length} 件を表示。--json で全部）`);
  process.stdout.write(`${lines.join('\n')}\n`);
}

async function main(argv) {
  const args = [...argv];
  const command = args.shift();
  if (command === 'profile') {
    const file = option(args, '--set');
    if (file) return print(await saveProfile(JSON.parse(await readFile(file, 'utf8'))));
    return print(await loadProfile());
  }
  if (command === 'look') {
    const model = option(args, '--model', DEFAULT_MODEL);
    const max = Number(option(args, '--max', String(DEFAULT_LIMITS.maxFiles)));
    if (!Number.isInteger(max) || max < 1) throw new Error('--max には、1 以上の整数を書いてください。');
    const downloadCloud = flag(args, '--download-cloud');
    const json = flag(args, '--json');
    const counts = flag(args, '--counts');
    if (!args.length) throw new Error('見るフォルダを書いてください。');
    const started = Date.now();
    const client = await modelClient(model);
    const report = await withLock(() => lookOver({
      roots: args,
      client,
      limits: { ...DEFAULT_LIMITS, maxFiles: Math.min(max, DEFAULT_LIMITS.maxFiles) },
      downloadCloud,
      onProgress: ({ done, total }) => {
        if (done % 25 === 0 || done === total) process.stderr.write(`\r${done}/${total}`);
      },
    }));
    if (report.status === 'already-running') throw new Error(report.message);
    process.stderr.write('\n');
    if (report.truncated) process.stderr.write('1 回に見る数の上限まで見ました。もう一度動かすと、続きを見ます。\n');
    if (report.modelStopped) process.stderr.write('この Mac の AI を起動してください。AI が止まったため、見分けを止めました。\n');
    if (counts) return process.stdout.write(`${countsText(report, (Date.now() - started) / 1000)}\n`);
    return json ? print(report.items.map(publicItem)) : printReport(reportPage(report, { limit: 100 }));
  }
  if (command === 'move') {
    const confirmation = option(args, '--confirm');
    const [reportId, ids] = args;
    return print(await moveToCandidates({ reportId, itemIds: String(ids ?? '').split(',').filter(Boolean), confirmation }));
  }
  if (command === 'moves') return print(await listMoves({ roots: args }));
  if (command === 'doctor') {
    const json = flag(args, '--json');
    const result = await runDoctor();
    return json ? print(result) : process.stdout.write(`${doctorText(result)}\n`);
  }
  if (command === 'bench') {
    const model = option(args, '--model');
    const json = flag(args, '--json');
    const client = await modelClient(model ? (model.startsWith('ollama:') ? model : `ollama:${model}`) : DEFAULT_MODEL);
    const result = await runBench({
      data: await loadCases(),
      client,
      onCase: (row) => process.stderr.write(`${row.id}: ${row.category}${row.seconds === null ? '' : `（${row.seconds.toFixed(1)} 秒）`}\n`),
    });
    return json ? print(result) : process.stdout.write(`${benchText(result)}\n`);
  }
  if (command === 'restore') {
    const [root, batch, ids] = args;
    return print(await restoreBatch({ root, batch, itemIds: ids ? ids.split(',') : undefined }));
  }
  if (command === 'restore-all') return print(await restoreAll({ roots: args }));
  process.stderr.write('使い方: profile | look <folder...> [--counts] | move <reportId> <ids> | moves <folder...> | restore <folder> <batch> | restore-all <folder...> | bench [--model <名前>] | doctor\n');
  process.exitCode = 2;
}

main(process.argv.slice(2)).catch((error) => {
  // A model that cannot be used is explained in plain words (codex/tasks/277 J-1, K-1).
  if (['MODEL_NOT_LOCAL', 'MODEL_MISSING', 'OLLAMA_NOT_RUNNING'].includes(error?.code)) {
    process.stderr.write(`${modelProblem(error).message}\n`);
    process.exitCode = 1;
    return;
  }
  process.stderr.write(`${error?.message ?? error}\n`);
  process.exitCode = 1;
});
