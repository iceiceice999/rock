// もうある Agent の親子を足す道具（R-noah-gene-04、W-noah-gene-2）。
// 合格条件: 流す前の数の表が、書く SQL の行と合う。SQL は足すだけで、2 回流しても行が増えず、今ある行を変えない。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { eveCombinationFiles } from '../lib/eve-combination-catalog.ts';

const TOOL = fileURLToPath(new URL('../scripts/noah-agent-parents-backfill.mjs', import.meta.url));
const TABLE = readFileSync(new URL('../drizzle/0085_noah_agent_parents.sql', import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', '');
const run = (...args) => spawnSync(process.execPath, ['--experimental-strip-types', TOOL, ...args], { encoding: 'utf8' });
const ok = (...args) => {
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
/** 記録にいる作者の全部に、試験用の owner の id を当てる。 */
const OWNERS = [...new Set(eveCombinationFiles().flatMap((file) => (file.author.kind === 'person' ? [file.author.id] : [])))]
  .map((author, i) => `--owner=${author}=test-owner-${i + 1}`);

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'noah-parents-'));
  const db = new DatabaseSync(':memory:');
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  db.exec(TABLE);
  return {
    dir, db,
    sql: (...args) => {
      const file = join(dir, 'out.sql');
      ok(`--sql=${file}`, ...args);
      return readFileSync(file, 'utf8');
    },
    all: () => db.prepare('SELECT * FROM noah_agent_parents ORDER BY family_key, parent_family_key').all().map((row) => ({ ...row })),
  };
}
/** 数の表を { 子の鍵: [行, 分かる, 分からない] } に読む。 */
const readCounts = (text) => new Map(text.trim().split('\n').slice(2).map((line) => {
  const [key, ...numbers] = line.split('|').slice(1, -1).map((cell) => cell.trim());
  return [key, numbers.map(Number)];
}));

void test('the count table matches the rows the SQL really adds, with and without known creators', (t) => {
  for (const owners of [[], OWNERS]) {
    const { db, sql, all } = setup(t);
    const counts = readCounts(ok('--counts', ...owners));
    db.exec(sql(...owners));
    const rows = all();
    assert.ok(rows.length > 0);
    const tally = (list) => [list.length, list.filter((row) => row.parent_owner_id !== null).length, list.filter((row) => row.parent_owner_id === null).length];
    assert.deepEqual(counts.get('合計'), tally(rows));
    const children = [...counts.keys()].filter((key) => key !== '合計');
    assert.deepEqual(children, [...new Set(eveCombinationFiles().map((file) => file.id))].sort(), '親が 0 の Agent も、0 と出す');
    for (const key of children) assert.deepEqual(counts.get(key), tally(rows.filter((row) => row.family_key === key)), key);
    // 対応を渡さない時は、作者を推測で入れない。渡した時は、その分だけ分かる行になる。
    if (owners.length) assert.ok(counts.get('合計')[1] > 0);
    else assert.equal(counts.get('合計')[1], 0);
  }
});

void test('counting writes no SQL, and refuses to be combined with --sql', (t) => {
  const { dir } = setup(t);
  assert.doesNotMatch(ok('--counts'), /INSERT/u);
  const file = join(dir, 'never.sql');
  const both = run('--counts', `--sql=${file}`);
  assert.notEqual(both.status, 0);
  assert.equal(existsSync(file), false);
});

void test('the SQL only adds: every statement is INSERT OR IGNORE into the parents table, and running it twice adds nothing', (t) => {
  const { db, sql, all } = setup(t);
  const text = sql(...OWNERS);
  for (const line of text.trim().split('\n')) assert.match(line, /^INSERT OR IGNORE INTO noah_agent_parents \([^)]*\) VALUES \([^;]*\);$/u);
  db.exec(text);
  const first = all();
  assert.equal(first.length, text.trim().split('\n').length, '黙って捨てられた行が無い');
  db.exec(text);
  assert.deepEqual(all(), first);
  // 後で作り直した SQL（時刻も作者も違う）でも、行は増えず、変わらない。
  db.exec(sql());
  assert.deepEqual(all(), first);
});

void test('rows that already exist are left exactly as they were', (t) => {
  const { db, sql, all } = setup(t);
  const text = sql(...OWNERS);
  db.exec(text);
  const [same] = all();
  db.exec('DELETE FROM noah_agent_parents');
  const insert = db.prepare('INSERT INTO noah_agent_parents VALUES (?, ?, ?, ?, ?, ?)');
  insert.run(same.family_key, same.parent_family_key, 1, 97, 'someone-else', 5);
  insert.run('unrelated-child', 'unrelated-parent', 1, 2, null, 6);
  const before = all();
  db.exec(text);
  const after = all();
  for (const row of before) assert.deepEqual(after.find((item) => item.family_key === row.family_key && item.parent_family_key === row.parent_family_key), row);
  assert.equal(after.length, text.trim().split('\n').length + 1);
});
