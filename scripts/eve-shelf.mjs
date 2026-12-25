#!/usr/bin/env node
// Eve のモデルの棚の道具（task 249。設計: docs/noah/model-shelf-wiring-20261211.md の 3.3・3.4・5.3・6 章）。
//
//   node --experimental-strip-types scripts/eve-shelf.mjs <命令> [引数]
//
//   check                       台帳・例題の組・測定の記録を全部確かめる
//   digest --set <名前>          例題の組の hash を 1 行で出す
//   exam --set <名前> --model <名前> --place <cloud|device> --base-url <URL> --out <file>
//        [--api-key-env <環境変数の名前>] [--allow-remote] [--measured-on <YYYY-MM-DD>]
//        [--input-usd-per-million <数> --output-usd-per-million <数>]
//                               例題の組を 1 つのモデルに解かせ、測定の記録を 1 つ書く（台帳は書き換えない）
//   apply --month <YYYY-MM> --record <file> [--record <file> …]
//                               測定の記録を、その月の台帳の行の exam へ写す
//   close --from <YYYY-MM> --to <YYYY-MM> [--shadow-rows <file>] [--records-dir <dir>]
//                               前の月の台帳から、次の月の台帳を作る（表 eve_step_shadow から書き出した行を読む）
//        [--build-rows <file>]  Eve が作り終えた成績（表 eve_build_results から書き出した行）も数える
//   影の計算のまとめは、審査者の口 GET /api/noah/step-shadow（task 247・PR #268）が同じ表を出す。
//
//   どの命令も --data-dir <dir> で、data/ の代わりの置き場を使える（試験用）。
//
// 中身の計算は全部 lib/ の純関数。ここは file の読み書きと通信だけ。
// 鍵は環境変数の名前で受け取る。鍵そのものを引数で受け取らない。鍵を出力にも記録にも出さない。
// 自分の端末（127.0.0.1・localhost・[::1]）以外へは、--allow-remote を付けた時だけ、https: でだけ送る。
import { parseArgs } from 'node:util';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readShelfLedger, shelfDigest, shelfDateJst, shelfRealDate, SHELF_REF, SHELF_MONTH } from '../lib/eve-shelf-ledger.ts';
import { readShelfOwnTraining, shelfOwnProblems } from '../lib/eve-shelf-own.ts';
import { readShelfExamSet, readShelfExamRecord, runShelfExam, EVE_SHELF_EXAM_RULES } from '../lib/eve-shelf-exam.ts';
import { closeShelfMonth, shelfBuildSample, shelfMonthSample } from '../lib/eve-shelf-month.ts';
import { eveCloudCostMilliYen } from '../lib/eve-step-shadow.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_REASONING_MODEL, NOAH_CLOUD_YEN_PER_USD, noahCloudNeurons } from '../lib/noah-cloud-contract.ts';
import { isNoahUnfilteredModelName } from '../lib/noah-model-catalog.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CURRENT_TS = join(ROOT, 'lib', 'eve-shelf-current.ts');
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const TIMEOUT_MS = 120_000;

const USAGE = `使い方: node --experimental-strip-types scripts/eve-shelf.mjs <命令> [引数]
  check
  digest --set <名前>
  exam --set <名前> --model <名前> --place <cloud|device> --base-url <URL> --out <file> [--api-key-env <環境変数の名前>] [--allow-remote] [--measured-on <YYYY-MM-DD>] [--input-usd-per-million <数> --output-usd-per-million <数>]
  apply --month <YYYY-MM> --record <file> [--record <file> …]
  close --from <YYYY-MM> --to <YYYY-MM> [--shadow-rows <file>] [--build-rows <file>] [--records-dir <dir>]
  （どの命令も --data-dir <dir> で data/ の代わりの置き場を使える）`;

class UsageError extends Error {}
class Stop extends Error {}

