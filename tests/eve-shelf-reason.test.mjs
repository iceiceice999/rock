// 棚の「選んだ理由」の 1 行・掲載枠の札と、掲載枠の優先の柵（W-eve-model-shelf-5、R-eve-model-shelf-02・03・04）。
// 決まりを、実装と別の計算（下の fence）で確かめる。1 つずつの例は eve-model-shelf・eve-shelf-select の試験にある。
// ここでは、段・費用・品質・例題の組を表にして全部回し、「どの組でも破れない」事を見る。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import { screen } from './fixtures/noah/screen.mjs';
import { chooseShelfModel } from '../lib/eve-model-shelf.ts';
import { eveChatWorkload } from '../lib/eve-chat.ts';
import { readShelfLedger } from '../lib/eve-shelf-ledger.ts';
import * as shelfSelect from '../lib/eve-shelf-select.ts';
import * as shelfFlags from '../lib/eve-shelf-flags.ts';
import * as cloud from '../lib/noah-cloud-contract.ts';
import * as intent from '../lib/owner-intent.ts';
import * as engineering from '../lib/noah-engineering.ts';
import { NOAH_ENGINEERING_EVE_MESSAGES } from '../lib/noah-i18n-engineering-eve.ts';

const { eveShelfRunChoice, eveShelfReasonText, readEveShelfChoice } = shelfSelect;
// 本人に見せる文そのもの。実装から読まずに、ここに書く（実装の文が消えたり変わったりしたら落ちる）。
const adLine = (n) => `例題に通り、品質と費用が同じ幅の候補 ${n} 件のうち、掲載枠の提供元を優先しました。`;
const TIERS = [30, 50, 100];

// ---- 選ぶ所（chooseShelfModel） ----

/** 検収に通った件が 100 件なら、実費の合計 = 1 件あたり × 100。 */
const model = (modelRef, unit, values = {}) => ({
  modelRef, ownerKind: 'provider', examPassed: true, accepted30d: 100, attempts30d: 100,
  costMilliYen30d: unit * (values.accepted30d ?? 100), examScoreBps: 10_000, medianSeconds: 5, sponsorTier: 0, ...values,
});
/** 決まりの文から書いた、同じ幅の候補。例題に通り、一番高い品質から 2 ポイントの中で、実費が基準の 1.1 倍まで（小数を使わず、10 倍と 11 倍で比べる）。 */
function fence(rows) {
  const passed = rows.filter((r) => r.examPassed);
  const quality = (r) => (r.accepted30d >= 20 ? Math.floor((r.accepted30d * 10_000) / r.attempts30d) : r.examScoreBps);
  const unit = (r) => (r.accepted30d === 0 ? Infinity : r.costMilliYen30d / r.accepted30d);
  const best = Math.max(...passed.map(quality));
  const near = passed.filter((r) => best - quality(r) <= 200);
  const base = Math.min(...near.filter((r) => r.ownerKind === 'provider' && r.accepted30d >= 20).map(unit));
  return near.filter((r) => unit(r) * 10 <= base * 11);
}
const choose = (rows, sponsorOpen = true) => chooseShelfModel(rows, { sponsorOpen });

/** 相手の候補の形。基準は 1 件あたり 100。費用は、安い・同じ・1.1 倍の手前・ちょうど・1 だけ超える・ずっと高い。 */
function* tables() {
  const kinds = [];
  for (const sponsorTier of [0, ...TIERS]) {
    for (const unit of [80, 100, 109, 110, 111, 300]) kinds.push([unit, { sponsorTier }]);
    kinds.push([10, { sponsorTier, examPassed: false }]);                                  // 例題に落ちた
    kinds.push([0, { sponsorTier, examPassed: false, accepted30d: 0, attempts30d: 0, examScoreBps: 0 }]); // 測っていない
    kinds.push([10, { sponsorTier, attempts30d: 103 }]);                                    // 品質が幅の外（97.08%）
    kinds.push([0, { sponsorTier, accepted30d: 0, attempts30d: 0 }]);                       // 実費が分からない
    kinds.push([110, { sponsorTier, accepted30d: 10, attempts30d: 10 }]);                   // 検収の記録が 20 件に足りない
  }
  const base = model('m-base', 100);
  for (const [i, a] of kinds.entries()) {
    yield [base, model('m-a', a[0], a[1])];
    for (const b of kinds.slice(i)) {
      yield [base, model('m-a', a[0], a[1]), model('m-b', b[0], b[1])];
      yield [model('m-z', 104, { sponsorTier: 30 }), model('m-a', a[0], a[1]), base, model('m-b', b[0], b[1])];
    }
  }
}

