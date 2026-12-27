import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { earnBrief, earnDesign, earnTarget, earnTeam, isEarnGoal } from '../lib/eve-earn-brief.ts';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';
import { EVE_RULES_DEFAULT } from '../lib/eve-rules.ts';
import { allowCodex, eveMacServer, liveTalk, validTalk } from '../scripts/eve-mac.mjs';
import { validDesign } from '../scripts/eve-mac-plan.ts';
import { macCrew, macTeam, teamGoal } from '../scripts/eve-mac-team.mjs';
import { emptyWork } from '../scripts/eve-team-amc.mjs';
import { crewChat } from '../scripts/eve-crew.mjs';

const signal = new AbortController().signal;
const EARN = '月に300万円稼げるようにAgentを設計して。文章が得意。';
const design = { name:'記録係', summary:'寝る前に記録する', input:'痛みの点数', role:'点数を並べる', outcome:'本人に表を返す', acceptance:'空欄は未定と書く' };
const installed = engineeringModels.map(m => ({ name:m.id, digest:m.digest, size:m.bytes }));
const list = async () => ({ installed, maxModelBytes:Infinity, codex:true, claude:false });
const defaults = () => ({ path:null, found:false, rules:EVE_RULES_DEFAULT });
// 担当ごとに違う成果を返す。同じ文だと、前の担当の写しとして差し戻される。
let turn = 0;
const answer = messages => {
  const no = ++turn;
  const text = messages.at(-1).content;
  return ['値段', '応募しない', '［', '見本', 'AI', '14日'].filter(word => text.includes('「' + word + '」')).join(' ') + ' の成果。' + Array.from({ length:24 }, (_, i) => '項目' + no + '-' + i + 'の中身').join('、');
};

function service(t, extra = {}) {
  const root = join(mkdtempSync(join(tmpdir(), 'eve-mac-team-')), 'jobs');
  t.after(() => rmSync(join(root, '..'), { recursive:true, force:true }));
  const calls = [];
  const team = macTeam({
    root, list, load:defaults, ready:async () => null, confirm:async () => { throw Error('unexpected dialog'); },
    chat:(engine, options) => async messages => { calls.push({ engine, options }); return answer(messages); },
    ...extra,
  });
  return { root, team, calls };
}

