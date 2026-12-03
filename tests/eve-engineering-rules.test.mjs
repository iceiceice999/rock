import assert from 'node:assert/strict';
import test from 'node:test';
import { planRecipes } from '../lib/sky-recipe-planner.ts';
import { eveCombinationFile } from '../lib/eve-combination-catalog.ts';
import { defineCombination } from '../lib/eve-combination.ts';
import {
  EVE_BIRTH_QUIET_DAYS,
  EVE_COMMONS,
  EVE_PARENT_OVERLAP,
  EVE_RIGHT_MIN_USERS,
  EVE_SHARE_RATES,
  EveRuleError,
  eveBirthCandidates,
  eveCombinationShape,
  eveDetectParents,
  eveFirstAuthors,
  eveLeftoverFromCandidate,
  eveMvpVerdict,
  eveNextQuestion,
  eveNovelty,
  evePainLedger,
  evePainLookup,
  evePainMinor,
  evePayee,
  eveReplacementLosses,
  eveRightBorn,
  eveShapeOverlap,
  eveShapeTokens,
  eveSplitAuthorShare,
} from '../lib/eve-engineering-rules.ts';

const capability = (id, consumes, produces, extra = {}) => ({
  id, name: id, kind: 'tool', consumes, produces, available: true,
  costMinor: 0, ownerMinutes: 0, waitMinutes: 1,
  setupMinor: 0, setupOwnerMinutes: 0, installed: true, ...extra,
});
const goal = (extra = {}) => ({
  have: ['family-notes'], want: 'shopping-list', budgetMinor: 10_000,
  ownerMinuteValueMinor: 50, expectedRepeats: 1, keepForSelf: [], ...extra,
});
// 献立の例（docs/services/agent-engineering-rules.md 3.5）。在庫を本人が答える道と、聞かずに作る道の 2 通り。
const meal = [
  capability('ask-pantry', ['family-notes'], 'pantry', { kind: 'owner', ownerMinutes: 2 }),
  capability('menu-from-pantry', ['pantry', 'family-notes'], 'menu-3days', { costMinor: 10 }),
  capability('menu-quick', ['family-notes'], 'menu-3days', { costMinor: 80 }),
  capability('list', ['menu-3days'], 'shopping-list'),
];
const passed = (ids, runs = 8) => ids.map((capabilityId) => ({ capabilityId, runs, accepted: runs }));

void test('pain is what it costs to do it yourself, and an MVP removes it for less', () => {
  assert.equal(evePainMinor(goal(), 30), 1500);
  const top = planRecipes(goal(), meal).candidates[0];
  const verdict = eveMvpVerdict({ goal: goal(), selfMinutes: 30, candidate: top, evidenceSeen: true });
  assert.equal(verdict.mvp, true);
  assert.equal(verdict.basis, 'money');
  assert.ok(verdict.expectedMinor < verdict.painMinor);
  // 合格の実績が貯まると、同じ道の期待総額は下がる（負との差が広がる）。
  const practiced = planRecipes(goal(), meal, passed(meal.map((item) => item.id))).candidates[0];
  assert.ok(practiced.expectedMinor < top.expectedMinor);
  // 証拠が出ていない物は、どれだけ安くても MVP ではない。
  assert.equal(eveMvpVerdict({ goal: goal(), selfMinutes: 30, candidate: top, evidenceSeen: false }).mvp, false);
  // 負が小さい時は、自分でやる方が安い。
  assert.equal(eveMvpVerdict({ goal: goal(), selfMinutes: 1, candidate: top, evidenceSeen: true }).mvp, false);
  assert.throws(() => evePainMinor(goal(), -1), EveRuleError);
});

void test('while the minute value is undecided, MVP is judged in minutes and paid routes are not judged', () => {
  const free = goal({ ownerMinuteValueMinor: 0 });
  const paid = planRecipes(free, meal).candidates[0];
  assert.ok(paid.costMinor > 0);
  const held = eveMvpVerdict({ goal: free, selfMinutes: 30, candidate: paid, evidenceSeen: true });
  assert.deepEqual([held.mvp, held.basis], [false, 'minutes']);
  const freeRoute = [capability('ask-pantry', ['family-notes'], 'pantry', { kind: 'owner', ownerMinutes: 2 }), capability('free-list', ['pantry'], 'shopping-list')];
  const cheap = planRecipes(free, freeRoute).candidates[0];
  assert.equal(eveMvpVerdict({ goal: free, selfMinutes: 30, candidate: cheap, evidenceSeen: true }).mvp, true);
  assert.equal(eveMvpVerdict({ goal: free, selfMinutes: 2, candidate: cheap, evidenceSeen: true }).mvp, false);
});