const OPTIONS = {
  check: {},
  digest: { set: { type: 'string' } },
  exam: {
    set: { type: 'string' }, model: { type: 'string' }, place: { type: 'string' }, 'base-url': { type: 'string' }, out: { type: 'string' },
    'api-key-env': { type: 'string' }, 'allow-remote': { type: 'boolean' }, 'measured-on': { type: 'string' },
    'input-usd-per-million': { type: 'string' }, 'output-usd-per-million': { type: 'string' },
  },
  apply: { month: { type: 'string' }, record: { type: 'string', multiple: true } },
  close: { from: { type: 'string' }, to: { type: 'string' }, 'shadow-rows': { type: 'string' }, 'build-rows': { type: 'string' }, 'records-dir': { type: 'string' } },
};

const need = (values, name) => {
  if (typeof values[name] !== 'string' || values[name] === '') throw new UsageError(`--${name} が要ります。`);
  return values[name];
};
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const writeJson = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
const jsonFiles = (dir) => (existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith('.json')).sort() : []);

function dirs(dataDir) {
  const data = resolve(dataDir ?? join(ROOT, 'data'));
  return { ledgers: join(data, 'eve-model-shelf'), exams: join(data, 'eve-shelf-exams'), records: join(data, 'eve-shelf-exams', 'records'), training: join(data, 'eve-shelf-own-training.json') };
}
function setName(name) {
  if (!SHELF_REF.test(name)) throw new UsageError('--set は、例題の組の名前（小文字の英数字とハイフン）にしてください。');
  return name;
}
function monthName(name, label) {
  if (!SHELF_MONTH.test(name)) throw new UsageError(`${label} は YYYY-MM にしてください。`);
  return name;
}
async function loadSet(d, name) {
  const path = join(d.exams, `${setName(name)}.json`);
  if (!existsSync(path)) throw new Stop(`例題の組「${name}」がありません。`);
  const raw = readJson(path);
  return { raw, set: readShelfExamSet(raw), sha256: await shelfDigest(raw) };
}
async function loadAllSets(d) {
  const out = [];
  for (const file of jsonFiles(d.exams)) out.push(await loadSet(d, file.slice(0, -5)));
  return out;
}
/** 表 eve_step_shadow から書き出した行。行の配列か、wrangler d1 execute --json の形（[{ "results": [行…] }]）。 */
function loadShadowRows(path) {
  const value = readJson(path);
  if (!Array.isArray(value)) throw new Stop('--shadow-rows の file は、行の配列か、wrangler d1 execute --json の形にしてください。');
  return value.flatMap((item) => (item && typeof item === 'object' && Array.isArray(item.results) ? item.results : [item]));
}

/** Eve が作り終えた成績（表 eve_build_results）から書き出した行を、月の締めが数える形にする。file の形は --shadow-rows と同じ。 */
function loadBuildSamples(path) {
  if (!path) return [];
  const value = readJson(resolve(path));
  if (!Array.isArray(value)) throw new Stop('--build-rows の file は、行の配列か、wrangler d1 execute --json の形にしてください。');
  const rows = value.flatMap((item) => (item && typeof item === 'object' && Array.isArray(item.results) ? item.results : [item]));
  const samples = rows.map(shelfBuildSample).filter(Boolean);
  if (rows.length !== samples.length) console.error(`数えなかった成績の行: ${rows.length - samples.length} 行（工程か実費の無い行・端末の行・形の合わない行）。`);
  return samples;
}

