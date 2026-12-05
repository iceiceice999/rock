// 公開の判定の記録（1 枚）。監査（Codex チャット 215）の 1 番（記録）と 4 番（G2 の集計の固定）。
// 記録の作りは lib/noah-launch-record.ts、集める所は scripts/noah-launch-record.mjs、説明は docs/noah/launch-record.md。
// 決まり: 埋めた値には出典がある。本番でしか分からない値は「ノエルの番」のまま。自動の確かめだけでは、G を合格にしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createIntakeApi } from '../lib/noah-intake-api.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { noahToolSha256 } from '../lib/noah-form.ts';
import { NOAH_G2, NOAH_LAUNCH_EVIDENCE, noahG2, noahLaunchRecord, noahLaunchRecordMarkdown } from '../lib/noah-launch-record.ts';
import { NOAH_G4 } from '../lib/noah-patrol-record.ts';
import { gatherNoahLaunchFacts, noahLaunchCiRuns, noahLaunchEvidence, noahLaunchSwitches, parseNoahLaunchRecordArgs } from '../scripts/noah-launch-record.mjs';
import { entry } from './fixtures/noah/intake.mjs';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { world, familyId, hostOf, uuid, ORIGIN } from './fixtures/noah/connect-world.mjs';

const HOUR = 3_600_000, MINUTE = 60_000;
const TURN = 'ノエルの番';
const ROOT = new URL('..', import.meta.url).pathname;

void test('G2: the listed count is the public list, page by page; candidates, withdrawn, hidden, deleted and unreachable do not count', async (t) => {
  // 25 の相手。1〜24 は鍵なしで応答する。25 は認証を求める（401）。
  const servers = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [hostOf(i + 1), mcpServer(i + 1 === 25 ? { status: 401 } : {})]));
  const records = Array.from({ length: 25 }, (_, i) => entry(i + 1));
  const w = await world(t, servers, { records, reviewers: ['reviewer'] });
  // 「動いた」を、本当の依頼で 2 つ作る（つないで、読み取りだけの道具を 1 回頼み、成果が返る）。
  const readThing = tool('read_thing');
  const toolSha256 = await noahToolSha256({ name: readThing.name, description: readThing.description, inputSchema: readThing.inputSchema, readOnly: true });
  for (const i of [2, 3]) {
    const person = w.as(`owner-${i}`);
    assert.equal((await person.connect(familyId(i), uuid(i))).body.state, 'connected');
    assert.equal((await person.ask({ id: uuid(100 + i), connectionId: uuid(i), form: { tool: 'read_thing', toolSha256, input: {} } })).status, 202);
  }
  // 取り下げ（運営の操作）・隠した（握手が続けて通らない系列。spec-88 の 9.4 が書く列）・台帳が消した記録（巡回が読む）。
  await w.f.store.moderate('withdraw', familyId(4), w.family(4).revision);
  w.f.sql.prepare('UPDATE noah_intake_families SET hidden_at=? WHERE id=?').run(w.f.time(), familyId(5));
  w.f.advance(2 * HOUR);
  const current = [...records.filter((record) => record.server.name !== 'test.provider/agent-6'), entry(6, {}, 'deleted')];
  await w.sync(current);

  // 審査者の数（本番では GET /api/noah/intake?state=1）。
  const read = async () => {
    const api = createIntakeApi({ ...w.f.deps, flags: parseNoahFlags({}), reviewers: ['reviewer'], authenticate: async () => 'reviewer' });
    return (await api(new Request(`${ORIGIN}/api/noah/intake?state=1`))).json();
  };
  const state = await read();
  // 公開の一覧を、頁を全部めくって数える（知らない人が見る物と同じ入口）。
  const shown = [];
  for (let cursor = null, pages = 0; pages < 20; pages++) {
    const page = await w.f.store.list(null, new URLSearchParams(cursor ? { cursor } : {}));
    shown.push(...page.items);
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  const g2 = noahG2(state);
  assert.equal(g2.listed, shown.length, 'G2 の「載っている系列」は、公開の一覧に出る系列の数と同じ');
  assert.equal(g2.ran, shown.filter((item) => item.section === 'ran').length);
  // 手で数えた値: 握手が通った 24 系列（1〜24。25 は 401）から、取り下げ・隠した・台帳が消した 3 つを引いて 21。2 と 3 が「動いた」。
  assert.deepEqual([g2.listed, g2.ran, g2.unchecked], [21, 2, 0]);
  assert.deepEqual(shown.map((item) => item.id).filter((id) => [4, 5, 6, 25].map(familyId).includes(id)), []);
  // 台帳の記録（候補）の数・握手が通った行の数では数えない（どちらも、載っている系列の数と違う）。
  const candidates = w.f.sql.prepare("SELECT COUNT(*) AS n FROM noah_intake_candidates WHERE state='active'").get().n;
  const handshaken = w.f.sql.prepare("SELECT COUNT(*) AS n FROM noah_intake_checks WHERE result='ok'").get().n;
  assert.notEqual(candidates, g2.listed);
  assert.notEqual(handshaken, g2.listed);
  // 新しく台帳に載って、まだ握手していない候補があると、1 巡は終わっていない（G2 は通らない）。
  w.f.advance(2 * HOUR);
  await w.sync([...current, entry(27)]);
  const later = noahG2(await read());
  assert.equal(later.unchecked, 1);
  assert.match(later.why, /まだ握手していない候補が 1 件あります/);

  // 境目（数は候補。mvp-launch.md の G2）。
  const at = Date.UTC(2026, 11, 4);
  const of = (listed, ran, unchecked) => ({ listed, confirmed: { ran, handshake: listed - ran, fixed: 13 }, launch: { at, unchecked } });
  assert.deepEqual(NOAH_G2, { listed: 15_000, ran: 100 });
  assert.equal(noahG2(of(15_000, 100, 0)).result, 'pass');
  assert.equal(noahG2(of(14_999, 100, 0)).result, 'fail');
  assert.equal(noahG2(of(15_000, 99, 0)).result, 'fail');
  assert.equal(noahG2(of(15_000, 100, 1)).result, 'fail');
  // 数えられない時（見張る数が null）・形が違う時は「未」（通ったにも、通らないにもしない）。
  for (const broken of [{ ...of(15_000, 100, 0), launch: null }, { ...of(15_000, 100, 0), listed: '15000' }, { listed: 15_000 }, null, []]) assert.equal(noahG2(broken).result, 'unknown', JSON.stringify(broken));
});

