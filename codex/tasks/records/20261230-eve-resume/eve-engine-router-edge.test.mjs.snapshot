import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyStall } from '../lib/eve-engine-router.ts';

void test('isStallCause & classifyStall: Direct string causes (isStallCause matches)', () => {
  assert.equal(classifyStall('content-refusal'), 'content-refusal');
  assert.equal(classifyStall('tool-missing'), 'tool-missing');
  assert.equal(classifyStall('timeout'), 'timeout');
  assert.equal(classifyStall('rate-limit'), 'rate-limit');
  assert.equal(classifyStall('unknown'), 'unknown');
});

void test('classifyStall: Objects with single signal', () => {
  assert.equal(classifyStall({ refused: true }), 'content-refusal');
  assert.equal(classifyStall({ toolMissing: true }), 'tool-missing');
  assert.equal(classifyStall({ cause: 'timeout' }), 'timeout');
});

void test('classifyStall: Overlapping signals (content-refusal priority)', () => {
  // 1. refused beats toolMissing
  assert.equal(classifyStall({ refused: true, toolMissing: true }), 'content-refusal');
  // 2. refused beats status 429
  assert.equal(classifyStall({ refused: true, status: 429 }), 'content-refusal');
  // 3. refused beats explicit cause
  assert.equal(classifyStall({ cause: 'timeout', refused: true }), 'content-refusal');
});

void test('classifyStall: Edge case - string "true" vs boolean true', () => {
  // "refused: true" as a string should NOT match isStallCause (falls through to cause)
  assert.equal(classifyStall({ refused: 'true', cause: 'timeout' }), 'timeout');
});

void test('classifyStall: Primitives fallback to unknown', () => {
  assert.equal(classifyStall(null), 'unknown');
  assert.equal(classifyStall(42), 'unknown');
  assert.equal(classifyStall(''), 'unknown');
});

void test('classifyStall: Nested objects and arrays', () => {
  // Nested object - signal.refused would need to be checked
  assert.equal(classifyStall({ signal: { refused: true } }), 'unknown');
  // Array - signal would be array, not matching isStallCause
  assert.equal(classifyStall([{ refused: true }]), 'unknown');
});

void test('classifyStall: HTTP status codes', () => {
  assert.equal(classifyStall({ status: 429 }), 'rate-limit');
  assert.equal(classifyStall({ status: 408 }), 'timeout');
  assert.equal(classifyStall({ status: 504 }), 'timeout');
  assert.equal(classifyStall({ status: 200 }), 'unknown'); // Success code = unknown
});

void test('classifyStall: Error names and codes', () => {
  assert.equal(classifyStall({ errorName: 'TimeoutError' }), 'timeout');
  assert.equal(classifyStall({ code: 'ETIMEDOUT' }), 'timeout');
  assert.equal(classifyStall({ code: 'ECONNREFUSED' }), 'unknown'); // Connection refused = unknown
});

void test('classifyStall: Complex real-world scenarios', () => {
  const scenarios = [
    // Refusal with everything else
    { input: { refused: true, cause: 'timeout', toolMissing: true, status: 429 }, expected: 'content-refusal' },
    // Cause as string takes precedence
    { input: { cause: 'tool-missing', status: 429 }, expected: 'tool-missing' },
    // ToolMissing boolean takes precedence
    { input: { toolMissing: true, status: 429 }, expected: 'tool-missing' },
    // Status codes cascade
    { input: { status: 429, errorName: 'TimeoutError' }, expected: 'rate-limit' }, // 429 before errorName
    // Error name cascade
    { input: { errorName: 'TimeoutError', code: 'ETIMEDOUT' }, expected: 'timeout' },
  ];

  for (const { input, expected } of scenarios) {
    const result = classifyStall(input);
    assert.equal(result, expected, `Expected ${JSON.stringify(input)} to be ${expected}, got ${result}`);
  }
});
