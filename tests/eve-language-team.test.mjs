import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { compileTeam, runTeam, unmet } from '../lib/eve-team.ts';

const root = new URL('../',import.meta.url);
const dir = 'examples/eve-agent-engineering/';
const read = file => readFileSync(new URL(dir+file,root),'utf8');
const src = read('team.eve');
const literal = read('handoff.eve');
const replies = JSON.parse(read('team-replay.json'));

void test('scheme binds parameters per spawn and creates a document without inference',async () => {
  const p = compileTeam(literal);
  assert.equal(p.children[1].rules[0].value,'依頼');
  assert.equal(p.children[1].scheme,'pick');
  const r = await runTeam(literal,async ()=>{throw Error('no model');});
  assert.equal(r.spent,3);
  assert.equal(r.status,'review');
  assert.equal(r.output,'【決定】決定事項はUSB給電を採用する。　【未決】未解決の課題は待機電流の実測値がないこと。');
  assert.equal(r.evaluated,false);
  assert.equal((await runTeam(literal.replace('を採用する。','を採用する。USB給電の資料もある。'))).output,null);
});

void test('only the rejected agent receives feedback and its previous answer; downstream sees verified values',async () => {
  const calls = [];
  const result = await runTeam(src,async req=>{
    calls.push(structuredClone(req));
    const answer = replies[req.child.name][req.attempt-1];
    req.inputs.依頼 = '別資料';
    req.child.rules = [];
    return answer;
  });
  assert.deepEqual(calls.map(c=>c.child.name),['担当1','担当2','担当2','担当3']);
  assert.match(calls[2].feedback[0],/原文/);
  assert.equal(calls[2].previous,replies.担当2[0]);
  assert.equal(calls[3].inputs.担当2,replies.担当2[1]);
  assert.equal(calls[3].inputs.担当1,replies.担当1[0]);
  assert.equal(calls[3].previous,null);
  assert.equal(result.spent,5);
  assert.equal(result.status,'review');
  assert.ok(!result.output.includes('確認済み'));
  const last = compileTeam(src).children.at(-1);
  assert.ok(unmet(last,{担当1:'a',担当2:'b',担当3:'c'},'b a c').length);
  const team = compileTeam(src);
  assert.ok(unmet(team.children[0],{依頼:team.goal},'USB給電').length);
  assert.ok(unmet(team.children[0],{依頼:team.goal},team.goal).length);
});

void test('budget, independent work, missing bindings, provider failure and blocked descendants',async () => {
  const result = await runTeam(src.replace('budget 10','budget 4'),async ({child})=>replies[child.name][0]);
  assert.deepEqual(result.waiting.map(t=>t.name),['担当2','担当3','成果']);
  assert.equal(result.spent,2);
  const unavailable = await runTeam(src,async () => {throw Error('private');});
  assert.deepEqual(unavailable.trace.map(t=>t.name),['担当1','担当2']);
  assert.ok(!JSON.stringify(unavailable).includes('private'));
  assert.equal(unavailable.output,null);
  assert.equal((await runTeam(src)).spent,0);
});

void test('compile rejects cycles, orphan agents, incorrect arity, out-of-scope references and arbitrary primitives',()=>{
  for (const [from,to] of [
    ['担当1 = think(依頼)','担当1 = think(担当1)'],['return 成果','return 担当1'],['担当2 =','担当1 ='],
    ['quote 依頼','quote 担当3'],['think(依頼)','shell(依頼)'],['tries 3','tries 6'],['budget 10','budget 2'],
    ['bundle(担当1, 担当2, 担当3)','bundle(担当1, 担当1)'],
  ]) assert.throws(()=>compileTeam(src.replace(from,to)),SyntaxError);
  for (const [from,to] of [['原文係(依頼)','原文係(依頼, 決定)'],['{決定}','{未宣言}'],['原文係(資料)','原文係(資料, 追加)']])
    assert.throws(()=>compileTeam(literal.replace(from,to)),SyntaxError);
});

void test('CLI runs both kinds of team and reports pending work without implying approval',()=>{
  const cli = (...args)=>spawnSync(process.execPath,['--experimental-strip-types','scripts/eve-language.mjs',...args],
    {cwd:root,encoding:'utf8'});
  assert.equal(cli('check',dir+'handoff.eve').status,0);
  assert.equal(cli('plan',dir+'team.eve').status,0);
  assert.equal(cli('run',dir+'handoff.eve').status,0);
  assert.equal(cli('run',dir+'team.eve').status,3);
  assert.equal(cli('run',dir+'team.eve','--replay',dir+'team-replay.json').status,0);
  assert.equal(cli('run',dir+'team.eve','--replay',dir+'meeting-replay.json').status,2);
});