void test('Eve asks only the field whose answer changes the chosen route', () => {
  const repeats = { field: 'expectedRepeats', options: [{ label: '今回だけ', patch: { expectedRepeats: 1 } }, { label: '週に2回', patch: { expectedRepeats: 100 } }] };
  const minuteValue = { field: 'ownerMinuteValueMinor', options: [{ label: '手間は気にしない', patch: { ownerMinuteValueMinor: 10 } }, { label: '手間をかけたくない', patch: { ownerMinuteValueMinor: 50 } }] };
  const choice = eveNextQuestion(goal(), [repeats, minuteValue], meal);
  assert.equal(choice.ask?.field, 'ownerMinuteValueMinor');
  assert.equal(choice.pending, 1);
  assert.deepEqual(choice.defaulted, [{ field: 'expectedRepeats', label: '今回だけ' }]);
  // 既定（手間は気にしない）なら、在庫を本人が答える安い道。
  assert.deepEqual(choice.top.steps.map((step) => step.capabilityId), ['ask-pantry', 'menu-from-pantry', 'list']);
  assert.equal(choice.goal.ownerMinuteValueMinor, 10);
});

void test('a field whose answer can leave no route is asked first, and unchanged fields are never asked', () => {
  const minuteValue = { field: 'ownerMinuteValueMinor', options: [{ label: '低い', patch: { ownerMinuteValueMinor: 10 } }, { label: '高い', patch: { ownerMinuteValueMinor: 50 } }] };
  const budget = { field: 'budgetMinor', options: [{ label: '1万円まで', patch: { budgetMinor: 10_000 } }, { label: '5円まで', patch: { budgetMinor: 5 } }] };
  const choice = eveNextQuestion(goal(), [minuteValue, budget], meal);
  assert.equal(choice.ask?.field, 'budgetMinor');
  assert.equal(choice.pending, 2);
  const same = eveNextQuestion(goal(), [{ field: 'expectedRepeats', options: [{ label: '1回', patch: { expectedRepeats: 1 } }, { label: '9回', patch: { expectedRepeats: 9 } }] }], meal);
  assert.equal(same.ask, null);
  assert.equal(same.pending, 0);
  assert.ok(same.top);
  assert.throws(() => eveNextQuestion(goal(), [budget, budget], meal), EveRuleError);
  assert.throws(() => eveNextQuestion(goal(), [{ field: 'want', options: [] }], meal), EveRuleError);
});

// 調べる（替えが無い）→ 書く（高い替えがある）→ 出す（同じ値段の替えがある）。
const blog = [
  capability('research', ['topic'], 'report', { costMinor: 5 }),
  capability('write-a', ['report'], 'draft', { costMinor: 10 }),
  capability('write-b', ['report'], 'draft', { costMinor: 60 }),
  capability('publish', ['draft'], 'post'),
  capability('publish-2', ['draft'], 'post'),
];
const blogGoal = { have: ['topic'], want: 'post', budgetMinor: 10_000, ownerMinuteValueMinor: 0, expectedRepeats: 1, keepForSelf: [] };

void test('replacement loss measures what each step is worth by swapping it out', () => {
  const top = planRecipes(blogGoal, blog).candidates[0];
  assert.equal(top.key, 'research>write-a>publish');
  assert.deepEqual(eveReplacementLosses(blogGoal, blog, [], top), [
    { capabilityId: 'research', lossMinor: null, replacedBy: null },
    { capabilityId: 'write-a', lossMinor: 400, replacedBy: 'research>write-b>publish' },
    { capabilityId: 'publish', lossMinor: 0, replacedBy: 'research>write-a>publish-2' },
  ]);
  // 本人の工程は、作者の貢献として数えない。
  const withOwner = planRecipes(goal({ ownerMinuteValueMinor: 10 }), meal).candidates[0];
  assert.deepEqual(eveReplacementLosses(goal({ ownerMinuteValueMinor: 10 }), meal, [], withOwner).map((loss) => loss.capabilityId), ['menu-from-pantry', 'list']);
});

