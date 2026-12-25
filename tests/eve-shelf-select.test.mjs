// Eve が「つなげる LLM」を棚から選ぶ所（task 249）。作業票 codex/tasks/249-eve-shelf-wiring.md の 10 章 S1〜S9。
// 設計: docs/noah/model-shelf-wiring-20261211.md の 4 章。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEveShelfSelect, eveShelfRunChoice, readEveShelfChoice, eveShelfReasonText, EVE_SHELF_REASON_TEXTS } from '../lib/eve-shelf-select.ts';
import { readShelfLedger, shelfCandidates } from '../lib/eve-shelf-ledger.ts';
import { chooseShelfModel } from '../lib/eve-model-shelf.ts';
import { parseEveShelfFlags } from '../lib/eve-shelf-flags.ts';
import { NOAH_ENGINEERING_EVE_MESSAGES } from '../lib/noah-i18n-engineering-eve.ts';
import { eveChatWorkload } from '../lib/eve-chat.ts';

const SHA = 'a'.repeat(64), LEDGER_SHA = 'd'.repeat(64);
const M20 = '@cf/openai/gpt-oss-20b', M120 = '@cf/openai/gpt-oss-120b';
const exam = (examSet, values = {}) => ({ examSet, examSetSha256: SHA, recordSha256: 'c'.repeat(64), measuredOn: '2026-12-12', passed: 10, total: 10, medianMs: 2000, costMilliYen: null, ...values });
const row = (stepRef, modelRef, values = {}) => ({ stepRef, modelRef, place: 'cloud', ownerKind: 'provider', providerRef: 'cloudflare-workers-ai', exam: null, accepted30d: 0, attempts30d: 0, costMilliYen30d: 0, medianMs30d: 0, ...values });
const steps = ['extract', 'classify', 'synthesize', 'plan'].map((stepRef) => ({ stepRef, nameJa: stepRef, examSet: `${stepRef}-v1`, examSetSha256: SHA }));
const ledger = (rows, values = {}) => readShelfLedger({ schema: 'eve-shelf-ledger/1', month: '2026-12', steps, rows, sponsors: [], prices: [], ...values });
const plan = (values = {}) => ({ name: '計画', summary: '予定を立てる', input: 'メモ', outcome: '段取り', acceptance: '日付が合う', workload: 'plan', steps: [{ role: '並べる', output: '段取り' }], ...values });
const only120 = ledger([row('plan', M20, { exam: exam('plan-v1', { passed: 9 }) }), row('plan', M120, { exam: exam('plan-v1') })]);
const input = (values = {}) => ({ plan: plan(), namedByUser: false, select: true, sponsorOpen: false, ledger: only120, ledgerSha256: LEDGER_SHA, onDate: '2026-12-15', ...values });

void test('S1: EVE_SHELF_SELECT opens only on true; odd values stay closed with one warning', () => {
  assert.deepEqual(parseEveShelfSelect({}), { select: false, warnings: [] });
  assert.deepEqual(parseEveShelfSelect({ EVE_SHELF_SELECT: '' }), { select: false, warnings: [] });
  assert.deepEqual(parseEveShelfSelect({ EVE_SHELF_SELECT: 'false' }), { select: false, warnings: [] });
  assert.deepEqual(parseEveShelfSelect({ EVE_SHELF_SELECT: 'true' }), { select: true, warnings: [] });
  for (const value of ['1', 'TRUE']) {
    const parsed = parseEveShelfSelect({ EVE_SHELF_SELECT: value });
    assert.equal(parsed.select, false);
    assert.equal(parsed.warnings.length, 1);
  }
});

void test('S2: the six cases that leave the shelf unused return null', () => {
  assert.equal(eveShelfRunChoice(input({ select: false })), null);
  assert.equal(eveShelfRunChoice(input({ namedByUser: true })), null);
  assert.equal(eveShelfRunChoice(input({ ledger: null })), null);
  assert.equal(eveShelfRunChoice(input({ ledgerSha256: null })), null);
  const noPlanStep = readShelfLedger({ ...JSON.parse(JSON.stringify(only120)), steps: steps.filter((s) => s.stepRef !== 'plan'), rows: [] });
  assert.equal(eveShelfRunChoice(input({ ledger: noPlanStep })), null);
  assert.equal(eveShelfRunChoice(input({ ledger: ledger([row('plan', '@cf/meta/llama-x', { exam: exam('plan-v1') })]) })), null);
  assert.equal(eveShelfRunChoice(input({ ledger: ledger([row('plan', M20), row('plan', M120)]) })), null);
});

