// アキラ決済・名義・売り場・手入れ・予測リーグの migration（引き継ぎ書の手順 7・判断 7）。
// 同じ file を、メモリの SQLite に 2 回流して、2 回目で定義が変わらない事。足すだけの文だけである事。下書きと同じ表になる事。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const FILE = '0072_noah_akira_market.sql';
const migration = read(`drizzle/${FILE}`);
const RELATED_MARKS_FILE = '0078_noah_market_related_marks.sql';
const relatedMarksMigration = read(`drizzle/${RELATED_MARKS_FILE}`);
const statements = (sql) => sql.split('--> statement-breakpoint').map((part) => part.trim()).filter(Boolean);
const run = (db, sql) => { for (const statement of statements(sql)) db.exec(statement); };
const schema = (db) => db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all().map((row) => ({ ...row }));
const strip = (statement) => statement.replace(/^\s*--.*$/gmu, '').trim();

void test('running the migration twice leaves the same definitions', () => {
  const db = new DatabaseSync(':memory:');
  run(db, migration);
  const first = schema(db);
  run(db, migration);
  assert.deepEqual(schema(db), first);
  assert.equal(first.filter((row) => row.type === 'table').length, 14);
  db.close();
});

void test('only additive statements: CREATE ... IF NOT EXISTS for tables, indexes and triggers', () => {
  for (const statement of statements(migration).map(strip)) {
    assert.match(statement, /^CREATE (TABLE|UNIQUE INDEX|INDEX|TRIGGER) IF NOT EXISTS /u, statement.slice(0, 80));
  }
  const outsideTriggers = statements(migration).map(strip).filter((statement) => !statement.startsWith('CREATE TRIGGER')).join('\n');
  assert.doesNotMatch(outsideTriggers, /\b(DROP|ALTER|DELETE|UPDATE|INSERT|REPLACE)\b/u);
});

void test('the migration builds exactly what the drafts build (the tests use the drafts)', () => {
  const fromMigration = new DatabaseSync(':memory:');
  run(fromMigration, migration);
  run(fromMigration, relatedMarksMigration);
  const fromDrafts = new DatabaseSync(':memory:');
  run(fromDrafts, read('docs/contracts/noah-akira-v1.sql'));
  run(fromDrafts, read('docs/contracts/noah-forecast-league-v1.sql'));
  assert.deepEqual(schema(fromMigration), schema(fromDrafts));
  fromMigration.close(); fromDrafts.close();
});

void test('the published 0072 migration remains the old market contract before later additive migrations', () => {
  const db = new DatabaseSync(':memory:');
  run(db, migration);
  assert.equal(schema(db).filter((row) => row.type === 'table').length, 14);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='noah_akira_party_marks'").get().n, 0);
  db.close();
});

void test('both lineages carry the same file and journal entry, and every table is in db/schema.ts', () => {
  assert.equal(read(`drizzle-main/${FILE}`), migration);
  for (const dir of ['drizzle', 'drizzle-main']) {
    const entries = JSON.parse(read(`${dir}/meta/_journal.json`)).entries;
    const entry = entries.find((row) => row.tag === '0072_noah_akira_market');
    assert.ok(entry, dir);
    // 0072 was the newest when it was added. Later migrations may follow it, so the entry only
    // has to sit at its own index and be newer than every entry before it.
    assert.equal(entry.idx, entries.indexOf(entry));
    assert.ok(entries.slice(0, entries.indexOf(entry)).every((row) => row.when < entry.when), dir);
    assert.ok(entries.slice(entries.indexOf(entry) + 1).every((row) => row.when > entry.when), dir);
  }
  const tables = [...migration.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/gu)].map((m) => m[1]);
  const declared = read('db/schema.ts');
  for (const table of tables) assert.match(declared, new RegExp(`sqliteTable\\('${table}'`, 'u'), table);
});