void test('理由の行: 優先が効いた選択には必ず付き、効かなかった選択には付かない（表の全部の組）', () => {
  const seen = new Map([...TIERS, 'none'].map((key) => [key, 0]));
  for (const rows of tables()) {
    const label = JSON.stringify(rows);
    const open = choose(rows), closed = choose(rows, false), unpaid = choose(rows.map((r) => ({ ...r, sponsorTier: 0 })));
    // 「優先が効いた」を、実装の印ではなく結果で決める: 誰も払っていない時と、選ばれた物が違う。
    const moved = open.chosen.modelRef !== unpaid.chosen.modelRef;
    assert.equal(open.sponsored, moved, label);
    assert.equal(open.reasonJa.includes('掲載枠'), moved, label);
    if (moved) {
      assert.equal(open.reasonJa, adLine(fence(rows).length), label);
      assert.ok(open.chosen.sponsorTier > 0, label);
    }
    // 掲載の段を見ない時は、払った提供元がいても、誰も払っていない時と同じ物を選び、行も付かない。
    assert.equal(closed.chosen.modelRef, unpaid.chosen.modelRef, label);
    assert.equal(closed.sponsored, false, label);
    assert.ok(!closed.reasonJa.includes('掲載枠'), label);
    const key = moved ? open.chosen.sponsorTier : 'none';
    seen.set(key, seen.get(key) + 1);
  }
  // 表が、4 つの場合の全部を本当に通っている事（1 つも通らずに合格、を防ぐ）。
  for (const [key, n] of seen) assert.ok(n > 0, `${key} の組が 1 つも無い`);
});

void test('柵: 同じ幅の外の候補は、どの段でも選ばれず、払った額を変えても結果が動かない（表の全部の組）', () => {
  let outsiders = 0;
  for (const rows of tables()) {
    const label = JSON.stringify(rows);
    const open = choose(rows), inside = new Set(fence(rows).map((r) => r.modelRef));
    assert.ok(inside.has(open.chosen.modelRef), label);
    assert.equal(open.band, inside.size, label);
    // 幅の中では、段が一番高い物。
    assert.equal(open.chosen.sponsorTier, Math.max(...rows.filter((r) => inside.has(r.modelRef)).map((r) => r.sponsorTier)), label);
    outsiders += rows.length - inside.size;
    for (const sponsorTier of [0, ...TIERS]) {
      const repaid = choose(rows.map((r) => (inside.has(r.modelRef) ? r : { ...r, sponsorTier })));
      assert.equal(repaid.chosen.modelRef, open.chosen.modelRef, label);
      assert.equal(repaid.reasonJa, open.reasonJa, label);
    }
  }
  assert.ok(outsiders > 0);
});

void test('順番: 幅の中では 100 → 50 → 30 → 払っていない提供元の順。払っていない提供元も、候補から消えない', () => {
  // 費用は、段の順の逆（払っていない物が一番安い）。名前の順でも決まらないようにする。
  const all = [model('m-1', 100), model('m-4', 105, { sponsorTier: 30 }), model('m-3', 107, { sponsorTier: 50 }), model('m-2', 110, { sponsorTier: 100 })];
  for (const rows of [all, [...all].reverse()]) {
    const order = [];
    let left = rows;
    while (left.length) {
      const choice = choose(left);
      assert.equal(choice.band, left.length, '幅の中の候補は、払っていない物も含めて全部残る');
      assert.equal(choice.sponsored, choice.chosen.sponsorTier > 0);
      assert.equal(choice.reasonJa.includes('掲載枠'), choice.sponsored);
      order.push(choice.chosen.sponsorTier);
      left = left.filter((r) => r.modelRef !== choice.chosen.modelRef);
    }
    assert.deepEqual(order, [100, 50, 30, 0]);
  }
  // どの組でも、払った提供元がいる事で、残る候補の数は減らない。
  for (const rows of tables()) assert.equal(choose(rows).band, choose(rows.map((r) => ({ ...r, sponsorTier: 0 }))).band);
});

