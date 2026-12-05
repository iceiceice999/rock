import assert from 'node:assert/strict';
import test from 'node:test';
import { isTigerClaim, replayTigerCoins, tigerMonthLimit } from '../lib/noah-tiger-reward.ts';
import { checkTigerClaim, grantTigerReward, issueTigerTicket, spendTigerReward, tigerDailyLimit, tigerRewardState } from '../services/noah-cloud-agents/tiger-reward.mjs';

const now = Date.UTC(2026, 11, 5, 3);
const owner = 'a'.repeat(64);
const device = 'b'.repeat(32);
const secret = 'test-key-noah-reward-not-for-production';

void test('tickets bind device, account and month, and submitted inputs determine earned coins', async () => {
  const { ticket } = await issueTigerTicket(owner, device, secret, now);
  const claim = { ticket, run: 0, frames: 90, inputs: [] };
  assert.equal(isTigerClaim(claim), true);
  assert.equal(replayTigerCoins(claim), 0);
  for (let start = 40; start <= 54 && replayTigerCoins(claim) === 0; start++) {
    for (let hold = 4; hold < 19 && replayTigerCoins(claim) === 0; hold++) {
      claim.inputs = [[start, 1], [start + hold, 0]];
    }
  }
  assert.equal(replayTigerCoins(claim), 1);
  assert.deepEqual(await checkTigerClaim(owner, secret, claim, now), { run: `2026-12-05:${device}:0`, coins: 1 });
  assert.equal((await checkTigerClaim('c'.repeat(64), secret, claim, now)).status, 403);
  assert.equal((await checkTigerClaim(owner, secret, { ...claim, inputs: [[90, 1]] }, now)).status, 400);
  assert.equal((await checkTigerClaim(owner, secret, claim, Date.UTC(2026, 11, 12))).status, 410);
  const yearEnd = await issueTigerTicket(owner, device, secret, Date.UTC(2026, 11, 31));
  assert.equal((await checkTigerClaim(owner, secret, { ...claim, ticket: yearEnd.ticket }, Date.UTC(2027, 0, 1))).status, 410);
});

void test('one coin grants 24 neurons; retries, partial proofs and monthly cap conserve the balance', () => {
  const daily = 2400;
  const state = tigerRewardState(null, '2026-12-05');
  assert.equal(tigerMonthLimit(Date.UTC(2028, 1, 5), daily), 696);
  assert.deepEqual(grantTigerReward(state, 'run-1', 1, now, daily), { granted: 24, cap: 744 });
  assert.equal(grantTigerReward(state, 'run-1', 1, now, daily).granted, 0);
  assert.equal(grantTigerReward(state, 'run-1', 3, now, daily).granted, 48);
  assert.equal(tigerDailyLimit(daily, state), 2472);
  spendTigerReward(state, 2380, 45, daily);
  assert.equal(state.spent, 25);
  assert.equal(tigerDailyLimit(daily, state), 2472);
  assert.equal(tigerDailyLimit(daily, tigerRewardState(state, '2026-12-06')), 2447);
  assert.equal(grantTigerReward(state, 'run-2', 29, now, daily).granted, 672);
  assert.equal(grantTigerReward(state, 'run-3', 5, now, daily).granted, 0);
  assert.equal(tigerDailyLimit(daily, tigerRewardState(state, '2027-01-01')), 2400);
});