async function check(d) {
  const problems = [];
  const sets = new Map();
  for (const file of jsonFiles(d.exams)) {
    try {
      const loaded = await loadSet(d, file.slice(0, -5));
      if (loaded.set.id !== file.slice(0, -5)) problems.push(`${file}: ファイル名と id（${loaded.set.id}）が違います。`);
      sets.set(loaded.set.id, loaded);
    } catch (error) { problems.push(`${file}: ${error.message}`); }
  }
  for (const file of jsonFiles(d.records)) {
    try { readShelfExamRecord(readJson(join(d.records, file))); } catch (error) { problems.push(`records/${file}: ${error.message}`); }
  }
  // 自社の専門家の、学習に使ったデータの出どころ。file が無い時は 0 件として扱う（自社の行があれば、下で止まる）。
  let training = [];
  try { if (existsSync(d.training)) training = readShelfOwnTraining(readJson(d.training)); } catch (error) { problems.push(`eve-shelf-own-training.json: ${error.message}`); }
  const currentText = existsSync(CURRENT_TS) ? readFileSync(CURRENT_TS, 'utf8') : '';
  for (const file of jsonFiles(d.ledgers)) {
    try {
      const ledger = readShelfLedger(readJson(join(d.ledgers, file)));
      if (`${ledger.month}.json` !== file) problems.push(`${file}: ファイル名と month（${ledger.month}）が違います。`);
      problems.push(...shelfOwnProblems(ledger, training).map((problem) => `${file}: ${problem}`));
      for (const step of ledger.steps) {
        const set = sets.get(step.examSet);
        if (!set) problems.push(`${file}: 工程「${step.stepRef}」の例題の組「${step.examSet}」がありません。`);
        else if (set.sha256 !== step.examSetSha256) problems.push(`${file}: 工程「${step.stepRef}」の examSetSha256 が、今の例題の組「${step.examSet}」の hash（${set.sha256}）と違います。`);
        else if (set.set.stepRef !== step.stepRef) problems.push(`${file}: 例題の組「${step.examSet}」の工程が「${step.stepRef}」と違います。`);
      }
    } catch (error) { problems.push(`${file}: ${error.message}`); }
    if (!currentText.includes(`'${file}'`)) problems.push(`lib/eve-shelf-current.ts に、${file} の読み込みがありません。`);
  }
  if (problems.length) throw new Stop(problems.join('\n'));
  console.log(`ok: 台帳 ${jsonFiles(d.ledgers).length} 個・例題の組 ${sets.size} 個・測定の記録 ${jsonFiles(d.records).length} 個`);
}

function positive(value, label) {
  const n = Number(value);
  if (value === undefined || !Number.isFinite(n) || n < 0) throw new UsageError(`${label} は 0 以上の数にしてください。`);
  return n;
}
const count = (n) => (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null);