void test('柵の境界: 基準がいくらでも、1.1 倍までは優先でき、それを 1 でも超えると段 100 でも優先できない', () => {
  for (const base of [1, 5, 9, 10, 11, 19, 20, 99, 100, 101, 105, 109, 1000, 12_345, 999_999]) {
    const limit = Math.floor((base * 11) / 10);
    for (const sponsorTier of TIERS) {
      const at = (unit) => choose([model('m-base', base), model('m-paid', unit, { sponsorTier })]);
      // 名前は m-base が先なので、同じ費用でも、優先が無ければ m-base が選ばれる。
      assert.equal(at(limit).chosen.modelRef, 'm-paid', `${base} → ${limit}（段 ${sponsorTier}）`);
      assert.equal(at(limit).reasonJa, adLine(2));
      assert.equal(at(limit + 1).chosen.modelRef, 'm-base', `${base} → ${limit + 1}（段 ${sponsorTier}）`);
      assert.ok(!at(limit + 1).reasonJa.includes('掲載枠'));
    }
  }
  // 1 件あたりが 110 をほんの少し超える時（11001 ÷ 100 = 110.01）も、切り捨てて中に入れない。
  assert.equal(choose([model('m-base', 100), model('m-paid', 0, { costMilliYen30d: 11_001, sponsorTier: 100 })]).chosen.modelRef, 'm-base');
});

// ---- 台帳から、選んだ理由の文まで（eveShelfRunChoice） ----

const SHA = 'a'.repeat(64), LEDGER_SHA = 'd'.repeat(64);
const M20 = cloud.NOAH_CLOUD_MODEL, M120 = cloud.NOAH_CLOUD_REASONING_MODEL, QWEN = cloud.NOAH_CLOUD_QWEN_MODEL;
const plan = { name: '計画', summary: '予定を立てる', input: 'メモ', outcome: '段取り', acceptance: '日付が合う', workload: 'plan', steps: [{ role: '並べる', output: '段取り' }] };
const stepRef = eveChatWorkload(plan);
const exam = (values = {}) => ({ examSet: 'plan-v1', examSetSha256: SHA, recordSha256: SHA, measuredOn: '2026-12-12', passed: 10, total: 10, medianMs: 2000, costMilliYen: null, ...values });
const row = (modelRef, providerRef, unit, values = {}) => ({ stepRef, modelRef, place: 'cloud', ownerKind: 'provider', providerRef, exam: exam(), accepted30d: 25, attempts30d: 25, costMilliYen30d: unit * 25, medianMs30d: 2000, ...values });
const contract = (providerRef, tier, values = {}) => ({ providerRef, tier, startsOn: '2026-12-01', endsOn: '2027-01-01', receiptRef: 'INV-1', ...values });
const ledger = (rows, sponsors = []) => readShelfLedger({ schema: 'eve-shelf-ledger/1', month: '2026-12', steps: [{ stepRef, nameJa: '計画', examSet: 'plan-v1', examSetSha256: SHA }], rows, sponsors, prices: [] });
const run = (book, values = {}) => eveShelfRunChoice({ plan, namedByUser: false, select: true, sponsorOpen: true, ledger: book, ledgerSha256: LEDGER_SHA, onDate: '2026-12-15', ...values });
/** 保存（JSON）と読み直しを通した後に、利用者に見せる文。 */
const shown = (choice) => {
  const { source, values } = eveShelfReasonText(readEveShelfChoice(JSON.parse(JSON.stringify(choice.record))));
  return source.replace('{n}', String(values.n));
};
/** 払った提供元の QWEN が 1.1 倍ちょうど。M20 が一番安い。 */
const paidBook = (tier, unit = 110, values = {}) => ledger([row(M20, 'cheap-co', 100), row(M120, 'other-co', 105), row(QWEN, 'paid-co', unit, values)], [contract('paid-co', tier)]);

