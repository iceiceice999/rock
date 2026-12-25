import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const REPO = 'iceiceice999/rock';
const DAY = 86_400_000;
const SECTIONS = [
  ['ready', '今すぐ入れられる'],
  ['fix', '直せば入る'],
  ['owner', '本人の番'],
  ['old', '古い'],
  ['unstarted', '渡したのに始まっていない'],
];
const failure = new Set(['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure', 'stale', 'error']);
const clean = (value) => String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim();
const run = (command, args, allowed = [0], timeout = 20_000) => exec(command, args, {
  cwd: ROOT, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' },
  timeout, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8',
}).then(({ stdout }) => ({ code: 0, stdout }), (error) => {
  if (allowed.includes(error.code)) return { code: error.code, stdout: error.stdout };
  throw error;
});
const read = (file) => readFile(resolve(ROOT, file), 'utf8');
const api = async (endpoint, pages = false) => JSON.parse((await run('gh', ['api', ...(pages ? ['--paginate', '--slurp'] : []), endpoint])).stdout);

function ownerQuestions(start, master) {
  const questions = (text) => {
    const lines = text.split(/\r?\n/);
    const begin = lines.findIndex((line) => /^##\s+\d+\.\s*本人に聞く事/.test(line));
    if (begin < 0) return [];
    const tail = lines.slice(begin + 1);
    const end = tail.findIndex((line) => line.startsWith('## '));
    return (end < 0 ? tail : tail.slice(0, end)).flatMap((line) => {
      const row = line.match(/^\|\s*\d+\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|$/);
      return row ? [{ question: clean(row[1]), provisional: clean(row[2]) }] : [];
    });
  };
  const listed = questions(start);
  return listed.length ? listed : /^##\s+\d+\.\s*本人に聞く事/m.test(start) ? questions(master) : [];
}

function unstarted(index) {
  return index.split(/\r?\n/).flatMap((line) => {
    if (!line.includes('未着手')) return [];
    const match = line.match(/^[-*]\s+未着手\s+\[(\d+)\s+([^\]]+)\]\(([^)]+)\)/) ??
      line.match(/^\|\s*(\d+)\s*\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|.*\|\s*未着手[^|]*\|\s*$/);
    if (!match || Number(match[1]) < 296) return [];
    return [{ number: Number(match[1]), title: clean(match[2]).replace(/^\d+-?|\.md$/g, ''), path: 'codex/tasks/' + match[3] }];
  });
}

export function buildStuckReport({ pulls, start, master, index, now = Date.now(), unavailable = false }) {
  const result = { unavailable, ready: [], fix: [], owner: [], old: [], unstarted: unstarted(index) };
  result.owner.push(...ownerQuestions(start, master));
  for (const pull of pulls) {
    const pr = { number: pull.number, title: clean(pull.title), url: `https://github.com/${REPO}/pull/${pull.number}` };
    const conflicts = Array.isArray(pull.conflicts) ? pull.conflicts.map(clean) : [];
    const checks = Array.isArray(pull.checks) ? pull.checks : [];
    const failed = checks.filter(({ status }) => failure.has(status)).map(({ name }) => clean(name));
    const approved = checks.length > 0 && checks.every(({ status }) => status === 'success');
    if (pull.conflicts === null || pull.checks === null) result.unavailable = true;
    if (!pull.draft && approved && Array.isArray(pull.conflicts) && !conflicts.length) result.ready.push(pr);
    if (conflicts.length || failed.length) result.fix.push({ ...pr, conflicts, failed });
    if (/本人の決定待ち|決定待ち/.test(pull.title + '\n' + (pull.body ?? ''))) result.owner.push(pr);
    const age = (now - Date.parse(pull.updated_at)) / DAY;
    if (age > 3) result.old.push({ ...pr, days: Math.floor(age), veryOld: age > 7 });
  }
  result.old.sort((a, b) => b.days - a.days || a.number - b.number);
  return result;
}