async function exam(d, values) {
  const name = need(values, 'set'), model = need(values, 'model'), place = need(values, 'place'), baseUrl = need(values, 'base-url'), out = need(values, 'out');
  if (!['cloud', 'device'].includes(place)) throw new UsageError('--place は cloud か device にしてください。');
  // 制限の少ないモデルは測らない。
  if (isNoahUnfilteredModelName(model)) throw new Stop(`「${model.slice(0, 80)}」は、制限の少ないモデルです。測りません。`);
  let url;
  try { url = new URL(baseUrl); } catch { throw new UsageError('--base-url を URL として読めません。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Stop('--base-url は、利用者名や鍵の無い http: か https: の URL にしてください。');
  const local = LOCAL_HOSTS.has(url.hostname);
  if (!local && !values['allow-remote']) throw new Stop(`自分の端末（127.0.0.1・localhost・[::1]）以外の「${url.hostname}」へは、--allow-remote を付けた時だけ送ります。何も送っていません。`);
  if (!local && url.protocol !== 'https:') throw new Stop('遠くの送り先は https: だけにしてください。何も送っていません。');
  const keyName = values['api-key-env'];
  let key = null;
  if (keyName !== undefined) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(keyName)) throw new UsageError('--api-key-env は、環境変数の名前にしてください。');
    key = process.env[keyName];
    if (!key) throw new Stop(`環境変数 ${keyName} が空です。何も送っていません。`);
  }
  const inputRate = values['input-usd-per-million'], outputRate = values['output-usd-per-million'];
  if ((inputRate === undefined) !== (outputRate === undefined)) throw new UsageError('--input-usd-per-million と --output-usd-per-million は、両方そろえて付けてください。');
  const rates = inputRate === undefined ? null : { input: positive(inputRate, '--input-usd-per-million'), output: positive(outputRate, '--output-usd-per-million') };
  const measuredOn = values['measured-on'] !== undefined ? shelfRealDate(values['measured-on'], '--measured-on') : shelfDateJst(Date.now());

  const { set, sha256 } = await loadSet(d, name);
  const endpoint = `${url.origin}${url.pathname.replace(/\/+$/, '')}/chat/completions`;
  const headers = { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) };
  const infer = async (messages) => {
    const response = await fetch(endpoint, {
      method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({ model, messages, temperature: 0, max_tokens: EVE_SHELF_EXAM_RULES.maxOutputTokens, stream: false }),
    });
    if (!response.ok) { await response.body?.cancel(); throw new Error(`HTTP ${response.status}`); }
    const reply = await response.json();
    const choice = reply?.choices?.[0];
    if (typeof choice?.message?.content !== 'string') throw new Error('本文がありません。');
    return { content: choice.message.content, finish: typeof choice.finish_reason === 'string' ? choice.finish_reason : 'unknown', inputTokens: count(reply?.usage?.prompt_tokens), outputTokens: count(reply?.usage?.completion_tokens) };
  };
  const costOf = (answers) => {
    if (answers.some((a) => a.inputTokens === null || a.outputTokens === null)) return null;
    const input = answers.reduce((sum, a) => sum + a.inputTokens, 0), output = answers.reduce((sum, a) => sum + a.outputTokens, 0);
    if (model === NOAH_CLOUD_MODEL || model === NOAH_CLOUD_REASONING_MODEL) {
      // 円への直し方は PR #268 の関数（決め 3）。
      const neurons = answers.reduce((sum, a) => sum + noahCloudNeurons(a.inputTokens, a.outputTokens, model), 0);
      return eveCloudCostMilliYen({ inputTokens: input, outputTokens: output, neurons });
    }
    if (!rates) return null;
    // 100 万トークンあたりのドル × トークン ÷ 100 万 × 円 × 1,000 = 円の 1,000 分の 1。小数の誤差で 1 増えないよう、6 桁で丸めてから切り上げる。
    return Math.ceil(Number((((input * rates.input + output * rates.output) * NOAH_CLOUD_YEN_PER_USD) / 1000).toFixed(6)));
  };
  const record = await runShelfExam({ set, setSha256: sha256, modelRef: model, place, measuredOn, infer, now: () => performance.now(), costOf });
  writeJson(resolve(out), record);
  console.log(`${record.examSet} ${record.modelRef}: ${record.passed}/${record.total} 通過。記録: ${resolve(out)}`);
}

