import assert from 'node:assert/strict';
import test from 'node:test';
import { eveReadResults } from '../lib/eve-part-results.ts';
import {
  CREATOR_CASH_SCHEMA,
  cashTotals,
  readCash,
  validateCashBook,
} from '../lib/eve-creator-cash.ts';

const results = eveReadResults({
  csv: [
    '売上日時,売上番号,報酬額,状況',
    '2027-01-02,affiliate-1,800,承認',
    '2027-01-02,affiliate-2,300,未承認',
  ].join('\n'),
  currency: 'JPY',
});

const book = {
  schema: CREATOR_CASH_SCHEMA,
  editionId: 'edition-a',
  entries: [
    { id: 'direct-1', bucket: 'direct', kind: 'receipt', status: 'actual', amountYen: 1_200, proofRef: 'direct-ref' },
    { id: 'pending-1', bucket: 'direct', kind: 'receipt', status: 'pending', amountYen: 99_999, proofRef: 'pending-ref' },
    { id: 'company-1', bucket: 'company', kind: 'receipt', status: 'actual', amountYen: 5_000, proofRef: 'company-ref' },
    { id: 'company-refund', bucket: 'company', kind: 'refund', status: 'actual', amountYen: 500, proofRef: 'refund-ref', againstProofRef: 'company-ref' },
    { id: 'company-correction', bucket: 'company', kind: 'correction', status: 'actual', amountYen: 200, proofRef: 'correction-ref', againstProofRef: 'company-ref' },
    { id: 'distribution-1', bucket: 'distributed', kind: 'receipt', status: 'actual', amountYen: 2_000, proofRef: 'distribution-ref' },
    { id: 'expense-1', bucket: 'distributed', kind: 'expense', status: 'actual', amountYen: 100, proofRef: 'expense-ref' },
  ],
  affiliate: { proofRef: 'affiliate-csv-ref', bucket: 'direct', results },
};

void test('cash totals separate direct, company and distributions; pending and affiliate approval are not cash', () => {
  assert.deepEqual(cashTotals(book), { direct: 1_200, company: 4_300, distributed: 1_900, net: 3_100 });
  assert.deepEqual(cashTotals(), { direct: 0, company: 0, distributed: 0, net: 0 });
});

void test('readCash accepts an export but removes no explicit status and never trusts verified flags', () => {
  const loaded = readCash(JSON.stringify(book));
  assert.equal(loaded.editionId, 'edition-a');
  assert.equal(loaded.entries.find(row => row.id === 'pending-1')?.status, 'pending');
  assert.equal(loaded.affiliate?.results.pendingYen, 300);
  assert.throws(() => readCash({ ...book, verified: true }));
});

void test('correction and refund rows point to a same-bucket receipt and cannot exceed it', () => {
  assert.throws(() => readCash({
    ...book,
    entries: [...book.entries, { id: 'missing-target', bucket: 'direct', kind: 'refund', status: 'actual', amountYen: 1, proofRef: 'missing-ref' }],
  }));
  assert.throws(() => readCash({
    ...book,
    entries: [...book.entries, { id: 'too-large', bucket: 'company', kind: 'refund', status: 'actual', amountYen: 5_001, proofRef: 'too-large-ref', againstProofRef: 'company-ref' }],
  }));
  assert.throws(() => readCash({
    ...book,
    entries: [...book.entries, { id: 'wrong-bucket', bucket: 'direct', kind: 'refund', status: 'actual', amountYen: 1, proofRef: 'wrong-bucket-ref', againstProofRef: 'company-ref' }],
  }));
});

void test('proof references are unique within and across editions, including pending rows and CSV snapshots', () => {
  assert.throws(() => readCash({
    ...book,
    entries: [...book.entries, { id: 'same-ref', bucket: 'direct', kind: 'receipt', status: 'pending', amountYen: 1, proofRef: 'direct-ref' }],
  }));
  assert.throws(() => validateCashBook([book, { ...book, editionId: 'edition-b' }]));
  assert.throws(() => validateCashBook([book, { ...book, editionId: 'edition-b', entries: [], affiliate: { proofRef: 'affiliate-csv-ref', bucket: 'company', results } }]));
  assert.doesNotThrow(() => validateCashBook([book, undefined, { ...book, editionId: 'edition-b', entries: [], affiliate: undefined }]));
});

void test('the affiliate snapshot stores parsed fields, not raw CSV text, and replacing it does not add cash', () => {
  assert.doesNotMatch(JSON.stringify(readCash(book)), /売上日時|affiliate-1/u);
  const replacement = readCash({
    ...book,
    affiliate: { proofRef: 'affiliate-csv-ref-2', bucket: 'company', results: { ...results, approvedYen: 9_999 } },
  });
  assert.equal(replacement.affiliate?.results.approvedYen, 9_999);
  assert.deepEqual(cashTotals(replacement), { direct: 1_200, company: 4_300, distributed: 1_900, net: 3_100 });
});
