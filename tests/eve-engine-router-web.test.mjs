// Web の Eve で、工程ごとにモデルを付ける（W-eve-engine-router-1・4・6・7）。
// 朝の試験（tests/eve-engine-router.test.mjs・tests/eve-operation-model.test.mjs）の期待は、ここでは変えない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import ts from 'typescript';
import { screen } from './fixtures/noah/screen.mjs';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as local from '../lib/eve-chat-local.ts';
import * as guidance from '../lib/noah-engineering-eve.ts';
import * as intent from '../lib/owner-intent.ts';
import * as crewTable from '../lib/eve-crew.ts';
import * as operationModel from '../lib/eve-operation-model.ts';
import { CREW_WORK, CREW_WORK_LABEL, EVE_OPERATIONS, EVE_WEB_ROLES, OPERATION_WORK, STEP_KIND_WORK, WORK_WEB_ROLE, webRoleWorks, workOfOperation } from '../lib/eve-crew.ts';
import { ENGINE_BASIS_TEXT, ENGINE_OWNER_TEXT, ENGINE_REASON_SOURCE, ENGINE_REASON_TEXTS, ENGINE_SPONSORED_WORD, engineReasonJa, engineReasonLine } from '../lib/eve-engine-reason.ts';
import { EVE_STEP_CANDIDATE_TEXT, EVE_STEP_TOGETHER_TEXT, chooseStepEngine, eveModelCompute, evePlanStepEngines, evePlanStepOperation, evePlanStepWork, eveWebRoleReason, eveWebStepCandidates } from '../lib/eve-step-engine.ts';
import { ENGINE_CANDIDATES_MAX, assignEngine, chooseEngineWithReason, validateStepProfile } from '../lib/eve-engine-router.ts';
import { LEGACY_PIXEL_PROFILE } from '../lib/rockstar-device-profile.ts';
import { EVE_USAGE_IDS_MAX, EVE_USAGE_ROWS_MAX, EVE_USAGE_TEXTS, eveBuildUsage, eveDesignTurnUsage, eveDesignUsage, eveDesignUsageRows, eveLargestModel, eveRunUsage, eveUsageAdd, eveUsageLine, eveUsageRow, eveUsageRows } from '../lib/eve-design-usage.ts';
import * as shelfNotice from '../lib/eve-shelf-notice.ts';
import * as shelfFlags from '../lib/eve-shelf-flags.ts';
import * as shelfSelect from '../lib/eve-shelf-select.ts';
import { EVE_SHELF_PENDING_TEXT, eveShelfNotice, readEveShelfNotice } from '../lib/eve-shelf-notice.ts';
import { createEveChatApi } from '../lib/eve-chat-api.ts';
import { eveCloudBuildModels, eveCloudModels, eveLocalBuildModels, eveManualModel, evePersonalPlan } from '../lib/eve-personal-build.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_QWEN_MODEL, NOAH_CLOUD_REASONING_MODEL, noahCloudNeurons } from '../lib/noah-cloud-contract.ts';
import { isNoahUnfilteredModelName } from '../lib/noah-model-catalog.mjs';
import { NOAH_LOCALES } from '../lib/noah-i18n-core.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';

const scope = await intent.ownerScopeFor('eve-router-web');
const small = NOAH_CLOUD_MODEL, large = NOAH_CLOUD_REASONING_MODEL, qwen = NOAH_CLOUD_QWEN_MODEL;
const WORKLOADS = chatProtocol.eveChatWorkloads;
const pass = (compute) => ({ passed: 10, total: 10, ...(compute === undefined ? {} : { compute }) });
const fail = { passed: 9, total: 10 };
const otherLocales = NOAH_LOCALES.filter(locale => locale !== 'ja');

// ---- W-eve-engine-router-1
void test('仕事の種類の表は1つで、操作の選び方とWebの用途とWebの役が、同じ表を読む', () => {
  // 操作の選び方は、正本のファイルの表そのものを渡す（写しを持たない）。
  assert.equal(operationModel.OPERATION_WORK, crewTable.OPERATION_WORK);
  assert.equal(operationModel.WORK_OPERATION, crewTable.WORK_OPERATION);
  assert.equal(operationModel.EVE_OPERATIONS, crewTable.EVE_OPERATIONS);
  // Web の設計案の用途 5 つ（形を整える reformat も）は、どれも操作の名前で、正本の種類のどれかに対応する。
  assert.equal(WORKLOADS.length, 5);
  assert.equal(workOfOperation('reformat'), 'chores');
  for (const workload of WORKLOADS) {
    assert.ok(EVE_OPERATIONS.includes(workload), workload);
    assert.ok(CREW_WORK.includes(workOfOperation(workload)), workload);
    assert.equal(workOfOperation(workload), OPERATION_WORK[workload]);
  }
  for (const unknown of ['publish', 'constructor', 'toString', '', null, undefined, 7, {}]) assert.equal(workOfOperation(unknown), null);
  // Web の 3 つの役が、5 つの種類を 1 回ずつ、抜けなく受け持つ。
  const taken = EVE_WEB_ROLES.flatMap(role => webRoleWorks(role));
  assert.deepEqual([...taken].sort(), [...CREW_WORK].sort());
  for (const role of EVE_WEB_ROLES) for (const work of webRoleWorks(role)) assert.equal(WORK_WEB_ROLE[work], role);
  // 手順の用途は、どんな文でも 5 つのどれかになる（壊れた手順でも投げない）。
  for (const step of [{ role: '担当者を抜き出す', output: '一覧' }, { role: '分類する', output: '札' }, { role: '比較して統合', output: '要約' },
    { role: '優先順位の計画を作る', output: '計画' }, {}, null, undefined, { role: 7, output: [] }]) {
    const operation = evePlanStepOperation(step);
    assert.ok(WORKLOADS.includes(operation));
    assert.ok(CREW_WORK.includes(OPERATION_WORK[operation]));
  }
  assert.equal(OPERATION_WORK[evePlanStepOperation({ role: '優先順位の計画を作る', output: '計画' })], 'design');
  assert.equal(OPERATION_WORK[evePlanStepOperation({ role: '比較して統合', output: '要約' })], 'write');
  assert.equal(OPERATION_WORK[evePlanStepOperation({ role: '分類する', output: '札' })], 'chores');
});

function roleTable(props = {}, models = [...eveCloudModels]) {
  const chosen = [];
  const ui = screen({ fetch: () => ({ body: { ownerScope: scope, models } }) });
  const page = ui.mount('components/eve-role-table.tsx', { owner: scope, models: {}, disabled: false, onChange: value => chosen.push(value), ...props });
  const line = (name, role) => page.text(page.nodes().find(node => node.props[name] === role));
  return { ui, page, chosen, line };
}

void test('Webの役割表は、役ごとの仕事の種類を正本の表から出し、選び方を言葉で分けて出す', async () => {
  const plain = roleTable();
  await plain.page.flush();
  for (const role of EVE_WEB_ROLES) {
    const works = plain.line('data-eve-role-works', role);
    // 正本の表にある種類が、その役の行に全部出る。ほかの役の種類は出ない。
    for (const work of CREW_WORK) assert.equal(works.includes(CREW_WORK_LABEL[work]), WORK_WEB_ROLE[work] === role, role + ' ' + work);
    const reason = plain.line('data-eve-role-reason', role);
    assert.ok(reason.includes(ENGINE_REASON_TEXTS[role === 'build' ? 'atBuild' : 'preference']), reason);
    // 測っていない物を、測ったように見せない。
    if (role !== 'build') assert.ok(reason.includes('決めた順') && reason.includes('測っていない') && !reason.includes(ENGINE_BASIS_TEXT.measured), reason);
  }
  // 本人が選んだ役は「本人が選んだ」と出る。ほかの役は変わらない。
  const picked = roleTable({ models: { run: qwen } });
  await picked.page.flush();
  assert.ok(picked.line('data-eve-role-reason', 'run').includes(ENGINE_OWNER_TEXT));
  assert.ok(picked.line('data-eve-role-reason', 'design').includes(ENGINE_REASON_TEXTS.preference));
  // 選ぶ所の数と、押した時に届く値は、今までと同じ。
  assert.equal(picked.page.find('select').length, EVE_WEB_ROLES.length);
  await picked.page.change(picked.page.find('select')[0], small);
  assert.deepEqual({ ...picked.chosen.at(-1) }, { run: qwen, design: small });
});

// ---- W-eve-engine-router-7
void test('理由の行は、測った結果・決めた順・本人が選んだ、の出どころを言葉で分け、掲載枠の時だけ「掲載枠」と出す', () => {
  for (const kind of Object.keys(ENGINE_REASON_TEXTS)) {
    const line = engineReasonLine(kind, 3), text = engineReasonJa(line);
    assert.equal(line.source, ENGINE_REASON_SOURCE[kind]);
    assert.ok(!text.includes('{'), text);
    // 「例題で測った結果で選択」と書くのは、出どころが測った結果の時だけ。
    assert.equal(text.includes(ENGINE_BASIS_TEXT.measured), line.source === 'measured' && kind !== 'atBuild', kind);
    assert.equal(text.includes(ENGINE_SPONSORED_WORD), kind === 'sponsored', kind);
    assert.equal(text.includes('決めた順'), kind === 'preference', kind);
  }
  assert.match(ENGINE_REASON_TEXTS.preference, /測っていない/);
  assert.match(ENGINE_OWNER_TEXT, /本人が選んだ/);
  assert.ok(!ENGINE_OWNER_TEXT.includes(ENGINE_BASIS_TEXT.measured));
  assert.equal(engineReasonJa(engineReasonLine('least', 2)), '例題で測った結果で選択。例題に通った 2 件のうち、使う計算が一番少ない物');
  for (const bad of [-1, 1.5, NaN, Infinity, '3']) assert.equal(engineReasonLine('least', bad).values.n, 0);
  assert.throws(() => engineReasonLine('toString'));
  // 役ごとの理由。手順づくりの自動だけが「ビルドの時に測る」。
  assert.equal(eveWebRoleReason('build').kind, 'atBuild');
  for (const role of ['design', 'run']) assert.equal(eveWebRoleReason(role).kind, 'preference');
  for (const role of EVE_WEB_ROLES) { assert.equal(eveWebRoleReason(role, qwen).kind, 'owner'); assert.equal(eveWebRoleReason(role, '').kind === 'owner', false); }
});

void test('理由と使った計算の文は、どの言語にも訳があり、掲載枠と見込みの語が訳にも残る', () => {
  const sources = [...Object.values(ENGINE_REASON_TEXTS), ENGINE_SPONSORED_WORD, EVE_STEP_CANDIDATE_TEXT, EVE_STEP_TOGETHER_TEXT, EVE_SHELF_PENDING_TEXT, ...Object.values(EVE_USAGE_TEXTS),
    ...Object.values(CREW_WORK_LABEL), '仕事の種類', '選び方', 'モデル', '選べるモデルがありません', '手順ごとの仕事の種類とモデル'];
  const values = { model: 'GPT-OSS 20B', n: 3, used: 11, estimate: 22, diff: 11 };
  const estimateWord = { en: /estimate/i, 'zh-CN': /预估/, ko: /예상/, es: /estimación/i, ar: /التقدير/ };
  for (const locale of otherLocales) {
    for (const source of sources) {
      const text = noahTranslate(locale, source, values);
      assert.notEqual(text, source.replace(/\{(\w+)\}/g, (_, key) => String(values[key])), locale + ' ' + source);
      assert.ok(!/\{\w+\}/.test(text), text);
      for (const key of Object.keys(values)) if (source.includes('{' + key + '}')) assert.ok(text.includes(String(values[key])), text);
    }
    const word = noahTranslate(locale, ENGINE_SPONSORED_WORD).toLowerCase();
    assert.ok(noahTranslate(locale, ENGINE_REASON_TEXTS.sponsored).toLowerCase().includes(word), locale);
    for (const kind of ['preference', 'least', 'shelf', 'owner', 'atBuild', 'none']) assert.ok(!noahTranslate(locale, ENGINE_REASON_TEXTS[kind], values).toLowerCase().includes(word), locale + ' ' + kind);
    for (const kind of ['less', 'notLess', 'probed']) assert.match(noahTranslate(locale, EVE_USAGE_TEXTS[kind], values), estimateWord[locale], locale);
  }
  for (const kind of ['less', 'notLess', 'probed']) assert.match(EVE_USAGE_TEXTS[kind], /見込み/);
});

