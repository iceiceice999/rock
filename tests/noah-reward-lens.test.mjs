import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { d1 } from './fixtures/noah/sns.mjs';
import { noahBlueprints } from '../lib/noah-business.ts';
import { noahRewardScores, rankNoahRewards, readRewardWeights, combineRewardWeights } from '../lib/noah-reward-lens.ts';
import { noahRewardLensStore } from '../lib/noah-reward-lens-store.ts';

const today = '2026-12-24';
void test('ranking is deterministic and excludes company routes', () => {
  const plans = noahBlueprints();
  const weights = { average_take: 5, no_touch: 1 };
  const actual = rankNoahRewards(weights, today, plans);
  assert.deepEqual(actual, rankNoahRewards(weights, today, [...plans].reverse()));
  assert.ok(actual.length < plans.length);
  for (const row of actual) {
    assert.equal(row.score, row.scores.no_touch);
    assert.equal(row.scores.average_take, null);
  }
  const noFacts = noahRewardScores({ ...plans[0], accounts: [] }, today);
  assert.equal(noFacts.registered, null);
  assert.equal(noFacts.safe_terms, null);
});

void test('weights are bounded and midpoint ties follow the first parent', () => {
  assert.equal(readRewardWeights({ no_touch: 6 }), null);
  assert.equal(readRewardWeights({ other: 4 }), null);
  assert.deepEqual(readRewardWeights({ no_touch: 0 }), { no_touch: 0 });
  assert.equal(combineRewardWeights({ no_touch: 4 }, { no_touch: 5 }).no_touch, 4);
  assert.equal(combineRewardWeights({ no_touch: 5 }, { no_touch: 4 }).no_touch, 5);
});

void test('owner-specific selection and five-set limit hold in the database', async t => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('../drizzle/0100_noah_reward_lens_sets.sql', import.meta.url), 'utf8'));
  const store = noahRewardLensStore(d1(sql).db);
  const jobs = Array.from({ length: 6 }, (_, i) => store.change('owner', { action: 'save', name: `組 ${i}`, weights: { no_touch: i % 5 } }));
  assert.equal((await Promise.all(jobs)).filter(Boolean).length, 5);
  const own = await store.view('owner'), other = await store.view('other');
  assert.equal(own.selected.id, 'hands-off');
  assert.equal(other.sets.length, 0);
  assert.equal(own.history, null);
  const id = own.sets[0].id;
  assert.equal(await store.change('other', { action: 'remove', id, revision: 1 }), false);
  assert.equal(await store.change('owner', { action: 'use', id, revision: 1 }), true);
  assert.equal((await store.view('owner')).selected.id, id);
  assert.equal(await store.change('owner', { action: 'use', id: 'first-yen' }), true);
  assert.equal(await store.change('owner', { action: 'use', id, revision: 99 }), false);
  assert.equal((await store.view('owner')).selected.id, 'first-yen');
  assert.equal((await store.view('other')).selected.id, 'hands-off');
});
