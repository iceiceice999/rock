// Eve の作る列（task 176。lib/eve-need-birth.ts）。ここでは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVE_NEED_DAILY_BUILDS, EVE_NEED_PERSONAL_PER_DAY, EVE_SHARED_BUILD_MIN_PEOPLE, EveNeedRequestError, eveNeedBuildPlan, eveNeedGroups, eveNeedOffer, eveNeedPlanSpecs, eveNeedRequest, eveNeedTypeKey,
} from '../lib/eve-need-birth.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-08T12:00:00Z');
const ask = (person, signature, at = NOW - DAY, extra = {}) => ({ signature, brief: `${signature.join('')}を何とかしたい`, sensitive: false, person, at, ...extra });

void test('端末から来る頼みは、負の印・1 文・慎重の印の 3 つだけ', () => {
  assert.deepEqual(eveNeedRequest({ signature: ['猫', '夜鳴', '夜鳴'], brief: ' 猫の夜鳴きを止めたい ', sensitive: false }),
    { signature: ['夜鳴', '猫'], brief: '猫の夜鳴きを止めたい', sensitive: false });
  assert.throws(() => eveNeedRequest({ signature: ['猫'], brief: 'x', sensitive: false, text: '全部の履歴' }), EveNeedRequestError);
  assert.throws(() => eveNeedRequest({ signature: [], brief: 'x', sensitive: false }), EveNeedRequestError);
  assert.throws(() => eveNeedRequest({ signature: ['猫'], brief: 'x'.repeat(201), sensitive: false }), EveNeedRequestError);
});

void test('3 人以上が頼んだ同じ負は、みんなの分として 1 つ作る。本人の言葉は材料にしない', () => {
  const requests = ['a', 'b', 'c'].map((person) => ask(person, ['夜鳴', '猫']));
  const plan = eveNeedBuildPlan({ requests, now: NOW });
  assert.equal(plan.today.length, 1);
  const [item] = plan.today;
  assert.equal(item.action, 'build-shared');
  assert.equal(item.people, EVE_SHARED_BUILD_MIN_PEOPLE);
  assert.equal(JSON.stringify(item).includes('何とかしたい'), false, '本人の 1 文が入っていない');
  assert.equal(['a', 'b', 'c'].some((person) => JSON.stringify(item).includes(`"${person}"`)), false, '人の印が入っていない');
  assert.match(eveNeedOffer(item, '夜鳴き番'), /3人/u);
});

void test('2 人までなら、それぞれの本人の分を試しに作る。同じ人が何度押しても 1 人と数える', () => {
  const requests = [ask('a', ['夜鳴', '猫']), ask('a', ['夜鳴', '猫'], NOW - 2 * DAY), ask('a', ['猫', '夜鳴', '鳴']), ask('b', ['夜鳴', '猫'])];
  const groups = eveNeedGroups(requests, NOW);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].requests.length, 2);
  const plan = eveNeedBuildPlan({ requests, now: NOW });
  assert.deepEqual(plan.today.map((item) => [item.action, item.person]).sort((a, b) => a[1].localeCompare(b[1])), [['trial-personal', 'a'], ['trial-personal', 'b']]);
  assert.match(eveNeedOffer(plan.today[0], ''), /試しに作って/u);
});

void test('慎重な負は、何人頼んでも、みんなの分にしない', () => {
  const requests = ['a', 'b', 'c', 'd', 'e'].map((person, i) => ask(person, ['返済', '借金'], NOW - DAY, { sensitive: i === 2 }));
  const plan = eveNeedBuildPlan({ requests, now: NOW });
  assert.equal(plan.today.every((item) => item.action === 'trial-personal'), true);
  assert.equal(plan.today.length, 5);
});

void test('30 日より前の頼みは数えない', () => {
  const requests = [ask('a', ['猫']), ask('b', ['猫']), ask('c', ['猫'], NOW - 31 * DAY)];
  assert.equal(eveNeedBuildPlan({ requests, now: NOW }).today.every((item) => item.action === 'trial-personal'), true);
});

void test('負の台帳に通った道がある残った手間は、作らずに使う。無ければ作る', () => {
  const leftovers = ['a', 'b', 'c'].map((person) => ({ material: 'invoice-pdf', ownerMinutes: 20, repeats: 4, keepForSelf: false, person }));
  const ledger = [{ want: 'invoice-pdf', people: 4, routes: [{ key: 'r1', runs: 5, accepted: 3, evidence: 'owner-accept', expectedMinor: 0 }] }];
  assert.deepEqual(eveNeedBuildPlan({ requests: [], leftovers, ledger, now: NOW }).today, [{ action: 'reuse', kind: 'leftover', key: 'invoice-pdf', people: 3, routeKey: 'r1' }]);
  const plan = eveNeedBuildPlan({ requests: [], leftovers, ledger: [], now: NOW });
  assert.equal(plan.today[0].action, 'build-shared');
  assert.equal(plan.today[0].kind, 'leftover');
});