// ---- W-eve-engine-router-4
void test('例題に通ったモデルが2つある時、使う計算が少ない方を選び、理由に出す', () => {
  const candidates = [{ model: 'big', compute: 90, exam: pass() }, { model: 'tiny', compute: 30, exam: pass() }];
  for (const list of [candidates, [...candidates].reverse()]) {
    const choice = chooseStepEngine({ candidates: list });
    assert.equal(choice.model, 'tiny');
    assert.equal(choice.reason.kind, 'least');
    assert.equal(choice.reason.source, 'measured');
    assert.match(engineReasonJa(choice.reason), /例題に通った 2 件のうち、使う計算が一番少ない物/);
    assert.equal(choice.sponsored, false);
  }
  // 同じ量なら、決めた順で先の物。
  assert.equal(chooseStepEngine({ candidates: [{ model: 'a', compute: 5, exam: pass() }, { model: 'b', compute: 5, exam: pass() }] }).model, 'a');
  // 例題に通った物が 1 つでもあれば、測っていない物は（計算が少なくても）選ばない。
  const mixed = chooseStepEngine({ candidates: [{ model: 'unmeasured', compute: 1 }, { model: 'passed', compute: 80, exam: pass() }] });
  assert.equal(mixed.model, 'passed');
  assert.equal(mixed.reason.values.n, 1);
  // 例題で使った計算は、通った候補の全部にある時だけ比べる。
  assert.equal(chooseStepEngine({ candidates: [{ model: 'a', compute: 10, exam: pass(500) }, { model: 'b', compute: 90, exam: pass(40) }] }).model, 'b');
  assert.equal(chooseStepEngine({ candidates: [{ model: 'a', compute: 10, exam: pass(500) }, { model: 'b', compute: 90, exam: pass() }] }).model, 'a');
});

void test('測った数字が無いモデルどうしは決めた順で選び、理由に「決めた順」と出す。通らなかったモデルは選ばない', () => {
  const plain = chooseStepEngine({ candidates: [{ model: 'first', compute: 50 }, { model: 'second', compute: 5 }] });
  assert.equal(plain.model, 'first');
  assert.equal(plain.reason.kind, 'preference');
  assert.match(engineReasonJa(plain.reason), /決めた順/);
  assert.ok(!engineReasonJa(plain.reason).includes(ENGINE_BASIS_TEXT.measured));
  // 通らなかった物は、先頭でも選ばない。測っていない物として選び直さない。
  const skipped = chooseStepEngine({ candidates: [{ model: 'failed', compute: 1, exam: fail }, { model: 'unmeasured', compute: 9 }] });
  assert.equal(skipped.model, 'unmeasured');
  assert.equal(skipped.reason.kind, 'preference');
  const none = chooseStepEngine({ candidates: [{ model: 'failed', compute: 1, exam: fail }, { model: 'zero', compute: 1, exam: { passed: 0, total: 3 } }] });
  assert.equal(none.model, null);
  assert.equal(none.reason.kind, 'none');
  assert.equal(chooseStepEngine({ candidates: [] }).model, null);
});

void test('本人が選んだモデルと棚の結果が先で、掲載枠で先にした時は理由に必ず「掲載枠」と出る', () => {
  const candidates = [{ model: 'a', compute: 1, exam: pass() }, { model: 'b', compute: 2, exam: pass() }];
  const owner = chooseStepEngine({ candidates, owner: 'mine', shelf: { model: 'b', sponsored: true } });
  assert.deepEqual([owner.model, owner.reason.kind, owner.sponsored], ['mine', 'owner', false]);
  const sponsored = chooseStepEngine({ candidates, shelf: { model: 'b', sponsored: true } });
  assert.deepEqual([sponsored.model, sponsored.reason.kind, sponsored.sponsored], ['b', 'sponsored', true]);
  assert.ok(engineReasonJa(sponsored.reason).includes(ENGINE_SPONSORED_WORD));
  // 掲載枠でない時は「掲載枠」と出さない。
  const plain = chooseStepEngine({ candidates, shelf: { model: 'b', sponsored: false } });
  assert.deepEqual([plain.model, plain.reason.kind, plain.sponsored], ['b', 'shelf', false]);
  assert.ok(!engineReasonJa(plain.reason).includes(ENGINE_SPONSORED_WORD));
  // 印が真偽の値でない棚の結果は、使わない。札を出さずに優先したままにしない。
  for (const value of ['true', 'false', 1, 0, null, undefined]) {
    const doubted = chooseStepEngine({ candidates, shelf: { model: 'b', sponsored: value } });
    assert.deepEqual([doubted.model, doubted.reason.kind, doubted.sponsored], ['a', 'least', false]);
  }
  // 掲載枠の印が付くのは、理由の行に言葉がある時だけ（知らせずに優先しない）。
  for (const input of [{ candidates }, { candidates, owner: 'mine' }, { candidates, shelf: { model: 'a', sponsored: true } }, { candidates: [] }]) {
    const choice = chooseStepEngine(input);
    assert.equal(choice.sponsored, engineReasonJa(choice.reason).includes(ENGINE_SPONSORED_WORD));
  }
  // 名前の無い棚の結果・空の本人の選択は、無い物として扱う。
  assert.equal(chooseStepEngine({ candidates, shelf: { model: '', sponsored: true }, owner: '' }).model, 'a');
});

void test('棚の結果と候補は、信じずに確かめる: 例題に通らない物・候補に無い物・無検閲・許可の無い外のモデルを選ばない', () => {
  const passed = { model: 'ok', compute: 50, exam: pass() };
  // 棚が名前を出しても、通っていない・測っていない・候補に無い・候補が 0 件なら、使わない。
  for (const sponsored of [true, false]) {
    for (const bad of [{ model: 'bad', compute: 1, exam: fail }, { model: 'bad', compute: 1 }]) {
      const choice = chooseStepEngine({ candidates: [bad, passed], shelf: { model: 'bad', sponsored } });
      assert.deepEqual([choice.model, choice.reason.kind, choice.sponsored], ['ok', 'least', false]);
    }
    assert.equal(chooseStepEngine({ candidates: [passed], shelf: { model: 'missing', sponsored } }).model, 'ok');
    assert.deepEqual([chooseStepEngine({ candidates: [], shelf: { model: 'ok', sponsored } })].map(c => [c.model, c.reason.kind, c.sponsored]), [[null, 'none', false]]);
  }
  for (const broken of ['ok', 7, [], {}, { model: 7, sponsored: true }]) assert.equal(chooseStepEngine({ candidates: [passed], shelf: broken }).reason.kind, 'least');
  // 無検閲のモデルは、例題に通っていて計算が少なくても、許可の印が付いていても、候補から外す。棚の結果でも選ばない。
  assert.ok(isNoahUnfilteredModelName(eveManualModel));
  const open = { model: eveManualModel, compute: 1, exam: pass(), permitted: true };
  assert.equal(chooseStepEngine({ candidates: [open, passed], shelf: { model: eveManualModel, sponsored: true } }).model, 'ok');
  assert.equal(chooseStepEngine({ candidates: [open] }).model, null);
  // 外のモデルは、名前か置き場で見分ける。許可の印が true の時だけ候補に残る。
  for (const outside of [{ model: 'claude-opus' }, { model: 'codex' }, { model: 'anthropic/x' }, { model: 'gpt-x', place: 'codex-local' }, { model: 'search-x', place: 'claude-search' }]) {
    const candidate = { compute: 1, exam: pass(), ...outside };
    for (const permitted of [undefined, false, 'true', 1, null]) {
      const choice = chooseStepEngine({ candidates: [{ ...candidate, permitted }, passed], shelf: { model: candidate.model, sponsored: false } });
      assert.deepEqual([choice.model, choice.considered], ['ok', 1], candidate.model);
    }
    assert.equal(chooseStepEngine({ candidates: [{ ...candidate, permitted: true }, passed] }).model, candidate.model);
  }
});

void test('工程からエンジンを決める答えは1つ: Webの選び方は正本を呼ぶだけで、食い違っていた5つの入力でも同じ', () => {
  const tiny = { model: small, compute: 30, smarts: 1 }, big = { model: large, compute: 90, smarts: 3 };
  const cases = [
    ['測った数字が無い 2 つ', { candidates: [tiny, big] }, small, 'preference'],
    ['両方通った。大きい方が速い', { candidates: [{ ...big, exam: pass() }, { ...tiny, exam: pass() }] }, small, 'least'],
    ['無検閲が混ざる', { candidates: [{ model: eveManualModel, compute: 1, exam: pass() }, { ...tiny, exam: pass() }] }, small, 'least'],
    ['本人が 120B を選んだ', { candidates: [{ ...tiny, exam: pass() }, { ...big, exam: pass() }], owner: large }, large, 'owner'],
    ['賢さの下限 3・小さい方は 1', { candidates: [{ ...tiny, exam: pass() }, { ...big, exam: pass() }], minSmarts: 3 }, large, 'least'],
  ];
  for (const [name, input, model, kind] of cases) {
    const main = chooseEngineWithReason(input);
    assert.deepEqual(chooseStepEngine(input), main, name);
    assert.deepEqual([main.model, main.reason.kind, main.sponsored], [model, kind, false], name);
    assert.ok(engineReasonJa(main.reason).length > 0);
  }
  // 賢さの分からない候補は、下限を満たすと言えないので外す。
  assert.equal(chooseEngineWithReason({ candidates: [{ model: 'x', compute: 1, exam: pass() }], minSmarts: 1 }).model, null);
  // 選び方の中身は、Web の側に残っていない（同じ事を決める所を 2 つにしない）。
  const source = readFileSync(new URL('../lib/eve-step-engine.ts', import.meta.url), 'utf8');
  assert.ok(!source.includes("engineReasonLine('least'") && !source.includes("engineReasonLine('sponsored'"));
  // 理由を付けない割り当て（assignEngine）の答えは変わらない: 測っていない物しか無ければ止まる。
  const row = { modelRef: small, ownerKind: 'own', examPassed: false, accepted30d: 0, attempts30d: 0, costMilliYen30d: 0, examScoreBps: 0, medianSeconds: 1, sponsorTier: 0, smarts: 3 };
  assert.deepEqual(assignEngine({ kind: 'draft', minSmarts: 1, fitPlaces: ['cloud'], typicalTokens: 1, stallRisk: 0, fallback: ['cloud'] }, { cloud: [row] }, LEGACY_PIXEL_PROFILE), { held: 'no-engine' });
});

void test('エンジンの振り分けの8つの工程も、仕事の種類の正本の表に対応する', () => {
  const kinds = JSON.parse(readFileSync(new URL('../data/eve/step-profiles.json', import.meta.url), 'utf8')).profiles.map(profile => validateStepProfile(profile).kind);
  assert.equal(kinds.length, 8);
  assert.deepEqual(new Set(Object.keys(STEP_KIND_WORK)), new Set(kinds));
  for (const kind of kinds) assert.ok(CREW_WORK.includes(STEP_KIND_WORK[kind]), kind);
  assert.deepEqual(['research', 'harvest', 'classify', 'extract', 'format', 'draft', 'implement', 'review'].map(kind => STEP_KIND_WORK[kind]),
    ['search', 'search', 'chores', 'chores', 'chores', 'write', 'code', 'design']);
  // 同じ名前の操作と工程は、同じ種類になる。
  for (const kind of kinds) if (Object.hasOwn(OPERATION_WORK, kind)) assert.equal(STEP_KIND_WORK[kind], OPERATION_WORK[kind], kind);
});

