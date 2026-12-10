// 名義の仲介の手数料を、段の表で出す式（task 221 の 3.1。設計は docs/noah/agent-market.md の 4.5）。
// 期待の数は、task 221 の 3.1 に書いた例を、手で計算した値。段が 3 つの表は、今は使わない（式の検査にだけ使う）。
import assert from 'node:assert/strict';
import test from 'node:test';

import { AKIRA_BROKER_TIERS_MAX, isAkiraBrokerTiers } from '../lib/noah-akira-config.ts';
import { akiraBrokerFee, akiraBrokerFeeTiered } from '../lib/noah-akira.ts';

const ONE = [{ upToMinor: null, bps: 1600 }];
const THREE = [{ upToMinor: 10_000_000, bps: 1600 }, { upToMinor: 100_000_000, bps: 800 }, { upToMinor: null, bps: 300 }];

void test('段が 1 つ（16%・最低 5,000 円）: 30,000 円は最低額、300,000 円は 48,000 円、3,000,000 円は 480,000 円', () => {
  assert.equal(akiraBrokerFeeTiered(30_000, ONE, 5_000), 5_000, '16% は 4,800 円。最低額の 5,000 円');
  assert.equal(akiraBrokerFeeTiered(300_000, ONE, 5_000), 48_000);
  assert.equal(akiraBrokerFeeTiered(3_000_000, ONE, 5_000), 480_000);
});

void test('段が 3 つ: 超えた分にだけ、低い率を掛ける', () => {
  // 1,000 万円 × 16% ＋ 4,000 万円 × 8% ＝ 1,600,000 ＋ 3,200,000。
  assert.equal(akiraBrokerFeeTiered(50_000_000, THREE, 5_000), 4_800_000);
  // 1,600,000 ＋ 9,000 万円 × 8% ＝ 1,600,000 ＋ 7,200,000。
  assert.equal(akiraBrokerFeeTiered(100_000_000, THREE, 5_000), 8_800_000);
  // 8,800,000 ＋ 2 億円 × 3% ＝ 8,800,000 ＋ 6,000,000。
  assert.equal(akiraBrokerFeeTiered(300_000_000, THREE, 5_000), 14_800_000);
  // 段の境目と、境目より下は、最初の段の率だけ。
  assert.equal(akiraBrokerFeeTiered(10_000_000, THREE, 5_000), 1_600_000);
  assert.equal(akiraBrokerFeeTiered(3_000_000, THREE, 5_000), 480_000);
});

void test('段ごとに切り捨てて足す。段が 1 つの表は、前の式 akiraBrokerFee と同じ答え', () => {
  // 10,000,001 円: 1,600,000 ＋ 1 円 × 8%（0.08 円 → 0 円）。
  assert.equal(akiraBrokerFeeTiered(10_000_001, THREE, 0), 1_600_000);
  for (const price of [1, 31_249, 31_250, 166_667, 3_000_000, 99_999_999]) {
    for (const bps of [0, 300, 1600, 10_000]) {
      assert.equal(akiraBrokerFeeTiered(price, [{ upToMinor: null, bps }], 5_000), akiraBrokerFee(price, bps, 5_000), `${price} 円・${bps}`);
    }
  }
  assert.equal(akiraBrokerFeeTiered(1_000_000, [{ upToMinor: null, bps: 0 }], 0), 0, '率 0・最低 0 の設定は 0 円');
});

void test('段の表の誤りは、設定の誤り（式は RangeError）', () => {
  const wrong = [
    [], // 段が 0 個
    Array.from({ length: AKIRA_BROKER_TIERS_MAX + 1 }, (_, i) => ({ upToMinor: i === AKIRA_BROKER_TIERS_MAX ? null : (i + 1) * 1_000, bps: 100 })), // 7 個
    [{ upToMinor: 100_000_000, bps: 800 }, { upToMinor: 10_000_000, bps: 1600 }, { upToMinor: null, bps: 300 }], // 順番が違う
    [{ upToMinor: 10_000_000, bps: 1600 }, { upToMinor: 10_000_000, bps: 800 }, { upToMinor: null, bps: 300 }], // 同じ境目
    [{ upToMinor: 10_000_000, bps: 1600 }], // 最後が null でない
    [{ upToMinor: null, bps: 1600 }, { upToMinor: null, bps: 800 }], // null が最後でない所にある
    [{ upToMinor: null, bps: 10_001 }], // 率が 10000 より大きい
    [{ upToMinor: null, bps: -1 }],
    [{ upToMinor: null, bps: 16.5 }],
    [{ upToMinor: 0, bps: 1600 }, { upToMinor: null, bps: 800 }], // 境目が 0
    [{ upToMinor: null, bps: 1600, note: 'x' }], // 知らない項目
    [{ bps: 1600 }],
    'not-a-list',
    null,
  ];
  for (const tiers of wrong) {
    assert.equal(isAkiraBrokerTiers(tiers), false, JSON.stringify(tiers));
    assert.throws(() => akiraBrokerFeeTiered(3_000_000, tiers, 5_000), RangeError, JSON.stringify(tiers));
  }
  assert.equal(isAkiraBrokerTiers(ONE), true);
  assert.equal(isAkiraBrokerTiers(THREE), true);
  assert.equal(isAkiraBrokerTiers(Array.from({ length: AKIRA_BROKER_TIERS_MAX }, (_, i) => ({ upToMinor: i === AKIRA_BROKER_TIERS_MAX - 1 ? null : (i + 1) * 1_000, bps: 100 }))), true, '6 個までは正しい');
  for (const price of [-1, 0.5, Number.NaN]) assert.throws(() => akiraBrokerFeeTiered(price, ONE, 5_000), RangeError);
});
