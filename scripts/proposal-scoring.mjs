// 応募の採点のコマンド（docs/services/noah-proposal-scoring.md）。引数で渡された JSON ファイルだけを読んで書く。通信しない。
// 実在の募集の文が公開のリポジトリに入らないように、リポジトリの中のパスへは書かない。
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  PROPOSAL_RUBRIC_V1, aggregate, blindPacket, calibrate, emptyLedger, expireStale, machineGates, markSent, recordRun, setOutcome, summarize, validateRubric, validateSheet,
} from '../lib/noah-proposal-scoring.ts';

const ROOT = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
/** 採点者の名前はファイルの名前になる。フォルダの外へ書ける文字を使わせない。 */
const JUDGE_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/u;

const COMMANDS = {
  blind: { required: ['run'], run: blind },
  'check-sheet': { required: ['run', 'sheet'], run: checkSheet },
  aggregate: { required: ['run'], run: aggregateRun },
  record: { required: ['run', 'ledger', 'date', 'venue', 'posting-ref', 'category'], optional: ['candidate'], run: record },
  sent: { required: ['ledger', 'run-id', 'at'], run: sent },
  outcome: { required: ['ledger', 'run-id', 'outcome', 'at'], optional: ['income', 'currency'], run: outcome },
  expire: { required: ['ledger', 'now'], optional: ['days'], run: expire },
  summary: { required: ['ledger'], run: summary },
  calibrate: { required: ['ledger', 'rubric'], flags: ['write'], run: calibrateRubric },
};
const USAGE = `使い方: node --experimental-strip-types scripts/proposal-scoring.mjs <命令> …
${Object.entries(COMMANDS).map(([name, { required, optional = [], flags = [] }]) => `  ${name} ${[...required.map((key) => `--${key} <値>`), ...optional.map((key) => `[--${key} <値>]`), ...flags.map((key) => `[--${key}]`)].join(' ')}`).join('\n')}
どの命令にも --json を付けられます。`;

// ---------- ファイル ----------

function readJson(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { throw Error(`${file} を読めません。`); }
  try { return JSON.parse(text); } catch { throw Error(`${file} は JSON ではありません。`); }
}
const readOptional = (file, fallback) => (existsSync(file) ? readJson(file) : fallback);