void test('候補の形が壊れていても投げず、壊れた候補は選ばない。同じ入力なら同じ答え', () => {
  const bad = [null, undefined, 7, 'model', {}, { model: '', compute: 1 }, { model: 'x'.repeat(201), compute: 1 }, { model: 'neg', compute: -1 }, { model: 'nan', compute: NaN },
    { model: 'inf', compute: Infinity }, { model: 'over', compute: 1, exam: { passed: 11, total: 10 } }, { model: 'zero', compute: 1, exam: { passed: 0, total: 0 } },
    { model: 'frac', compute: 1, exam: { passed: 1.5, total: 2 } }, { model: 'badUse', compute: 1, exam: { passed: 2, total: 2, compute: -3 } }];
  const good = { model: 'good', compute: 40 };
  const choice = chooseStepEngine({ candidates: [...bad, good, { model: 'good', compute: 1, exam: pass() }] });
  // 同じ名前は、先の 1 つだけ（後から来た同じ名前の、通った結果で上書きしない）。
  assert.deepEqual([choice.model, choice.reason.kind, choice.considered], ['good', 'preference', 1]);
  for (const input of [null, undefined, {}, { candidates: null }, { candidates: 'x' }, { candidates: bad }]) assert.equal(chooseStepEngine(input).model, null);
  // 上限より後ろの候補は見ない。
  const many = Array.from({ length: ENGINE_CANDIDATES_MAX + 5 }, (_, index) => ({ model: 'm' + index, compute: 100 - index, exam: pass() }));
  const capped = chooseStepEngine({ candidates: many });
  assert.equal(capped.considered, ENGINE_CANDIDATES_MAX);
  assert.equal(capped.model, 'm' + (ENGINE_CANDIDATES_MAX - 1));
  const input = { candidates: [{ model: 'a', compute: 3, exam: pass() }, { model: 'b', compute: 2, exam: pass() }] };
  assert.deepEqual(chooseStepEngine(input), chooseStepEngine(structuredClone(input)));
});

void test('Webの自動の候補は表から読み、Claude・Codex・無検閲・本人だけが選べるモデルを入れない', () => {
  for (const workload of WORKLOADS) {
    const candidates = eveWebStepCandidates(workload), names = candidates.map(c => c.model);
    assert.deepEqual([...names].sort(), [...eveCloudBuildModels].sort(), workload);
    for (const name of names) {
      assert.ok(!/claude|codex|anthropic/iu.test(name), name);
      assert.ok(!isNoahUnfilteredModelName(name), name);
      assert.notEqual(name, qwen);
    }
    // 決めた順は、使う計算が少ない順。先頭は、今の実行の標準と同じ（画面に出すモデルと、動くモデルを食い違わせない）。
    const computes = candidates.map(c => c.compute);
    assert.deepEqual(computes, [...computes].sort((a, b) => a - b));
    assert.equal(names[0], NOAH_CLOUD_MODEL);
    assert.ok(candidates.every(c => c.exam === undefined));
    // 許していない時: 本人の選択も棚の結果も無ければ、表の先頭だけが選ばれる。
    assert.equal(chooseStepEngine({ candidates }).model, NOAH_CLOUD_MODEL);
  }
  assert.equal(eveModelCompute(small), noahCloudNeurons(1e6, 1e6, small));
  assert.ok(eveModelCompute(small) < eveModelCompute(large));
  assert.equal(eveModelCompute('unknown-model'), Number.MAX_SAFE_INTEGER);
});

const steps = [
  { agentId: null, role: 'メモから担当者を抜き出す', output: '担当者の一覧' },
  { agentId: null, role: '内容を比較して統合する', output: '要約の文' },
  { agentId: null, role: '優先順位を付ける', output: '計画' },
];
void test('手順の1つずつに、仕事の種類・モデル・理由が付く。今のWebは、実行のモデル1つを全部の手順に付ける', () => {
  const rows = evePlanStepEngines({ steps }, { candidates: eveWebStepCandidates });
  assert.deepEqual(rows.map(row => row.work), ['chores', 'write', 'design']);
  assert.deepEqual(rows.map(row => row.workLabel), ['chores', 'write', 'design'].map(work => CREW_WORK_LABEL[work]));
  for (const [index, row] of rows.entries()) {
    assert.equal(row.index, index);
    assert.equal(row.role, 'run');
    assert.equal(row.candidate, false);
    assert.equal(row.engine.model, NOAH_CLOUD_MODEL);
    assert.equal(row.engine.reason.kind, 'preference');
  }
  // 本人が実行のモデルを選んでいれば、どの手順もそのモデルで、理由は「本人が選んだ」。
  for (const row of evePlanStepEngines({ steps }, { candidates: eveWebStepCandidates, owner: qwen })) assert.deepEqual([row.engine.model, row.engine.reason.kind], [qwen, 'owner']);
  // 候補の Agent が付いた手順にも、実行のモデルと理由を付ける（候補はまだつながっていない。動かすのは実行のモデル）。
  const mixed = evePlanStepEngines({ steps: [{ ...steps[0], agentId: 'project-' + 'a'.repeat(64) }, steps[1]] }, { candidates: eveWebStepCandidates });
  assert.deepEqual(mixed.map(row => [row.candidate, row.engine.model, row.engine.reason.kind]), [[true, NOAH_CLOUD_MODEL, 'preference'], [false, NOAH_CLOUD_MODEL, 'preference']]);
  assert.deepEqual(evePlanStepEngines({ steps: [{ ...steps[0], agentId: 'x' }] }, { candidates: eveWebStepCandidates, owner: qwen }).map(row => [row.candidate, row.engine.model, row.engine.reason.kind]), [[true, qwen, 'owner']]);
  // 手順は 4 つまで。壊れた設計案でも投げない。
  assert.equal(evePlanStepEngines({ steps: Array.from({ length: 9 }, () => steps[0]) }, { candidates: eveWebStepCandidates }).length, 4);
  for (const plan of [null, undefined, {}, { steps: 'x' }, { steps: [] }]) assert.deepEqual(evePlanStepEngines(plan, { candidates: eveWebStepCandidates }), []);
  assert.equal(evePlanStepEngines({ steps: [null, 7] }, { candidates: eveWebStepCandidates }).length, 2);
});

void test('仕事の種類は、言葉から見分けられる時だけ付ける。コード・調べ物・決まった言葉が無い文を「抜き出し・分類・整形」と言わない', () => {
  const work = (role, output = '結果') => evePlanStepWork({ role, output });
  for (const role of ['Pythonのコードを書く', 'ウェブを検索して記事を集める', '資料を調べる', 'Write the code', 'Search the web and collect articles', '制定计划', '계획을 세운다', 'ضع خطة', '入力を受け取る', '',
    '分類のプログラムを書く']) assert.equal(work(role), null, role);
  for (const [role, kind] of [['担当者を抜き出す', 'chores'], ['日付を抽出する', 'chores'], ['文の形を整形する', 'chores'], ['Extract the owners', 'chores'], ['メールを分類する', 'chores'], ['Classify emails', 'chores'],
    ['2 つの案を比較する', 'write'], ['優先順位を付ける', 'design'], ['Plan the week', 'design']]) assert.equal(work(role), kind, role);
  for (const broken of [null, undefined, {}, { role: 7, output: [] }]) assert.equal(evePlanStepWork(broken), null);
  // 道具やページを作る仕事・何の提案か分からない仕事に、「抜き出し・分類・整形」「設計・判断・見直し」の札を付けない。
  for (const role of ['ログを分類するツールを開発する', '計画表をHTMLで作る', '返信文を提案する', '比較用のSQLを書く', '分類の機能を実装する', 'Develop a tool that classifies logs', 'Build the plan table in HTML', 'Propose a reply'])
    assert.equal(work(role), null, role);
  // 2 つの種類の言葉が混ざって、決めきれない時も付けない。同じ種類の中の 2 つ（抜き出しと分類）は、その種類のまま。
  for (const role of ['メールを分類して優先順位を付ける', '担当者を抜き出して比較する', '案を比較して計画を立てる', 'Classify the emails and plan the week']) assert.equal(work(role), null, role);
  assert.equal(work('担当者を抜き出す', '計画'), null);
  assert.equal(work('担当者を抜き出して分類する'), 'chores');
  // 見分けられない手順には、種類の名前も付かない。モデルと理由は付く。
  const [row] = evePlanStepEngines({ steps: [{ agentId: null, role: 'Pythonのコードを書く', output: 'コード' }] }, { candidates: eveWebStepCandidates });
  assert.deepEqual([row.work, row.workLabel, row.engine.model, row.engine.reason.kind], [null, null, NOAH_CLOUD_MODEL, 'preference']);
  // 抜き出しの例題に通ったモデルを、見分けられない手順で「測った」と言わない。通らなかったモデルは、選び直さない。
  const candidates = () => [{ model: 'bad', compute: 1, exam: fail }, { model: 'ok', compute: 5, exam: pass() }];
  for (const separate of [false, true]) {
    const [guess] = evePlanStepEngines({ steps: [{ role: 'コードを書く', output: 'コード' }] }, { candidates, separate });
    assert.deepEqual([guess.engine.model, guess.engine.reason.kind], ['ok', 'preference']);
    assert.deepEqual(evePlanStepEngines({ steps: [steps[0]] }, { candidates, separate }).map(item => [item.engine.model, item.engine.reason.kind]), [['ok', 'least']]);
  }
});

void test('設計の画面: 「標準候補」は、自動のビルドで先に試すモデルと同じ', async () => {
  // 計画の設計案でも、クラウドは計算が少ない方から例題を試す（services/noah-cloud-agents/eve-chat.mjs）。
  const cloud = readFileSync(new URL('../services/noah-cloud-agents/eve-chat.mjs', import.meta.url), 'utf8');
  assert.match(cloud, /orderEveBuildCandidates\(\{ workload: eveChatWorkload\(plan\), place: 'cloud', smallestFirst: true \}\)/);
  for (const outcome of ['1週間の計画', '比較の結果', '担当者の一覧']) {
    const s = eve({ design: { ...plan, outcome, steps: [{ agentId: null, role: '整える', output: outcome }] } });
    await s.page.flush();
    await s.page.press(s.page.find('button').find(button => button.props['aria-label'] === 'Agentを作る'));
    await ask(s);
    assert.match(s.page.text(), /標準候補 GPT-OSS 20B/, outcome);
  }
});

void test('まとめて動かす時は、全部の手順の例題に通ったモデルから選ぶ。手順ごとに動かせる時は、手順ごとに選ぶ', () => {
  // 小さい方は、抜き出しには通るが、統合には通らない。大きい方は、両方に通る。
  const table = {
    extract: [{ model: 'small', compute: 10, exam: pass() }, { model: 'large', compute: 60, exam: pass() }],
    synthesize: [{ model: 'small', compute: 10, exam: fail }, { model: 'large', compute: 60, exam: pass() }],
  };
  const plan = { steps: steps.slice(0, 2) };
  const candidates = operation => table[operation] ?? [];
  const joined = evePlanStepEngines(plan, { candidates });
  assert.deepEqual(joined.map(row => [row.engine.model, row.engine.reason.kind, row.engine.reason.values.n]), [['large', 'least', 1], ['large', 'least', 1]]);
  const apart = evePlanStepEngines(plan, { candidates, separate: true });
  assert.deepEqual(apart.map(row => [row.engine.model, row.engine.reason.values.n]), [['small', 2], ['large', 1]]);
  // 1 つでも測っていない用途があるモデルは、測っていない物として扱う（測ったように見せない）。
  const partly = { extract: [{ model: 'small', compute: 10, exam: pass() }], synthesize: [{ model: 'small', compute: 10 }] };
  const loose = evePlanStepEngines(plan, { candidates: operation => partly[operation] ?? [] });
  assert.deepEqual(loose.map(row => [row.engine.model, row.engine.reason.kind]), [['small', 'preference'], ['small', 'preference']]);
  // どれかの用途の候補に無いモデルは、まとめて動かす候補にならない。
  const missing = { extract: [{ model: 'only-extract', compute: 1 }, { model: 'both', compute: 5 }], synthesize: [{ model: 'both', compute: 5 }] };
  assert.equal(evePlanStepEngines(plan, { candidates: operation => missing[operation] ?? [] })[0].engine.model, 'both');
  // 通った物が無ければ、選ばない。
  const broken = { extract: [{ model: 'small', compute: 10, exam: fail }], synthesize: [{ model: 'small', compute: 10, exam: pass() }] };
  assert.deepEqual(evePlanStepEngines(plan, { candidates: operation => broken[operation] ?? [] }).map(row => row.engine.model), [null, null]);
});

