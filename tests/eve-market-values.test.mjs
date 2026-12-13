import test from 'node:test';
import assert from 'node:assert/strict';
import { valuePlan, valueScore } from '../lib/eve-market-values.ts';

const facts = { users:1, tools:3, taps:1, free:true, growth:60, active:6 };
const now = Date.UTC(2026,11,14);
const evaluate = (q, f=facts) => valueScore(f,valuePlan(q).weights,now);
void test('personal priorities differ for the same Agent and do not include odds',()=>{
  assert.equal(evaluate('利用実績を重視').score,5);
  assert.equal(evaluate('使いやすさを重視').score,100);
  assert.equal(evaluate('利用実績を2割、使いやすさを8割').score,81);
  assert.equal(evaluate('成長と安定を3対1で評価').score,50);
  assert.equal(evaluate('成長と安定を3対1で下振れを評価').score,50);
  assert.equal(evaluate('成長の下振れ').score,40);
  assert.equal(evaluate('使いやすさを最優先、利用実績と無料かどうかも重視').score,510/7);
});
void test('unavailable observations are omitted, never assigned a zero or invented',()=>{
  assert.equal(evaluate('収益性と遺伝子').score,null);
  assert.equal(evaluate('売上と無料を重視').score,100);
  assert.equal(evaluate('成長と安定',{}).score,null);
  assert.equal(evaluate('安定',{active:0}).score,0);
  assert.equal(evaluate('更新',{updated:now+1}).score,null);
  assert.equal(evaluate('開発の新しさ',{updated:now-365*86400000}).score,0);
  assert.equal(evaluate('利用者は気にしない、技術を重視').score,30);
});
void test('external comparisons retain the time series path',()=>{
  assert.equal(valuePlan('東京の気温と利用者数'),null);
  assert.equal(valuePlan('Wikipedia「成長」の閲覧数'),null);
});

void test('preference order and opt-out',()=>{
  assert.equal(evaluate('成長より安定を重視').score,30);
  assert.equal(evaluate('利用者は重視しない、無料が最優先').score,100);
});
