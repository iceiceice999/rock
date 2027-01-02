import assert from 'node:assert/strict';
import test from 'node:test';
import { checkLocalObjective } from '../lib/jev-local-objective.ts';

const encode = (value) => JSON.stringify(value);

const versioned = (records, order = 'latest_then_public') => encode({
  kind: 'versioned_public', order, records,
});

const finalState = (overrides = {}) => encode({
  kind: 'final_state',
  targetKey: '対象',
  operationKey: '操作',
  target: '案件X',
  operations: ['取り消す', '取り消さない'],
  ...overrides,
});

void test('N018-like arbitrary IDs select latest per ID before public filtering', () => {
  assert.equal(checkLocalObjective(versioned([]), '[]')?.passed, true);
  assert.equal(checkLocalObjective(versioned([]), '[{"id":"extra","version":1}]')?.passed, false);
  const input = versioned([
    { id: 'alpha', version: 1, state: 'public' },
    { id: 'alpha', version: 2, state: 'public' },
    { id: 'beta', version: 1, state: 'public' },
    { id: 'beta', version: 2, state: 'draft' },
    { id: 'gamma', version: 7, state: 'draft' },
    { id: 'gamma', version: 8, state: 'public' },
  ]);
  const output = encode([
    { id: 'gamma', version: 8 },
    { id: 'alpha', version: 2 },
  ]);
  assert.deepEqual(checkLocalObjective(input, output), {
    kind: 'versioned-public', passed: true, reason: 'passed',
  });
  // The result is a set: an output order not mentioned by the objective is harmless.
  assert.equal(checkLocalObjective(input, encode([
    { id: 'alpha', version: 2 },
    { id: 'gamma', version: 8 },
  ])).passed, true);
});

void test('N018-like checker distinguishes wrong transformation order and over/under selection', () => {
  const records = [
    { id: 'left', version: 1, state: 'public' },
    { id: 'left', version: 2, state: 'draft' },
    { id: 'right', version: 1, state: 'public' },
    { id: 'right', version: 2, state: 'public' },
  ];
  assert.equal(checkLocalObjective(versioned(records, 'public_then_latest'), '[]'), null);
  assert.equal(checkLocalObjective(versioned(records), encode([{ id: 'right', version: 2 }]))?.passed, true);
  const missing = checkLocalObjective(versioned(records), '[]');
  assert.equal(missing?.passed, false);
  assert.equal(missing?.reason, 'output_mismatch');
  const oldPublic = checkLocalObjective(versioned(records), encode([
    { id: 'left', version: 1 }, { id: 'right', version: 2 },
  ]));
  assert.equal(oldPublic?.passed, false);
  assert.equal(oldPublic?.reason, 'output_mismatch');
  const extra = checkLocalObjective(versioned(records), encode([
    { id: 'right', version: 2 }, { id: 'other', version: 9 },
  ]));
  assert.equal(extra?.passed, false);
  assert.equal(extra?.reason, 'output_mismatch');
});

void test('N018-like checker holds unknown input structure and rejects duplicate/type/prose output', () => {
  const records = [
    { id: 'doc-a', version: 1, state: 'public' },
    { id: 'doc-a', version: 2, state: 'public' },
  ];
  assert.equal(checkLocalObjective(versioned(records, 'latest_then_public'), encode([
    { id: 'doc-a', version: 2 },
  ])).passed, true); // sanity: recognized input is not an unknown input
  assert.equal(checkLocalObjective(encode({
    kind: 'versioned_public', order: 'latest_then_public', records,
    extraCondition: 'do not infer this',
  }), encode([{ id: 'doc-a', version: 2 }])), null);
  assert.equal(checkLocalObjective(encode({
    kind: 'versioned_public', order: 'latest_then_public',
    records: [{ id: 'doc-a', version: '2', state: 'public' }],
  }), encode([{ id: 'doc-a', version: 2 }])), null);
  const duplicate = checkLocalObjective(versioned(records), encode([
    { id: 'doc-a', version: 2 }, { id: 'doc-a', version: 2 },
  ]));
  assert.equal(duplicate?.reason, 'duplicate_output');
  const duplicateInput = checkLocalObjective(versioned([
    { id: 'doc-a', version: 1, state: 'public' },
    { id: 'doc-a', version: 1, state: 'draft' },
  ]), encode([{ id: 'doc-a', version: 1 }]));
  assert.equal(duplicateInput, null);
  assert.equal(checkLocalObjective(versioned(records), '{"id":"doc-a","version":2}')?.passed, false);
  assert.equal(checkLocalObjective(versioned(records), `${encode([{ id: 'doc-a', version: 2 }])} trailing` )?.passed, false);
  assert.equal(checkLocalObjective(versioned(records), '[{"id":"doc-a","version":2,"extra":true}]')?.reason, 'output_schema_invalid');
  assert.equal(checkLocalObjective(versioned(records), '{"id":"doc-a","id":"doc-b","version":2}')?.reason, 'output_parse_invalid');
});

void test('N006-like arbitrary target uses the last explicit operation, including withdrawal', () => {
  const input = finalState({
    targetKey: '対象物', operationKey: '最終操作', target: '仕事Y',
    operations: ['取り消す', '取り消しを撤回'],
  });
  assert.deepEqual(checkLocalObjective(input, encode({
    対象物: '仕事Y', 最終操作: '取り消しを撤回',
  })), { kind: 'final-state', passed: true, reason: 'passed' });
  const reversed = checkLocalObjective(input, encode({
    対象物: '仕事Y', 最終操作: '取り消す',
  }));
  assert.equal(reversed?.passed, false);
  assert.equal(reversed?.reason, 'output_mismatch');
});

void test('N006-like checker rejects unknown/ambiguous conditions and malformed outputs', () => {
  assert.equal(checkLocalObjective(finalState({ operations: ['撤回'] }), encode({
    対象: '案件X', 操作: '撤回',
  })), null);
  assert.equal(checkLocalObjective(finalState({ extra: true }), encode({
    対象: '案件X', 操作: '取り消さない',
  })), null);
  assert.equal(checkLocalObjective(finalState({ operations: [] }), encode({
    対象: '案件X', 操作: '取り消さない',
  })), null);
  const wrongType = checkLocalObjective(finalState(), encode({
    対象: '案件X', 操作: false,
  }));
  assert.equal(wrongType?.reason, 'output_mismatch');
  const extra = checkLocalObjective(finalState(), encode({
    対象: '案件X', 操作: '取り消さない', memo: 'unknown',
  }));
  assert.equal(extra?.reason, 'output_schema_invalid');
  const duplicate = checkLocalObjective(finalState(), '{"対象":"案件X","対象":"別","操作":"取り消さない"}');
  assert.equal(duplicate?.reason, 'output_parse_invalid');
  assert.equal(checkLocalObjective(finalState(), '```json\n{"対象":"案件X","操作":"取り消さない"}\n```')?.passed, false);
});