void test('the author share splits into finder, working and existence parts and always sums', () => {
  // docs/services/agent-engineering-rules.md 9.4 の計算例。
  const lines = eveSplitAuthorShare({
    shareYen: 2_000, maker: 'person:c', finder: 'person:c',
    working: [
      { capabilityId: 's1', author: 'person:a', lossMinor: 50 }, { capabilityId: 's2', author: 'person:a', lossMinor: 0 },
      { capabilityId: 's3', author: 'person:a', lossMinor: 150 }, { capabilityId: 's4', author: 'person:g', lossMinor: 400 },
      { capabilityId: 's5', author: 'person:c', lossMinor: 100 }, { capabilityId: 's6', author: 'person:c', lossMinor: 100 },
    ],
    lineage: [['person:a'], ['person:g']],
  });
  assert.deepEqual(lines, [
    { payee: 'person:c', yen: 800, finderYen: 400, workingYen: 350, existenceYen: 50 },
    { payee: 'person:g', yen: 750, finderYen: 0, workingYen: 700, existenceYen: 50 },
    { payee: 'person:a', yen: 450, finderYen: 0, workingYen: 350, existenceYen: 100 },
  ]);
  for (const shareYen of [0, 1, 7, 999, 123_457]) {
    const split = eveSplitAuthorShare({ shareYen, maker: 'person:c', finder: null, working: [{ capabilityId: 'x', author: 'person:a' }, { capabilityId: 'y', author: 'person:b' }, { capabilityId: 'z', author: 'person:c' }], lineage: [['person:a', 'person:b'], ['person:g']] });
    assert.equal(split.reduce((sum, line) => sum + line.yen, 0), shareYen);
  }
});

void test('unmeasured steps share equally, an irreplaceable step is capped at half, and Eve-born work goes to the commons', () => {
  const equal = eveSplitAuthorShare({ shareYen: 1_000, maker: 'person:m', finder: 'person:m', working: [{ capabilityId: 'x', author: 'person:a' }, { capabilityId: 'y', author: 'person:b', lossMinor: 900 }], lineage: [] });
  assert.equal(equal.find((line) => line.payee === 'person:a').workingYen, 350);
  assert.equal(equal.find((line) => line.payee === 'person:b').workingYen, 350);
  // 見つけた分 200 と、祖先がいない存在の分 100 は、作った人へ。
  assert.equal(equal.find((line) => line.payee === 'person:m').yen, 300);
  const capped = eveSplitAuthorShare({ shareYen: 1_000, maker: 'person:m', finder: 'person:m', working: [{ capabilityId: 'x', author: 'person:x', lossMinor: null }, { capabilityId: 'y', author: 'person:y', lossMinor: 100 }, { capabilityId: 'z', author: 'person:z', lossMinor: 300 }], lineage: [] });
  assert.equal(capped.find((line) => line.payee === 'person:x').workingYen, 350);
  assert.equal(evePayee({ kind: 'eve' }), EVE_COMMONS);
  assert.equal(evePayee({ kind: 'person', id: 'noellesugar99' }), 'person:noellesugar99');
  const deep = eveSplitAuthorShare({ shareYen: 16_000, maker: 'person:m', finder: 'person:m', working: [], lineage: [['p1'], ['p2'], ['p3'], ['p4'], ['p5'], ['p6']] });
  assert.equal(deep.find((line) => line.payee === 'p4').existenceYen, 100);
  assert.equal(deep.some((line) => line.payee === 'p5'), false);
  assert.equal(EVE_SHARE_RATES.maxGenerations, 4);
  assert.throws(() => eveSplitAuthorShare({ shareYen: 100, maker: 'm', finder: null, working: [], lineage: [], rates: { finderBps: 9_000, existenceBps: 2_000, maxGenerations: 4 } }), EveRuleError);
  assert.throws(() => eveSplitAuthorShare({ shareYen: 1.5, maker: 'm', finder: null, working: [], lineage: [] }), EveRuleError);
});