void test('台帳から: 契約が効いた選択は、保存して読み直しても掲載枠の行が付く。効かなければ付かない', () => {
  for (const tier of TIERS) {
    const paid = run(paidBook(tier));
    assert.equal(paid.model, QWEN);
    assert.equal(shown(paid), adLine(3));
    const over = run(paidBook(tier, 111));
    assert.equal(over.model, M20);
    assert.ok(!shown(over).includes('掲載枠'));
    // 払った物が、もともと一番安い時は、優先は効いていない。
    const already = run(paidBook(tier, 90));
    assert.equal(already.model, QWEN);
    assert.ok(!shown(already).includes('掲載枠'));
  }
  // 契約の期間の外の日は、契約が無いのと同じ。
  const ended = ledger([row(M20, 'cheap-co', 100), row(QWEN, 'paid-co', 110)], [contract('paid-co', 100, { startsOn: '2026-11-01', endsOn: '2026-12-01' })]);
  assert.equal(run(ended).model, M20);
});

void test('台帳から: 例題に通っていない・測っていない・古い例題で測った候補は、どの段でも選ばれない', () => {
  const bad = { 落ちた: exam({ passed: 9 }), 測っていない: null, 古い例題: exam({ examSetSha256: 'b'.repeat(64) }) };
  for (const tier of TIERS) {
    for (const [name, value] of Object.entries(bad)) {
      const choice = run(paidBook(tier, 1, { exam: value }));
      assert.equal(choice.model, M20, `${name}（段 ${tier}）`);
      assert.ok(!shown(choice).includes('掲載枠'));
      // ほかに候補が無くても、払った物を出さず、今の動き（null）に戻る。
      assert.equal(run(ledger([row(QWEN, 'paid-co', 1, { exam: value })], [contract('paid-co', tier)])), null, `${name}だけ（段 ${tier}）`);
    }
  }
});

// ---- 設定から（lib/eve-shelf-server.ts） ----

/** 環境変数を読む本物のファイルを、見せかけの環境変数と台帳で動かす。 */
function server(env, book) {
  const reads = [], exports = {};
  const deps = {
    'cloudflare:workers': { env }, './eve-shelf-flags': shelfFlags, './eve-shelf-select': shelfSelect,
    './eve-shelf-current': { eveShelfCurrent: async () => { reads.push(1); return book && { ledger: book, sha256: LEDGER_SHA, onDate: '2026-12-15' }; } },
  };
  const source = readFileSync(new URL('../lib/eve-shelf-server.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  compileFunction(outputText, ['require', 'exports'])((name) => {
    assert.ok(name in deps, `知らない import: ${name}`);
    return deps[name];
  }, exports);
  return { choose: exports.eveShelfServer().choose, reads };
}

void test('設定: EVE_SHELF_SELECT が閉なら、台帳を読まずに今の動き（null）。EVE_SHELF_SPONSOR が閉なら、契約があっても優先しない', async () => {
  for (const select of [undefined, '', 'false', 'TRUE', '1']) {
    const closed = server({ EVE_SHELF_SELECT: select, EVE_SHELF_SPONSOR: 'true' }, paidBook(100));
    assert.equal(await closed.choose(plan, false), null);
    assert.equal(closed.reads.length, 0);
  }
  for (const sponsor of [undefined, '', 'false', 'TRUE', '1']) {
    const choice = await server({ EVE_SHELF_SELECT: 'true', EVE_SHELF_SPONSOR: sponsor }, paidBook(100)).choose(plan, false);
    assert.equal(choice.model, M20);
    assert.ok(!shown(choice).includes('掲載枠'));
  }
  const open = await server({ EVE_SHELF_SELECT: 'true', EVE_SHELF_SPONSOR: 'true' }, paidBook(100)).choose(plan, false);
  assert.equal(open.model, QWEN);
  assert.equal(shown(open), adLine(3));
});

void test('設定が 2 つとも開いていても、台帳が無い・棚が空・測った数字が無い時は、今の動き（null）に戻る', async () => {
  const unmeasured = ledger([row(M20, 'cheap-co', 100, { exam: null }), row(QWEN, 'paid-co', 100, { exam: null })], [contract('paid-co', 100)]);
  for (const book of [null, ledger([]), unmeasured]) {
    assert.equal(await server({ EVE_SHELF_SELECT: 'true', EVE_SHELF_SPONSOR: 'true' }, book).choose(plan, false), null);
  }
});

// ---- 利用者の画面（components/noah-personal-agents.tsx） ----

