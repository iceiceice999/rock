import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { compileTeam, runTeam, unmet } from '../lib/eve-team.ts';
import { compileEve } from '../lib/eve-language.ts';
import { draft, runJobs } from '../scripts/eve-amc.mjs';
import { approveGoalCycle, readGoalCycle } from '../scripts/amc-goal-cycle.mjs';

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

// 12/19 の 4 つ（設計・分担と受け渡し・再試行・上限）を、担当 3 人の 1 つの計画で通しで確かめる（R-eve-agent-engineering-01・02）。
const relay = `eve 2
agent {
  goal "会議の記録から課題を抜き出し、案を作り、試験の手順にする。未解決の課題は待機電流の実測値がないこと。社外秘の番号は7391。"
  budget 9
  spawn 抜粋 = think(依頼) {
    role "抜粋係"
    for "課題を抜き出す"
    expect "課題が原文と一致する"
    contains "待機電流"
    quote 依頼
    tries 3
  }
  spawn 案 = think(抜粋) {
    role "立案係"
    for "課題を解く案を作る"
    expect "案が課題の全文を残す"
    carries 抜粋
    tries 3
  }
  spawn 手順 = think(案) {
    role "手順係"
    for "案を試験の手順にする"
    expect "手順に合格の線がある"
    contains "合格の線"
    tries 3
  }
  return 手順
}`;
const issue = '未解決の課題は待機電流の実測値がないこと。';
const relayReplies = {
  抜粋:[issue],
  案:['課題を忘れた案。', issue + '電流計で測る。'],
  手順:['手順だけの一回目。', '手順だけの二回目。', '手順だけの三回目。', '合格の線を書いた四回目。'],
};
function relayWorker(answers = relayReplies) {
  const calls = [];
  const think = async request => {
    calls.push(structuredClone(request));
    // 担当が、渡された計画を書き換えても、採用した計画の上限と条件は変わらない。
    request.child.tries = 99;
    request.child.rules.length = 0;
    return answers[request.child.name][request.attempt-1];
  };
  return { calls, think };
}

void test('one plan of three agents: readable design, verified handoff, isolated retry, and return to a person at the limit',async () => {
  // (a) 設計が読める。動かす前に、誰が・何を受け取り・何回まで試すかが分かる。
  const plan = compileTeam(relay);
  assert.equal(plan.schema,'eve-language/2');
  assert.deepEqual([plan.budget,plan.deliver],[9,'手順']);
  assert.deepEqual(plan.children.map(c=>[c.name,c.role,c.goal,c.expect,c.inputs,c.tries]),[
    ['抜粋','抜粋係','課題を抜き出す','課題が原文と一致する',['依頼'],3],
    ['案','立案係','課題を解く案を作る','案が課題の全文を残す',['抜粋'],3],
    ['手順','手順係','案を試験の手順にする','手順に合格の線がある',['案'],3],
  ]);

  const { calls, think } = relayWorker();
  const result = await runTeam(relay,think);

  // (b) 次の担当へ渡るのは、宣言した前の担当の、検査を通った成果だけ。
  const inputs = name => calls.filter(c=>c.child.name===name).map(c=>c.inputs);
  assert.deepEqual(inputs('抜粋'),[{依頼:plan.goal}]);
  assert.deepEqual(inputs('案'),Array(2).fill({抜粋:issue}));
  assert.deepEqual(inputs('手順'),Array(3).fill({案:relayReplies.案[1]}));
  for (const call of calls.filter(c=>c.child.name!=='抜粋')) assert.ok(!JSON.stringify(call).includes('7391'));
  for (const call of calls.filter(c=>c.child.name==='手順')) assert.ok(!JSON.stringify(call).includes(relayReplies.案[0]));

  // (c) 落ちた担当だけがやり直す。差し戻しの理由と前回の答えは、落ちた担当にだけ返る。
  assert.deepEqual(calls.map(c=>[c.child.name,c.attempt,c.previous]),[
    ['抜粋',1,null],
    ['案',1,null],['案',2,relayReplies.案[0]],
    ['手順',1,null],['手順',2,relayReplies.手順[0]],['手順',3,relayReplies.手順[1]],
  ]);
  assert.deepEqual(calls.map(c=>c.feedback.length),[0,0,1,0,1,1]);
  assert.match(calls[2].feedback[0],/抜粋の全文/);
  assert.match(calls[4].feedback[0],/合格の線/);

  // (d) 試行の上限で止まり、理由を付けて人へ戻る。落ちた答えを成果として出さない。
  assert.equal(result.status,'waiting');
  assert.equal(result.output,null);
  assert.equal(result.evaluated,false);
  assert.equal(result.spent,6);
  assert.deepEqual(result.waiting.map(w=>w.name),['手順']);
  assert.match(result.waiting[0].reason,/合格の線/);

  // 全体の枠が先に尽きた時も、同じ流れで人へ戻る。
  const short = relayWorker();
  const capped = await runTeam(relay.replace('budget 9','budget 4'),short.think);
  assert.deepEqual(short.calls.map(c=>[c.child.name,c.attempt]),[['抜粋',1],['案',1],['案',2],['手順',1]]);
  assert.deepEqual([capped.status,capped.spent,capped.output],['waiting',4,null]);
  assert.match(capped.waiting[0].reason,/合格の線/);
});

