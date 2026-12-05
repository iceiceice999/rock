#!/usr/bin/env node
// 公開の判定の記録（1 枚）を作る。監査（Codex チャット 215、2026-11-26）の 1 番。説明は docs/noah/launch-record.md。
//
// 使い方（リポジトリの根で）:
//   npm run noah:launch:record -- [--state=<file>]... [--wake-log=<file>]... [--entries=<file>] [--ci=<file> | --fetch-ci] [--ci-pending=<理由>] [--json] [--out=<file>]
//     --state     審査者で GET /api/noah/intake?state=1 を開いて保存した JSON（G2・G4 の同じ接続先・切り替えの今の値）。何回分でも渡せる。
//     --wake-log  巡回を起こす Worker の記録の書き出し（Workers Logs の JSON・`wrangler tail --format json` の行）。何個でも渡せる（重なった行は 1 つにする）。
//     --entries   ノエルの記入（版・配備の ID・本番の migration・切り替えの値・G の合否と承認・D5〜D7）。形は docs/noah/launch-record.md の 2 章。
//     --ci        GitHub の check-runs の応答（gh api repos/<owner>/<repo>/commits/<sha>/check-runs）を保存した JSON。
//     --fetch-ci  その場で gh api を呼んで読む（読むだけ）。
//     --ci-pending CI の結果が無い理由（例「push の権限が戻った後に CI で」）。G3 の欄に「未（理由）」と出す。
//     --json      記録を JSON で出す（既定は 1 枚の Markdown）。
//     --out       書き出す先（無ければ標準出力）。本番の値を書いた記録は、Git の外に置くか、PR に貼る。
//
// 決まり: 読むだけ。本番・Cloudflare・D1 へは何も送らない（--fetch-ci だけが GitHub を読む）。鍵の値は、受け取っても記録に書かない。
// 埋めるのは、リポジトリ・CI・渡したファイルから分かる所だけ。分からない所は「ノエルの番」と書く。
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { NOAH_LAUNCH_EVIDENCE, noahLaunchRecord, noahLaunchRecordMarkdown } from '../lib/noah-launch-record.ts';
import { noahMergeWakeLogs, noahWakeRecords } from '../lib/noah-patrol-record.ts';
import { NOAH_REPORT_CONTACT } from '../lib/noah-bot-notice.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { parseNoahTeikibinFlags } from '../lib/noah-teikibin.ts';
import { NOAH_SHELF_FLAG_NAMES, parseNoahShelfFlags } from '../lib/noah-shelf.ts';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** 切り替えの表。コードの既定は、空の環境変数を本物の読み方に通して決める（書き写さない）。 */
export function noahLaunchSwitches() {
  const flags = parseNoahFlags({}), teikibin = parseNoahTeikibinFlags({}), shelf = parseNoahShelfFlags({});
  const launch = 'lib/noah-flags.ts の parseNoahFlags';
  return [
    { name: 'NOAH_PATROL_ENABLED', meaning: '巡回（台帳の読み取りと握手。合図の終わりの後始末も）', open: flags.patrol, reader: launch },
    { name: 'NOAH_INTAKE_PUBLIC', meaning: '取り込んだ一覧と詳細を、誰にでも見せる', open: flags.intakePublic, reader: launch },
    { name: 'NOAH_ASK_FORM', meaning: '接続と依頼を、誰にでも許す（一覧も開いている時だけ）', open: flags.askForm, reader: launch },
    { name: 'NOAH_PROBE_L2', meaning: 'Noah が自動で道具を呼ぶ見本（D4。ローンチは閉）', open: flags.probeL2, reader: launch },
    { name: 'NOAH_MODEL_RELAY', meaning: '1 文で頼む（off か test。ローンチは off）', open: flags.modelRelay, reader: launch },
    { name: 'NOAH_TEIKIBIN', meaning: '定期便', open: teikibin.open, reader: 'lib/noah-teikibin.ts の parseNoahTeikibinFlags' },
    { name: NOAH_SHELF_FLAG_NAMES.shelfPublic, meaning: '入口の棚を、誰にでも見せる', open: shelf.shelfPublic, reader: 'lib/noah-shelf.ts の parseNoahShelfFlags' },
    { name: NOAH_SHELF_FLAG_NAMES.trial, meaning: '300 人の試行の、経路の札と報告を受け付ける', open: shelf.trial, reader: 'lib/noah-shelf.ts の parseNoahShelfFlags' },
    { name: NOAH_SHELF_FLAG_NAMES.planLimits, meaning: 'つなげる数を、料金ごとにする', open: shelf.planLimits, reader: 'lib/noah-shelf.ts の parseNoahShelfFlags' },
  ];
}

