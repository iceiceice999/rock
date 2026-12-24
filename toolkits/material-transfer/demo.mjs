#!/usr/bin/env node
import { readFileSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { experiment } from './run.mjs';

const reasons = {
  weak_response: '信号が弱い', unstable_response: '応答が安定しない',
  inaccurate_write: '書き込み誤差が大きい', policy_mismatch: '判断の再現性不足',
  readback_failed: '書き込み確認に失敗',
};
const pct = p => (100 * p).toFixed(2) + '%';

function report(data) {
  console.log('未知の応答を測って移行する数値実験  •  seed ' + data.seed);
  console.log('最初の試行  ｜  候補名は測定と選定を終えた後に表示');
  const first = data.records[0];
  for (const p of first.profiles) {
    const outcome = p.reason ? (reasons[p.reason] ?? p.reason)
      : '信号幅 ' + p.width + '  最大誤差 ' + pct(p.error);
    console.log(p.index === first.selected ? '  採用' : '      ', p.model.padEnd(11), outcome);
  }
  console.log('移行 ' + data.accepted + ' 件、見送り ' + data.refused + ' 件');
  if (data.decisions) {
    console.log('移行元を終了後、最初の光と明暗が同じかを判定  ｜  ' + data.decisions + ' 回');
    for (const [label, hits] of [['移行後', data.hits.transferred],
      ['記憶を消去', data.hits.noCue], ['学習結果を消去', data.hits.noWeights]]) {
      console.log('  ' + label + '  ' + pct(hits / data.decisions) + '  (' + hits + '件正解)');
    }
  } else {
    console.log('条件を満たす候補がないため、移行先での判定は実行していません。');
  }
}

try {
  const { values } = parseArgs({ options: {
    seed: { type: 'string', default: '42' }, runs: { type: 'string', default: '1' },
    table: { type: 'string' }, json: { type: 'boolean' }, 'reject-only': { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('node demo.mjs [--seed 42] [--runs 1] [--table sample.json | --reject-only] [--json]');
  } else {
    if (!/^\d+$/.test(values.seed) || !/^\d+$/.test(values.runs)) throw new Error('数値を指定してください。');
    let table;
    if (values.table !== undefined) {
      const info = statSync(values.table);
      if (!info.isFile() || info.size > 65536) throw new Error('測定表は64 KiB以内のファイルにしてください。');
      table = JSON.parse(readFileSync(values.table, 'utf8'));
    }
    const data = experiment(Number(values.seed), Number(values.runs), {
      rejectOnly: values['reject-only'], table,
    });
    if (values.json) console.log(JSON.stringify(data, null, 2));
    else report(data);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
