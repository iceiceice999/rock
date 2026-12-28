#!/usr/bin/env node
// 本番の画面を 1 日 1 回、サインインなしで検査し、前の日と違う時だけ、同じ 1 つの Issue を直す（作業票 417 の 3.12）。
//
// 使い方（GitHub Actions の .github/workflows/noah-prod-daily.yml から）:
//   node --experimental-strip-types scripts/noah-prod-daily.mjs [origin] --out=<Git の外の dir> [--issue]
//   --issue が無い時は、見つけた物を表示するだけ。--issue には GITHUB_TOKEN と GITHUB_REPOSITORY が要る。
//
// 決まり:
// - 書き込みの試し（--write）は使わない。画面は Cookie の無いブラウザで見る。秘密を使わない。
//   API の検査（scripts/noah-public-probe.mjs）だけは、今までどおり、名無しのブラウザの本人を 1 つ作って読む。
// - 1 回目で見つけた物は、もう 1 回検査して、2 回とも出た物だけを数える（1 回だけの通信の失敗で騒がない）。
// - Issue は公開なので、種類・幅・画面の道だけを書く。誤りの文や画面の写真は、書かない。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const NOAH_DAILY_TITLE = '本番の画面の毎日の検査: 直す所';
export const NOAH_DAILY_CRASH = '検査が最後まで動かなかった';
const MARK = /<!-- noah-prod-daily:([0-9a-f]{64}) -->/u;
const KINDS = { overflow: '横にはみ出す', small: '44px より小さい押す所', dead: '押しても何も起きない所', errors: '画面の誤り', notFound: '頁が無い（404）', wording: '画面の言葉の誤り' };
/** 行の頭の画面の道だけを取る。はみ出しの幅・誤りの文のような、日によって変わる所を落とす。 */
const pathOf = (row) => /^(\/[^\s:]*)/u.exec(String(row))?.[1] ?? '（画面の道が読めない）';

/** 検査の結果（scripts/noah-prod-check.mjs all の JSON）から、直す所を決まった形の行にする。結果が無い時も、合格にしない。 */
export function noahDailyFindings(report) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.pages?.runs) || !report.pages.runs.length || !report.firstCard || !report.devices || !report.probe) return [NOAH_DAILY_CRASH];
  const found = new Set();
  for (const run of report.pages.runs) {
    for (const [key, label] of Object.entries(KINDS)) for (const row of run[key] ?? []) found.add(`${label} · ${run.width}px · ${pathOf(row)}`);
  }
  if (!report.firstCard.ok) found.add('ホームのカードが出ない · 390px · /noah');
  if (!report.devices.ok) found.add('Mac と Linux でメニューが違う · 1280px · /noah');
  if (!report.probe.ok) {
    const rows = Array.isArray(report.probe.broken) ? report.probe.broken : [];
    for (const row of rows) found.add(`API の応答が壊れている · ${String(row).replace(/[?#]\S*/gu, '').slice(0, 160)}`);
    if (!rows.length) found.add('API の検査が動かなかった');
  }
  // 数え方に無い理由で落ちた時も、黙って合格にしない。
  if (report.ok === false && !found.size) found.add('検査は落ちたが、理由の種類が分からない');
  return [...found].sort((a, b) => a.localeCompare(b, 'ja'));
}
const crashed = (findings) => findings.length === 1 && findings[0] === NOAH_DAILY_CRASH;
/** 2 回とも出た物だけ。片方が最後まで動かなかった時は、動いた方の結果を使う（本物の直す所を、消さない）。 */
export function noahDailyBoth(first, second) {
  if (crashed(first)) return second;
  if (crashed(second)) return first;
  return first.filter((row) => second.includes(row));
}