const owner = await intent.ownerScopeFor('eve-shelf-reason');
const agentId = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
async function detailPage(shelf, locale = 'ja') {
  const none = { default: () => null };
  const agent = { id: agentId, name: '表', summary: 's', input: 'i', outcome: 'o', acceptance: 'a', ...(shelf ? { shelf } : {}) };
  const ui = screen({
    locale,
    modules: {
      '@/lib/noah-cloud-contract': cloud, '@/lib/owner-intent': intent, '@/lib/noah-engineering': engineering, './noah-ready-detail': none,
      './noah-app-icon': none, './noah-art-motion': { NoahPinMotion: () => null }, './noah-appearance': { useNoahAppearance: () => 'dark' },
      './noah-adult': { NoahAdultGate: () => null, useNoahAdultAllowed: () => false }, './noah-agent-feedback': none, './noah-character-line': none, './noah-detail-pending': none,
    },
    fetch: ({ url }) => ({ body: { ownerScope: owner, ...(url.startsWith('/api/noah/personal-agents') ? { agent } : { connection: null, jobs: [] }) } }),
  });
  const page = ui.mount('components/noah-personal-agents.tsx', { id: agentId });
  await page.flush();
  return page;
}
const controls = (page) => ['button', 'input', 'select', 'textarea', 'a', 'summary'].map((type) => page.find(type).length);

void test('画面: 優先が効いた Agent の詳細にだけ、掲載枠の行がそのまま出る。押す所は 1 つも増えない（切り替えが無い）', async () => {
  const paid = await detailPage(run(paidBook(100)).record);
  assert.ok(paid.text().includes(adLine(3)));
  // 札は、選んだモデルの名前のとなり（同じ行）に 1 つ。優先が効いていない時は出ない。
  const badges = (page) => page.nodes().filter((node) => node.props?.['data-shelf-sponsored'] !== undefined);
  assert.deepEqual(badges(paid).map((node) => paid.text(node)), ['掲載枠']);
  const line = paid.find('p').find((node) => paid.nodes(node).includes(badges(paid)[0]));
  assert.ok(paid.text(line).includes(QWEN.split('/').at(-1)));
  const unpaid = await detailPage(run(paidBook(100), { sponsorOpen: false }).record);
  assert.ok(unpaid.text().includes('費用が一番小さい物を選びました。'));
  assert.ok(!unpaid.text().includes('掲載枠'));
  const plain = await detailPage(null);
  assert.ok(!plain.text().includes('掲載枠'));
  assert.equal(badges(unpaid).length + badges(plain).length, 0);
  assert.deepEqual(controls(paid), controls(plain));
  assert.deepEqual(controls(unpaid), controls(plain));
  // 英語の画面でも、広告である事が分かる。
  const english = await detailPage(run(paidBook(100)).record, 'en');
  assert.match(english.text(), /\bad(s|vert\w*)?\b/i);
  assert.match(english.text(badges(english)[0]), /\bad\b/i);
});

void test('Eve の文: 本人が「だめ」と決めた、出し方の文（先に使う事があります）と切り替えの文（優先を使わない）が無い', () => {
  // LLM のタブの「掲載枠」の札（W-eve-model-shelf-6）は、検証の結果の札なので、ここでは止めない。
  const refused = /(広告枠|掲載枠|掲載料|スポンサー).*(先に使|使わない|使う事|オフ|切り替え)/;
  assert.deepEqual(Object.keys(NOAH_ENGINEERING_EVE_MESSAGES).filter((text) => refused.test(text)), []);
  // Eve と自分用 Agent の画面は、掲載枠の文を自分で持たない（出るのは、選んだ理由の 1 行だけ）。コメントは見ない。
  const dir = new URL('../components/', import.meta.url);
  const files = readdirSync(dir).filter((name) => /^(eve-.*|noah-engineering-eve|noah-personal-agents)\.tsx$/.test(name));
  assert.ok(files.includes('noah-personal-agents.tsx') && files.includes('noah-engineering-eve.tsx'));
  for (const name of files) {
    const { outputText } = ts.transpileModule(readFileSync(new URL(name, dir), 'utf8'), { fileName: name, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, removeComments: true } });
    assert.doesNotMatch(outputText, /広告枠|掲載枠|EVE_SHELF_SPONSOR/, name);
  }
});