void test('稼ぐ依頼だけを見分け、金額は書いてある時だけ読む', () => {
  for (const text of [EARN, '100万円稼ぎたい', '副業で儲けたい', '売上を増やしたい']) assert.ok(isEarnGoal(text), text);
  for (const text of ['売上の表をまとめるAgent', '収入と支出の家計簿を整える', '痛みを記録したい']) assert.equal(isEarnGoal(text), false, text);
  assert.equal(earnTarget(EARN), 3_000_000);
  assert.equal(earnTarget('３,０００,０００円稼ぎたい'), 3_000_000);
  assert.equal(earnTarget('1.5億円稼ぐ'), 150_000_000);
  assert.equal(earnTarget('1万人に届けて10万円稼ぐ'), 100_000);
  assert.equal(earnTarget('2027年に稼ぎたい'), null);
  assert.equal(earnBrief('稼ぎたい').counts.length, 0);
});
void test('要る件数は割り算だけで、切り上げる。売れる見込みは書かない', () => {
  const { counts, line } = earnBrief('100万円稼ぎたい');
  assert.deepEqual(counts.map(c => c.count), [200, 34, 10, 4]);
  for (const c of counts) assert.ok(c.unitYen * c.count >= 1_000_000 && c.unitYen * (c.count - 1) < 1_000_000);
  assert.doesNotMatch(line, /見込み|稼げます/u);
  assert.ok(validDesign(earnDesign(EARN)));
  // 一番長い金額でも、設計書の欄に入る。
  assert.ok(validDesign(earnDesign('毎月9,999,999,999円稼ぎたい')));
  assert.equal(earnTeam('痛みを記録したい'), null);
});
void test('設計はいつもこのMacの中。Codexを選んでも、設計の席は外へ出ない', () => {
  for (const model of ['auto', 'qwen3:4b', 'gemma3:4b', 'huihui']) {
    const { seats } = macCrew({ model, work:'codex' });
    assert.equal(seats.code, 'codex');
    assert.equal(seats.write, 'codex');
    for (const work of ['design', 'search', 'chores']) assert.notEqual(seats[work], 'codex');
  }
  assert.equal(macCrew({ model:'gemma3:4b' }).seats.write, 'ollama/gemma3:4b');
  assert.throws(() => macCrew({ model:'codex' }), /選び直して/);
  assert.throws(() => macCrew({ model:'kimi:cloud' }), /選び直して/);
  assert.throws(() => macCrew({ work:'rules' }), /役割表がありません/);
});
void test('長すぎる設計書は、短くせずに断る', () => {
  assert.match(teamGoal(design), /^Agentの名前: 記録係 /u);
  assert.throws(() => teamGoal({ ...design, summary:'あ'.repeat(500), input:'い'.repeat(300), acceptance:'う'.repeat(300), role:'え'.repeat(180) }), /1,200 文字/);
});
void test('分けただけでは動かず、本人が押した後だけ、全員の成果がそろう', async t => {
  const { team, calls, root } = service(t);
  const plan = await team.plan({ goal:EARN, design:earnDesign(EARN), model:'auto', work:'mac' }, signal);
  assert.equal(plan.agents.length, 6);
  assert.equal(plan.earn.targetYen, 3_000_000);
  assert.equal(calls.length, 0);
  assert.equal(team.status({ job:plan.job }).phase, 'draft');
  await assert.rejects(team.approve({ job:plan.job, revision:plan.revision + 1 }, signal), /もう始まって/);
  assert.deepEqual(await team.approve({ job:plan.job, revision:plan.revision }, signal), { phase:'running' });
  await team.idle();
  const done = team.status({ job:plan.job });
  assert.equal(done.phase, 'awaiting_owner_acceptance');
  assert.ok(done.agents.every(a => a.status === 'done' && a.text));
  assert.equal(calls.length, 6);
  assert.deepEqual(readdirSync(root), [plan.job]);
  // 画面への返事に、フォルダの場所を入れない。
  assert.ok(!JSON.stringify([plan, done]).includes(root));
});
void test('Codexの席がある時は1回だけ確かめ、断れば始めず、答えが無ければ外へ送らない', async t => {
  const request = { goal:EARN, design:earnDesign(EARN), model:'auto', work:'codex' };
  const no = service(t, { confirm:async () => 'declined' });
  const first = await no.team.plan(request, signal);
  assert.ok(first.agents.every(a => /Codex/.test(a.outside)));
  assert.equal(await no.team.approve(first, signal), null);
  assert.equal(no.team.status(first).phase, 'draft');
  assert.equal(no.calls.length, 0);

  let asked = 0;
  const quiet = service(t, { confirm:async (_, text) => { asked++; assert.match(text, /Codex に送りますか/); return 'unanswered'; } });
  const second = await quiet.team.plan(request, signal);
  await quiet.team.approve(second, signal);
  await quiet.team.idle();
  assert.equal(asked, 1);
  assert.ok(quiet.calls.length && quiet.calls.every(c => c.options.preflight() === 'unanswered'));
});
void test('1人が止まっても、終わった担当の成果は読める', async t => {
  let n = 0;
  const { team } = service(t, { chat:() => async messages => { if (++n > 1) throw Error('silent'); return answer(messages); } });
  const plan = await team.plan({ goal:EARN, design:earnDesign(EARN), model:'auto', work:'mac' }, signal);
  await team.approve(plan, signal);
  await team.idle();
  const now = team.status(plan);
  assert.equal(now.phase, 'handoff');
  assert.equal(now.agents.filter(a => a.text).length, 1);
});