void test('the shape fingerprint ignores wording, records declared parents, and detects undeclared ones by overlap', () => {
  const parent = eveShapeTokens([
    { capability: 'research.market', inputs: ['topic'], outputs: ['report'] },
    { capability: 'content.article', inputs: ['brief'], outputs: ['article'] },
    { capability: 'publish.blog', inputs: ['article'], outputs: ['post'] },
  ]);
  const child = eveShapeTokens([
    { capability: 'research.market', inputs: ['topic'], outputs: ['report'] },
    { capability: 'content.article', inputs: ['brief'], outputs: ['article'] },
    { capability: 'publish.blog', inputs: ['article'], outputs: ['post'] },
    { capability: 'content.image', inputs: ['article'], outputs: ['image'] },
    { capability: 'tracking.results', inputs: ['post'], outputs: ['results'] },
  ]);
  assert.equal(eveShapeOverlap(child, parent), 0.6);
  assert.equal(eveShapeOverlap(parent, parent), 1);
  assert.equal(eveShapeOverlap([], parent), 0);
  // 能力の無い工程（本人の工程など）は、札にしない。
  assert.deepEqual(eveShapeTokens([{ inputs: ['a'], outputs: ['b'] }]), []);
  const links = eveDetectParents({ id: 'child', tokens: child }, [{ id: 'parent', tokens: parent }, { id: 'far', tokens: ['x|a>b'] }, { id: 'named', tokens: ['y|a>b'] }, { id: 'child', tokens: child }], ['named']);
  assert.deepEqual(links, [{ id: 'parent', overlap: 0.6, declared: false }, { id: 'named', overlap: 0, declared: true }]);
  assert.equal(EVE_PARENT_OVERLAP, 0.6);
  const authors = eveFirstAuthors(child, 'person:c', [{ author: 'person:a', tokens: parent, generation: 1 }, { author: 'person:g', tokens: [parent[0]], generation: 2 }]);
  assert.deepEqual(authors, ['person:g', 'person:a', 'person:a', 'person:c', 'person:c']);
});

void test('a real combination file has a shape, and it fully overlaps itself', () => {
  const file = eveCombinationFile('affiliate:ai-tools:blog');
  const tokens = eveCombinationShape(file);
  assert.equal(tokens.length, file.steps.filter((step) => step.kind === 'auto' && step.capability).length);
  assert.ok(tokens.length >= 2);
  assert.equal(eveShapeOverlap(tokens, tokens), 1);
});

void test('a combination file can record its parents, and bad parent records are refused', () => {
  const base = structuredClone(eveCombinationFile('affiliate:ai-tools:blog'));
  const child = defineCombination({ ...base, parents: [{ id: 'affiliate:ai-tools:blog-rentracks', version: 2 }] });
  assert.deepEqual(child.parents, [{ id: 'affiliate:ai-tools:blog-rentracks', version: 2 }]);
  assert.equal(defineCombination(base).parents, undefined);
  assert.throws(() => defineCombination({ ...base, parents: [{ id: base.id, version: 1 }] }), /parents/u);
  assert.throws(() => defineCombination({ ...base, parents: [{ id: 'other:one', version: 0 }] }), /parents/u);
  assert.throws(() => defineCombination({ ...base, parents: [{ id: 'other:one', version: 1 }, { id: 'other:one', version: 2 }] }), /parents/u);
});

void test('novelty has three kinds, and a right is born only after other people use it', () => {
  assert.equal(eveNovelty({ evidenceSeen: false, incumbentExpectedMinor: null, candidateExpectedMinor: 10, overlapWithIncumbent: 0 }), 'none');
  assert.equal(eveNovelty({ evidenceSeen: true, incumbentExpectedMinor: null, candidateExpectedMinor: 10, overlapWithIncumbent: 0 }), 'new-pain');
  assert.equal(eveNovelty({ evidenceSeen: true, incumbentExpectedMinor: 100, candidateExpectedMinor: 80, overlapWithIncumbent: 0.5 }), 'better-route');
  assert.equal(eveNovelty({ evidenceSeen: true, incumbentExpectedMinor: 100, candidateExpectedMinor: 81, overlapWithIncumbent: 0.5 }), 'none');
  assert.equal(eveNovelty({ evidenceSeen: true, incumbentExpectedMinor: 100, candidateExpectedMinor: 100, overlapWithIncumbent: 1 }), 'tailoring');
  assert.equal(eveRightBorn({ novelty: 'new-pain', distinctOtherUsers: EVE_RIGHT_MIN_USERS }), true);
  assert.equal(eveRightBorn({ novelty: 'new-pain', distinctOtherUsers: EVE_RIGHT_MIN_USERS - 1 }), false);
  assert.equal(eveRightBorn({ novelty: 'tailoring', distinctOtherUsers: 100 }), false);
});

