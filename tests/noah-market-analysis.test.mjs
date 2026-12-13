import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, readSeries } from '../lib/noah-market-analysis.ts';
import { marketDaily, pointMarketProbability } from '../lib/noah-point-market.ts';

void test('JST boundaries and gross units, including sales', () => {
  const orders = [3, -1, 1].map((quantity, i) => ({ quantity, placedAt: Date.UTC(2026, 1, 2, 15) - 2 + i, side:'yes' }));
  assert.deepEqual(marketDaily(orders), [
    { date: '2026-02-02', units: 4, percent: 100 * pointMarketProbability(2,0) },
    { date: '2026-02-03', units: 1, percent: 100 * pointMarketProbability(3,0) }
  ]);
});
const data = '日付,完了,検索,更新,出来事\n2026-01-02,8,3,2,更新\n2026-01-01,,1,0,\n2026-01-03,6,7,6,\n2026-01-04,2,,,';
void test('lag is measured by calendar date, not row position', () => {
  const { rows } = readSeries(data);
  const { points, r } = analyze(rows,0,[0,3,1],1);
  assert.equal(points[1].row.event,'更新');
  assert.equal(points.length,3);
  assert.ok(Math.abs(r+1)<1e-9);
  assert.ok(analyze(rows,0,[0,-1,0],1).r > .999);
  assert.equal(analyze(rows,0,[0,1,0],0).r,null);
  assert.equal(analyze(rows,1,[1,0,0],-1).points.length,3);
});
void test('constant, missing and disabled factors', () => {
  const {rows} = readSeries(data.replace(',3,2',',1,2').replace(',7,6',',1,6'));
  assert.equal(analyze(rows,0,[0,1,0],1).r,null);
  assert.throws(()=>analyze(rows,0,[1,0,0],0));
});
void test('merge external data with market without filling missing days', () => {
  const table = readSeries('日付\t気温\n2026-01-01\t-4\n2026-01-02\t0',[{date:'2026-01-03',percent:55,units:12}]);
  assert.equal(analyze(table.rows,1,[1,0,0],1).points.length,1);
  assert.equal(analyze(table.rows,1,[1,0,0],0).points.length,0);
});
void test('invalid dates, duplicates, bad cells', () => {
  for(const s of ['2026-02-30,1','2026-01-01,1\n2026-01-01,2','2026-01-01,NaN','2026-01-01,3,4']) assert.throws(()=>readSeries('日付,A\n'+s));
});