/** 記録の元（facts）の見本。repo は、試験の中だけの値。 */
function facts(change = {}) {
  const head = 'a'.repeat(40), tree = 'b'.repeat(40);
  return {
    generatedAt: Date.UTC(2026, 11, 4, 6),
    repo: {
      head, tree, branch: 'main', committedAt: '2026-12-04T15:00:00+09:00', main: { sha: head, same: true },
      migrations: [{ tag: '0065_noah_compute_review_book', when: 4102444800037 }, { tag: '0066_noah_reward_scenarios', when: 4102444800038 }], mirrorsEqual: true,
      contact: 'smash@avoado.si', switches: noahLaunchSwitches(),
      evidence: NOAH_LAUNCH_EVIDENCE.map((item, index) => ({ ...item, line: index + 1 })),
    },
    ci: null, ciPending: 'push の権限が戻った後に CI で', states: [], wake: null, entries: null,
    ...change,
  };
}
/** 72 時間と少し、毎分 ok の合図の記録。 */
function wakeLog(from) {
  const records = Array.from({ length: NOAH_G4.windowMs / MINUTE + 30 }, (_, minute) => ({ at: from + minute * MINUTE, outcome: 'ok', status: 200, reason: null }));
  return { log: { records, events: records.length, unclassified: 0, unreadable: 0, duplicates: 0 }, source: 'noah-wake-72h.jsonl' };
}
const FILLED = {
  sites: { version: '310', sourceSha: 'a'.repeat(40), sourceTree: 'b'.repeat(40), deploymentId: 'appgprj_x~appgver_y', readAt: '2026-12-08T10:00+09:00' },
  worker: { deploymentId: 'wkr-2026-12-05', keyPlaced: true, readAt: '2026-12-05T09:00+09:00' },
  d1: { lastCreatedAt: 4102444800037, bookmark: '00000085-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891683', readAt: '2026-12-05T08:00+09:00' },
  switches: { values: { NOAH_PATROL_ENABLED: 'true', NOAH_TEIKIBIN: 'false', NOAH_MODEL_RELAY: 'off', NOAH_SHELF_PUBLIC: 'false', NOAH_TRIAL_OPEN: 'false', NOAH_PLAN_LIMITS: 'false' }, readAt: '2026-12-08T10:00+09:00' },
  gates: Object.fromEntries(['G1', 'G2', 'G3', 'G4', 'G5', 'G6'].map((id) => [id, { result: 'pass', by: 'ノエル', at: '2026-12-08T10:00+09:00' }])),
  decisions: { D5: { answer: 'Workers Paid に入っている', by: 'ノエル', at: '2026-12-05T08:00+09:00' }, D6: { answer: '配る', by: 'ノエル', at: '2026-12-05T08:00+09:00' }, D7: { answer: '当てる', by: 'ノエル', at: '2026-12-05T08:00+09:00' } },
  untouched: { from: '2026-12-05T10:00+09:00', to: '2026-12-08T10:30+09:00', by: 'ノエル', at: '2026-12-08T10:40+09:00', note: '配備・切り替え・鍵の変更なし' },
  phone: { device: 'iPhone 15', os: 'iOS 26.1', browser: 'Safari', network: '4G と Wi-Fi', stoppedProvider: 'agent-9（審査者の画面で閉じた）', cases: 13, passed: 13, at: '2026-12-08T09:00+09:00', by: 'ノエル' },
  withdrawals: [{ receipt: 'R-1', reason: '試験の取り下げ', handler: 'ノエル', reply: '外しました', relist: '戻した（ノエルが承認）', at: '2026-12-08T09:30+09:00' }],
};

