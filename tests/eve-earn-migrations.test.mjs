// 作業票 412 の束 2（D5・D8）の migration。合格の条件 4.2。足すだけで、何回流しても同じ形になる。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { applySourceSandboxSchema } from '../scripts/sky-monthly-sandbox-db.mjs';

const folder = new URL('../drizzle/', import.meta.url), main = new URL('../drizzle-main/', import.meta.url);
const read = (name, from = folder) => readFileSync(new URL(name, from), 'utf8');
const journal = (from) => JSON.parse(read('meta/_journal.json', from)).entries;
const ENSURE = '0146_noah_hand_dispatches_ensure.sql', CONSENTS = '0147_eve_earn_consents.sql', BOX = '0095_noah_hand_dispatches.sql';
const split = (sql) => sql.split('--> statement-breakpoint').map((statement) => statement.replace(/^--.*$/gmu, '').trim()).filter(Boolean);
const run = (db, name) => { for (const statement of split(read(name))) db.exec(statement); };
const schema = (db) => db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all().map((row) => ({ ...row }));
/** 台帳の順の、全部の file。0020 は、今ある本番の表へ列を足すだけの file で、空の DB では、その列を持つ 0021 から始める（scripts/sky-monthly-sandbox-db.mjs と同じ）。 */
const all = () => journal(folder).map((entry) => `${entry.tag}.sql`).filter((name) => name !== '0020_main_legacy_columns.sql');
const open = (t) => { const db = new DatabaseSync(':memory:'); t.after(() => db.close()); return db; };

await test('4.2 の 1: 全部の migration を流した DB に、足した 2 つをもう一度流しても、定義の差は 0', (t) => {
  const db = open(t);
  // 何も入っていない DB に、全部の migration を 2 回（1 回目に流した物は、台帳のとおり、2 回目は飛ばす）。
  applySourceSandboxSchema(db);
  const first = schema(db);
  applySourceSandboxSchema(db);
  assert.deepEqual(schema(db), first);
  // 台帳に残らないまま、足した 2 つがもう一度流れても、同じ。
  for (const name of [ENSURE, CONSENTS]) run(db, name);
  assert.deepEqual(schema(db), first);
  // 何も入っていない DB に、足した 2 つだけを 2 回。
  const empty = open(t);
  run(empty, ENSURE); run(empty, CONSENTS);
  const once = schema(empty);
  run(empty, ENSURE); run(empty, CONSENTS);
  assert.deepEqual(schema(empty), once);
});

await test('4.2 の 2: 0095 を飛ばした DB では、2 つの表と 4 つの索引ができる。0095 が当たっている DB では、定義が 1 文字も変わらない', (t) => {
  const box = (rows) => rows.filter((row) => ['noah_hand_devices', 'noah_hand_dispatches'].includes(row.tbl_name));
  const full = open(t), names = all();
  for (const name of names.filter((name) => name < ENSURE)) run(full, name);
  const before = schema(full);
  run(full, ENSURE);
  assert.deepEqual(schema(full), before);
  const skipped = open(t);
  for (const name of names.filter((name) => name < ENSURE && name !== BOX)) run(skipped, name);
  assert.equal(box(schema(skipped)).length, 0);
  run(skipped, ENSURE);
  const made = box(schema(skipped));
  assert.deepEqual(['table', 'index'].map((type) => made.filter((row) => row.type === type).length), [2, 4]);
  const plain = open(t);
  run(plain, BOX);
  assert.deepEqual(made, schema(plain));
});

await test('4.2 の 3: 足した file は、作る文だけ。2 つの置き場で同じ。台帳は、末尾に足しただけ', () => {
  assert.deepEqual(split(read(ENSURE)), split(read(BOX)));
  for (const name of [ENSURE, CONSENTS]) {
    assert.equal(read(name), read(name, main), name);
    for (const statement of split(read(name))) {
      assert.match(statement, /^CREATE (?:TABLE|INDEX|UNIQUE INDEX|TRIGGER) IF NOT EXISTS /u, name);
      // trigger の「いつ止めるか」（BEFORE UPDATE・BEFORE DELETE）と、止める文のほかに、消す・書き換える文は無い。
      const rest = statement.replace(/ BEFORE (?:INSERT|UPDATE|DELETE) ON /u, ' ON ').replace(/RAISE\([^)]*\)/gu, '');
      assert.doesNotMatch(rest, /\b(?:DROP|DELETE|UPDATE|ALTER|REPLACE)\b/iu, name);
    }
  }
  for (const from of [folder, main]) {
    const entries = journal(from), at = entries.findIndex((entry) => entry.tag === '0145_noah_teikibin_send_claims');
    assert.deepEqual(entries.slice(at + 1, at + 3).map(({ idx, tag }) => [idx - entries[at].idx, `${tag}.sql`]), [[1, ENSURE], [2, CONSENTS]]);
    assert.ok(entries.every((entry, i) => i <= at || entry.when > entries[i - 1].when), '時刻は、最後の値の続き');
    assert.ok(readdirSync(from).includes(ENSURE));
  }
});

await test('同意の表: 本人と紙の版で 1 行。同じ版の 2 行目は入らない（REPLACE でも、初めの行が残る）。書き換え・消す事はできない', (t) => {
  const db = open(t);
  run(db, CONSENTS);
  const put = (verb, owner, version, sheet, at) => db.prepare(`${verb} INTO eve_earn_consents(owner_id, sheet_version, sheet, agreed_at) VALUES (?, ?, ?, ?)`).run(owner, version, sheet, at);
  const [a, b] = ['a'.repeat(64), 'b'.repeat(64)];
  put('INSERT', 'owner-a', a, '{"n":1}', 10);
  put('INSERT', 'owner-a', a, '{"n":2}', 20); put('INSERT OR REPLACE', 'owner-a', a, '{"n":3}', 30);
  put('INSERT', 'owner-a', b, '{"n":4}', 40); put('INSERT', 'owner-b', a, '{"n":5}', 50);
  assert.deepEqual(db.prepare('SELECT owner_id AS o, sheet AS s, agreed_at AS t FROM eve_earn_consents ORDER BY agreed_at').all().map((row) => ({ ...row })), [{ o: 'owner-a', s: '{"n":1}', t: 10 }, { o: 'owner-a', s: '{"n":4}', t: 40 }, { o: 'owner-b', s: '{"n":5}', t: 50 }]);
  assert.throws(() => db.exec('UPDATE eve_earn_consents SET agreed_at = 1'), /kept as written/u);
  assert.throws(() => db.exec('DELETE FROM eve_earn_consents'), /append-only/u);
  for (const bad of [['', a, '{}', 1], ['o', 'a', '{}', 1], ['o', a, '[]', 1], ['o', a, 'x', 1], ['o', a, '{}', 0]]) assert.throws(() => put('INSERT', ...bad), /CHECK|JSON/iu);
});
