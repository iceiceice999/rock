// migration が途中で失敗した時の戻し方（docs/noah/launch-record.md の 5 章）を、本物の道具で確かめる。監査（Codex チャット 215）の 9 番。
// 本番の配備（Sites）は、drizzle の migrator で、まだ当たっていない migration の全部と台帳（__drizzle_migrations）の行を、1 つの batch で送る
// （node_modules/drizzle-orm/d1/migrator.js）。D1 の batch は 1 つの transaction。ここでは、手元の D1（Miniflare）で、次の 3 つを確かめる:
// 1. 配備の中の 1 文が落ちると、その配備の migration は全部戻る。台帳は動かず、今ある行は残る。原因を直して配り直せば、全部が当たる。
// 2. 1 つの transaction でない当て方（手で 1 文ずつ・前の Sites の失敗）で、ローンチの migration が途中まで当たっても、配り直せば同じ形にそろう（IF NOT EXISTS だけ）。
// 3. 列を足す migration（0061）が途中まで当たっていると、配り直しは断られる（台帳は動かない）。足された列が空なのを確かめ、逆の順で外してから配り直すと、そろう。
// 前からある、Sites の持ち主の作業場所の戻し方の試験は tests/sites-owner-workspace-recovery.test.mjs。本番 D1 へは何もしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { drizzle } from 'drizzle-orm/d1';
import { migrate } from 'drizzle-orm/d1/migrator';

const source = new URL('../drizzle-main/', import.meta.url);
const read = (name) => readFileSync(new URL(name, source), 'utf8');
const journal = JSON.parse(read('meta/_journal.json'));
const entries = journal.entries;
const statements = (name) => read(name).split('--> statement-breakpoint').filter((part) => part.trim());
/** 本番の今の台帳を写した、出発点の印（tests/sites-owner-workspace-recovery.test.mjs と同じ。0021 の全体の形を戻した DB）。 */
const WATERMARK = 4102444800002;
const upTo = (tag) => entries.slice(0, entries.findIndex((entry) => entry.tag === tag) + 1);
const whenOf = (tag) => entries.find((entry) => entry.tag === tag).when;