void test('the next agent is born from the minutes still left with the person', () => {
  const day = 86_400_000;
  const records = [
    { material: 'pantry', ownerMinutes: 2, repeats: 20, keepForSelf: false, person: 'u1' },
    { material: 'pantry', ownerMinutes: 3, repeats: 10, keepForSelf: false, person: 'u2' },
    { material: 'receipt-entry', ownerMinutes: 10, repeats: 4, keepForSelf: false, person: 'u1' },
    { material: 'shopping', ownerMinutes: 40, repeats: 8, keepForSelf: true, person: 'u1' },
    { material: 'declined', ownerMinutes: 60, repeats: 8, keepForSelf: false, person: 'u1' },
  ];
  const now = 100 * day;
  const born = eveBirthCandidates(records, [{ material: 'declined', at: now - day }], now);
  assert.deepEqual(born, [{ material: 'pantry', totalMinutes: 70, people: 2 }, { material: 'receipt-entry', totalMinutes: 40, people: 1 }]);
  assert.equal(JSON.stringify(born).includes('u1'), false);
  // 断られてから日数が過ぎたら、また出せる。
  assert.equal(eveBirthCandidates(records, [{ material: 'declined', at: now - (EVE_BIRTH_QUIET_DAYS + 1) * day }], now)[0].material, 'declined');
  const route = planRecipes(goal({ ownerMinuteValueMinor: 10, expectedRepeats: 8 }), meal).candidates[0];
  assert.deepEqual(eveLeftoverFromCandidate(route, meal, { keepForSelf: [], expectedRepeats: 8 }, 'u9'), [{ material: 'pantry', ownerMinutes: 2, repeats: 8, keepForSelf: false, person: 'u9' }]);
  assert.equal(eveLeftoverFromCandidate(route, meal, { keepForSelf: ['pantry'], expectedRepeats: 8 }, 'u9')[0].keepForSelf, true);
});

void test('the pain ledger is keyed by the wanted outcome, lists routes by record, and never lists people', () => {
  const record = (routeKey, accepted, person, extra = {}) => ({ want: 'shopping-list', routeKey, evidence: 'machine-check', accepted, expectedMinor: 100, person, ...extra });
  const ledger = evePainLedger([
    record('a>b', true, 'u1'), record('a>b', true, 'u2'), record('a>b', false, 'u3'),
    record('c', false, 'u1', { expectedMinor: 20 }), record('c', false, 'u4', { evidence: 'external-record' }),
    { want: 'lp-site', routeKey: 'x', evidence: 'owner-accept', accepted: false, expectedMinor: 5, person: 'u1' },
  ]);
  assert.deepEqual(ledger.map((row) => [row.want, row.people]), [['shopping-list', 4], ['lp-site', 1]]);
  assert.deepEqual(ledger[0].routes, [
    { key: 'a>b', runs: 3, accepted: 2, evidence: 'machine-check', expectedMinor: 100 },
    { key: 'c', runs: 2, accepted: 0, evidence: 'external-record', expectedMinor: 20 },
  ]);
  assert.equal(/u[1-4]/u.test(JSON.stringify(ledger)), false);
  assert.deepEqual(evePainLookup(ledger, 'shopping-list'), { action: 'reuse', route: ledger[0].routes[0] });
  assert.deepEqual(evePainLookup(ledger, 'lp-site'), { action: 'build', row: ledger[1] });
  assert.deepEqual(evePainLookup(ledger, 'unknown'), { action: 'build', row: null });
  assert.throws(() => evePainLedger([record('a', true, 'u1', { want: 'Bad Want' })]), EveRuleError);
});
