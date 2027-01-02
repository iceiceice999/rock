import test from 'node:test';
import assert from 'node:assert/strict';
import { planEveActions, rebuildEveActions } from '../lib/eve-action-route.ts';

const part = (id, consumes, produces, cost = 1, extra = {}) => ({
  id,
  version: extra.version ?? 'v1',
  tool: extra.tool ?? `tool-${id}`,
  capability: extra.capability ?? `cap.${id}`,
  consumes,
  produces,
  verified: extra.verified ?? true,
  cost,
});

void test('plans a novel reversed-order chain and ignores a distractor', () => {
  const input = {
    have: ['INPUT'],
    want: 'RESULT',
    parts: [
      part('assemble-result', ['ROWS', 'FIELDS'], 'RESULT', 4, { version: 'v1' }),
      part('distractor', ['other'], 'unused', 0),
      part('read-records', ['input'], 'ROWS', 2, { version: '1' }),
      part('derive-fields', ['rows'], 'fields', 3, { version: 'v1' }),
    ],
  };
  const before = JSON.parse(JSON.stringify(input));
  const route = planEveActions(input);
  assert.deepEqual(route.steps.map((step) => step.id), ['read-records', 'derive-fields', 'assemble-result']);
  assert.deepEqual(route.steps.map((step) => step.version), ['1', 'v1', 'v1']);
  assert.deepEqual(route.steps.at(-1).consumes, ['rows', 'fields']);
  assert.deepEqual(route.missing, []);
  assert.deepEqual(route.rejected, []);
  assert.deepEqual(input, before, 'planning must not mutate supplied parts');
});

void test('chooses a cheaper verified alternative and rebuild excludes the failed version', () => {
  const input = {
    have: ['input'],
    want: 'result',
    parts: [
      part('expensive', ['input'], 'result', 10, { version: 'v1' }),
      part('cheap', ['input'], 'result', 2, { version: 'v2' }),
    ],
  };
  assert.deepEqual(planEveActions(input).steps.map((step) => step.id), ['cheap']);
  const rebuilt = rebuildEveActions({ ...input, failed: 'cheap' });
  assert.deepEqual(rebuilt.steps.map((step) => step.id), ['expensive']);
  assert.deepEqual(rebuilt.steps.map((step) => step.version), ['v1']);
  assert.deepEqual(rebuilt.rejected, [{ id: 'cheap', reason: 'excluded' }]);
});

void test('reports a missing upstream field before a generated verified part is supplied', () => {
  const base = {
    have: ['input'],
    want: 'result',
    parts: [
      part('assemble-result', ['rows', 'fields'], 'result'),
      part('read-records', ['input'], 'rows'),
    ],
  };
  const blocked = planEveActions(base);
  assert.deepEqual(blocked.steps, []);
  assert.deepEqual(blocked.missing, ['fields']);
  const completed = planEveActions({
    ...base,
    parts: [...base.parts, part('generated-fields', ['rows'], 'fields', 0, { version: 'v1' })],
  });
  assert.deepEqual(completed.steps.map((step) => step.id), ['read-records', 'generated-fields', 'assemble-result']);
  assert.deepEqual(completed.missing, []);
});

void test('keeps unverified and unavailable parts out of the route', () => {
  const unverified = planEveActions({
    have: ['input'],
    want: 'result',
    parts: [part('unverified-result', ['input'], 'result', 0, { verified: false })],
  });
  assert.deepEqual(unverified.steps, []);
  assert.deepEqual(unverified.missing, ['result']);
  assert.deepEqual(unverified.rejected, [{ id: 'unverified-result', reason: 'not-verified' }]);

  const absent = planEveActions({ have: ['input'], want: 'answer', parts: [] });
  assert.deepEqual(absent, { steps: [], missing: ['answer'], rejected: [] });
});

void test('returns a blocked upstream gap without inventing demand or outbound steps', () => {
  const route = planEveActions({
    have: ['rows'],
    want: 'result',
    parts: [part('result-builder', ['fields'], 'result')],
  });
  assert.deepEqual(route, { steps: [], missing: ['fields'], rejected: [] });
  assert.equal(Object.hasOwn(route, 'priceYen'), false);
  assert.equal(Object.hasOwn(route, 'payment'), false);
  assert.equal(Object.hasOwn(route, 'fetch'), false);
});

void test('clones returned parts and rejects invalid duplicate/self-producing definitions', () => {
  const source = part('make-result', ['input'], 'result');
  const route = planEveActions({ have: ['input'], want: 'result', parts: [source] });
  route.steps[0].consumes.push('tampered');
  route.steps[0].version = 'tampered';
  assert.deepEqual(source.consumes, ['input']);
  assert.equal(source.version, 'v1');
  assert.throws(
    () => planEveActions({ have: ['input'], want: 'result', parts: [source, { ...source }] }),
    /part_id_duplicate/,
  );
  assert.throws(
    () => planEveActions({ have: ['input'], want: 'result', parts: [part('self-loop', ['input'], 'input')] }),
    /part_self_producing/,
  );
});