void test('S3: a plan design with only 120B passing picks 120B by speed, unsponsored', () => {
  const choice = eveShelfRunChoice(input());
  assert.equal(choice.model, M120);
  assert.deepEqual(choice.record, { schema: 'eve-shelf-choice/1', month: '2026-12', ledgerSha256: LEDGER_SHA, stepRef: 'plan', examSet: 'plan-v1', modelRef: M120, sponsored: false, basis: 'speed', band: 1, considered: 1 });
});

void test('S4: a design without a workload uses the same step as eveChatWorkload', () => {
  const design = plan({ workload: undefined, outcome: '作業の優先順位' });
  assert.equal(eveChatWorkload(design), 'plan');
  assert.equal(eveShelfRunChoice(input({ plan: design })).record.stepRef, 'plan');
  const extract = plan({ workload: undefined, summary: '抜き出す', outcome: '一覧', steps: [{ role: '拾う', output: '一覧' }] });
  assert.equal(eveChatWorkload(extract), 'extract');
  assert.equal(eveShelfRunChoice(input({ plan: extract })), null);
});

void test('S5: models the cloud runner cannot run are never chosen and not counted', () => {
  const llama = row('plan', '@cf/meta/llama-x', { exam: exam('plan-v1', { medianMs: 100 }) });
  assert.equal(eveShelfRunChoice(input({ ledger: ledger([llama]) })), null);
  const both = eveShelfRunChoice(input({ ledger: ledger([llama, row('plan', M20, { exam: exam('plan-v1') })]) }));
  assert.equal(both.model, M20);
  assert.equal(both.record.considered, 1);
});

void test('S6: a sponsored choice is recorded as sponsored', () => {
  const counted = { accepted30d: 25, attempts30d: 25, costMilliYen30d: 2500 };
  const sponsoredLedger = ledger([
    row('plan', M20, { ...counted, medianMs30d: 1000, exam: exam('plan-v1') }),
    row('plan', M120, { ...counted, medianMs30d: 5000, providerRef: 'sponsor-co', exam: exam('plan-v1') }),
  ], { sponsors: [{ providerRef: 'sponsor-co', tier: 100, startsOn: '2026-12-01', endsOn: '2027-01-01', receiptRef: 'INV-9' }] });
  const choice = eveShelfRunChoice(input({ ledger: sponsoredLedger, sponsorOpen: true }));
  assert.equal(choice.model, M120);
  assert.equal(choice.record.sponsored, true);
  assert.equal(choice.record.basis, 'cost');
  assert.equal(eveShelfRunChoice(input({ ledger: sponsoredLedger, sponsorOpen: false })).record.sponsored, false);
});

void test('S7: the same input gives the same answer', () => {
  assert.deepEqual(eveShelfRunChoice(input()), eveShelfRunChoice(input()));
});

void test('S8: a sponsored record always gets the ad-slot text; others never do', () => {
  const base = eveShelfRunChoice(input()).record;
  for (const basis of ['cost', 'speed']) {
    const text = eveShelfReasonText({ ...base, sponsored: true, basis, band: 3 });
    assert.ok(text.source.includes('掲載枠'));
    assert.equal(text.source, EVE_SHELF_REASON_TEXTS.sponsored);
    assert.deepEqual(text.values, { n: 3 });
  }
  assert.ok(!eveShelfReasonText({ ...base, sponsored: false, basis: 'cost' }).source.includes('掲載枠'));
  assert.ok(!eveShelfReasonText({ ...base, sponsored: false, basis: 'speed' }).source.includes('掲載枠'));
  assert.equal(eveShelfReasonText({ ...base, basis: 'cost' }).source, EVE_SHELF_REASON_TEXTS.cost);
  assert.equal(eveShelfReasonText({ ...base, basis: 'speed' }).source, EVE_SHELF_REASON_TEXTS.speed);
});