void test('the launch record: repository facts carry their sources; production facts stay "ノエルの番"; nothing passes without an approval', () => {
  const record = noahLaunchRecord(facts());
  const markdown = noahLaunchRecordMarkdown(record);
  assert.deepEqual(record.gates.map((gate) => [gate.id, gate.passed]), ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7'].map((id) => [id, false]));
  assert.match(markdown, /合格した G: 0／7。\*\*公開の条件は、まだそろっていません。\*\*/);
  // リポジトリから分かる値は、出典つきで埋まる。
  const row = (rows, label) => rows.find((item) => item.label === label);
  assert.deepEqual(row(record.versions, 'main の SHA'), { label: 'main の SHA', value: `${'a'.repeat(40)}（origin/main と同じ）`, source: 'git rev-parse HEAD' });
  assert.equal(row(record.migrations, 'リポジトリの最後').value, '0066_noah_reward_scenarios（when 4102444800038、2 本）');
  assert.equal(record.decisions.find((item) => item.id === 'D8').decided, true);
  assert.match(record.gates[4].auto.text, /smash@avoado\.si/);
  assert.match(record.gates[2].auto.text, /全体の verify: 未（push の権限が戻った後に CI で）/);
  // 本番の値は、どれも空けて「ノエルの番」。作った数・時刻・版を入れない。
  for (const label of ['Sites の版', 'Sites の source の commit', 'Sites と main の tree の照合', 'Sites の配備の ID', '巡回を起こす Worker の配備の ID', '合図の鍵（NOAH_PATROL_WAKE_KEY）']) assert.ok(row(record.versions, label).value.startsWith(TURN), label);
  for (const label of ['本番の最後', '本番にまだ当たっていない物', 'Time Travel の復旧点']) assert.ok(row(record.migrations, label).value.startsWith(TURN), label);
  assert.ok(record.switches.every((item) => item.production.startsWith(TURN)));
  assert.deepEqual(record.decisions.filter((item) => !item.decided).map((item) => [item.id, item.value]), [['D5', TURN], ['D6', TURN], ['D7', TURN]]);
  for (const gate of record.gates.filter((item) => item.id !== 'G7')) assert.equal(gate.human, null);
  assert.equal(record.g4.wake, null);
  assert.doesNotMatch(record.gates[3].auto.text, /%/, '合図の記録が無い時に、割合を書かない');
  assert.match(markdown, /合図の記録を渡していません（ノエルの番）。/);
  // 「ノエルの番」には、何をすればよいかが 1 行ずつある（G1〜G6、版、migration、切り替え、D5〜D7）。
  assert.equal(record.todo.length, 12);
  assert.ok(record.todo.every((line) => line.length < 400 && !line.includes('\n')));
  // 切り替えの既定は、本物の読み方に空の環境変数を通した値（全部閉じている）。
  assert.deepEqual(record.switches.map((item) => [item.name, item.code]), [
    ['NOAH_PATROL_ENABLED', '閉（値が true の時だけ開く）'], ['NOAH_INTAKE_PUBLIC', '閉（値が true の時だけ開く）'], ['NOAH_ASK_FORM', '閉（値が true の時だけ開く）'], ['NOAH_PROBE_L2', '閉（値が true の時だけ開く）'],
    ['NOAH_MODEL_RELAY', 'off'], ['NOAH_TEIKIBIN', '閉（値が true の時だけ開く）'], ['NOAH_SHELF_PUBLIC', '閉（値が true の時だけ開く）'], ['NOAH_TRIAL_OPEN', '閉（値が true の時だけ開く）'], ['NOAH_PLAN_LIMITS', '閉（値が true の時だけ開く）'],
  ]);
});

void test('the launch record: with everything given, every gate passes only with its own check and its approval; mismatches are refused', () => {
  const window = Date.UTC(2026, 11, 5, 1);
  const state = { listed: 15_200, confirmed: { ran: 120, handshake: 15_080, fixed: 13 }, launch: { at: window + 40 * HOUR, unchecked: 0, hostsProbedTwice: 0, flags: { patrol: true, intakePublic: false, askForm: false, probeL2: false } } };
  const ci = { runs: [{ name: 'verify', status: 'completed', conclusion: 'success', headSha: 'a'.repeat(40), completedAt: '2026-12-04T06:00:00Z' }], source: 'GitHub の check-runs（ci.json）' };
  const full = (change = {}) => facts({ ci, ciPending: null, states: [{ json: state, source: 'state-1208.json' }], wake: wakeLog(window), entries: { json: FILLED, source: 'entries.json' }, ...change });
  const record = noahLaunchRecord(full());
  assert.deepEqual(record.gates.filter((gate) => !gate.passed).map((gate) => gate.id), [], JSON.stringify(record.gates.map((gate) => [gate.id, gate.auto, gate.human])));
  assert.deepEqual([record.todo, record.warnings], [[], []]);
  const markdown = noahLaunchRecordMarkdown(record);
  assert.match(markdown, /合格した G: 7／7。\*\*全部の G が合格です。\*\*/);
  // 埋めた値には、どれも出典がある（ノエルの記入・審査者の数・合図の記録・CI）。
  assert.equal(record.gates[1].auto.source, '審査者の数（state-1208.json、2026-12-07 02:00 JST）');
  assert.match(record.gates[3].auto.source, /noah-wake-72h\.jsonl.*審査者の数 1 回/);
  assert.equal(record.gates[2].auto.source, 'GitHub の check-runs（ci.json）');
  for (const label of ['Sites の版', 'Sites の配備の ID', '巡回を起こす Worker の配備の ID']) assert.equal(record.versions.find((row) => row.label === label).source, 'ノエルの記入（entries.json）');
  assert.equal(record.versions.find((row) => row.label === 'Sites と main の tree の照合').value, '同じ（照合した）');
  assert.equal(record.migrations.find((row) => row.label === '本番にまだ当たっていない物').value, '0066_noah_reward_scenarios');
  assert.deepEqual(record.switches.slice(0, 2).map((row) => [row.name, row.production]), [['NOAH_PATROL_ENABLED', 'true'], ['NOAH_INTAKE_PUBLIC', '閉']]);
  assert.match(record.switches[1].source, /審査者の数（state-1208\.json）の launch\.flags/);

  // 1 つでも欠けると、その G だけが「未」に戻る。
  const without = (path) => { const copy = structuredClone(FILLED); path(copy); return noahLaunchRecord(full({ entries: { json: copy, source: 'entries.json' } })); };
  assert.deepEqual(without((copy) => { delete copy.gates.G4; }).gates.filter((gate) => !gate.passed).map((gate) => gate.id), ['G4']);
  assert.deepEqual(without((copy) => { delete copy.untouched; }).gates.filter((gate) => !gate.passed).map((gate) => gate.id), ['G4'], '人が触らなかった事の記入が要る');
  assert.deepEqual(without((copy) => { delete copy.decisions.D6; }).gates.filter((gate) => !gate.passed).map((gate) => gate.id), ['G7']);
  // 自動の確かめが通らなければ、承認があっても合格にしない（G2 の数が足りない・CI が落ちた・別の SHA の CI・72 時間に閉じていた分）。
  const short = noahLaunchRecord(full({ states: [{ json: { ...state, listed: 14_999 }, source: 'state.json' }] }));
  assert.deepEqual([short.gates[1].passed, short.gates[1].auto.result], [false, 'fail']);
  const red = noahLaunchRecord(full({ ci: { ...ci, runs: [{ ...ci.runs[0], conclusion: 'failure' }] } }));
  assert.deepEqual([red.gates[2].passed, red.gates[2].auto.result], [false, 'fail']);
  const other = noahLaunchRecord(full({ ci: { ...ci, runs: [{ ...ci.runs[0], headSha: 'c'.repeat(40) }] } }));
  assert.deepEqual([other.gates[2].passed, other.gates[2].auto.result], [false, 'unknown']);
  assert.match(other.warnings.join('\n'), /この記録の SHA（aaaaaaaaaaaa）の物ではない/);
  const log = wakeLog(window);
  log.log.records[10] = { ...log.log.records[10], outcome: 'closed' };
  const closed = noahLaunchRecord(full({ wake: log }));
  assert.equal(closed.gates[3].passed, true, '閉じていた分より後の 72 時間が続いていれば通る');
  log.log.records[4_000] = { ...log.log.records[4_000], outcome: 'closed' };
  assert.equal(noahLaunchRecord(full({ wake: log })).gates[3].passed, false, 'どの 72 時間にも閉じていた分がある');
  // 同じ接続先への握手の数が、範囲の中で 0 でない時・範囲の中で読んでいない時は、通さない。
  assert.equal(noahLaunchRecord(full({ states: [{ json: { ...state, launch: { ...state.launch, hostsProbedTwice: 1 } }, source: 's.json' }] })).gates[3].passed, false);
  assert.equal(noahLaunchRecord(full({ states: [{ json: { ...state, launch: { ...state.launch, at: window - HOUR } }, source: 's.json' }] })).g4.sameHost.result, 'unknown');
  // 審査者の数は渡したが、見張る数が数えられなかった（launch が null）: G2 は「未」で、その理由と出典を出す（「渡していない」と言わない）。
  const uncounted = noahLaunchRecord(full({ states: [{ json: { ...state, launch: null }, source: 'state-null.json' }] }));
  assert.deepEqual([uncounted.gates[1].passed, uncounted.gates[1].auto.result], [false, 'unknown']);
  assert.match(uncounted.gates[1].auto.text, /審査者の数が読めません/);
  assert.match(uncounted.gates[1].auto.source, /state-null\.json/);
  // Sites の source の tree が main と違えば、公開しないと書く。
  const differ = without((copy) => { copy.sites.sourceTree = 'd'.repeat(40); });
  assert.match(differ.versions.find((row) => row.label === 'Sites と main の tree の照合').value, /違う.*公開しない/);
  assert.match(differ.warnings.join('\n'), /tree が、この記録の main の tree と違います/);
});

void test('the launch record: odd entries are reported and not used; secret values are never written', () => {
  const entries = {
    gates: { G1: { result: 'ok', by: 'ノエル', at: '2026-12-08' }, G2: { result: 'pass', at: '2026-12-08' }, G7: { result: 'pass', by: 'ノエル', at: '2026-12-08' }, G3: { result: 'pass', by: 'ノエル|管理', at: '2026-12-08' } },
    switches: { values: { NOAH_PATROL_WAKE_KEY: 'super-secret-value-0123456789abcdef', NOAH_TEIKIBIN_KEY: 'another-secret', HOME: '/root', NOAH_ASK_FORM: 'true' } },
    worker: { keyPlaced: 'yes' }, d1: { lastCreatedAt: 1 }, phone: { device: 'iPhone' }, surprise: true,
  };
  const record = noahLaunchRecord(facts({ entries: { json: entries, source: 'odd.json' } }));
  const text = `${noahLaunchRecordMarkdown(record)}\n${JSON.stringify(record)}`;
  for (const secret of ['super-secret-value', 'another-secret', '/root']) assert.equal(text.includes(secret), false, secret);
  assert.deepEqual(record.gates.map((gate) => gate.human?.result ?? null), [null, null, null, null, null, null, null]);
  assert.equal(record.switches.find((row) => row.name === 'NOAH_ASK_FORM').production, 'true', '形の合う値は使う');
  const warnings = record.warnings.join('\n');
  for (const expected of ['gates.G1.result は pass か fail', 'gates.G2 には、誰が（by）と、いつ（at）が要ります', 'gates.G7 は使いません', 'gates.G3.by は、60 字までの 1 行の文', 'NOAH_PATROL_WAKE_KEY は鍵です', 'NOAH_TEIKIBIN_KEY は鍵です', 'switches.values.HOME は、Noah の切り替えの名前ではありません', 'worker.keyPlaced は true か false', '本番の __drizzle_migrations の created_at（1）が、journal に無い値', 'phone には、device・os', 'surprise は、知らない項目'])
    assert.ok(warnings.includes(expected), `${expected}\n${warnings}`);
});

void test('the launch record command: reads the repository, cites tests that exist, and only reads the files it is given', (t) => {
  // 出典の試験は、全部、今のリポジトリに題のまま有る（消した・題を変えた試験を、出典に書かない）。
  const evidence = noahLaunchEvidence(ROOT);
  assert.deepEqual(evidence.filter((item) => item.line === null).map((item) => `${item.path}: ${item.title}`), []);
  assert.equal(new Set(NOAH_LAUNCH_EVIDENCE.map((item) => item.id)).size, NOAH_LAUNCH_EVIDENCE.length);
  // 引数: 知らない物は断る。--ci と --fetch-ci は一緒に使えない。
  assert.throws(() => parseNoahLaunchRecordArgs(['--publish']), /知らない引数/);
  assert.throws(() => parseNoahLaunchRecordArgs(['--ci=a.json', '--fetch-ci']), /どちらか 1 つ/);
  assert.deepEqual(noahLaunchCiRuns({ check_runs: [{ name: 'verify', status: 'completed', conclusion: 'success', head_sha: 'f'.repeat(40), completed_at: '2026-12-04T06:00:00Z', output: { text: 'x' } }] }),
    [{ name: 'verify', status: 'completed', conclusion: 'success', headSha: 'f'.repeat(40), completedAt: '2026-12-04T06:00:00Z' }]);

  // 渡したファイル（審査者の数・合図の記録・ノエルの記入）だけを読んで、1 枚を作る。
  const dir = mkdtempSync(join(tmpdir(), 'noah-launch-record-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const at = Date.UTC(2026, 11, 5);
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ listed: 20, confirmed: { ran: 2 }, launch: { at, unchecked: 0, hostsProbedTwice: 0, flags: { patrol: false, intakePublic: false, askForm: false, probeL2: false } } }));
  writeFileSync(join(dir, 'wake.jsonl'), Array.from({ length: 90 }, (_, minute) => JSON.stringify({ outcome: 'ok', logs: [{ message: [JSON.stringify({ event: 'noah-wake', at: at + minute * MINUTE, status: 200, outcome: minute < 30 ? 'closed' : 'ok', reason: null })] }] })).join('\n'));
  writeFileSync(join(dir, 'entries.json'), JSON.stringify({ sites: { version: '310' } }));
  const options = parseNoahLaunchRecordArgs([`--state=${join(dir, 'state.json')}`, `--wake-log=${join(dir, 'wake.jsonl')}`, `--entries=${join(dir, 'entries.json')}`, '--ci-pending=push の権限が戻った後に CI で']);
  const gathered = gatherNoahLaunchFacts({ ...options, now: at }, ROOT);
  assert.equal(gathered.repo.head, execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim());
  assert.equal(gathered.repo.mirrorsEqual, true, 'drizzle/ と drizzle-main/ の journal は同じ');
  assert.equal(gathered.repo.migrations.at(-1).tag, JSON.parse(readFileSync(join(ROOT, 'drizzle-main/meta/_journal.json'), 'utf8')).entries.at(-1).tag);
  const record = noahLaunchRecord(gathered);
  assert.deepEqual([record.g2.result, record.g2.listed, record.g4.wake.minutes.closed, record.g4.wake.minutes.ok, record.g4.wake.passed], ['fail', 20, 30, 60, false]);
  assert.equal(record.versions.find((row) => row.label === 'Sites の版').value, '310');
  assert.equal(record.versions.find((row) => row.label === 'Sites の配備の ID').value.startsWith(TURN), true);
  // コマンドとして動かしても、同じ物を出す（標準出力。本番へは何も送らない）。
  const printed = execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', 'scripts/noah-launch-record.mjs', `--state=${join(dir, 'state.json')}`, '--ci-pending=push の権限が戻った後に CI で'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(printed, /^# Noah 公開の判定の記録\n/);
  assert.match(printed, /\| G2 品揃え \|.*載っている系列が 20 です/);
});