void test('本人がやりたい工程からは作らない。台帳の空いた行も 3 人以上なら作る', () => {
  const leftovers = [{ material: 'diary-text', ownerMinutes: 30, repeats: 30, keepForSelf: true, person: 'a' }];
  const ledger = [{ want: 'meal-plan', people: 3, routes: [{ key: 'r', runs: 4, accepted: 0, evidence: 'owner-accept', expectedMinor: 0 }] }];
  const plan = eveNeedBuildPlan({ requests: [], leftovers, ledger, now: NOW });
  assert.deepEqual(plan.today.map((item) => [item.action, item.kind, item.key]), [['build-shared', 'ledger', 'meal-plan']]);
});

void test('1 日の枠を超えた物と、1 人 1 日の数を超えた物は、次の日へ回す。本人が押した物が残った手間より先', () => {
  const requests = Array.from({ length: EVE_NEED_DAILY_BUILDS + 5 }, (_, i) => ask(`p${i}`, [`負${i}`]));
  const plan = eveNeedBuildPlan({ requests, now: NOW });
  assert.equal(plan.today.length, EVE_NEED_DAILY_BUILDS);
  assert.equal(plan.later.length, 5);
  const same = eveNeedBuildPlan({
    requests: Array.from({ length: EVE_NEED_PERSONAL_PER_DAY + 1 }, (_, i) => ask('a', [`別の負${i}`])),
    leftovers: [{ material: 'shopping-list', ownerMinutes: 10, repeats: 8, keepForSelf: false, person: 'a' }],
    now: NOW,
  });
  assert.equal(same.today.length, EVE_NEED_PERSONAL_PER_DAY);
  assert.ok(same.today.every(item => item.kind === 'gap'));
  assert.equal(same.later.length, 2);
});

void test('同じ入力なら同じ順番（並べ替えても同じ）', () => {
  const requests = [ask('a', ['猫']), ask('b', ['猫']), ask('c', ['猫']), ask('d', ['献立'], NOW - 2 * DAY), ask('e', ['洗濯'], NOW - 3 * DAY)];
  const a = eveNeedBuildPlan({ requests, now: NOW });
  const b = eveNeedBuildPlan({ requests: [...requests].reverse(), now: NOW });
  assert.deepEqual(a, b);
});

const FRAME = { kind: 'forget', stage: 'keep', domain: 'home', period: null, bucket: 'evening' };

void test('確かめた型がある頼みは、人数にかかわらず、作らずに使う。1 日の枠に数えない', () => {
  const typed = new Set([eveNeedTypeKey(FRAME)]);
  for (const count of [1, 2, 3, 5]) {
    const requests = Array.from({ length: count }, (_, i) => ask(`p${i}`, ['書類'], NOW - DAY, { frame: FRAME }));
    const plan = eveNeedBuildPlan({ requests, typed, now: NOW, dailyBuilds: 0 });
    assert.deepEqual(plan, { today: requests.map(({ person }) => ({ action: 'use-type', kind: 'gap', key: '書類', person, typeKey: 'forget.keep.home.any' })), later: [] });
    assert.deepEqual(eveNeedPlanSpecs(plan), []);
    // 型を渡さない時・違う型だけの時は、今までと同じ。
    const without = eveNeedBuildPlan({ requests, now: NOW });
    assert.deepEqual(eveNeedBuildPlan({ requests, typed: new Set(['time.keep.home.any']), now: NOW }), without);
    assert.equal(without.today.some((item) => item.action === 'use-type'), false);
  }
  // 枠いっぱいの作る物があっても、型を使う物は押し出さない。
  const mixed = eveNeedBuildPlan({ requests: [ask('x', ['書類'], NOW - DAY, { frame: FRAME }), ...Array.from({ length: EVE_NEED_DAILY_BUILDS + 1 }, (_, i) => ask(`q${i}`, [`負${i}`]))], typed, now: NOW });
  assert.equal(mixed.today.length, EVE_NEED_DAILY_BUILDS + 1); assert.equal(mixed.later.length, 1);
  // 慎重な負は、分野の無い型だけに当たる。
  const private_ = [ask('s', ['書類'], NOW - DAY, { frame: FRAME, sensitive: true })];
  assert.equal(eveNeedBuildPlan({ requests: private_, typed, now: NOW }).today[0].action, 'trial-personal');
  assert.equal(eveNeedBuildPlan({ requests: private_, typed: new Set(['forget.keep.any.any']), now: NOW }).today[0].action, 'use-type');
});

void test('1 人が 5 つ頼んでも、ほかの人の 1 つ目が先に今日の枠に入る', () => {
  const many = Array.from({ length: EVE_NEED_PERSONAL_PER_DAY }, (_, i) => ask('a', [`多い負${i}`], NOW - 1000 - i));
  const others = ['b', 'c'].map((person) => ask(person, [`負${person}`], NOW - 2 * DAY));
  const plan = eveNeedBuildPlan({ requests: [...many, ...others], now: NOW, dailyBuilds: 3 });
  assert.deepEqual(plan.today.map((item) => item.person), ['a', 'b', 'c']);
  assert.deepEqual(plan.later.map((item) => item.person), ['a', 'a', 'a', 'a']);
});