/** 出典の試験の行の番号を探す（題が、test( のある行に、そのまま書いてある所）。見つからなければ null。 */
export function noahLaunchEvidence(root = ROOT) {
  return NOAH_LAUNCH_EVIDENCE.map((item) => {
    const file = resolve(root, item.path);
    if (!existsSync(file)) return { ...item, line: null };
    const index = readFileSync(file, 'utf8').split('\n').findIndex((line) => /\btest\(/.test(line) && line.includes(item.title));
    return { ...item, line: index < 0 ? null : index + 1 };
  });
}

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const gitOrNull = (root, ...args) => { try { return git(root, ...args); } catch { return null; } };

/** リポジトリから分かる事（git・migration の journal・D8 の宛先・切り替えの既定・出典の試験）。 */
export function noahLaunchRepoFacts(root = ROOT) {
  const head = git(root, 'rev-parse', 'HEAD'), tree = git(root, 'rev-parse', 'HEAD^{tree}');
  const branch = gitOrNull(root, 'rev-parse', '--abbrev-ref', 'HEAD');
  const main = gitOrNull(root, 'rev-parse', '--verify', '-q', 'origin/main');
  const journal = (dir) => JSON.parse(readFileSync(resolve(root, dir, 'meta/_journal.json'), 'utf8')).entries;
  const canonical = journal('drizzle-main'), mirror = journal('drizzle');
  return {
    head, tree, branch: branch === 'HEAD' ? null : branch, committedAt: gitOrNull(root, 'log', '-1', '--format=%cI'),
    main: main ? { sha: main, same: main === head } : null,
    migrations: canonical.map((entry) => ({ tag: entry.tag, when: entry.when })), mirrorsEqual: isDeepStrictEqual(canonical, mirror),
    contact: NOAH_REPORT_CONTACT?.label ?? null,
    switches: noahLaunchSwitches(),
    evidence: noahLaunchEvidence(root),
  };
}

/** check-runs の応答を、記録が使う形にする。 */
export function noahLaunchCiRuns(json) {
  const runs = Array.isArray(json?.check_runs) ? json.check_runs : [];
  return runs.map((run) => ({ name: String(run.name ?? ''), status: String(run.status ?? ''), conclusion: run.conclusion == null ? null : String(run.conclusion), headSha: String(run.head_sha ?? ''), completedAt: run.completed_at == null ? null : String(run.completed_at) }));
}

function repoSlug(root) {
  const url = gitOrNull(root, 'remote', 'get-url', 'origin') ?? '';
  const match = /([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(url);
  return match ? `${match[1]}/${match[2]}` : 'iceiceice999/rock';
}

const readJson = (file, what) => {
  try { return JSON.parse(readFileSync(file, 'utf8')); }
  catch (error) { throw new Error(`${what}（${file}）を JSON として読めません: ${error.message}`); }
};

/** 引数から、記録の元（facts）を集める。 */
export function gatherNoahLaunchFacts(options, root = ROOT) {
  const repo = noahLaunchRepoFacts(root);
  let ci = null;
  if (options.ci) ci = { runs: noahLaunchCiRuns(readJson(options.ci, 'CI の結果')), source: `GitHub の check-runs（${basename(options.ci)}）` };
  else if (options.fetchCi) {
    const slug = repoSlug(root);
    try { ci = { runs: noahLaunchCiRuns(JSON.parse(execFileSync('gh', ['api', `repos/${slug}/commits/${repo.head}/check-runs`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))), source: `GitHub の check-runs（gh api、${slug}）` }; }
    catch { ci = null; options.ciPending ??= 'gh api で CI の結果を読めなかった'; }
  }
  const wake = options.wakeLogs.length ? { log: noahMergeWakeLogs(options.wakeLogs.map((file) => noahWakeRecords(readFileSync(file, 'utf8')))), source: options.wakeLogs.map((file) => basename(file)).join('・') } : null;
  return {
    generatedAt: options.now ?? Date.now(), repo, ci, ciPending: options.ciPending ?? null,
    states: options.states.map((file) => ({ json: readJson(file, '審査者の数'), source: basename(file) })),
    wake,
    entries: options.entries ? { json: readJson(options.entries, 'ノエルの記入'), source: basename(options.entries) } : null,
  };
}

export function parseNoahLaunchRecordArgs(argv) {
  const options = { states: [], wakeLogs: [], entries: null, ci: null, fetchCi: false, ciPending: null, json: false, out: null };
  for (const arg of argv) {
    const [key, ...rest] = arg.split('='), value = rest.join('=');
    if (key === '--state' && value) options.states.push(value);
    else if (key === '--wake-log' && value) options.wakeLogs.push(value);
    else if (key === '--entries' && value) options.entries = value;
    else if (key === '--ci' && value) options.ci = value;
    else if (arg === '--fetch-ci') options.fetchCi = true;
    else if (key === '--ci-pending' && value) options.ciPending = value;
    else if (arg === '--json') options.json = true;
    else if (key === '--out' && value) options.out = value;
    else throw new Error(`知らない引数です: ${arg}（使い方は scripts/noah-launch-record.mjs の先頭）`);
  }
  if (options.ci && options.fetchCi) throw new Error('--ci と --fetch-ci は、どちらか 1 つにしてください。');
  return options;
}

async function cli() {
  try {
    const options = parseNoahLaunchRecordArgs(process.argv.slice(2));
    const record = noahLaunchRecord(gatherNoahLaunchFacts(options));
    const text = options.json ? `${JSON.stringify(record, null, 2)}\n` : noahLaunchRecordMarkdown(record);
    if (options.out) writeFileSync(options.out, text); else process.stdout.write(text);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await cli();
