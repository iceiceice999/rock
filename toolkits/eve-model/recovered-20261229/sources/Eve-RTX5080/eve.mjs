import { createInterface } from 'node:readline/promises';
import { stdin,stdout } from 'node:process';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { root, model, openRuntime, safeText } from './runtime.mjs';
import { plan,example,savePlan } from './planner.mjs';
let rt,rl;
function end(){rl?.close();void rt?.close().finally(()=>process.exit(0));if(!rt)process.exit(0);}
process.on('SIGINT',end);process.on('SIGTERM',end);process.on('SIGHUP',end);
async function main(){
 if(process.argv[2]!=='--accepted-9b'||process.env.EVE_ACCEPTED_SHA!==model.sha)throw Error('START.cmd から利用条件を確認してください。');
 delete process.env.EVE_ACCEPTED_SHA;
 rt=await openRuntime(model.sha);
 let first=true,latest;
 async function run(input){
   console.log('Eve が設計中…');
   const result=await plan(input,rt);
   if(first){
     console.log('EVE_GPU_OK   RTX 5080  /  '+rt.device+'  /  '+rt.layers+' 層  /  Eve 2 形式確認済み');
     first=false;
   }
   console.log('\n'+result.text+'\n'+(result.ms/1000).toFixed(1)+' 秒　・　設計案のみ。実行はしていません。');
   return result;
 }
 console.log('接続確認用の架空の依頼で、設計を1件作ります。');
 try{latest=await run(example);}catch(e){console.error('初回の設計を確認できませんでした。 '+safeText(e.message)+' 別の依頼を入力して再試行できます。');}
 console.log('\n依頼を1行入力して Enter。毎回独立した設計になります。\n/save 直前の設計を保存　 /test 接続確認　 /exit 終了');
 rl=createInterface({input:stdin,output:stdout,historySize:0,terminal:!!stdout.isTTY});
 rl.on('SIGINT',end);
 while(!rl.closed){
   const input=(await rl.question('\nEve > ')).trim();
   if(!input)continue;
   if(input==='/exit')break;
   try{
     if(input==='/save'){
       const folder=savePlan(root,latest);
       writeFileSync(join(folder,'run.json'),JSON.stringify({status:'design-compiled-only',created:new Date().toISOString(),
       model:model.file,sha256:model.sha,engine:'llama.cpp b13759',gpu:'RTX 5080',device:rt.device,offloaded:rt.layers,
       tasks:latest.taskCount,elapsedMs:latest.ms},null,2),{flag:'wx'});
       console.log('保存しました。 '+folder);continue;
     }
     if(input.startsWith('/')&&input!=='/test'){console.log('使える操作は /save、/test、/exit です。');continue;}
     latest=null;
     latest=await run(input==='/test'?example:input);
   }catch(e){console.error('確認　'+safeText(e.message));}
 }
}
try{await main();}catch(e){console.error('\n停止　'+safeText(e.message));process.exitCode=1;}
finally{rl?.close();await rt?.close();}