void test('手順の行の画面: 種類・モデル・理由と、今はまとめて動かす事を出す。掲載枠の札は、掲載枠の時だけ', async () => {
  const mount = props => screen({ fetch: () => ({ body: {} }) }).mount('components/eve-design-engines.tsx#EveStepEngines', props);
  const page = mount({ plan: { steps: [...steps, { agentId: 'market:tool:x', role: '外の道具', output: '結果' }] } });
  await page.flush();
  const rows = page.nodes().filter(node => node.props['data-eve-step-engine']);
  assert.deepEqual(rows.map(node => node.props['data-eve-step-engine']), ['chores', 'write', 'design', 'unknown']);
  assert.match(page.text(rows[0]), /^1\. 仕事の種類: 抜き出し・分類・整形 · モデル: GPT-OSS 20B · 決めた順で選択（例題では測っていない）$/);
  assert.match(page.text(rows[2]), /^3\. 仕事の種類: 設計・判断・見直し · モデル: GPT-OSS 20B · 決めた順/);
  // 種類を見分けられない手順には、種類の札を出さない。
  assert.match(page.text(rows[3]), /^4\. モデル: /);
  assert.ok(!page.text(rows[3]).includes('仕事の種類'));
  // 候補の Agent が付いた手順にも、実行のモデルと理由が出る。候補の Agent が動くとは言わない。
  assert.match(page.text(rows[3]), /モデル: GPT-OSS 20B · 決めた順で選択/);
  assert.ok(page.text(rows[3]).endsWith(EVE_STEP_CANDIDATE_TEXT));
  assert.ok(!page.text().includes('自分のモデルで動かします'));
  for (const row of rows.slice(0, 3)) assert.ok(!page.text(row).includes(EVE_STEP_CANDIDATE_TEXT));
  assert.ok(page.text().includes(EVE_STEP_TOGETHER_TEXT));
  assert.equal(page.nodes().filter(node => 'data-eve-sponsored' in node.props).length, 0);
  assert.ok(!page.text().includes(ENGINE_BASIS_TEXT.measured));
  const owned = mount({ plan: { steps }, owner: qwen });
  await owned.flush();
  assert.match(owned.text(), /モデル: Qwen 3\.8 27B · 本人が選んだモデルを使用/);
  // 手順が無い設計案では、何も出さない。全部に候補が付いている時も、実行のモデルがまとめて動かすので、その文を出す。
  assert.equal(mount({ plan: { steps: [] } }).text(), '');
  assert.ok(mount({ plan: { steps: [{ agentId: 'a', role: 'r', output: 'o' }] } }).text().includes(EVE_STEP_TOGETHER_TEXT));
  for (const locale of otherLocales) {
    const other = screen({ locale, fetch: () => ({ body: {} }) }).mount('components/eve-design-engines.tsx#EveStepEngines', { plan: { steps } });
    // 訳していない日本語（かな）が、ほかの言語の画面に残らない。
    assert.ok(!/[ぁ-んァ-ヶ]/u.test(other.text()), locale + ' ' + other.text());
  }
});

// ---- W-eve-engine-router-6
void test('使った計算は、字の数とモデルの単価から数え、全部を一番大きいモデルでやった時の見込みと比べる', () => {
  assert.equal(eveLargestModel(), large);
  const row = eveUsageRow('design:1', 'design', small, 1000, 500);
  const usage = eveDesignUsage([row]);
  assert.deepEqual(usage, { used: noahCloudNeurons(1000, 500, small), estimate: noahCloudNeurons(1000, 500, large), counted: 1, uncounted: 0 });
  assert.deepEqual([usage.used, usage.estimate], [32, 66]);
  const line = eveUsageLine(usage);
  assert.equal(line.text, EVE_USAGE_TEXTS.less);
  assert.deepEqual(line.values, { used: 32, estimate: 66, diff: 34 });
  // 全部を一番大きいモデルでやった時・本人が単価の高いモデルを選んだ時は、「少ない」と言わない。
  for (const model of [large, qwen]) {
    const same = eveUsageLine(eveDesignUsage([eveUsageRow('a', 'run', model, 1000, 500)]));
    assert.equal(same.text, EVE_USAGE_TEXTS.notLess);
    assert.ok(same.values.used >= same.values.estimate);
  }
  // 単価の表に無いモデル（端末・MCP）は、使った計算にも見込みにも入れない。
  const mixed = eveDesignUsage([row, eveUsageRow('build:2', 'build', 'qwen3:4b', 9000, 900)]);
  assert.deepEqual(mixed, { ...usage, uncounted: 1 });
  assert.equal(eveUsageLine(mixed).uncounted, 1);
  // 数えた工程が無い時は、何も出さない（0 を「使った計算」と出さない）。
  for (const none of [[], null, undefined, 'x', [eveUsageRow('b', 'build', 'qwen3:4b', 10, 10)]]) assert.equal(eveUsageLine(eveDesignUsage(none)), null);
  for (const bad of [null, undefined, {}, { used: NaN, estimate: 1, counted: 1 }, { used: -1, estimate: 1, counted: 1 }]) assert.equal(eveUsageLine(bad), null);
  // 一番大きいモデルが分からない時は、見込みを作らない。
  assert.deepEqual(eveDesignUsage([row], null), { used: 0, estimate: 0, counted: 0, uncounted: 1 });
});

void test('自動の手順づくりがある時は、見込みより少ないと言わず、例題の分が入っていない事を出す。本人が指定した時は差を出す', () => {
  const design = { name: '議事録', summary: '担当者のタスクを整理', input: 'メモ', outcome: 'タスク', acceptance: '担当者がある', steps: [{ agentId: null, role: '整理', output: '一覧' }] };
  const instructions = '入力を読む。担当と期限を抜き出す。'.repeat(8);
  const automatic = eveBuildUsage({ id: 'a', model: small, plan: design, instructions });
  const named = eveBuildUsage({ id: 'a', model: small, plan: design, instructions, named: true });
  assert.equal('named' in automatic, false);
  assert.equal(named.named, true);
  // 同じ字の数でも、自動の時は「少ない」と言わない。使った計算の数と見込みは、どちらも同じ。
  const lines = [automatic, named].map(row => eveUsageLine(eveDesignUsage([row])));
  assert.deepEqual(lines.map(line => line.text), [EVE_USAGE_TEXTS.probed, EVE_USAGE_TEXTS.less]);
  assert.deepEqual(lines[0].values, lines[1].values);
  assert.ok(lines[0].values.used < lines[0].values.estimate);
  assert.match(EVE_USAGE_TEXTS.probed, /例題を試した分は、入っていない/);
  for (const text of [EVE_USAGE_TEXTS.probed, EVE_USAGE_TEXTS.outside]) assert.ok(!/少ない|少なく/.test(text), text);
  for (const word of ['1回押しで作った後の試し', '設計の文章の読み込み', '失敗した呼び出し']) assert.ok(EVE_USAGE_TEXTS.outside.includes(word), word);
  // ほかの工程が混ざっても、自動の行が 1 つあれば言わない。読み直し・足し合わせの後も、印は変わらない。
  const design1 = eveUsageRow('design:1', 'design', small, 1000, 500);
  assert.equal(eveUsageLine(eveDesignUsage([design1, named, { ...automatic, id: 'b' }])).text, EVE_USAGE_TEXTS.probed);
  for (const flag of ['true', 1, false, null]) assert.equal('named' in eveUsageRows([{ ...automatic, named: flag }])[0], false);
  let rows = [];
  for (let index = 0; index <= EVE_USAGE_ROWS_MAX; index++) rows = eveUsageAdd(rows, eveUsageRow('build:' + index, 'build', small, 10, 5, index > 0));
  assert.equal(rows.length, 2);
  assert.equal(eveUsageLine(eveDesignUsage(rows)).text, EVE_USAGE_TEXTS.probed);
  // 端末のモデルは、使った計算にも見込みにも入らないので、印にならない。
  assert.equal(eveUsageLine(eveDesignUsage([design1, eveUsageRow('build:d', 'build', 'qwen3:4b', 9, 9)])).text, EVE_USAGE_TEXTS.less);
});

void test('記録は数だけで、同じ番号を2回・同時に足しても1回分。上限を超えても数を落とさない', () => {
  for (const bad of [[1, 'design', small, 1, 1], ['', 'design', small, 1, 1], ['a', 'other', small, 1, 1], ['a', 'design', '', 1, 1], ['a', 'design', small, -1, 1],
    ['a', 'design', small, 1.5, 1], ['a', 'design', small, 1, NaN], ['a', 'design', small, Number.MAX_SAFE_INTEGER + 1, 1], ['a', 'design', small, '1', 1]]) assert.equal(eveUsageRow(...bad), null);
  const row = eveUsageRow('run:job', 'run', small, 200, 100);
  assert.deepEqual(Object.keys(row).sort(), ['id', 'inChars', 'model', 'outChars', 'stage']);
  let rows = eveUsageAdd(undefined, row);
  rows = eveUsageAdd(rows, row);
  rows = eveUsageAdd(rows, { ...row });
  assert.equal(rows.length, 1);
  // 同じ時に 2 つの口から足しても、後で合わせれば 1 回分。
  const [a, b] = [eveUsageAdd(rows, row), eveUsageAdd(rows, row)];
  assert.deepEqual(a, b);
  assert.deepEqual(eveUsageAdd(rows, null), rows);
  // 壊れた保存は、形の合う行だけを読む。
  assert.deepEqual(eveUsageRows([row, null, 7, { id: 'x' }, { ...row }, { ...row, id: 'y', inChars: -5 }]), [row]);
  assert.deepEqual(eveUsageRows('broken'), []);
  // 上限を超えたら、工程とモデルが同じ行を 1 行に足し合わせる。合計は変わらない。
  let many = [];
  const total = EVE_USAGE_ROWS_MAX + 25;
  for (let index = 0; index < total; index++) many = eveUsageAdd(many, eveUsageRow('run:' + index, index % 2 ? 'run' : 'design', index % 3 ? small : large, 10, 3));
  assert.ok(many.length <= EVE_USAGE_ROWS_MAX);
  assert.equal(many.reduce((sum, item) => sum + item.inChars, 0), total * 10);
  assert.equal(many.reduce((sum, item) => sum + item.outChars, 0), total * 3);
  // 足し合わせた行の番号を、外から名乗っても足さない。
  assert.equal(eveUsageAdd(many, eveUsageRow('sum:run:' + small, 'run', small, 5, 5)).length, many.length);
  assert.equal(eveDesignUsage(many).counted, many.length);
});

void test('40行を超えて足し合わせた後も、同じ番号をもう一度足して2重に数えない。覚える番号の数にも上限がある', () => {
  const call = index => eveUsageRow('run:' + index, 'run', index % 2 ? small : large, 1000, 400);
  const chars = rows => rows.reduce((sum, row) => sum + row.inChars + row.outChars, 0);
  let rows = [];
  const total = EVE_USAGE_ROWS_MAX + 1;
  for (let index = 0; index < total; index++) rows = eveUsageAdd(rows, call(index));
  assert.equal(rows.length, 2);
  assert.equal(chars(rows), total * 1400);
  // 足し合わせた中にある番号は、どれをもう一度足しても増えない。保存して読み直した後も同じ。
  const saved = structuredClone(rows);
  for (const index of [0, 1, total - 1]) assert.deepEqual(eveUsageAdd(saved, call(index)), rows);
  assert.deepEqual(eveUsageRows([call(3), ...saved]), rows);
  // 新しい番号は、足した分だけ増える。もう一度足し合わせても、前の番号を覚えている。
  for (let index = total; index < total * 3; index++) rows = eveUsageAdd(eveUsageAdd(rows, call(index)), call(index));
  assert.equal(chars(rows), total * 3 * 1400);
  assert.equal(chars(eveUsageAdd(rows, call(0))), total * 3 * 1400);
  // 記録は番号と数だけ。壊れた番号の並びは読まない。足し合わせていない行に付いた番号の並びは信じない。
  assert.ok(rows.filter(row => row.ids).every(row => row.ids.every(id => /^run:\d+$/.test(id))));
  const [broken] = eveUsageRows([{ ...saved[0], ids: [7, null, '', 'run:0'] }]);
  assert.deepEqual(broken.ids, ['run:0']);
  assert.deepEqual(eveUsageRows([{ ...call(1), ids: ['run:9'] }, call(9)]).length, 2);
  // 覚える番号は上限まで。
  const [capped] = eveUsageRows([{ ...saved[0], ids: Array.from({ length: EVE_USAGE_IDS_MAX + 50 }, (_, index) => 'old:' + index) }]);
  assert.equal(capped.ids.length, EVE_USAGE_IDS_MAX);
  // 画面の計算には、番号の並びを渡さない。
  assert.ok(eveDesignUsageRows([{ id: 'a', role: 'assistant', plan: { name: 'A' }, usage: saved }], 'a').every(row => !('ids' in row)));
});

