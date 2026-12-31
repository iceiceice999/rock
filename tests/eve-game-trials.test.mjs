import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chooseGenre,localGame,playTrials,restoreEveSpec} from '../lib/eve-game-trials.ts';
import {projectFiles} from '../lib/eve-game-package.ts';
import {genreKeys,projectPlan} from '../lib/eve-game-project.ts';
import {previewGame} from '../lib/eve-game-preview.ts';
import {executeGame,inputFromManifest,repair} from '../scripts/eve-game/core.mjs';
import {roblox} from '../scripts/eve-game/roblox.mjs';

void test('keywords and explicit genre use deterministic local generation; exports do not open the studio bridge',()=>{
  assert.equal(chooseGenre('ios','森の探索'),'rpg');
  assert.equal(chooseGenre('steam','落下パズル'),'chain');
  assert.equal(chooseGenre('steam','足場ジャンプ','rhythm'),'rhythm');
  for(const genre of genreKeys){
    const spec=localGame('steam',genre,'森の宝石');
    const files=projectFiles(projectPlan('steam',genre),undefined,spec);
    assert.deepEqual(restoreEveSpec(files['eve-game.json']),spec);
    const job=inputFromManifest(JSON.parse(files['eve-game.json']));
    assert.deepEqual(restoreEveSpec(JSON.stringify({format:'eve-game/1',...job})),spec);
    const mobile=projectFiles(projectPlan('android',genre),undefined,restoreEveSpec(files['eve-game.json']));
    assert.equal(mobile['game.html'],files['game.html']);
    if(['rpg','chain','jump'].includes(genre)){
      assert.match(mobile['game.html'],/"bridge":false/);
      assert.match(previewGame(genre,spec,undefined,true),/"bridge":true/);
    }
  }
});

void test('ignore imported model claims and reject executable words or coerced numbers',()=>{
  const spec=localGame('ios','rpg',''), read=patch=>restoreEveSpec(JSON.stringify({format:'eve-game/1',genre:'rpg',spec:{...spec,...patch}}));
  assert.deepEqual(read({models:['untrusted'],command:'unused'}),spec);
  for(const bad of [{seed:'2'},{hero:'<script>'},{test:'win'},{pace:10},{goal:null},{choices:Array(6).fill('同じ')}])assert.throws(()=>read(bad));
});

void test('reject a bad seed, keep only verified versions, abort immediately, never repair imported rules',async()=>{
  const spec=localGame('steam','jump','');
  const ac=new AbortController();let calls=0;
  const run=(exact,verify)=>playTrials('jump',spec,exact,ac.signal,verify,()=>{});
  const trials=await run(false,async()=>{if(!calls++)throw Error('bad')});
  assert.equal(trials.passing.length,2);assert.ok(!trials.passing.some(s=>s.seed===spec.seed));
  assert.ok(trials.attempts[1].adjustment);
  calls=0;
  await assert.rejects(run(true,async()=>{calls++;throw Error()}),/変更していません/);assert.equal(calls,1);
  await assert.rejects(run(false,async()=>{ac.abort()}),{name:'AbortError'});
});

for(const [genre,from,to,code] of [
  ['adventure','if adventureCorrect >= 2 then PRIZE','if adventureCorrect >= 0 then PRIZE','EVE_ENDING'],
  ['rhythm','if halfIndex == rhythmLastHit then return end','if halfIndex < rhythmLastHit then return end','EVE_RHYTHM_DUPLICATE'],
]){
  void test(genre+' only a matching diagnostic and source trigger the bounded patch',()=>{
    const key='EveGame.client.lua', files={[key]:to};
    assert.equal(repair('roblox',files,'other'),null);
    assert.equal(repair('roblox',files,code).files[key],from);
    assert.equal(repair('roblox',{[key]:from},code),null);
  });
  if(process.env.EVE_LUAU_PROOF==='1')void test(genre+' compiler and VM catch changed source and pass after automatic rebuild',async()=>{
    const {models:_models,...spec}=localGame('roblox',genre,'');
    const outputRoot=await mkdtemp(join(process.env.EVE_PROOF_DIR||tmpdir(),'eve-proof-'));
    let count=0;
    const result=await executeGame({target:'roblox',genre,spec},{outputRoot,adapters:{roblox:async ctx=>{
      if(!count++){
        const path=join(ctx.dir,'EveGame.client.lua'),text=await readFile(path,'utf8');
        assert.ok(text.includes(from));await writeFile(path,text.replace(from,to));
      }
      return roblox(ctx);
    }}});
    const first=JSON.parse(await readFile(join(result.folder,'attempt-1/failure.json'),'utf8'));
    assert.ok(first.failure.includes(code),first.failure);assert.equal(result.phase,'done');assert.equal(count,2);
    assert.ok(result.history[0].repair);assert.equal(result.history[1].stage,'done');
    console.log(first.failure,result.phase);
  });
}
