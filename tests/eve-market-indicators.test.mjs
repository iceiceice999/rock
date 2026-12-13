import test from 'node:test';
import assert from 'node:assert/strict';
import { eveIndicator } from '../lib/eve-market-indicators.ts';
import { analyze, readSeries } from '../lib/noah-market-analysis.ts';

const calls = [];
const deps = {
  now: Date.UTC(2026,11,13,16),
  fetcher: async (url, options) => {
    assert.equal(options.redirect,'manual');
    calls.push(url);
    const host = new URL(url).hostname;
    if (host === 'power.larc.nasa.gov') return Response.json({properties:{parameter:{
      T2M:{20261209:9,20261210:10,20261211:11,20261212:12,20261213:-999},PRECTOTCORR:{20261210:9,20261211:7,20261212:5}
    }}});
    if (host === 'api.frankfurter.dev') return Response.json({rates:{'2026-12-10':{JPY:10},'2026-12-11':{JPY:12},'2026-12-12':{JPY:14}}});
    if (host === 'wikimedia.org') return Response.json({items:[{timestamp:'2026121100',views:17}]});
    throw Error('unexpected URL');
  },
  activity: async () => [{day: Date.UTC(2026,11,10)/86400000, jobs:6, people:4}],
};
void test('Eve compares actual dated values, discards fill and never sends agent or free text to providers',async()=>{
  const a = await eveIndicator('私の秘密 東京の気温とドル円を過去4日で比較して','private-agent',null,deps);
  const {rows} = readSeries(a.text);
  assert.equal(rows.size,3);
  assert.ok(analyze(rows,a.target,a.weights,a.lag).r > .999);
  assert.equal(calls.some(s => s.includes('private-agent') || s.includes('秘密')),false);
});
void test('Eve maps market target, ratio, lag, and article views',async()=>{
  const a = await eveIndicator('東京の気温と降水量を3対1で合成して7日先行で出来高と比較','a',20800,deps);
  assert.deepEqual(a.weights,[3,1,0,0]);
  assert.equal(a.target,3);
  assert.equal(a.lag,7);
  const b = await eveIndicator('Wikipedia「健康」の閲覧数とこのAgentの完了件数','a',null,deps);
  assert.match(b.text,/完了件数,健康閲覧数\n2026-12-10,6,\n2026-12-11,,17/u);
});
void test('Eve reports unsupported, missing and unavailable data without invented history',async()=>{
  for (const q of ['雨量と気温','商品価格','Wikipedia「../」','東京の気温と確率','ドル円を直近600日']) await assert.rejects(eveIndicator(q,'a',null,deps));
  await assert.rejects(eveIndicator('ドル円','a',null,{...deps,activity:async()=>[]}),/実績/u);
  await assert.rejects(eveIndicator('ドル円','a',null,{...deps,fetcher:async()=>new Response('',{status:503})}),/503/u);
});