void test('その設計案の記録は、前の設計案より後の返事の分だけを足す', () => {
  const r = (id, stage = 'design') => eveUsageRow(id, stage, small, 100, 50);
  const messages = [
    { id: 'u1', role: 'user', content: '相談' },
    { id: 'a1', role: 'assistant', content: '質問', plan: null, usage: [r('design:a1')] },
    { id: 'u2', role: 'user', content: '答え', usage: [r('ignored')] },
    { id: 'a2', role: 'assistant', content: '案A', plan: { name: 'A' }, usage: [r('design:a2'), r('run:j1', 'run'), r('build:b1', 'build')] },
    { id: 'u3', role: 'user', content: '直して' },
    { id: 'a3', role: 'assistant', content: '案B', plan: { name: 'B' }, usage: [r('design:a3')] },
  ];
  assert.equal(eveDesignUsageRows(messages, 'a2').length, 4);
  assert.equal(eveDesignUsageRows(messages, 'a3').length, 1);
  assert.equal(eveDesignUsage(eveDesignUsageRows(messages, 'a2')).counted, 4);
  // 設計案でない返事・無い番号・壊れた会話では、何も返さない。
  for (const id of ['a1', 'u1', 'missing']) assert.deepEqual(eveDesignUsageRows(messages, id), []);
  for (const broken of [null, undefined, 'x', [null, 7]]) assert.deepEqual(eveDesignUsageRows(broken, 'a2'), []);
  // 足し合わせた行は、返事が違えば別の行として数える。
  const sum = { id: 'sum:design:' + small, stage: 'design', model: small, inChars: 300, outChars: 30 };
  const two = [{ id: 'a1', role: 'assistant', usage: [sum] }, { id: 'a2', role: 'assistant', plan: { name: 'A' }, usage: [sum] }];
  assert.equal(eveDesignUsage(eveDesignUsageRows(two, 'a2')).counted, 2);
});

void test('設計・手順づくり・実行の1回分は、送った物と同じ組み立ての字の数で数える', () => {
  const messages = [{ role: 'user', content: '会議メモを整理したい' }];
  const candidates = [{ id: 'project-' + 'a'.repeat(64), name: '候補', summary: '説明' }];
  const plan = { name: '議事録', summary: '担当者のタスクを整理', input: 'メモ', outcome: 'タスク', acceptance: '担当者がある', steps: [{ agentId: null, role: '整理', output: '一覧' }] };
  const count = list => list.reduce((sum, message) => sum + message.content.length, 0);
  const turn = eveDesignTurnUsage({ id: 'm1', messages, candidates, reply: '案です。', plan });
  assert.deepEqual(turn, { id: 'design:m1', stage: 'design', model: NOAH_CLOUD_MODEL, inChars: count(chatProtocol.eveChatModelMessages(messages, candidates)),
    outChars: JSON.stringify({ reply: '案です。', plan }).length });
  // Agent モードは、クラウドが足す頼みの文も数える。選んだモデルは、そのまま残す。
  const assisted = eveDesignTurnUsage({ id: 'm2', model: qwen, assist: true, messages, candidates: [], reply: '質問です。', plan: null });
  assert.equal(assisted.model, qwen);
  assert.equal(assisted.inChars, count(chatProtocol.eveChatModelMessages(chatProtocol.eveAgentModeMessages(messages), [])));
  assert.ok(assisted.inChars > turn.inChars - JSON.stringify(candidates).length);
  for (const bad of [{ id: 'x', messages: [], candidates: [], reply: 'a', plan: null }, { id: 'x', messages, candidates: [], reply: 7, plan: null },
    { id: 'x', messages: [{ role: 'assistant', content: 'a' }], candidates: [], reply: 'a', plan: null }, null]) assert.equal(eveDesignTurnUsage(bad), null);
  const build = eveBuildUsage({ id: 'agent', model: small, plan, instructions: '手順です。' });
  assert.deepEqual([build.id, build.stage, build.model, build.outChars], ['build:agent', 'build', small, 5]);
  assert.ok(build.inChars > JSON.stringify(plan).length - 40);
  for (const bad of [{ id: 'a', model: small, plan, instructions: null }, { id: 'a', model: small, plan: { name: 'x' }, instructions: 'a' }, { id: 'a', model: 7, plan, instructions: 'a' }]) assert.equal(eveBuildUsage(bad), null);
  const run = eveRunUsage({ id: 'job', model: large, plan, prompt: '入力例', text: '結果の文' });
  assert.deepEqual(run, { id: 'run:job', stage: 'run', model: large, inChars: JSON.stringify(plan).length + 3, outChars: 4 });
  for (const bad of [{ id: 'j', model: large, plan, prompt: 1, text: 'a' }, { id: 'j', model: large, plan: null, prompt: 'a', text: 'a' }, { id: 'j', model: large, plan, prompt: 'a', text: null }]) assert.equal(eveRunUsage(bad), null);
});

void test('使った計算の1行の画面: 記録が無ければ出さず、ある時は必ず「見込み」と出す', async () => {
  const mount = props => screen({ fetch: () => ({ body: {} }) }).mount('components/eve-design-engines.tsx#EveDesignUsageLine', props);
  const usage = [eveUsageRow('design:a', 'design', small, 1000, 500), eveUsageRow('build:b', 'build', 'qwen3:4b', 10, 10)];
  const messages = [{ id: 'a', role: 'assistant', plan: { name: 'A' }, usage }];
  const page = mount({ messages, designId: 'a' });
  await page.flush();
  assert.equal(page.text(), 'この設計で使った計算: 約 32 ニューロン（字の数からの目安）。全部の工程を一番大きいモデルでやった時の見込み: 約 66 ニューロン。見込みより約 34 ニューロン少ない。 ' + EVE_USAGE_TEXTS.outside + ' ほかに、計算の量を数えられない工程が 1 件あります。');
  assert.equal(mount({ messages: [{ id: 'a', role: 'assistant', plan: { name: 'A' } }], designId: 'a' }).text(), '');
  assert.equal(mount({ messages, designId: 'missing' }).text(), '');
  assert.equal(mount({ messages: null, designId: 'a' }).text(), '');
});

// ---- 設計の画面の通し（相談 → 手順の行 → 試運転 → ビルド）
const plan = { name: '議事録', summary: '担当者のタスクを整理', input: 'メモ', outcome: 'タスク', acceptance: '担当者がある', steps: [{ agentId: null, role: '担当者を抜き出す', output: '一覧' }, { agentId: null, role: '優先順位を付ける', output: '計画' }] };
function eve({ design = plan, candidates = [], trial = '結果の文', failTrial = false, brokenNotes = false, shelf, chats = [], buildStatus = 200, search, now = Date.UTC(2026, 11, 25) } = {}) {
  const storage = new Map(chats.map(chat => [chat.id, structuredClone(chat)])), jobs = new Map();
  const ui = screen({ now, search, modules: { '@/lib/noah-engineering-eve': guidance, '@/lib/owner-intent': intent, '@/lib/eve-chat': chatProtocol,
    '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async owner => [...storage.values()].filter(c => c.owner === owner), get: async (owner, id) => storage.get(id)?.owner === owner ? storage.get(id) : null,
      // 本物（lib/eve-chat-local.ts）と同じ決まり: save は版が合わなければ断る。amend は、今ある会話に足し、版を進めない。
      save: async chat => {
        if ((storage.get(chat.id)?.revision ?? 0) !== chat.revision) throw new Error(local.EVE_LOCAL_CONFLICT);
        const next = { ...chat, revision: chat.revision + 1 }; storage.set(chat.id, structuredClone(next)); return next;
      },
      amend: async (owner, id, change) => {
        if (brokenNotes) throw new Error('会話を端末へ保存できませんでした。書き出して保管してください。');
        const old = storage.get(id);
        if (old?.owner === owner) storage.set(id, { ...structuredClone(change(structuredClone(old))), revision: old.revision });
      } }) },
  }, fetch({ method, body, url }) {
    if (url.startsWith('/api/noah/cloud-agents')) {
      if (body?.action === 'connect') return { body: { ownerScope: scope, connection: { id: 'connection', state: 'connected' } } };
      if (body?.action === 'start') {
        if (failTrial) return { status: 503, body: { error: 'つながりません' } };
        jobs.set(body.jobId, trial);
        return { body: { ownerScope: scope, job: { id: body.jobId, state: 'returned', result: { text: trial } } } };
      }
      const id = [...jobs.keys()].at(-1);
      return { body: { ownerScope: scope, job: { id, state: 'returned', result: { text: jobs.get(id) } } } };
    }
    if (method === 'GET') return { body: { ownerScope: scope, available: true, ...(shelf === undefined ? {} : { shelf }) } };
    if (url === '/api/noah/personal-agents' && buildStatus !== 200) return { status: buildStatus, body: { error: 'ビルドの例題に通ったモデルがありません。' } };
    if (url === '/api/noah/personal-agents') return { body: { ownerScope: scope, agent: { id: body.id, build: { model: small, instructions: '担当者を抜き出し、順に並べる。' } } } };
    return { body: { ownerScope: scope, reply: '案を作りました。', plan: design, candidates } };
  } });
  const page = ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
  const saved = () => [...storage.values()].at(-1);
  const usage = () => saved().messages.find(message => message.plan)?.usage ?? [];
  const usageLine = () => page.text(page.nodes().find(node => 'data-eve-usage' in node.props));
  return { ui, page, storage, saved, usage, usageLine };
}
async function ask(s, text = '会議メモを整理したい') {
  await s.page.flush();
  await s.page.change(s.page.find('textarea')[0], text);
  await s.page.submit(s.page.find('form')[0]);
  await s.page.flush();
}

void test('設計の画面: 相談の後、手順ごとの種類・モデル・理由と、使った計算の1行が出る。記録はクラウドへ送らない', async () => {
  const s = eve();
  await ask(s);
  const rows = s.page.nodes().filter(node => node.props['data-eve-step-engine']);
  assert.deepEqual(rows.map(node => node.props['data-eve-step-engine']), ['chores', 'design']);
  for (const row of rows) assert.match(s.page.text(row), /仕事の種類: .+ · モデル: GPT-OSS 20B · 決めた順で選択（例題では測っていない）/);
  assert.ok(s.page.text().includes(EVE_STEP_TOGETHER_TEXT));
  const [turn] = s.usage();
  assert.deepEqual([turn.stage, turn.model], ['design', NOAH_CLOUD_MODEL]);
  assert.ok(turn.inChars > 0 && turn.outChars > 0);
  assert.equal(s.usage().length, 1);
  assert.match(s.usageLine(), /この設計で使った計算: 約 \d+ ニューロン（字の数からの目安）。全部の工程を一番大きいモデルでやった時の見込み: 約 \d+ ニューロン。見込みより約 \d+ ニューロン少ない。/);
  // 記録の文に、相談の中身は無い（数だけ）。
  assert.ok(!JSON.stringify(s.usage()).includes('会議メモ'));
  // 次の相談で、前の設計案の記録をクラウドへ送らない。送る鍵は、今までと同じ。
  await ask(s, 'もっと短く');
  const posts = s.ui.calls.filter(call => call.method === 'POST' && call.url === '/api/noah/eve-chat');
  assert.equal(posts.length, 2);
  for (const post of posts) {
    assert.deepEqual(Object.keys(post.body).sort(), ['confirm', 'consult', 'id', 'messages']);
    for (const message of post.body.messages) assert.deepEqual(Object.keys(message).sort(), ['content', 'role']);
    assert.ok(!JSON.stringify(post.body).includes('inChars'));
  }
  // 2 つ目の設計案の 1 行は、2 つ目の分だけ。1 つ目の記録は変わらない。
  const designs = s.saved().messages.filter(message => message.plan);
  assert.deepEqual(designs.map(message => message.usage.length), [1, 1]);
  assert.notEqual(designs[0].usage[0].id, designs[1].usage[0].id);
});