/** まだ無いファイルでも、今ある一番近いフォルダの本当の場所から、書く先の本当の場所を出す（リンクで抜けられないようにする）。 */
function realTarget(file) {
  const target = path.resolve(file);
  if (existsSync(target)) return realpathSync(target);
  const parent = path.dirname(target);
  const resolvedParent = realpathSync(parent);
  return path.join(resolvedParent, path.basename(target));
}
function writeJson(file, value, { allowInsideRepo }) {
  const target = realTarget(file);
  console.log(`writeJson: file=${file}, target=${target}`);
  const relative = path.relative(ROOT, target);
  console.log(`writeJson: relative=${relative}`);
  const inside = relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
  console.log(`writeJson: inside=${inside}, allowInsideRepo=${allowInsideRepo}`);
  if (inside && !allowInsideRepo) throw Error('公開のリポジトリの中には書きません。リポジトリの外のフォルダを使ってください。');
  mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const temporary = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.tmp`);
  try {
    writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
const inRun = (options, name) => path.join(options.run, name);
const runRubric = (options) => readOptional(inRun(options, 'rubric.json'), PROPOSAL_RUBRIC_V1);

// ---------- 表示（丸めるのは、ここだけ） ----------

const fixed = (value, digits = 2) => (value === null ? '—' : value.toFixed(digits));
const percent = (value) => `${(value * 100).toFixed(1)}%`;
const rate = ({ mean, low, high }) => `${percent(mean)}（${percent(low)}〜${percent(high)}）`;

// ---------- 命令 ----------

function blind(options) {
  if (existsSync(inRun(options, 'key.json'))) throw Error('key.json がもうあります。採点を始めた後に、並びは変えられません。新しい回は、新しいフォルダで始めてください。');
  const posting = readJson(inRun(options, 'posting.json'));
  const candidates = readJson(inRun(options, 'candidates.json'));
  const facts = readOptional(inRun(options, 'facts.json'), { allowedPhrases: [] });
  // 回の番号は、フォルダの名前。
  const { packet, key } = blindPacket({ runId: path.basename(path.resolve(options.run)), posting, candidates, rubric: runRubric(options), seed: randomBytes(16).toString('hex') });
  const machine = Object.fromEntries(candidates.map((candidate) => [candidate.id, machineGates(candidate, posting, facts)]));
  const writeOpts = { ...options, allowInsideRepo: true };
  writeJson(inRun(options, 'packet.json'), packet, writeOpts);
  writeJson(inRun(options, 'machine.json'), machine, writeOpts);
  // key.json は最後に書く。途中で止まった時に、もう一度始められる。
  writeJson(inRun(options, 'key.json'), key, writeOpts);
  const failed = Object.entries(machine).flatMap(([id, gates]) => gates.filter((gate) => !gate.ok).map((gate) => `  ${id}: ${gate.gate}（${gate.detail}）`));
  return {
    json: { runId: packet.runId, entries: packet.entries.length, machine },
    lines: [`候補 ${packet.entries.length} 個の作者を隠しました。採点者には packet.json だけを渡してください。`, failed.length ? `機械の門を通らなかった候補:\n${failed.join('\n')}` : '機械の門は、全部の候補が通りました。'],
  };
}

function checkSheet(options) {
  const sheet = readJson(options.sheet);
  validateSheet(readJson(inRun(options, 'packet.json')), sheet);
  if (!JUDGE_FILE.test(sheet.judge)) throw Error('採点者の名前は、英数字・点・下線・ハイフンの 1〜40 文字にしてください。');
  const file = inRun(options, path.join('sheets', `${sheet.judge}.json`));
  if (existsSync(file) && JSON.stringify(readJson(file)) !== JSON.stringify(sheet)) throw Error(`${sheet.judge} の採点表が、もう別の中身で入っています。`);
  writeJson(file, sheet, options);
  return { json: { ok: true, judge: sheet.judge }, lines: [`${sheet.judge} の採点表を受け取りました。`] };
}

function aggregateRun(options) {
  const folder = inRun(options, 'sheets');
  const sheets = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.json') && !name.startsWith('.')).sort().map((name) => readJson(path.join(folder, name))) : [];
  const result = aggregate({
    packet: readJson(inRun(options, 'packet.json')), key: readJson(inRun(options, 'key.json')), machine: readJson(inRun(options, 'machine.json')), rubric: runRubric(options), sheets,
  });
  const writeOpts = { ...options, allowInsideRepo: true };
  writeJson(inRun(options, 'result.json'), result, writeOpts);
  const lines = result.table.map((row, index) => {
    const gates = row.gateFailures.map(({ source, gate }) => `${source}:${gate}`).join('・');
    return `${gates ? '外' : index + 1}. ${row.candidateId}${row.baseline ? '（出発点）' : ''}｜${row.approach}｜${fixed(row.meanWeighted, 1)} 点｜そろえた点 ${fixed(row.meanZ)}｜門 ${gates || '通った'}`;
  });
  lines.push(result.winner === null ? '選べる案がありません。全部の案が門で外れました。' : `一番良い案: ${result.winner}`);
  if (result.baseline) lines.push(`出発点は ${result.baseline.rank} 位・${fixed(result.baseline.meanWeighted, 1)} 点。出発点との倍率: ${fixed(result.uplift)}`);
  lines.push(`採点者 ${result.judges.length} 人。採点者の一致: ${fixed(result.agreement)}`);
  if (result.inconsistentJudges.length) lines.push(`順位と点が食い違う採点者: ${result.inconsistentJudges.join('・')}`);
  if (result.split) lines.push('採点が割れました。上の 3 つを読んで、人が決めてください。1 位と違う案は、record の --candidate で記録します。');
  return { json: result, lines };
}

const readLedger = (options) => readJson(options.ledger);

function record(options) {
  const before = readOptional(options.ledger, emptyLedger());
  const after = recordRun(before, { result: readJson(inRun(options, 'result.json')), date: options.date, venue: options.venue, postingRef: options['posting-ref'], category: options.category, chosen: options.candidate });
  if (after !== before) writeJson(options.ledger, after, options);
  return { json: { added: after.rows.length > before.rows.length, replaced: after !== before && after.rows.length === before.rows.length, runs: after.rows.length }, lines: [after === before ? '同じ回は、もう記録してあります。' : after.rows.length > before.rows.length ? `台帳に 1 行足しました（全部で ${after.rows.length} 行）。` : '送る前なので、選んだ案を置き換えました。'] };
}

function changeLedger(options, change, message) {
  const before = readLedger(options);
  const after = change(before);
  if (after !== before) writeJson(options.ledger, after, options);
  const changed = after.rows.filter((row, index) => row !== before.rows[index]).length;
  return { json: { changed }, lines: [changed ? message(changed) : '変える所はありませんでした。'] };
}
const integer = (value, name) => {
  if (!/^\d{1,15}$/u.test(value)) throw Error(`--${name} は 0 以上の整数にしてください。`);
  return Number(value);
};
function sent(options) {
  return changeLedger(options, (ledger) => markSent(ledger, options['run-id'], options.at), () => '送った時刻を入れました。');
}
function outcome(options) {
  if ((options.income === undefined) !== (options.currency === undefined)) throw Error('--income と --currency は、両方を付けてください。');
  const income = options.income === undefined ? undefined : { minor: integer(options.income, 'income'), currency: options.currency };
  return changeLedger(options, (ledger) => setOutcome(ledger, options['run-id'], options.outcome, options.at, income), () => '結果を入れました。');
}
function expire(options) {
  const days = options.days === undefined ? 14 : integer(options.days, 'days');
  return changeLedger(options, (ledger) => expireStale(ledger, options.now, days), (count) => `${count} 件を「返事なし」にしました。`);
}

function summary(options) {
  const result = summarize(readLedger(options));
  return {
    json: result,
    lines: [
      `記録 ${result.runs} 件・送った ${result.sent} 件・結果が決まった ${result.resolved} 件・返事 ${result.positives} 件（うち採用 ${result.hired} 件）`,
      `送った応募のうち、人が点の 1 位と違う案を選んだ数: ${result.chosenByPerson} 件`,
      `返事の割合: ${rate(result.replyRate)}`,
      ...result.byApproach.map((row) => `  ${row.approach}: 送った ${row.sent} 件・決まった ${row.resolved} 件・返事 ${row.positives} 件・${rate(row.replyRate)}`),
      `出発点との倍率の平均: ${fixed(result.meanUplift)}`,
    ],
  };
}

function calibrateRubric(options) {
  const exists = existsSync(options.rubric);
  const rubric = readOptional(options.rubric, PROPOSAL_RUBRIC_V1);
  const result = calibrate(readLedger(options), rubric);
  const lines = exists ? [] : ['基準のファイルが無いので、既定の基準（版 1）を使いました。'];
  lines.push(`結果が決まった応募 ${result.n} 件・返事 ${result.positives} 件。返事の順番の当たり: 今 ${fixed(result.aucCurrent, 3)}・案 ${fixed(result.aucProposedLoo, 3)}`);
  if (result.reason === 'not_enough') lines.push(`まだ足りません。結果 ${result.need.resolved} 件・返事 ${result.need.positives} 件・返事なし ${result.need.negatives} 件がたまるまで、基準は直しません。`);
  if (result.reason === 'no_gain') lines.push('直しても良くならないので、今の基準のままにします。');
  if (result.proposal) {
    validateRubric(result.proposal);
    lines.push(`版 ${result.proposal.version} の案: ${result.proposal.criteria.map((item, index) => `${item.label} ${rubric.criteria[index].weight}→${item.weight}`).join('・')}`);
    if (options.write) {
      const old = `${options.rubric}.v${rubric.version}.json`;
      if (existsSync(old) && JSON.stringify(readJson(old)) !== JSON.stringify(rubric)) throw Error(`${old} が、もう別の中身であります。`);
      writeJson(old, rubric, options);
      writeJson(options.rubric, result.proposal, options);
      lines.push('新しい版を書きました。古い版も残しました。');
    }
  }
  return { json: { ...result, written: Boolean(result.proposal && options.write) }, lines };
}

// ---------- 入口 ----------

export function main(argv) {
  const [name, ...rest] = argv;
  if (!Object.hasOwn(COMMANDS, name ?? '')) throw Error(USAGE);
  const command = COMMANDS[name];
  const strings = [...command.required, ...(command.optional ?? [])];
  const flags = [...(command.flags ?? []), 'json', 'allow-inside-repo'];
  let values;
  try {
    ({ values } = parseArgs({ args: rest, options: Object.fromEntries([...strings.map((key) => [key, { type: 'string' }]), ...flags.map((key) => [key, { type: 'boolean' }])]) }));
  } catch { throw Error(USAGE); }
  const missing = command.required.filter((key) => !values[key]);
  if (missing.length) throw Error(`${missing.map((key) => `--${key}`).join('・')} が要ります。\n${USAGE}`);
  const { json, lines } = command.run({ ...values, allowInsideRepo: values['allow-inside-repo'] === true });
  return values.json ? JSON.stringify(json, null, 2) : lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try { console.log(main(process.argv.slice(2))); } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