export function formatStuckReport(report) {
  const lines = ['# 止まっている物の 1 枚'];
  if (report.unavailable) lines.push('GitHub または手元の Git で確認できない項目があります。');
  const limit = 60;
  const label = (row) => {
    if (row.question) return clean(row.question + '（仮の答え ' + row.provisional + '）');
    if (row.path) return `作業票${row.number} ${row.title}`;
    const name = `#${row.number} ${row.title}`;
    if (row.conflicts || row.failed) return [name, row.conflicts.length ? `衝突 ${row.conflicts.join('、')}` : '',
      row.failed.length ? `失敗 ${row.failed.join('、')}` : ''].filter(Boolean).join(' ／ ');
    if (row.days !== undefined) return `${row.veryOld ? '古い ' : ''}${name}（${row.days}日）`;
    return name;
  };
  for (const [index, [key, title]] of SECTIONS.entries()) {
    const rows = report[key];
    lines.push(`## ${title}（${rows.length}件）`);
    const reserved = (SECTIONS.length - index - 1) * 2;
    const space = Math.max(1, Math.floor((limit - lines.length - reserved) / (SECTIONS.length - index)));
    const visible = rows.slice(0, rows.length > space ? space - 1 : space);
    for (const row of visible) {
      const value = label(row);
      lines.push('- ' + (value.length > 220 ? value.slice(0, 219) + '…' : value));
    }
    if (visible.length < rows.length) lines.push(`- ほか ${rows.length - visible.length} 件`);
    if (!rows.length) lines.push('- なし');
  }
  return lines.join('\n');
}

async function checksFor(pull) {
  const location = `repos/${REPO}/commits/${pull.head.sha}`;
  try {
    const [runs, statuses] = await Promise.all([api(location + '/check-runs?per_page=100&filter=latest', true),
      api(location + '/statuses?per_page=100', true)]);
    const contexts = new Map();
    for (const item of statuses.flat()) {
      if (!contexts.has(item.context)) contexts.set(item.context, { name: item.context, status: item.state });
    }
    return [...runs.flatMap((page) => page.check_runs ?? []).map((row) => ({
      name: row.name, status: row.status === 'completed' ? row.conclusion : 'pending',
    })), ...contexts.values()];
  } catch {
    return null;
  }
}

async function findConflicts(pull) {
  try {
    const result = await run('git', ['merge-tree', '--write-tree', '--name-only', '-z', 'origin/main', pull.head.sha], [0, 1]);
    if (result.code === 0) return [];
    const records = result.stdout.split('\0');
    const end = records.indexOf('', 1);
    return end > 1 ? records.slice(1, end) : null;
  } catch {
    return null;
  }
}

async function withState() {
  try {
    const pages = await api(`repos/${REPO}/pulls?base=main&state=open&per_page=100`, true);
    const pulls = pages.flat().filter((pull) => Number.isSafeInteger(pull.number) && /^[0-9a-f]{40}$/.test(pull.head?.sha ?? ''));
    const refs = pulls.map((pull) => 'refs/pull/' + pull.number + '/head');
    const { stdout } = await run('git', ['rev-parse', '--is-shallow-repository']);
    const shallow = stdout.trim() === 'true';
    let gitCurrent = true;
    try {
      await run('git', ['fetch', '--no-tags', '--no-recurse-submodules', ...(shallow ? ['--unshallow'] : []),
        'origin', 'refs/heads/main:refs/remotes/origin/main', ...refs], [0], 45_000);
    } catch { gitCurrent = false; }
    const result = [];
    for (let i = 0; i < pulls.length; i += 4) {
      const batch = await Promise.all(pulls.slice(i, i + 4).map(async (pull) => {
        const [checks, conflicts] = await Promise.all([checksFor(pull), gitCurrent ? findConflicts(pull) : null]);
        return { ...pull, checks, conflicts };
      }));
      result.push(...batch);
    }
    return { pulls: result, unavailable: !gitCurrent };
  } catch {
    return { pulls: [], unavailable: true };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const fixture = args.indexOf('--fixture');
  if (args.some((arg, index) => !['--json', '--offline', '--fixture'].includes(arg) && (fixture < 0 || index !== fixture + 1)) ||
      (fixture >= 0 && (!args[fixture + 1] || args[fixture + 1].startsWith('--')))) {
    throw new Error('使い方: node scripts/stuck-report.mjs [--json] [--offline] [--fixture FILE]');
  }
  const [start, master, index, state] = await Promise.all([
    read('codex/tasks/START-HERE-20261223.md'), read('docs/noah/codex-master-design-20261223.md'), read('codex/tasks/00-index.md'),
    fixture >= 0 ? readFile(resolve(process.cwd(), args[fixture + 1]), 'utf8').then(JSON.parse)
      : args.includes('--offline') ? { pulls: [], unavailable: true } : withState(),
  ]);
  const report = buildStuckReport({ start, master, index, ...state, now: state.now ?? Date.now() });
  console.log(args.includes('--json') ? JSON.stringify(report, null, 2) : formatStuckReport(report));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); } catch (error) { console.error(clean(error.message)); process.exitCode = 2; }
}