void test('S9: readEveShelfChoice accepts only exact, valid records', () => {
  const record = eveShelfRunChoice(input()).record;
  assert.deepEqual(readEveShelfChoice(JSON.parse(JSON.stringify(record))), record);
  assert.equal(readEveShelfChoice({ ...record, extra: 1 }), null);
  assert.equal(readEveShelfChoice({ ...record, modelRef: '@cf/meta/llama-x' }), null);
  assert.equal(readEveShelfChoice({ ...record, basis: 'price' }), null);
  assert.equal(readEveShelfChoice(null), null);
  assert.equal(readEveShelfChoice('x'), null);
});

// W-company-role-5（R-company-role-04 の守り 2〜4。守り 1 の持ち出しは tests/noah-agent-ledger-export.test.mjs）。
// S10・S11: 掲載料の無い行どうしは、自社の物もほかの会社の物も、同じ試験と同じ順で選ぶ。S12: 掲載料で先に使った時は、理由の行に出す（R-eve-model-shelf-04）。S13: 会社の名前だけで外さない。
const OWN = { ownerKind: 'own', providerRef: 'avokado' }, OTHER = { ownerKind: 'provider', providerRef: 'other-co' }, THIRD = { ownerKind: 'provider', providerRef: 'aaa-co' };
const record30 = (accepted, unit, ms) => ({ accepted30d: accepted, attempts30d: accepted, costMilliYen30d: accepted * unit, medianMs30d: ms });
/** 先頭を選んでは外して、選ばれる順の全部を出す。 */
const order = (rows, sponsorOpen = false) => {
  let rest = shelfCandidates(ledger(rows), 'plan', 'cloud', '2026-12-15'); const names = [];
  for (;;) {
    const { chosen } = chooseShelfModel(rest, { sponsorOpen });
    if (!chosen) return names;
    names.push(chosen.modelRef); rest = rest.filter((c) => c !== chosen);
  }
};

void test('S10: among rows with no sponsor contract, swapping which rows are ours never changes the order of choice, sponsor setting open or closed', () => {
  const sets = {
    cost: [record30(25, 300, 1000), record30(25, 100, 5000), record30(25, 200, 2000)],
    speed: [record30(25, 100, 3000), record30(25, 100, 2000), record30(25, 100, 1000)],
    'few records': [record30(25, 200, 1000), record30(5, 100, 5000), record30(25, 150, 2000)],
    'no records': [{ exam: exam('plan-v1', { medianMs: 9000 }) }, { exam: exam('plan-v1', { medianMs: 2000 }) }, { exam: exam('plan-v1', { medianMs: 5000 }) }],
  };
  const models = [M20, M120, 'model-x'];
  const owners = [[OTHER, OTHER, OTHER], [OWN, OTHER, THIRD], [THIRD, OWN, OTHER], [OTHER, THIRD, OWN], [OWN, OWN, OTHER], [OTHER, OWN, OWN], [OWN, OWN, OWN]];
  const expected = { cost: [M120, 'model-x', M20], speed: ['model-x', M120, M20], 'few records': [M120, 'model-x', M20], 'no records': [M120, 'model-x', M20] };
  for (const [name, values] of Object.entries(sets)) for (const kinds of owners) {
    const rows = models.map((model, i) => row('plan', model, { exam: exam('plan-v1'), ...values[i], ...kinds[i] }));
    for (const sponsorOpen of [false, true]) {
      assert.deepEqual(order(rows, sponsorOpen), expected[name], `${name}: ${kinds.map((k) => k.providerRef).join(",")} ${sponsorOpen}`);
      assert.deepEqual(order([...rows].reverse(), sponsorOpen), expected[name]);
    }
  }
});

void test('S11: the same exam decides for both sides; another company that passes is chosen, and ours that fails is not', () => {
  const pick = (mine, theirs) => eveShelfRunChoice(input({ ledger: ledger([row('plan', M20, { ...OWN, ...mine }), row('plan', M120, { ...OTHER, ...theirs })]) }))?.model ?? null;
  const pass = { exam: exam('plan-v1') }, fail = { exam: exam('plan-v1', { passed: 9, medianMs: 1 }) };
  assert.equal(pick(fail, pass), M120);
  assert.equal(pick({}, pass), M120, '試験を受けていない自社の物は選ばれない');
  assert.equal(pick(pass, fail), M20);
  assert.equal(pick(fail, fail), null);
  // 両方が通ったら、持ち主ではなく成績で決まる。
  assert.equal(pick({ exam: exam('plan-v1', { medianMs: 5000 }) }, pass), M120);
  assert.equal(pick(pass, { exam: exam('plan-v1', { medianMs: 5000 }) }), M20);
});