async function apply(d, values) {
  const month = monthName(need(values, 'month'), '--month');
  const files = values.record ?? [];
  if (files.length === 0) throw new UsageError('--record が 1 つ以上要ります。');
  const path = join(d.ledgers, `${month}.json`);
  if (!existsSync(path)) throw new Stop(`${month} の台帳がありません。`);
  const ledger = readShelfLedger(readJson(path));
  const problems = [];
  const copies = [];
  for (const file of files) {
    try {
      const raw = readJson(resolve(file));
      const record = readShelfExamRecord(raw);
      const step = ledger.steps.find((s) => s.examSet === record.examSet);
      if (!step) { problems.push(`${file}: 例題の組「${record.examSet}」は、この台帳の工程にありません。`); continue; }
      const current = await loadSet(d, record.examSet);
      if (record.examSetSha256 !== current.sha256) { problems.push(`${file}: 記録の例題の組の hash が、今の例題の組の hash と違います。写しません。`); continue; }
      if (step.examSetSha256 !== current.sha256) { problems.push(`${file}: 台帳の工程「${step.stepRef}」の hash が古いままです。先に台帳を直してください。`); continue; }
      const ids = current.set.designs.flatMap((design) => design.items.map((item) => item.id));
      if (record.total !== ids.length || record.items.length !== ids.length || ids.some((id, i) => record.items[i].id !== id)) { problems.push(`${file}: ${ids.length} 問の結果がそろっていません。写しません。`); continue; }
      const row = ledger.rows.find((r) => r.stepRef === step.stepRef && r.modelRef === record.modelRef && r.place === record.place);
      if (!row) { problems.push(`${file}: 台帳に、工程「${step.stepRef}」・モデル「${record.modelRef}」・場所「${record.place}」の行がありません。行は人が足します。`); continue; }
      copies.push({ row, exam: { examSet: record.examSet, examSetSha256: record.examSetSha256, recordSha256: await shelfDigest(raw), measuredOn: record.measuredOn, passed: record.passed, total: record.total, medianMs: record.medianMs, costMilliYen: record.costMilliYen } });
    } catch (error) { problems.push(`${file}: ${error.message}`); }
  }
  if (problems.length) throw new Stop(problems.join('\n') + '\n台帳は書き換えていません。');
  for (const { row, exam: value } of copies) row.exam = value;
  const next = readShelfLedger(JSON.parse(JSON.stringify(ledger)));
  writeJson(path, next);
  console.log(`${month}.json に ${copies.length} 件の測定を写しました。`);
}

async function close(d, values) {
  const from = monthName(need(values, 'from'), '--from'), to = monthName(need(values, 'to'), '--to');
  const source = join(d.ledgers, `${from}.json`), target = join(d.ledgers, `${to}.json`);
  if (!existsSync(source)) throw new Stop(`${from} の台帳がありません。`);
  if (existsSync(target)) throw new Stop(`${to}.json はもうあります。書いていません。`);
  const previous = readShelfLedger(readJson(source));
  const examSets = (await loadAllSets(d)).map(({ set, sha256 }) => ({ id: set.id, stepRef: set.stepRef, sha256 }));
  const recordsDir = values['records-dir'] ? resolve(values['records-dir']) : d.records;
  const records = [];
  for (const file of jsonFiles(recordsDir)) {
    const raw = readJson(join(recordsDir, file));
    records.push({ record: readShelfExamRecord(raw), sha256: await shelfDigest(raw) });
  }
  const rows = values['shadow-rows'] ? loadShadowRows(resolve(values['shadow-rows'])) : [];
  const samples = rows.map(shelfMonthSample).filter(Boolean);
  if (rows.length !== samples.length) console.error(`読めなかった行: ${rows.length - samples.length} 行（工程・モデル・実費の無い行と、形の合わない行）。`);
  const next = closeShelfMonth({ previous, toMonth: to, examSets, records, samples: [...samples, ...loadBuildSamples(values['build-rows'])] });
  writeJson(target, next);
  console.log(`${to}.json を作りました。lib/eve-shelf-current.ts の読み込みの一覧に 1 行足してください。`);
}

async function main(argv) {
  const [command, ...rest] = argv;
  if (!command || !Object.hasOwn(OPTIONS, command)) throw new UsageError(command ? `知らない命令「${String(command).slice(0, 40)}」です。` : '命令が要ります。');
  let values;
  try {
    ({ values } = parseArgs({ args: rest, options: { ...OPTIONS[command], 'data-dir': { type: 'string' } }, strict: true, allowPositionals: false }));
  } catch (error) { throw new UsageError(error.message); }
  const d = dirs(values['data-dir']);
  if (command === 'check') return check(d);
  if (command === 'digest') { console.log((await loadSet(d, need(values, 'set'))).sha256); return; }
  if (command === 'exam') return exam(d, values);
  if (command === 'apply') return apply(d, values);
  return close(d, values);
}

main(process.argv.slice(2)).then(
  () => { process.exitCode = 0; },
  (error) => {
    if (error instanceof UsageError) { console.error(error.message + '\n\n' + USAGE); process.exitCode = 2; return; }
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  },
);
