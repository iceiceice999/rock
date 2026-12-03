import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { planRecipes, validateRecipeCapability } from '../lib/sky-recipe-planner.ts';
import { NOAH_PART_CARDS_SCHEMA, NOAH_PART_REQUEST, noahMaterialId, noahPartCapabilities, noahPartCapability, noahPartCardProblems } from '../lib/noah-part-cards.ts';
import { noahBuildPartCards } from '../scripts/noah-part-cards.mjs';
import { noahDirectKind, noahMcpToolCard, noahRpcAnswer } from '../scripts/noah-direct-probe.mjs';

const card = (extra = {}) => ({
  server: 'mcp-registry:ai.eosl/eosl', name: 'EOSL.ai', tool: 'lookup_part', ranAt: '2026-12-04',
  consumes: ['part_number'], readOnly: true, description: 'Look up one hardware part number.', pain: null, evidence: null, ...extra,
});

void test('a part card needs a run date and never carries an empty or guessed pain', () => {
  assert.deepEqual(noahPartCardProblems(card()), []);
  assert.deepEqual(noahPartCardProblems(card({ pain: '型番からサポート終了日を知りたい人', evidence: '製造元の公式のお知らせの URL が付く' })), []);
  assert.equal(noahPartCardProblems(card({ pain: '' })).length, 1);
  assert.equal(noahPartCardProblems(card({ ranAt: 'today' })).length, 1);
  assert.equal(noahPartCardProblems(card({ consumes: ['a', 'a'] })).length, 1);
  assert.equal(noahPartCardProblems(card({ description: 'x'.repeat(241) })).length, 1);
});

void test('names become material ids that the planner accepts, without mixing up different names', () => {
  assert.equal(noahMaterialId('in', 'part_number'), 'in-part-number');
  assert.equal(noahMaterialId('in', 'ZIP code'), 'in-zip-code');
  const long = noahMaterialId('out', 'mcp-registry:ai.example/a-very-long-server-name-that-goes-on#and_a_long_tool_name');
  assert.match(long, /^[a-z][a-z0-9-]{0,47}$/u);
  assert.notEqual(noahMaterialId('in', '住所'), noahMaterialId('in', '名前'));
  assert.match(noahMaterialId('in', '住所'), /^in-[a-f0-9]{6}$/u);
  assert.notEqual(noahMaterialId('in', 'a.b'), noahMaterialId('in', 'a b'));
  assert.equal(noahMaterialId('in', '住所'), noahMaterialId('in', '住所'));
});

void test('only read-only tools that ran become planner capabilities, and the planner can route to them', () => {
  const capability = noahPartCapability(card());
  assert.doesNotThrow(() => validateRecipeCapability(capability));
  assert.deepEqual(capability.consumes, ['in-part-number']);
  assert.equal(capability.kind, 'tool');
  assert.equal(noahPartCapability(card({ readOnly: false })), null);
  assert.equal(noahPartCapability(card({ ranAt: '' })), null);
  assert.deepEqual(noahPartCapability(card({ consumes: [], tool: 'list_vendors' })).consumes, [NOAH_PART_REQUEST]);
  const all = noahPartCapabilities([card(), card(), card({ tool: 'list_vendors', consumes: [] }), card({ tool: 'delete_all', readOnly: false })]);
  assert.equal(all.length, 2);
  const plan = planRecipes({ have: ['in-part-number'], want: capability.produces, budgetMinor: 0, ownerMinuteValueMinor: 0, expectedRepeats: 1, keepForSelf: [] }, all);
  assert.deepEqual(plan.candidates[0].steps.map((step) => step.capabilityId), [capability.id]);
});

void test('cards are built only from tools that returned a result, and keep hand-written pain lines', () => {
  const probeRows = [
    { id: 's1', name: 'Server One', cards: [{ tool: 'read', description: 'Reads.', consumes: [], optional: [], readOnly: true, destructive: false }, { tool: 'write', description: 'Writes.', consumes: ['text'], optional: [], readOnly: false, destructive: true }] },
    { id: 's2', name: 'No tool list' },
  ];
  const ranRows = [
    { id: 's1', kind: 'works', tool: 'read' }, { id: 's1', kind: 'needs-input' }, { id: 's1', kind: 'works', tool: 'renamed' },
    { id: 's2', kind: 'works', tool: 'x' }, { id: 's3', kind: 'broken-connect' },
  ];
  const keep = [{ server: 's1', name: 'Server One', tool: 'read', ranAt: '2026-11-27', consumes: [], readOnly: true, description: 'Reads.', pain: '読みたい人', evidence: null }];
  const built = noahBuildPartCards({ probeRows, ranRows, date: '2026-12-04', keep });
  assert.deepEqual(built.cards, [{ server: 's1', name: 'Server One', tool: 'read', ranAt: '2026-12-04', consumes: [], readOnly: true, description: 'Reads.', pain: '読みたい人', evidence: null }]);
  assert.deepEqual(built.skipped, { noToolList: 1, toolGone: 1 });
});

void test('the direct probe reads tool lists without calling tools, and sorts results into kinds', () => {
  assert.deepEqual(noahMcpToolCard({ name: 'lookup_part', description: ' Look\n up ', inputSchema: { properties: { part_number: {}, vendor: {} }, required: ['part_number'] }, annotations: { readOnlyHint: true } }),
    { tool: 'lookup_part', description: 'Look up', consumes: ['part_number'], optional: ['vendor'], readOnly: true, destructive: false });
  assert.deepEqual(noahMcpToolCard({ name: 'x' }), { tool: 'x', description: '', consumes: [], optional: [], readOnly: false, destructive: false });
  assert.deepEqual(noahRpcAnswer('{"result":{"tools":[]}}'), { result: { tools: [] } });
  assert.deepEqual(noahRpcAnswer('event: message\ndata: {"result":1}\n\n'), { result: 1 });
  assert.equal(noahRpcAnswer('<html>'), null);
  assert.equal(noahDirectKind({ status: 200, tools: 3 }), 'tools-listed');
  assert.equal(noahDirectKind({ status: 200, tools: 0 }), 'no-tools');
  assert.equal(noahDirectKind({ status: 401 }), 'needs-sign-in');
  assert.equal(noahDirectKind({ error: 'no-remote' }), 'no-remote');
  assert.equal(noahDirectKind({ error: 'timeout' }), 'timeout');
  assert.equal(noahDirectKind({ status: 500 }), 'http-error');
  assert.equal(noahDirectKind({ status: 200 }), 'bad-answer');
});

void test('the checked-in part cards are valid, unique, and every read-only one is a valid capability', () => {
  const path = new URL('../data/noah-part-cards.json', import.meta.url);
  if (!existsSync(path)) return;
  const file = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(file.schema, NOAH_PART_CARDS_SCHEMA);
  const seen = new Set();
  for (const one of file.cards) {
    assert.deepEqual(noahPartCardProblems(one), [], `${one.server}#${one.tool}`);
    assert.equal(seen.has(`${one.server}#${one.tool}`), false);
    seen.add(`${one.server}#${one.tool}`);
  }
  const capabilities = noahPartCapabilities(file.cards);
  assert.equal(new Set(capabilities.map((capability) => capability.id)).size, capabilities.length);
  for (const capability of capabilities) assert.doesNotThrow(() => validateRecipeCapability(capability));
});
