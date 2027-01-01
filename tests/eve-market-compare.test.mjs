import assert from 'node:assert/strict';
import test from 'node:test';
import { eveMarketYen } from '../lib/eve-market-compare.ts';

const offer = { pay: '１，２００', cost: '０', rate: '１', eligible: true };

void test('手取りを推測せず、費用ゼロや日本円も明示された時だけ計算する', () => {
  assert.equal(eveMarketYen(offer), 1200);
  for (const field of ['pay', 'cost', 'rate']) {
    for (const value of ['', ' ', '-1', 'NaN', 'Infinity', '1e2', '12,34', '1.0000001']) {
      assert.equal(eveMarketYen({ ...offer, [field]: value }), null);
    }
  }
  assert.equal(eveMarketYen({ ...offer, eligible: false }), null);
  assert.equal(eveMarketYen({ ...offer, rate: '0' }), null);
  assert.equal(eveMarketYen({ ...offer, pay: '999999999999', rate: '999999999999' }), null);
});

void test('同一通貨で費用を差し引いて円換算し、赤字・同額・小数を扱う', () => {
  assert.equal(eveMarketYen({ ...offer, cost: '50', rate: '19.75' }), 22713);
  assert.equal(eveMarketYen({ ...offer, cost: '1200' }), 0);
  assert.equal(eveMarketYen({ ...offer, pay: '0.3', cost: '0.2', rate: '5' }), 1);
  assert.equal(eveMarketYen({ ...offer, pay: '0.2', cost: '0.3', rate: '5' }), -1);
});