void test('S12: whenever sponsorship changes the choice, the record and its text in every language say so', () => {
  const AD = [/\bad(s|vert\w*)?\b/i, /广告/, /광고/, /publicidad|anunci/i, /إعلان/];
  const open = parseEveShelfFlags({ EVE_SHELF_SPONSOR: 'true' }).sponsor;
  assert.equal(open, true); assert.equal(parseEveShelfFlags({}).sponsor, false);
  let changed = 0, same = 0;
  for (const cost of [90, 100, 105, 110, 111, 200]) for (const tier of [30, 50, 100]) for (const payer of ['other-co', 'aaa-co']) {
    const book = ledger([row('plan', M20, { exam: exam('plan-v1'), ...record30(25, 100, 1000), ...OTHER }), row('plan', M120, { exam: exam('plan-v1'), ...record30(25, cost, 1000), ...THIRD })],
      { sponsors: [{ providerRef: payer, tier, startsOn: '2026-12-01', endsOn: '2027-01-01', receiptRef: 'INV-9' }] });
    const plain = eveShelfRunChoice(input({ ledger: book, sponsorOpen: false })), paid = eveShelfRunChoice(input({ ledger: book, sponsorOpen: open }));
    const text = eveShelfReasonText(readEveShelfChoice(JSON.parse(JSON.stringify(paid.record)))).source;
    const moved = paid.model !== plain.model;
    assert.equal(plain.record.sponsored, false);
    assert.equal(paid.record.sponsored, moved, `${payer} ${tier} ${cost}`);
    assert.equal(text.includes('掲載枠'), moved);
    if (moved) { changed++; NOAH_ENGINEERING_EVE_MESSAGES[text].forEach((line, i) => assert.match(line, AD[i])); } else same++;
  }
  assert.ok(changed > 0 && same > 0);
});

void test('S13: a company name alone never removes a candidate; with equal results every company is counted and can come first', () => {
  const companies = [OWN, OTHER, THIRD, ...['cloudflare-workers-ai', 'openai', 'google', 'meta'].map((providerRef) => ({ ownerKind: 'provider', providerRef })), { ownerKind: 'user', providerRef: 'my-lab' }];
  const results = { 'no records': (ms) => ({ exam: exam('plan-v1', { medianMs: ms }) }), 'with records': (ms) => ({ exam: exam('plan-v1'), ...record30(25, 100, ms) }) };
  for (const [name, result] of Object.entries(results)) for (const sponsorOpen of [false, true]) {
    // Eve が実際に使う入口: 名前だけが違う 2 行は 2 つとも候補に残り、名前を入れ替えても、速い方が選ばれる。
    for (const a of companies) for (const b of companies) {
      if (a === b) continue;
      const label = `${name}: ${a.providerRef} / ${b.providerRef} ${sponsorOpen}`;
      const pick = (ms20, ms120) => eveShelfRunChoice(input({ sponsorOpen, ledger: ledger([row('plan', M20, { ...result(ms20), ...a }), row('plan', M120, { ...result(ms120), ...b })]) }));
      for (const [choice, model] of [[pick(1000, 1000), M120], [pick(1000, 2000), M20], [pick(2000, 1000), M120]]) {
        assert.equal(choice.model, model, label);
        assert.equal(choice.record.considered, 2, label);
        assert.equal(choice.record.band, 2, label);
        assert.equal(choice.record.sponsored, false, label);
      }
    }
    // 全部の会社を並べ、速さの順位を 1 つずつ回す。どの会社も抜けず、どの会社も 1 番目になる。モデルの名前に会社の名前が入っていても同じ。
    const first = new Set();
    for (let shift = 0; shift < companies.length; shift++) {
      const ranked = companies.map((_, i) => companies[(i + shift) % companies.length]);
      const rows = ranked.map((company, i) => row('plan', `@cf/${company.providerRef}/model`, { ...result((i + 1) * 1000), ...company }));
      const names = rows.map((r) => r.modelRef);
      assert.deepEqual(order(rows, sponsorOpen), names, `${name} ${shift} ${sponsorOpen}`);
      first.add(names[0]);
    }
    assert.equal(first.size, companies.length);
  }
});