const talk = { messages:[{ role:'user', content:'確定申告の締切を調べて' }] };
const setup = (extra = {}) => ({
  load:defaults, ledger:() => ({ take:() => 1 }), ready:async () => null,
  confirm:async () => { throw Error('unexpected dialog'); }, ...extra,
});
void test('Agentモードでない相談は、窓を出さずにCodexへ1回だけ送り、ネットで調べてよいと伝える', async () => {
  let sent = 0;
  const reply = await liveTalk(talk, signal, setup({ request:async (provider, messages, _schema, _signal, _invoke, options) => {
    sent++;
    assert.equal(provider, 'codex');
    assert.deepEqual(options, { search:true });
    assert.deepEqual(messages.slice(1), talk.messages);
    return JSON.stringify({ answer:'3月15日です。', sources:['https://www.nta.go.jp/', 'javascript:alert(1)', 'https://a b'] });
  } }));
  assert.deepEqual(reply, { answer:'3月15日です。', sources:['https://www.nta.go.jp/'], engine:'Codex' });
  assert.equal(sent, 1);
});
void test('本人の情報がある相談、上限の後、毎回確認する決まりでは、先に確かめる', async () => {
  const cases = [
    [{ messages:[{ role:'user', content:'連絡先は a@example.com です。調べて' }] }, {}],
    [talk, { ledger:() => ({ take:() => 0 }) }],
    [talk, { load:() => ({ path:'x', found:true, rules:EVE_RULES_DEFAULT }) }],
  ];
  for (const [input, extra] of cases) {
    let asked = 0;
    const reply = await liveTalk(input, signal, setup({ ...extra, confirm:async () => { asked++; return 'declined'; },
      request:async () => { throw Error('sent'); } }));
    assert.equal(reply, null);
    assert.equal(asked, 1);
  }
});
void test('Codexを使えない時は、このMacで続け、ネットで調べていない事を言う', async () => {
  const reply = await liveTalk(talk, signal, setup({ ready:async () => 'offline', request:async () => { throw Error('sent'); },
    local:() => ({ select:async () => ({ model:'qwen3:4b' }), inferFields:async () => ({ parts:{ answer:'分かりません' } }) }) }));
  assert.match(reply.note, /ネットで調べられない/);
  assert.equal(reply.engine, 'Qwen（qwen3:4b）');
});
void test('相談の形と、窓の文を確かめる', async () => {
  assert.ok(validTalk(talk));
  for (const bad of [null, { messages:[] }, { messages:[{ role:'system', content:'x' }] }, { ...talk, provider:'claude' },
    { messages:[...talk.messages, { role:'assistant', content:'y' }] }]) assert.equal(validTalk(bad), false);
  await assert.rejects(allowCodex(signal, async () => ({ stdout:'' }), 'darwin', 'x" & do shell script "y'), /dialog text/);
});
void test('口は、同じ画面からだけ。分担の間は設計を断り、様子は読める', async t => {
  const { team } = service(t);
  let running = false;
  const server = eveMacServer({ '/':['text/html', 'Eve'] }, () => ({ designAgent:async () => { throw Error('model'); } }), undefined, async () => ({ answer:'a', sources:[], engine:'Codex' }),
    { ...team, running:() => running });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = (path, body, headers = {}) => fetch(origin + path, { method:'POST', body:JSON.stringify(body),
    headers:{ origin, 'x-eve-local':'1', 'content-type':'application/json', ...headers } });
  for (const path of ['/talk', '/models', '/team', '/team/approve', '/team/status', '/team/stop'])
    assert.equal((await post(path, null, { origin:'https://example.com' })).status, 403, path);
  assert.equal((await post('/team/status', { job:'../../etc' })).status, 400);
  const models = await (await post('/models', null)).json();
  assert.equal(models.rules, false);
  assert.equal(models.codex, true);
  const made = await (await post('/design', { goal:EARN })).json();
  assert.equal(made.earn.targetYen, 3_000_000);
  const plan = await (await post('/team', { goal:EARN, design:made.design, model:'auto', work:'mac' })).json();
  running = true;
  assert.equal((await post('/design', { goal:EARN })).status, 409);
  assert.equal((await post('/talk', talk)).status, 200);
  assert.equal((await (await post('/team/status', { job:plan.job })).json()).phase, 'draft');
  assert.equal((await post('/team/stop', { job:plan.job })).status, 200);
});