void test('設計の画面: 候補のAgentが付いた手順も、画面に出すモデルと、試運転で動くモデルが同じ', async () => {
  const id = 'project-' + 'a'.repeat(64);
  const s = eve({ design: { ...plan, steps: [{ agentId: id, role: '出典を抜き出す', output: '出典の一覧' }, plan.steps[1]] }, candidates: [{ id, name: '出典の道具', summary: '出典を整える' }] });
  await ask(s);
  const rows = s.page.nodes().filter(node => node.props['data-eve-step-engine']);
  assert.match(s.page.text(rows[0]), /モデル: GPT-OSS 20B/);
  assert.ok(s.page.text(rows[0]).includes(EVE_STEP_CANDIDATE_TEXT) && !s.page.text(rows[1]).includes(EVE_STEP_CANDIDATE_TEXT));
  await s.page.click('試してみる');
  await s.page.click('接続して試す');
  await s.page.flush();
  const start = s.ui.calls.find(call => call.method === 'POST' && call.body?.action === 'start');
  assert.equal(start.body.trialModel, NOAH_CLOUD_MODEL);
  // クラウドへ渡す設計（evePersonalPlan）に、候補の番号は残らず、手順は全部残る。だから、動かすのは 1 つのモデル。
  const kept = evePersonalPlan(start.body.trialPlan);
  assert.equal(kept.steps.length, 2);
  assert.ok(kept.steps.every(step => !('agentId' in step)));
});

void test('設計の画面: 全部の手順が参加端末で動かせるAgentの時、「まだつながっていない」のは自分用Agentの話だと、どの言語でも言う', async () => {
  const id = 'market:tool:mr-citations';
  const s = eve({ design: { ...plan, steps: [{ agentId: id, role: '出典を整形する', output: '出典の一覧' }] }, candidates: [{ id, name: '出典の道具', summary: '出典を整える' }] });
  await ask(s);
  const row = s.page.text(s.page.nodes().find(node => node.props['data-eve-step-engine']));
  assert.match(row, /モデル: GPT-OSS 20B .*自分用Agentでは、候補のAgentは、まだつながっていません。/);
  const mine = { en: 'In your own agent', 'zh-CN': '在你的 Agent 中', ko: '내 Agent에서는', es: 'En tu agente', ar: 'في وكيلك الخاص' };
  assert.deepEqual(Object.keys(mine).sort(), [...otherLocales].sort());
  for (const locale of otherLocales) assert.ok(noahTranslate(locale, EVE_STEP_CANDIDATE_TEXT).startsWith(mine[locale]), locale);
});

void test('設計の画面: 試運転の分は実行の記録として1回だけ足し、失敗した試運転は足さない', async () => {
  const s = eve({ trial: '担当者: 田中' });
  await ask(s);
  const before = s.usageLine();
  await s.page.click('試してみる');
  await s.page.click('接続して試す');
  await s.page.flush();
  const runs = () => s.usage().filter(row => row.stage === 'run');
  assert.equal(runs().length, 1);
  assert.deepEqual([runs()[0].model, runs()[0].outChars], [NOAH_CLOUD_MODEL, '担当者: 田中'.length]);
  assert.ok(!JSON.stringify(s.usage()).includes('田中'));
  assert.notEqual(s.usageLine(), before);
  // 記録の番号は、仕事の番号から作る（同じ仕事の結果を読み直しても、同じ番号なので 1 回分）。
  const started = s.ui.calls.find(call => call.method === 'POST' && call.body?.action === 'start');
  assert.equal(runs()[0].id, 'run:' + started.body.jobId);
  assert.equal(eveUsageAdd(s.usage(), runs()[0]).length, s.usage().length);
  // 実行のモデルを選ぶと、手順の行は「本人が選んだ」になる。
  const chosen = eve();
  await ask(chosen);
  await chosen.page.click('試してみる');
  const select = chosen.page.find('select').find(node => chosen.page.text(node).includes('標準（試運転は20B）'));
  await chosen.page.change(select, large);
  assert.match(chosen.page.text(chosen.page.nodes().find(node => node.props['data-eve-step-engine'])), /モデル: GPT-OSS 120B · 本人が選んだモデルを使用/);
  const failed = eve({ failTrial: true });
  await ask(failed);
  await failed.page.click('試してみる');
  await failed.page.click('接続して試す');
  await failed.page.flush();
  assert.deepEqual(failed.usage().map(row => row.stage), ['design']);
});

void test('試運転: 比較の途中で閉じても、終わっていた1つ目の使った計算は知らせる', async () => {
  const used = [], starts = [];
  const props = { owner: scope, plan, onSelect() {}, onReview() {}, onDraft() {}, onPending() {}, onUsage: row => used.push(row) };
  const ui = screen({ modules: { '@/lib/owner-intent': intent }, fetch({ body }) {
    if (body.action === 'connect') return { body: { ownerScope: scope, connection: { id: 'link', state: 'connected' } } };
    starts.push(body.trialModel);
    if (starts.length === 2) {
      // 2 つ目が動いている間に閉じる（部品の片づけが動き、通信が切れる）。
      props.onPending = () => {};
      page.render();
      throw new DOMException('閉じた', 'AbortError');
    }
    return { body: { ownerScope: scope, job: { id: body.jobId, state: 'returned', result: { text: '一覧' } } } };
  } });
  const page = ui.mount('components/eve-studio.tsx#EveTrial', props);
  await page.flush();
  await page.click('20Bと120Bを比較');
  assert.deepEqual(starts, [small, large]);
  assert.deepEqual(used.map(row => [row.stage, row.model, row.outChars]), [['run', small, 2]]);
});

void test('設計の画面: ビルドの分は、画面を移る前に1回だけ記録する', async () => {
  const s = eve();
  await ask(s);
  await s.page.click('この設計で自分用Agentを作る');
  await s.page.flush();
  const builds = () => s.usage().filter(row => row.stage === 'build');
  assert.equal(builds().length, 1);
  assert.deepEqual([builds()[0].model, builds()[0].outChars], [small, '担当者を抜き出し、順に並べる。'.length]);
  assert.equal(s.ui.visits.length, 1);
  assert.match(s.ui.visits[0], /^\/noah\/engineering\?personal=/);
  // 自動の手順づくりなので、「少ない」と言わずに、例題の分が入っていない事を出す。
  assert.ok(!('named' in builds()[0]));
  assert.match(s.usageLine(), /例題を試した分は、入っていない/);
  assert.ok(!s.usageLine().includes('少ない'));
  // 同じ設計をもう一度作っても（同じ番号の Agent が返る）、記録は増えない。
  await s.page.click('この設計で自分用Agentを作る');
  await s.page.flush();
  assert.equal(builds().length, 1);
  assert.deepEqual(s.usage().map(row => row.stage), ['design', 'build']);
  // 本人がモデルを指定した時は、クラウドが例題を試さないので、差を出す。
  const chosen = eve();
  await ask(chosen);
  const [id] = chosen.saved().messages.filter(message => message.plan).map(message => message.id);
  await chosen.page.press(chosen.page.nodes(chosen.page.nodes().find(node => node.props.id === 'eve-build-model-' + id)).find(node => node.type === 'button' && chosen.page.text(node).startsWith('GPT-OSS 20B')));
  await chosen.page.click('この設計で自分用Agentを作る');
  await chosen.page.flush();
  assert.equal(chosen.usage().find(row => row.stage === 'build').named, true);
  assert.match(chosen.usageLine(), /見込みより約 \d+ ニューロン少ない/);
});

void test('設計の画面: 自動のビルドが失敗した後も、見込みより少ないと言わない。印は読み直しても残り、本人が指定したビルドの失敗では付かない', async () => {
  const design = s => s.saved().messages.find(message => message.plan);
  const pick = async (s, label) => {
    await s.page.press(s.page.nodes(s.page.nodes().find(node => node.props.id === 'eve-build-model-' + design(s).id)).find(node => node.type === 'button' && s.page.text(node).startsWith(label)));
    await s.page.flush();
  };
  for (const buildStatus of [422, 502]) {
    const s = eve({ buildStatus });
    await ask(s);
    assert.match(s.usageLine(), /見込みより約 \d+ ニューロン少ない/);
    await s.page.click('この設計で自分用Agentを作る');
    await s.page.flush();
    // 失敗したので、手順づくりの行は無い。それでも、差は出さない。
    assert.deepEqual(s.usage().map(row => row.stage), ['design']);
    assert.equal(design(s).probed, true);
    assert.ok(!s.usageLine().includes('少ない'), s.usageLine());
    assert.match(s.usageLine(), /例題を試した分は、入っていない/);
    // 本人がモデルを指定して、もう一度送っても、前に試した分は消えない。
    await pick(s, 'GPT-OSS 20B');
    await s.page.click('この設計で自分用Agentを作る');
    await s.page.flush();
    assert.ok(!s.usageLine().includes('少ない'));
    // 読み直しても残る。次の相談でも、印をクラウドへ送らない。次の設計案には付かない。
    const again = eve({ chats: [s.saved()], search: '?eveChat=' + s.saved().id });
    await again.page.flush();
    assert.ok(!again.usageLine().includes('少ない') && again.usageLine().includes('例題を試した分'));
    await ask(again, 'もっと短く');
    assert.ok(again.ui.calls.filter(call => call.url === '/api/noah/eve-chat').every(call => !JSON.stringify(call.body ?? null).includes('probed')));
    assert.deepEqual(again.saved().messages.filter(message => message.plan).map(message => message.probed), [true, undefined]);
  }
  // 本人がモデルを指定したビルドは、例題を試さない。失敗しても印は付かず、今までどおり差を出す。
  const named = eve({ buildStatus: 422 });
  await ask(named);
  await pick(named, 'GPT-OSS 20B');
  await named.page.click('この設計で自分用Agentを作る');
  await named.page.flush();
  assert.ok(named.ui.calls.some(call => call.method === 'POST' && call.url === '/api/noah/personal-agents'));
  assert.equal(design(named).probed, undefined);
  assert.match(named.usageLine(), /見込みより約 \d+ ニューロン少ない/);
  // 端末に印を保存できない時も、この画面では差を出さず、止まらない。
  const broken = eve({ buildStatus: 422, brokenNotes: true });
  await ask(broken);
  await broken.page.click('この設計で自分用Agentを作る');
  await broken.page.flush();
  assert.ok(!broken.usageLine().includes('少ない') && !broken.page.text().includes('会話を端末へ保存できませんでした'));
});

void test('足した行は折り返し、押す所を足していない（390pxと1280pxではみ出さない並び）', async () => {
  const css = readFileSync(new URL('../components/noah-engineering-eve.module.css', import.meta.url), 'utf8');
  for (const selector of ['\\.roles small', '\\.stepEngines', '\\.plan > small\\[data-eve-usage\\]'])
    assert.match(css, new RegExp('^' + selector + ' \\{[^}]*overflow-wrap:anywhere', 'mu'), selector);
  assert.ok(Number(/^\.roles select \{[^}]*min-height:(\d+)px/mu.exec(css)?.[1]) >= 44);
  // 足した 2 つの部品は、文だけを出す。押す所（ボタン・リンク・入力）は 1 つも足さない。
  const pressable = ['button', 'a', 'select', 'input', 'textarea', 'summary'];
  const usage = [eveUsageRow('design:a', 'design', small, 1000, 500)];
  for (const [file, props] of [
    ['components/eve-design-engines.tsx#EveStepEngines', { plan: { steps } }],
    ['components/eve-design-engines.tsx#EveDesignUsageLine', { messages: [{ id: 'a', role: 'assistant', plan: { name: 'A' }, usage }], designId: 'a' }],
  ]) {
    const page = screen({ fetch: () => ({ body: {} }) }).mount(file, props);
    await page.flush();
    assert.ok(page.text().length > 0, file);
    assert.deepEqual(page.nodes().filter(node => pressable.includes(node.type)), [], file);
  }
  // 役割表に足したのは、役ごとの 2 行の文だけ。選ぶ所の数は、役の数のまま。
  const table = roleTable();
  await table.page.flush();
  assert.equal(table.page.find('select').length, EVE_WEB_ROLES.length);
  assert.equal(table.page.nodes().filter(node => node.props['data-eve-role-works'] || node.props['data-eve-role-reason']).length, EVE_WEB_ROLES.length * 2);
});