const printOf = (findings) => createHash('sha256').update(JSON.stringify(findings)).digest('hex');
function bodyOf(findings, { date, run }) {
  const list = findings.length ? [...findings.slice(0, 200).map((row) => `- ${row}`), ...(findings.length > 200 ? [`- ほか ${findings.length - 200} 件`] : [])].join('\n') : '直す所はありません。';
  return [`<!-- noah-prod-daily:${printOf(findings)} -->`, `**${date} の検査: 直す所 ${findings.length} 件**`, '', list, '',
    `サインインなしで、スマホ（390px）と PC（1280px）の幅で見ました。2 回続けて出た物だけです。サインインした後の画面は、見ていません。${run ? `[この回の記録](${run})` : ''}`,
    '', 'この文は、中身が変わった日だけ書き直します。手で書き足しても、次の書き直しで消えます。'].join('\n');
}

/** 今ある Issue と比べて、する事を 1 つ決める。同じ中身なら何もしない。 */
export function noahDailyPlan(issue, findings, when) {
  const before = issue ? MARK.exec(issue.body ?? '')?.[1] : null;
  if (!issue) return findings.length ? { action: 'create', title: NOAH_DAILY_TITLE, body: bodyOf(findings, when) } : { action: 'none' };
  const state = findings.length ? 'open' : 'closed';
  if (before === printOf(findings) && issue.state === state) return { action: 'none' };
  // 人が手で閉じた後も、同じ物が残っているなら、毎日は開き直さない。中身が変わった日に開く。
  if (before === printOf(findings) && findings.length) return { action: 'none' };
  return { action: 'update', number: issue.number, state, body: bodyOf(findings, when) };
}

/** 自分（Actions）が作った Issue だけを見る。同じ題を他の人が作っても、書き換えない。 */
export async function noahDailyIssue(findings, { token, repository, when, fetch: call = fetch }) {
  if (!token || !/^[\w.-]+\/[\w.-]+$/u.test(repository ?? '')) throw Error('Issue を直すには、GITHUB_TOKEN と GITHUB_REPOSITORY が要ります。');
  const api = async (path, method = 'GET', body) => {
    const response = await call(`https://api.github.com/repos/${repository}/${path}`, { method,
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw Error(`GitHub の応答 ${response.status}（${method} ${path.split('?')[0]}）`);
    return response.json();
  };
  const list = await api('issues?state=all&creator=github-actions%5Bbot%5D&sort=created&direction=desc&per_page=100');
  const issue = list.find((row) => !row.pull_request && row.title === NOAH_DAILY_TITLE && MARK.test(row.body ?? '')) ?? null;
  const plan = noahDailyPlan(issue, findings, when);
  if (plan.action === 'create') await api('issues', 'POST', { title: plan.title, body: plan.body });
  if (plan.action === 'update') await api(`issues/${plan.number}`, 'PATCH', { state: plan.state, body: plan.body });
  return plan.action;
}

function check(origin, dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'result-all.json');
  rmSync(file, { force: true });
  spawnSync(process.execPath, ['--experimental-strip-types', fileURLToPath(new URL('noah-prod-check.mjs', import.meta.url)), 'all', origin, '--sessions=signed-out', `--out=${dir}`],
    { stdio: ['ignore', 'ignore', 'inherit'], timeout: 20 * 60_000 });
  try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch { return null; }
}

async function cli() {
  const args = process.argv.slice(2);
  const out = args.find((value) => value.startsWith('--out='))?.slice(6);
  const origin = args.find((value) => !value.startsWith('--')) ?? 'https://avoado.si';
  if (!out) { console.error('--out=<Git の外の dir> が要ります。'); process.exit(2); }
  let findings = noahDailyFindings(check(origin, join(out, '1')));
  if (findings.length) findings = noahDailyBoth(findings, noahDailyFindings(check(origin, join(out, '2'))));
  console.log(findings.length ? `直す所 ${findings.length} 件\n${findings.join('\n')}` : '直す所はありません。');
  if (!args.includes('--issue')) return;
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repository, GITHUB_RUN_ID: id } = process.env;
  const when = { date: new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10), run: id ? `https://github.com/${repository}/actions/runs/${id}` : null };
  console.log(`Issue: ${await noahDailyIssue(findings, { token, repository, when })}`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await cli();
