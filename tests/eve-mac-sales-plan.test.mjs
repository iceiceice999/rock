import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planSales } from '../scripts/eve-sales-plan.mjs'
const example = {target:3000000, price:50000, months:12, weeklyHours:10, hoursPerJob:4}
void test('gross target uses integers and excludes any claimed payments', () => {
  assert.deepEqual(planSales(example), {target:3000000, price:50000, months:12, jobs:60, sales:3000000, totalHours:240, availableHours:520, spareHours:280, jobsPerMonth:5})
})
void test('round up and flag a capacity shortfall', () => {
  const result = planSales({...example, target:3000001, weeklyHours:2})
  assert.equal(result.jobs,61)
  assert.equal(result.spareHours,-140)
})
void test('invalid inputs are rejected rather than defaulted', () => {
  for (const entry of [{target:0},{price:-1},{months:0.5},{hoursPerJob:NaN},{weeklyHours:169},{price:'1000'},{weeklyHours:Infinity}]) {
    assert.throws(() => planSales({...example,...entry}),RangeError)
  }
})