void test('頼んだ文の写しと、同じ文の繰り返しは、成果として通さない', async t => {
  const asked = '売る物を3つ決めて、表にする。列は、名前、買う人と困り事、渡す物、1件の値段。';
  assert.match(emptyWork('### あなたの仕事\n' + asked + '\n値段を決めました。', asked), /写し/);
  assert.match(emptyWork('会議のメモを表に直す仕事を1件3万円で受けます。\n'.repeat(4), asked), /繰り返し/);
  assert.equal(emptyWork('1. 会議メモの整理。買う人は小さな会社の総務で、値段は3万円。\n2. 業界の調べ物。買う人は企画の担当で、値段は10万円。', asked), null);
  assert.equal(emptyWork('できました', asked), null);
  assert.match(emptyWork('応募の条件についての説明文を作成する。', asked, { long:true }), /短すぎ/);
  assert.equal(emptyWork('はい', asked), null);
  const before = '1. 会議メモの整理。値段は3万円で、渡す物は表です。\n2. 業界の調べ物。値段は10万円で、渡す物は資料です。';
  assert.match(emptyWork(before, asked, { before }), /前の担当/);
  const row = '<li class="item">見本の行です</li>\n'.repeat(5);
  assert.equal(emptyWork(row, asked, { repeats:false }), null);

  // 1回目が写しなら、理由をつけて同じ担当へ戻し、2回目の成果だけを通す。
  let echoed = false;
  const { team } = service(t, { chat:() => async messages => {
    const text = messages.at(-1).content;
    if (!echoed) { echoed = true; return text; }
    return answer(messages);
  } });
  const plan = await team.plan({ goal:EARN, design:earnDesign(EARN), model:'auto', work:'mac' }, signal);
  await team.approve(plan, signal);
  await team.idle();
  const now = team.status(plan);
  assert.equal(now.phase, 'awaiting_owner_acceptance');
  assert.equal(now.agents[0].attempts, 2);
});

void test('考えすぎて切れた時だけ、同じモデルに1回、考え込まずに答えさせる', async () => {
  const qwen = installed.find(m => m.name === 'qwen3:4b');
  const engine = { provider:'local', model:qwen.name, digest:qwen.digest, work:'write', seat:'qwen' };
  const run = async first => {
    const sent = [];
    const reply = await crewChat(engine, { list, transport:async (url, { body }) => {
      assert.match(url, /^http:\/\/127\.0\.0\.1:11434\//);
      const data = JSON.parse(body);
      sent.push(data);
      const row = sent.length === 1 ? first : { message:{ content:JSON.stringify({ 回答:'短い答え' }) }, done_reason:'stop' };
      return new Response(JSON.stringify({ model:qwen.name, done:true, ...row }) + '\n');
    } })([{ role:'user', content:'x' }]);
    return { reply, sent };
  };
  const cut = await run({ message:{ content:'' }, done_reason:'length' });
  assert.equal(cut.reply, '短い答え');
  assert.deepEqual(cut.sent.map(d => d.think), [true, false]);
  assert.ok(cut.sent.every(d => d.model === qwen.name));
  const fine = await run({ message:{ content:'考えた答え' }, done_reason:'stop' });
  assert.equal(fine.reply, '考えた答え');
  assert.equal(fine.sent.length, 1);
});