void test('concurrent runs of the same adopted plan keep their attempts and outputs apart',async () => {
  const passing = relayWorker({...relayReplies,手順:['合格の線は1mA以下。']});
  const failing = relayWorker();
  const [passed,failed] = await Promise.all([runTeam(relay,passing.think),runTeam(relay,failing.think)]);
  assert.deepEqual([passed.status,passed.spent,passed.output,passed.evaluated],['review',4,'合格の線は1mA以下。',false]);
  assert.deepEqual([failed.status,failed.spent,failed.output],['waiting',6,null]);
});

void test('an unreadable language version stops before any agent runs',async () => {
  for (const head of ['eve 1','eve 3','eve 20','eve','']) {
    const { calls, think } = relayWorker();
    await assert.rejects(runTeam(relay.replace('eve 2',head),think),SyntaxError);
    assert.equal(calls.length,0);
  }
  assert.throws(()=>compileEve(relay),SyntaxError);
});

void test('an approved plan stays fixed: a different version or limit never runs under the old approval',async t => {
  const base = mkdtempSync(join(tmpdir(),'eve-team-pin-'));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const replay = {...relayReplies,手順:relayReplies.手順.slice(0,3)};
  for (const [i,[from,to,reason]] of [['eve 2','eve 3',/1行5列/],['budget 9','budget 8',/計画と資料.*一致しません/]].entries()) {
    const directory = join(base,'run'+i);
    await draft(directory,{source:relay,replay});
    await approveGoalCycle({directory,expectedRevision:0,owner:'test'});
    const file = join(directory,'request.json');
    const request = JSON.parse(readFileSync(file,'utf8'));
    request.source = relay.replace(from,to);
    writeFileSync(file,JSON.stringify(request));
    writeFileSync(join(directory,'agent.eve'),request.source);
    const [run] = await runJobs([directory]);
    assert.equal(run.phase,'error');
    assert.match(run.reason,reason);
    assert.equal(readGoalCycle(directory).invocations,0);
  }
});

void test('the current limits on agents, attempts and total budget hold at their edges',() => {
  const chain = (agents,tries,budget) => 'eve 2\nagent {\n goal "目標"\n budget ' + budget + '\n' +
    Array.from({length:agents},(_,i)=>' spawn 係' + i + ' = think(' + (i ? '係' + (i-1) : '依頼') +
      ') { role "係" for "作る" expect "ある" tries ' + tries + ' }\n').join('') + ' return 係' + (agents-1) + '\n}';
  assert.equal(compileTeam(chain(12,5,60)).children.length,12);
  assert.throws(()=>compileTeam(chain(13,5,60)),/12件まで/);
  assert.throws(()=>compileTeam(chain(12,6,60)),/1〜5/);
  assert.throws(()=>compileTeam(chain(12,5,61)),/1〜60/);
});
