import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { mkdtemp,readFile,rm,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { executeGame, inputFromManifest, repair, validateJob } from '../scripts/eve-game/core.mjs';
import { gameServer } from '../scripts/eve-game/server.mjs';
import { playablesPage, youtube } from '../scripts/eve-game/youtube.mjs';
import { infoPlist, installOnFreshSimulator, launchSimulatorApp } from '../scripts/eve-game/ios.mjs';
import { switchBuild } from '../scripts/eve-game/switch.mjs';

const spec={title:'月の庭',hero:'ミナ',prize:'星',palette:2,goal:6,pace:1900,seed:111,
  choices:['左','右','星','空','花','森'],test:'boundary'};
const input={target:'roblox',genre:'action',spec};
async function root(t) {
  const dir=await mkdtemp(join(tmpdir(),'eve-build-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}

void test('the build request is a game definition only, including when read from an offline ZIP',()=>{
  assert.deepEqual(validateJob(input),input);
  assert.deepEqual(inputFromManifest({...input,format:'eve-game/1',spec:{...spec,models:['draft']}}),input);
  assert.throws(()=>inputFromManifest({...input,format:'eve-game/1',source:{kind:'Web'}}));
  for(const data of [{target:'__proto__'},{target:'../android'},{genre:'test'},{source:'file'},{program:'tool'},
    {spec:{...spec,seed:0}},{spec:{...spec,title:'\nprint(1)'}},{spec:{...spec,choices:['left','left','a','b','c','d']}},
    {spec:{...spec,cmd:'tool'}},{spec:{...spec,goal:NaN}}])assert.throws(()=>validateJob({...input,...data}));
});

void test('the diagnostic has to match both target and generated source',()=>{
  const files={'EveGame.client.lua':'taps += 2'};
  assert.equal(repair('roblox',files,'EVE_SCORE').files['EveGame.client.lua'],'taps += 1');
  assert.equal(repair('roblox',files,'EVE_OTHER'),null);
  assert.equal(repair('roblox',{'EveGame.client.lua':'taps += 1'},'EVE_SCORE'),null);
  assert.equal(files['EveGame.client.lua'],'taps += 2');
});

void test('a Chrome dump is not a diagnostic and a browser crash gets just one clean retry',async t=>{
  const html=playablesPage('action',spec);
  assert.equal(repair('youtube',{'index.html':html},html),null);
  const outputRoot=await root(t);
  const youtube=({progress})=>{
    progress('test');
    throw Object.assign(Error('browser stopped'),{stderr:'Teardown watchdog expired',stdout:html});
  };
  const out=await executeGame({...input,target:'youtube'},{outputRoot,adapters:{youtube}});
  assert.equal(out.phase,'failed');
  assert.equal(out.history.length,2);
  assert.match(out.history[0].repair,/Chrome/);
  assert.equal(out.history[0].source,out.history[1].source);
});

void test('a broken source is repaired into a new directory, rebuilt, and the same check runs again',async t=>{
  let count=0;
  const events=[];
  const outputRoot=await root(t);
  const adapters={roblox:async({dir,progress})=>{
    const name=join(dir,'EveGame.client.lua');
    const src=await readFile(name,'utf8');
    if(!count++)await writeFile(name,src.replace('taps += 1','taps += 2'));
    progress('test');
    if(!(await readFile(name,'utf8')).includes('taps += 1'))throw Error('EVE_SCORE');
    await writeFile(join(dir,'checked.txt'),'ok');
    return {artifact:'checked.txt',detail:'passed',level:'logic'};
  }};
  const out=await executeGame(input,{outputRoot,adapters,onUpdate:e=>events.push(e.phase)});
  assert.deepEqual(events,['build','test','repair','build','test','done']);
  assert.equal(out.artifact,'attempt-2/checked.txt');
  assert.match(await readFile(join(out.folder,'attempt-1/diagnostic.txt'),'utf8'),/EVE_SCORE/);
  assert.equal(JSON.parse(await readFile(join(out.folder,'result.json'),'utf8')).history.length,2);
});

void test('recoverable compiler errors have a strict two-repair limit, and never override a failing check', async t=>{
  let runs=0;
  const out=await executeGame(input,{outputRoot:await root(t),adapters:{roblox:async({dir,progress})=>{
    if(++runs===1)throw Error('expected expression');
    if(runs===2)await writeFile(join(dir,'EveGame.client.lua'),'');
    progress('test');
    throw Error('EVE_REPLAY');
  }}});
  assert.equal(runs,3);
  assert.equal(out.phase,'failed');
  assert.equal(out.artifact,undefined);
  assert.match(out.detail,/上限/);
});
void test('blocked tools, missing evidence and cancellation never count as success',async t=>{
  const outputRoot=await root(t);
  const controller=new AbortController();
  for(const [expect,roblox] of [
    ['blocked',({blocked})=>blocked('missing')],
    ['failed',()=>({artifact:'EveGame.client.lua'})],
    ['failed',({progress})=>{progress('test');return {artifact:'../outside'};}],
    ['failed',()=>{throw Error('unknown error');}],
    ['cancelled',()=>controller.abort()],
  ]){
    const out=await executeGame(input,{outputRoot,adapters:{roblox},signal:controller.signal});
    assert.equal(out.phase,expect);assert.equal(out.history.length,1);
  }
});
void test('Switch requires an approved local Unity module and Playables registers both readiness calls',async t=>{
  if(process.env.EVE_SWITCH_APPROVED!=='1') {
    const out=await executeGame({...input,target:'switch'},{outputRoot:await root(t),adapters:{switch:switchBuild}});
    assert.equal(out.phase,'blocked');
  }
  const html=playablesPage('puzzle',spec);
  const urls=html.split('<script src="').slice(1).map(part=>part.split('"',1)[0]);
  assert.deepEqual(urls,['https://www.youtube.com/game_api/v1']);
  assert.match(html,/firstFrameReady\(\)[\s\S]*gameReady\(\)/);
});

void test('only the original or repaired Playables document can reach Chrome',async t=>{
  const dir=await root(t);
  const file=join(dir,'index.html');
  const html=playablesPage('puzzle',spec);
  const corrected=repair('youtube',{'index.html':html},'EVE_SDK_INIT');
  assert.equal(corrected.files['index.html'],playablesPage('puzzle',spec,true));
  for(const invalid of [html.replace('www.youtube.com','other.example'),html+'<script>1</script>',html.replace('</script>', '</script >')]){
    await writeFile(file,invalid);
    await assert.rejects(youtube({dir,spec,genre:'puzzle'}),/Unexpected Playables page/);
  }
});

void test('loopback checks origin, one-time PIN, expiry, single active game, validation, stop and revocation',async t=>{
  let code,now=0,started;
  const ready=new Promise(resolve=>{started=resolve});
  const server=gameServer({clock:()=>now,outputRoot:await root(t),issue:x=>{code=x},adapters:{
    roblox:({signal})=>new Promise(resolve=>{signal.addEventListener('abort',()=>resolve({}));started();})
  }});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close()});
  const url='http://127.0.0.1:'+server.address().port+'/eve/game/v1/';
  const send=(name,body,token='',origin='https://avoado.si')=>fetch(url+name,{
    method:'POST',headers:{'Content-Type':'application/json',Origin:origin,Authorization:'Bearer '+token},body:JSON.stringify(body)
  });
  const first=code;
  assert.equal((await send('pair',{code},'','https://bad.example')).status,403);
  assert.equal((await send('start',input)).status,403);
  assert.equal((await send('pair',{code:'x'.repeat(9000)})).status,413);
  now+=610000;
  assert.equal((await send('pair',{code})).status,403);
  assert.notEqual(code,first);
  const previous=code;
  const {access}=await (await send('pair',{code})).json();
  assert.ok(access);
  assert.equal((await send('pair',{code:previous})).status,403);
  assert.equal((await send('start',{...input,dir:'/tmp'},access)).status,400);
  const {id}=await (await send('start',input,access)).json();
  await ready;
  assert.equal((await send('start',input,access)).status,409);
  assert.equal((await send('status',{id:'different'},access)).status,404);
  assert.equal((await send('stop',{id},access)).status,200);
  let state;
  for(let i=0;i<50;i++){
    state=await (await send('status',{id},access)).json();
    if(state.phase==='cancelled')break;
  }
  assert.equal(state.phase,'cancelled');assert.doesNotMatch(state.folder,/[/\\]/);
  assert.equal((await send('disconnect',{},access)).status,200);
  assert.equal((await send('status',{id},access)).status,403);
  const next=await (await send('pair',{code})).json();
  now+=1800001;
  assert.equal((await send('start',input,next.access)).status,403);
});

void test('iOS declares a launch screen so both simulator builds use the full device display', () => {
  const plist = infoPlist();
  assert.match(plist, /<key>UILaunchScreen<\/key>\s*<dict\s*\/>/);
  assert.doesNotMatch(plist, /UILaunchStoryboardName/);
});

void test('iOS starts the job simulator and waits for boot readiness before installing the normal build', async () => {
  const calls = [];
  let notify;
  const boot = new Promise(resolve => { notify = resolve; });
  const ctx = { dir: tmpdir(), run: async (program, args, options) => {
    assert.equal(program, '/usr/bin/xcrun');
    calls.push([args, options.timeout]);
    if (args[1] === 'bootstatus') await boot;
  } };
  const started = installOnFreshSimulator(ctx, 'job-1', '/normal/EveGame.app');
  assert.deepEqual(calls, [[['simctl', 'bootstatus', 'job-1', '-b'], 360000]]);
  notify();
  await started;
  assert.deepEqual(calls.slice(1), [[['simctl', 'install', 'job-1', '/normal/EveGame.app'], 240000]]);
  const failed = [];
  await assert.rejects(installOnFreshSimulator({ ...ctx, run: async (_, args) => {
    failed.push(args[1]);
    throw Error('unavailable');
  } }, 'job-2', '/normal/EveGame.app'), /unavailable/);
  assert.deepEqual(failed, ['bootstatus']);
});

void test('only a timed-out iOS launch may retry once on its own simulator', async () => {
  const timeout = { killed:true, signal:'SIGTERM' };
  const calls = [];
  const ctx = { dir:tmpdir(), run:async (_, args, options) => {
    calls.push([args, options.timeout]);
    if (calls.length === 1) throw Object.assign(Error('late'), timeout);
    return {stdout:'com.noelle.evegame.localtest: 10'};
  } };
  assert.match(await launchSimulatorApp(ctx, 'job-3', true), /: 10/);
  assert.deepEqual(calls.map(([, ms]) => ms), [300000, 120000]);
  for (const [args] of calls) assert.deepEqual(args, ['simctl','launch','--terminate-running-process','job-3','com.noelle.evegame.localtest','-eve-test']);
  for (const [meta, attempts] of [[{},1],[{ ...timeout, code:'ABORT_ERR' },1],[timeout,2]]) {
    let count=0;
    await assert.rejects(launchSimulatorApp({ ...ctx, run:async (_, args) => {
      count++;
      assert.ok(!args.includes('-eve-test'));
      throw Object.assign(Error('fail'),meta);
    } },'job-3'),/fail/);
    assert.equal(count,attempts);
  }
});
