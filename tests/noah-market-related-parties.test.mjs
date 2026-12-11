import assert from 'node:assert/strict';
import test from 'node:test';
import { noahMarketPartyMarks, noahMarketPaymentMark, noahMarketRelatedParties } from '../lib/noah-market-related-parties.ts';

void test('同じ本人・同じ支払い方法・同じ端末のどれか一つで関係者になる', () => {
  const seller = { accountId: 'owner-a', paymentFingerprints: ['card-a'], deviceIds: ['device-a'] };
  for (const [buyer, reason] of [
    [{ accountId: 'owner-a' }, 'account'],
    [{ accountId: 'owner-b', paymentFingerprints: ['card-b', 'card-a'] }, 'payment'],
    [{ accountId: 'owner-b', deviceIds: ['device-a'] }, 'device'],
  ]) {
    assert.deepEqual(noahMarketRelatedParties(seller, buyer), { related: true, reasons: [reason] });
  }
  assert.deepEqual(noahMarketRelatedParties(seller, seller), { related: true, reasons: ['account', 'payment', 'device'] });
});

void test('異なる種類の印、空白、欠けた印では関係者にならない', () => {
  const seller = { accountId: 'owner-a', paymentFingerprints: ['device-a', ''], deviceIds: ['  '] };
  const buyer = { accountId: 'device-a', paymentFingerprints: [''], deviceIds: ['device-a', '  '] };
  assert.deepEqual(noahMarketRelatedParties(seller, buyer), { related: false, reasons: [] });
  assert.deepEqual(noahMarketRelatedParties({ accountId: null }, { accountId: null }), { related: false, reasons: [] });
  assert.deepEqual([...noahMarketPartyMarks({ accountId: 'owner-a', deviceIds: ['d-1', 'd-1'] })], ['account:owner-a', 'device:d-1']);
});

void test('支払い fingerprint は用途限定の opaque mark になり、欠けた値は未知のまま', async () => {
  const mark = await noahMarketPaymentMark('fp_test_fixture');
  assert.match(mark, /^[0-9a-f]{64}$/u);
  assert.notEqual(mark, 'fp_test_fixture');
  assert.equal(mark.includes('fp_test_fixture'), false);
  assert.equal(await noahMarketPaymentMark(''), null);
  assert.equal(await noahMarketPaymentMark('  fp_test_fixture'), null);
  assert.notEqual(mark, await noahMarketPaymentMark('fp_other_fixture'));
});