// ---- W-eve-engine-router-4 の残り（設計案ごとに別々に持つ・LLM の一覧）
void test('設計案ごとの選択として保存するのは通常版のモデルだけ。無検閲のモデルとMCPの道具は保存しない', () => {
  const { eveDesignModel, eveDesignModelSavable, eveDesignModelsWith, EVE_DESIGN_MODELS_MAX } = local;
  for (const model of [...eveCloudModels, ...eveLocalBuildModels.filter(id => id !== eveManualModel)]) assert.equal(eveDesignModelSavable(model), true, model);
  assert.ok(isNoahUnfilteredModelName(eveManualModel));
  for (const model of [eveManualModel, 'claude', 'codex', 'unknown', '', null, undefined, 7, { owner: 'o', tool: {} }]) assert.equal(eveDesignModelSavable(model), false);
  // 足す・替える・消す。保存できない物を選んだ時は、その設計案の選択を消す。
  let models = eveDesignModelsWith(undefined, 'a', large);
  models = eveDesignModelsWith(models, 'b', small);
  assert.deepEqual(models, { a: large, b: small });
  assert.deepEqual(eveDesignModelsWith(models, 'a', small), { b: small, a: small });
  for (const gone of [undefined, eveManualModel, { owner: 'o' }, 'claude']) assert.deepEqual(eveDesignModelsWith(models, 'a', gone), { b: small });
  assert.equal(eveDesignModelsWith({ a: large }, 'a', undefined), undefined);
  // 壊れた保存・古い名前・無検閲の名前は読まない。投げない。
  for (const broken of [null, 'x', 7, [large], { a: eveManualModel, b: 7, c: 'claude' }]) assert.equal(eveDesignModelsWith(broken, '', undefined), undefined);
  assert.equal(eveDesignModel({ designModels: { a: large } }, 'a'), large);
  for (const [chat, id] of [[null, 'a'], [{}, 'a'], [{ designModels: { a: eveManualModel } }, 'a'], [{ designModels: { a: 'codex' } }, 'a'], [{ designModels: [large] }, '0'],
    [{ designModels: { a: large } }, 'constructor'], [{ designModels: { a: large } }, '__proto__'], [{ designModels: 'x' }, 'a']]) assert.equal(eveDesignModel(chat, id), undefined);
  // 上限を超えたら、古い順に落とす。新しく選んだ物は残る。
  let many;
  for (let index = 0; index < EVE_DESIGN_MODELS_MAX + 7; index++) many = eveDesignModelsWith(many, 'design-' + index, index % 2 ? small : large);
  assert.equal(Object.keys(many).length, EVE_DESIGN_MODELS_MAX);
  assert.ok(!('design-0' in many) && ('design-' + (EVE_DESIGN_MODELS_MAX + 6)) in many);
});

void test('設計の画面: 設計案2つに違うモデルを選べて、読み直しても設計案ごとに残る', async () => {
  const s = eve();
  await ask(s);
  await ask(s, 'もっと短く');
  const [a, b] = s.saved().messages.filter(message => message.plan).map(message => message.id);
  const option = (page, design, label) => page.nodes(page.nodes().find(node => node.props.id === 'eve-build-model-' + design))
    .find(node => node.type === 'button' && page.text(node).startsWith(label));
  const shown = (page, design) => page.text(page.nodes().find(node => node.props.id === 'eve-build-model-' + design + '-choice'));
  await s.page.press(option(s.page, a, 'GPT-OSS 120B'));
  await s.page.press(option(s.page, b, 'GPT-OSS 20B'));
  await s.page.flush();
  assert.deepEqual(s.saved().designModels, { [a]: large, [b]: small });
  assert.deepEqual([shown(s.page, a), shown(s.page, b)], ['GPT-OSS 120B', 'GPT-OSS 20B']);
  // 読み直しても（頁を開き直しても）、設計案ごとの選択が残り、その設計案のビルドに使われる。
  const reopened = eve({ chats: [s.saved()], search: '?eveChat=' + s.saved().id });
  await reopened.page.flush();
  assert.deepEqual([shown(reopened.page, a), shown(reopened.page, b)], ['GPT-OSS 120B', 'GPT-OSS 20B']);
  const builds = reopened.page.find('button', 'この設計で自分用Agentを作る');
  assert.equal(builds.length, 2);
  await reopened.page.press(builds[1]);
  await reopened.page.flush();
  assert.equal(reopened.ui.calls.find(call => call.url === '/api/noah/personal-agents').body.buildModel, small);
  const again = eve({ chats: [s.saved()], search: '?eveChat=' + s.saved().id });
  await again.page.flush();
  await again.page.press(again.page.find('button', 'この設計で自分用Agentを作る')[0]);
  await again.page.flush();
  assert.equal(again.ui.calls.find(call => call.url === '/api/noah/personal-agents').body.buildModel, large);
  // 自動選択へ戻すと、その設計案の選択だけが消える。
  await s.page.press(option(s.page, a, '自動選択（おすすめ）'));
  await s.page.flush();
  assert.deepEqual(s.saved().designModels, { [b]: small });
  // 役割表で手順づくりを替えると、表の選択が先になり、設計案ごとの選択（保存した分も）は消える。
  const buildRole = s.page.nodes(s.page.nodes().find(node => node.props.className === 'roles')).filter(node => node.type === 'select')[EVE_WEB_ROLES.indexOf('build')];
  await s.page.change(buildRole, large);
  await s.page.flush();
  assert.equal(s.saved().designModels, undefined);
  assert.equal(s.saved().models.build, large);
  assert.deepEqual([shown(s.page, a), shown(s.page, b)], ['GPT-OSS 120B', 'GPT-OSS 120B']);
});

/** 端末の保存（IndexedDB）の、試験用の小さい代わり。取引は 1 つずつ進み、abort すると書いた物を捨てる。 */
function tinyIndexedDb() {
  const rows = new Map(), key = value => JSON.stringify(value);
  const request = (target, result) => { queueMicrotask(() => { target.result = structuredClone(result); target.onsuccess?.(); }); return target; };
  const db = { close() {}, transaction() {
    const writes = new Map();
    let aborted = false;
    const tx = { error: null, abort() { aborted = true; }, objectStore: () => ({
      get: id => request({}, rows.get(key(id))),
      put: value => { writes.set(key([value.owner, value.id]), structuredClone(value)); },
    }) };
    setImmediate(() => { if (aborted) return tx.onabort?.(); for (const [id, value] of writes) rows.set(id, value); tx.oncomplete?.(); });
    return tx;
  } };
  return { open() { const opening = { result: db }; queueMicrotask(() => opening.onsuccess()); return opening; } };
}
void test('記録だけの保存は、今ある会話に足し、版を進めない。別のタブの発言を消さず、次の送信も止めない', async () => {
  const store = local.eveLocalStore(tinyIndexedDb());
  const first = await store.save({ ...local.newEveChat(scope), messages: [{ id: 'a', role: 'assistant', content: '案', plan: { name: 'A' } }] });
  const second = await store.save({ ...first, messages: [...first.messages, { id: 'u', role: 'user', content: '別のタブの発言' }] });
  // 古い版を持つタブの記録も、新しい会話に足される。2 つ同時でも、どちらも残る。
  const note = id => chat => ({ ...chat, revision: 99, messages: chat.messages.map(message => message.id === 'a' ? { ...message, usage: eveUsageAdd(message.usage, eveUsageRow(id, 'run', small, 10, 5)) } : message) });
  await store.amend(scope, first.id, note('run:1'));
  await store.amend(scope, first.id, note('run:2'));
  await store.amend(scope, first.id, note('run:1'));
  const saved = await store.get(scope, first.id);
  assert.deepEqual(saved.messages.map(message => message.content), ['案', '別のタブの発言']);
  assert.deepEqual(saved.messages[0].usage.map(row => row.id), ['run:1', 'run:2']);
  assert.deepEqual([saved.revision, saved.updatedAt], [second.revision, second.updatedAt]);
  // 新しい版を持つ別のタブは、そのまま保存できる。古い版の会話の保存は、今までどおり断る。
  await store.save({ ...second, draft: '続き' });
  await assert.rejects(store.save({ ...first, draft: '古い' }), { message: local.EVE_LOCAL_CONFLICT });
  // 無い会話・ほかの利用者の会話には、書かない。
  await store.amend('other', first.id, () => { throw Error('読まない'); });
  await store.amend(scope, 'missing', () => { throw Error('読まない'); });
  assert.equal(await store.get('other', first.id), null);
});

void test('設計の画面: 別のタブが先に保存した後で、モデルを選んでも試運転をしても、画面は止まらず「作る」を押せる', async () => {
  const other = s => {
    const chat = s.saved();
    s.storage.set(chat.id, { ...chat, revision: chat.revision + 1, designModels: { [chat.messages[0].id]: qwen }, messages: [...chat.messages, { id: 'other', role: 'user', content: '別のタブの発言' }] });
    return s.saved().revision;
  };
  const open = s => {
    assert.equal(s.page.find('button', 'この設計で自分用Agentを作る')[0].props.disabled, false);
    assert.ok(!s.page.text().includes(local.EVE_LOCAL_CONFLICT));
    assert.ok(s.saved().messages.some(message => message.content === '別のタブの発言'));
  };
  const chosen = eve();
  await ask(chosen);
  const [design] = chosen.saved().messages.filter(message => message.plan).map(message => message.id);
  const revision = other(chosen);
  await chosen.page.press(chosen.page.nodes(chosen.page.nodes().find(node => node.props.id === 'eve-build-model-' + design)).find(node => node.type === 'button' && chosen.page.text(node).startsWith('GPT-OSS 120B')));
  await chosen.page.flush();
  open(chosen);
  assert.equal(chosen.saved().designModels[design], large);
  assert.equal(chosen.saved().revision, revision);
  const tried = eve();
  await ask(tried);
  other(tried);
  await tried.page.click('試してみる');
  await tried.page.click('接続して試す');
  await tried.page.flush();
  open(tried);
  assert.deepEqual(tried.usage().map(row => row.stage), ['design', 'run']);
  // そのまま作れて、ビルドの記録も、別のタブの会話に足される。
  await tried.page.click('この設計で自分用Agentを作る');
  await tried.page.flush();
  assert.equal(tried.ui.visits.length, 1);
  assert.deepEqual(tried.usage().map(row => row.stage), ['design', 'run', 'build']);
  // 会話の文を送る時は、今までどおり止める（別のタブの発言を上書きしない）。
  await tried.page.change(tried.page.find('textarea').at(-1), '続き');
  await tried.page.submit(tried.page.find('form').at(-1));
  await tried.page.flush();
  assert.ok(tried.page.text().includes(local.EVE_LOCAL_CONFLICT));
  assert.ok(tried.saved().messages.some(message => message.content === '別のタブの発言'));
});

void test('棚の設定が開いている時だけ、相談の口が知らせを返す。閉じている時の返事は、今までと1文字も変わらない', async () => {
  assert.equal(eveShelfNotice({}), null);
  for (const value of ['false', '', 'TRUE', '1']) assert.equal(eveShelfNotice({ EVE_SHELF_SELECT: value, EVE_SHELF_SPONSOR: 'true' }), null);
  assert.deepEqual(eveShelfNotice({ EVE_SHELF_SELECT: 'true' }), { sponsor: false });
  assert.deepEqual(eveShelfNotice({ EVE_SHELF_SELECT: 'true', EVE_SHELF_SPONSOR: 'true' }), { sponsor: true });
  const read = async env => (await createEveChatApi({ authenticate: async () => 'eve-router-web', available: true, directory: async () => [], authorize: async () => {}, runtime: async () => Response.json({}),
    ...(env ? { shelf: () => eveShelfNotice(env) } : {}) })(new Request('https://noah.test/api/noah/eve-chat'))).text();
  const closed = await read();
  assert.deepEqual(JSON.parse(closed), { ownerScope: scope, available: true });
  assert.equal(await read({}), closed);
  assert.equal(await read({ EVE_SHELF_SELECT: 'false', EVE_SHELF_SPONSOR: 'true' }), closed);
  assert.deepEqual(JSON.parse(await read({ EVE_SHELF_SELECT: 'true' })), { ownerScope: scope, available: true, shelf: { sponsor: false } });
  // 形の合わない知らせは、閉じている物として扱う。掲載枠の印が分からない時は、true にする。
  for (const value of [undefined, null, true, 'x', 7, []]) assert.equal(readEveShelfNotice(value), undefined);
  assert.deepEqual(readEveShelfNotice({ sponsor: false }), { sponsor: false });
  assert.deepEqual(readEveShelfNotice({ sponsor: 'x' }), { sponsor: true });
});