/** migration の置き場を、手元の一時フォルダに作る（journal の行だけを選ぶ。SQL は drizzle-main のまま。extra の物は足す）。 */
function folder(t, rows, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'noah-migrations-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'meta'));
  for (const row of rows) writeFileSync(join(dir, `${row.tag}.sql`), extra[row.tag] ?? read(`${row.tag}.sql`));
  writeFileSync(join(dir, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: rows }, null, 2));
  return dir;
}
/** 手元の D1。0021 の形を戻し、台帳に出発点の印を置き、残っているべき行（仕事と帳簿）を入れる。 */
async function databases(t, names) {
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: 'export default {fetch(){return new Response("fixture")}}',
    compatibilityDate: '2026-08-18', d1Databases: names, host: '127.0.0.1', port: 0,
  }));
  t.after(() => worker.dispose());
  const out = [];
  for (const name of names) {
    const db = await worker.getD1Database(name);
    for (const sql of statements('0021_sites_schema_convergence.sql')) await db.prepare(sql).run();
    await db.prepare('CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY, hash TEXT NOT NULL, created_at NUMERIC)').run();
    await db.prepare('INSERT INTO __drizzle_migrations(hash,created_at) VALUES (?,?)').bind('restored-published-watermark', WATERMARK).run();
    await db.prepare("INSERT INTO work_jobs VALUES ('keep-job','owner','{\"saved\":true}',7,'2026-10-22')").run();
    await db.prepare("INSERT INTO book_records VALUES ('keep-money','owner','revenue',888,'manual','2026-10-22',NULL,1)").run();
    out.push(db);
  }
  return out;
}
const run = (db, dir) => migrate(drizzle(db), { migrationsFolder: dir });
const ledger = async (db) => (await db.prepare('SELECT COUNT(*) AS n, MAX(created_at) AS last FROM __drizzle_migrations').first());
const exists = async (db, name) => !!(await db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').bind(name).first());
const kept = async (db) => [(await db.prepare("SELECT revision FROM work_jobs WHERE id='keep-job'").first()).revision, (await db.prepare("SELECT amount FROM book_records WHERE id='keep-money'").first()).amount];
/** Noah の表と索引の形（sqlite_master の文）。2 つの DB が、同じ形にそろったかを比べる。 */
const schema = async (db) => (await db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name LIKE 'noah_%' ORDER BY type, name").all()).results;
const columns = async (db, table) => (await db.prepare(`SELECT name FROM pragma_table_info('${table}') ORDER BY cid`).all()).results.map((row) => row.name);

void test('a failure inside one deployment rolls back every pending migration, keeps the ledger and the rows, and the next deployment applies all', { timeout: 120_000 }, async (t) => {
  const [db] = await databases(t, ['DB']);
  const pending = entries.filter((entry) => entry.when > WATERMARK);
  assert.ok(pending.some((entry) => entry.tag === '0044_noah_intake') && pending.some((entry) => entry.tag === '0061_noah_intake_pins'), 'ローンチの migration も、まだ当たっていない');
  // 配備に、2 文目で落ちる migration が混ざった（試験の中だけの物。リポジトリには無い）。
  const broken = { idx: entries.length, version: '6', when: entries.at(-1).when + 1, tag: '9999_synthetic_failure', breakpoints: true };
  const sql = 'CREATE TABLE IF NOT EXISTS noah_synthetic_before (id TEXT PRIMARY KEY);\n--> statement-breakpoint\nINSERT INTO noah_table_that_does_not_exist (id) VALUES (\'x\');\n--> statement-breakpoint\nCREATE TABLE IF NOT EXISTS noah_synthetic_after (id TEXT PRIMARY KEY);\n';
  await assert.rejects(run(db, folder(t, [...entries, broken], { [broken.tag]: sql })), /no such table: noah_table_that_does_not_exist/);
  // 戻る物は無い: 台帳は出発点のまま。その配備の migration は、落ちた文より前の物も、1 つも当たっていない。今ある行は残る。
  assert.deepEqual({ ...(await ledger(db)) }, { n: 1, last: WATERMARK });
  for (const table of ['noah_intake_sources', 'noah_connections', 'noah_asks', 'noah_synthetic_before', 'noah_synthetic_after']) assert.equal(await exists(db, table), false, table);
  assert.deepEqual(await kept(db), [7, 888]);
  // 原因を直して（落ちる migration を外して）配り直すと、全部が 1 回で当たる。
  await run(db, folder(t, entries));
  assert.deepEqual({ ...(await ledger(db)) }, { n: 1 + pending.length, last: entries.at(-1).when });
  for (const table of ['noah_intake_sources', 'noah_connections', 'noah_asks']) assert.equal(await exists(db, table), true, table);
  assert.deepEqual(await columns(db, 'noah_intake_candidates').then((names) => names.filter((name) => name.startsWith('pin_'))), ['pin_json', 'pin_source_sha256', 'pin_model', 'pin_at', 'pin_skip']);
  assert.deepEqual(await kept(db), [7, 888]);
});

void test('a partial, unrecorded run of the launch migrations converges when the deployment runs again', { timeout: 120_000 }, async (t) => {
  const [db, clean] = await databases(t, ['DB', 'CLEAN']);
  const before = folder(t, upTo('0043_noah_runner'));
  for (const target of [db, clean]) await run(target, before);
  // 1 つの transaction でない当て方で、0044（取り込みの 16 文）の 9 文目までが当たり、台帳には書かれなかった。
  const launch = statements('0044_noah_intake.sql');
  assert.equal(launch.length, 16);
  for (const sql of launch.slice(0, 9)) await db.prepare(sql).run();
  assert.equal((await ledger(db)).last, whenOf('0043_noah_runner'));
  assert.equal(await exists(db, 'noah_intake_sources'), true);
  // 配り直す: ローンチの migration は、無い物だけを作る（CREATE … IF NOT EXISTS だけ。tests/noah-launch-ops.test.mjs の「what is applied to production」）。
  const all = folder(t, entries);
  await run(db, all);
  await run(clean, all);
  assert.deepEqual(await schema(db), await schema(clean), '途中まで当たった DB と、きれいに当てた DB が、同じ形');
  assert.deepEqual([(await ledger(db)).last, (await ledger(clean)).last], [entries.at(-1).when, entries.at(-1).when]);
  assert.deepEqual(await kept(db), [7, 888]);
});

void test('a partial, unrecorded column migration is refused without moving the ledger; removing the added empty columns lets it apply', { timeout: 120_000 }, async (t) => {
  const [db, clean] = await databases(t, ['DB', 'CLEAN']);
  const before = folder(t, upTo('0060_noah_first_earning'));
  for (const target of [db, clean]) await run(target, before);
  // 列を足す表に、今ある行が 1 つある（取り込んだ候補）。
  await db.prepare("INSERT INTO noah_intake_sources(id) VALUES('mcp-registry')").run();
  await db.prepare("INSERT INTO noah_intake_candidates(id,source,external_key,family_id,group_key,name,record_sha256,record_json,state,first_seen_at,changed_at,seen_at,revision) VALUES('mcp-registry:keep/agent','mcp-registry','keep/agent','mcp-registry:keep/agent','keep','Keep agent',?,'{}','active',1,1,1,1)").bind('e'.repeat(64)).run();
  const candidate = async () => (await db.prepare("SELECT name, revision FROM noah_intake_candidates WHERE id='mcp-registry:keep/agent'").first());
  // 0061（列を 5 つ足す）の 2 つ目までが当たり、台帳には書かれなかった。
  const added = statements('0061_noah_intake_pins.sql');
  assert.equal(added.length, 5);
  assert.ok(added.every((sql) => /^\s*ALTER TABLE noah_intake_candidates ADD COLUMN pin_[a-z0-9_]+ /.test(sql)), '0061 は列を足す文だけ');
  for (const sql of added.slice(0, 2)) await db.prepare(sql).run();
  // 配り直すと、すでにある列の所で断られる。batch は戻るので、台帳は 0060 のまま。足された 2 つの列と、今ある行は残る。
  const all = folder(t, entries);
  await assert.rejects(run(db, all), /duplicate column name: pin_json/);
  assert.equal((await ledger(db)).last, whenOf('0060_noah_first_earning'));
  assert.deepEqual((await columns(db, 'noah_intake_candidates')).filter((name) => name.startsWith('pin_')), ['pin_json', 'pin_source_sha256']);
  assert.deepEqual({ ...(await candidate()) }, { name: 'Keep agent', revision: 1 });
  // 戻し方（docs/noah/launch-record.md の 5 章）: 足された列に何も入っていない事を確かめてから、足した順と逆の順に外し、配り直す。
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM noah_intake_candidates WHERE pin_json IS NOT NULL OR pin_source_sha256 IS NOT NULL').first()).n, 0);
  for (const name of ['pin_source_sha256', 'pin_json']) await db.prepare(`ALTER TABLE noah_intake_candidates DROP COLUMN ${name}`).run();
  await run(db, all);
  await run(clean, all);
  assert.deepEqual(await schema(db), await schema(clean), '外してから当て直した DB と、きれいに当てた DB が、同じ形');
  assert.deepEqual([(await ledger(db)).last, (await ledger(clean)).last], [entries.at(-1).when, entries.at(-1).when]);
  assert.deepEqual({ ...(await candidate()) }, { name: 'Keep agent', revision: 1 });
  assert.deepEqual(await kept(db), [7, 888]);
});