void test('相談の口（app/api/noah/eve-chat/route.ts）の本物が、棚の設定の知らせを返す。閉じている時は返さない', async () => {
  // 口と lib/eve-shelf-server.ts は本物。にせ物は、環境変数・サインイン・通信をする部品だけ。
  const load = (file, modules) => {
    const js = ts.transpileModule(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const exports = {};
    runInThisContext('(function (exports, require) {' + js + '\n})', { filename: file })(exports, name => { if (!Object.hasOwn(modules, name)) throw Error(file + ' が読む ' + name + ' が、試験に無い'); return modules[name]; });
    return exports;
  };
  const read = async env => {
    const workers = { 'cloudflare:workers': { env } };
    const shelfServer = load('lib/eve-shelf-server.ts', { ...workers, './eve-shelf-flags': shelfFlags, './eve-shelf-select': shelfSelect, './eve-shelf-notice': shelfNotice,
      './eve-shelf-current': { eveShelfCurrent: async () => { throw Error('知らせを返すだけで、台帳を読んではいけない'); } } });
    const route = load('app/api/noah/eve-chat/route.ts', { ...workers, '@/lib/eve-shelf-server': shelfServer, '@/lib/eve-chat-api': { createEveChatApi },
      '@/lib/fund-store': { requestUser: async () => 'eve-router-web' }, '@/lib/noah-agent-directory-server': { noahAgentDirectory: async () => [] }, '@/lib/noah-profile-server': { noahProfileStore: () => ({ authorize: async () => {} }) },
      '@/lib/noah-cloud-api': { noahCloudRuntime: () => async () => { throw Error('状態を返すだけで、通信してはいけない'); } }, '@/lib/noah-hands-server': { noahDoveOpen: () => false }, '@/lib/noah-gene-server': { noahGeneOpen: () => false } });
    const response = await route.GET(new Request('https://noah.test/api/noah/eve-chat'));
    assert.equal(response.status, 200);
    return response.json();
  };
  const closed = await read({});
  assert.deepEqual(closed, { ownerScope: scope, available: false });
  assert.deepEqual(await read({ EVE_SHELF_SELECT: 'false', EVE_SHELF_SPONSOR: 'true' }), closed);
  assert.deepEqual(await read({ EVE_SHELF_SELECT: 'true' }), { ...closed, shelf: { sponsor: false } });
  assert.deepEqual(await read({ EVE_SHELF_SELECT: 'true', EVE_SHELF_SPONSOR: 'true' }), { ...closed, shelf: { sponsor: true } });
});

void test('役割表: 棚の設定が開いていても、本人が手順づくりか実行のモデルを選んでいる時は、「作る時に決まります」と言わない', async () => {
  const run = async models => {
    const table = roleTable({ shelf: { sponsor: true }, models });
    await table.page.flush();
    return table.line('data-eve-role-reason', 'run');
  };
  const pending = await run({});
  assert.ok(pending.includes('作る時に決まります') && !pending.includes(ENGINE_SPONSORED_WORD), pending);
  // 手順づくりのモデルを選ぶと、棚は使われない（lib/noah-personal-agents.ts）。実行は、今の標準のまま。
  for (const [models, text] of [[{ build: large }, ENGINE_REASON_TEXTS.preference], [{ run: large }, ENGINE_OWNER_TEXT]]) {
    const line = await run(models);
    assert.ok(line.includes(text) && !line.includes('作る時に決まります') && !line.includes(ENGINE_SPONSORED_WORD), line);
  }
  // 設計のモデルを選んだだけなら、実行のモデルは、まだ棚が決める。
  assert.equal(await run({ design: large }), pending);
});

void test('設計の画面: 棚の設定が開いていて本人が選んでいない時は、モデルを言い切らない。掲載枠を先にする事があるという文は出さない', async () => {
  const lines = s => s.page.nodes().filter(node => node.props['data-eve-step-engine']).map(node => s.page.text(node));
  const run = s => s.page.text(s.page.nodes().find(node => node.props['data-eve-role-reason'] === 'run'));
  const s = eve({ shelf: { sponsor: true } });
  await ask(s);
  for (const line of lines(s)) {
    assert.match(line, /モデル: 作る時に決まります。今の標準: GPT-OSS 20B$/);
    assert.ok(!line.includes('決めた順'));
  }
  // 掲載枠の設定が開いていても、設計の画面では掲載枠の事を言わない（本人の決定。tests/eve-shelf-reason.test.mjs の「Eve の文」と同じ）。先にした時は、作った Agent の画面に出る。
  assert.ok(run(s).includes('作る時に決まります') && !s.page.text().includes(ENGINE_SPONSORED_WORD));
  // 本人がビルド用のモデルを選ぶと、棚は使われない。今の標準のモデルと理由に戻る。
  const [design] = s.saved().messages.filter(message => message.plan).map(message => message.id);
  await s.page.press(s.page.nodes(s.page.nodes().find(node => node.props.id === 'eve-build-model-' + design)).find(node => node.type === 'button' && s.page.text(node).startsWith('GPT-OSS 120B')));
  await s.page.flush();
  for (const line of lines(s)) assert.match(line, /モデル: GPT-OSS 20B · 決めた順/);
  // 本人が実行のモデルを選んでいる時も、棚は使われない。
  const chosen = eve({ shelf: { sponsor: true }, chats: [{ ...local.newEveChat(scope), revision: 1, models: { run: large }, messages: [{ id: 'd', role: 'assistant', content: '案', plan, candidates: [] }] }] });
  await chosen.page.flush();
  for (const line of lines(chosen)) assert.match(line, /モデル: GPT-OSS 120B · 本人が選んだモデルを使用/);
  assert.ok(run(chosen).includes(ENGINE_OWNER_TEXT));
  // 掲載枠の設定が閉じている時も同じ。棚の設定が閉じている時は、今までの文のまま。
  const plain = eve({ shelf: { sponsor: false } });
  await ask(plain);
  assert.ok(lines(plain).every(line => line.includes('作る時に決まります')));
  assert.ok(run(plain).includes('作る時に決まります') && !plain.page.text().includes(ENGINE_SPONSORED_WORD));
  const closed = eve();
  await ask(closed);
  assert.ok(!closed.page.text().includes('作る時に決まります') && !closed.page.text().includes(ENGINE_SPONSORED_WORD));
});

void test('設計の画面: 記録の保存が失敗しても止まらず、画面の数と選択は残り、次の保存で一緒に残る', async () => {
  const s = eve({ brokenNotes: true });
  await ask(s);
  await s.page.click('試してみる');
  await s.page.click('接続して試す');
  await s.page.flush();
  assert.deepEqual(s.usage().map(row => row.stage), ['design']);
  assert.ok(!s.page.text().includes('保存できませんでした'));
  assert.equal(s.page.find('button', 'この設計で自分用Agentを作る')[0].props.disabled, false);
  await s.page.click('試運転を閉じる');
  await ask(s, 'もっと短く');
  assert.deepEqual(s.usage().map(row => row.stage), ['design', 'run']);
});

void test('「モデルを繋ぐ」の一覧: 選べるモデルに提供元と準備の状況を出し、接続済みのMCPを並べる。書きかけの文は残る', async () => {
  // 一覧へ渡す札の期限は、本物の時計で見る（lib/eve-model-source.ts）。だから、この試験だけ本物の時刻で始める。
  const s = eve({ now: Date.now() });
  await ask(s);
  await s.page.change(s.page.find('textarea')[0], '書きかけの文');
  await s.page.click('モデルを繋ぐ');
  await s.page.flush();
  const key = 'noah.eve.timeline-model';
  const visit = JSON.parse(s.ui.storage.get(key));
  assert.deepEqual(visit.available.map(row => row.id), [...eveCloudBuildModels]);
  for (const row of visit.available) assert.equal(row.provider, 'OpenAI · Cloudflare Workers AI');
  // 一覧へ渡す物に、書きかけの文は入れない。文は、会話と一緒に端末へ保存してある。
  assert.ok(!s.ui.storage.get(key).includes('書きかけ'));
  assert.equal(s.saved().draft, '書きかけの文');
  const token = new URL(s.ui.visits.at(-1), 'https://noah.test').searchParams.get('evePick');
  const connections = [{ id: 'c1', agentId: 'agent-1', name: '文章の道具', state: 'connected', revision: 1 }, { id: 'c2', agentId: 'agent-2', name: '切れた道具', state: 'failed', revision: 1 }];
  const timeline = screen({ storage: Object.fromEntries(s.ui.storage), fetch: () => ({ body: { ownerScope: scope, connections } }) });
  const list = timeline.mount('components/noah-timeline-models.tsx', { token, onClose() {} });
  await list.flush();
  const status = list.nodes().filter(node => 'data-llm-status' in node.props).map(node => list.text(node));
  assert.deepEqual(status, ['OpenAI · Cloudflare Workers AI · 準備完了', 'OpenAI · Cloudflare Workers AI · 準備完了', 'MCP · 接続済み']);
  assert.ok(list.text().includes('文章の道具') && !list.text().includes('切れた道具'));
  // 形の合わない提供元（長すぎる・文字列でない）は出さない。選ぶ動きは、今までと同じ。
  const odd = { ...visit, available: [{ id: small, label: 'GPT-OSS 20B', provider: 'x'.repeat(81) }, { id: large, label: 'GPT-OSS 120B', provider: 7 }] };
  const other = screen({ storage: { [key]: JSON.stringify(odd) }, fetch: () => ({ body: { ownerScope: scope, connections: [] } }) });
  const plain = other.mount('components/noah-timeline-models.tsx', { token, onClose() {} });
  await plain.flush();
  assert.equal(plain.nodes().filter(node => 'data-llm-status' in node.props).length, 0);
  await list.click('GPT-OSS 120B');
  assert.deepEqual(JSON.parse(timeline.storage.get(key)).selection, { model: large });
  assert.match(timeline.visits.at(-1), /^\/noah\/engineering\?/);
});

void test('別のタブの本文保存で、モデルの選択と解除・使用記録・試行済みの印が戻らない', async () => {
  const db = tinyIndexedDb(), a = local.eveLocalStore(db), b = local.eveLocalStore(db);
  for (const initial of [undefined, large]) {
    const first = await a.save({ ...local.newEveChat(scope), designModels: initial ? { a: initial } : undefined,
      messages: [{ id: 'a', role: 'assistant', content: '案', plan: { name: 'A' } }] });
    const stale = await b.get(scope, first.id);
    await a.amend(scope, first.id, chat => ({ ...chat,
      designModels: local.eveDesignModelsWith(chat.designModels, 'a', initial ? undefined : large),
      messages: chat.messages.map(message => ({ ...message, probed: true, usage: [eveUsageRow('run:1', 'run', small, 10, 5)] })),
    }));
    const after = await b.save({ ...stale, draft: '新しい本文', designModels: { ...stale.designModels, b: small },
      messages: [...stale.messages, { id: 'b', role: 'assistant', content: '新規の案', plan: { name: 'B' }, usage: [eveUsageRow('build:1', 'build', small, 12, 6)] }] });
    const reread = await a.get(scope, first.id);
    assert.deepEqual(reread, after);
    assert.equal(reread.draft, '新しい本文');
    assert.equal(local.eveDesignModel(reread, 'a'), initial ? undefined : large);
    assert.equal(local.eveDesignModel(reread, 'b'), small);
    assert.equal(reread.messages[0].probed, true);
    assert.equal(reread.messages[0].usage[0].id, 'run:1');
    assert.equal(reread.messages[1].usage[0].id, 'build:1');
    assert.equal((await b.save({ ...after, models: { build: small } })).designModels, undefined);
    await assert.rejects(a.save(stale), { message: local.EVE_LOCAL_CONFLICT });
  }
});
