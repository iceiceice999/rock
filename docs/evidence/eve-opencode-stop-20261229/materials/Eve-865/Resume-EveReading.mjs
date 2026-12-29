import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=path.dirname(fileURLToPath(import.meta.url));
const work=path.join(root,'deep-reading');
const atomic=(p,v)=>{fs.mkdirSync(path.dirname(p),{recursive:true});const t=p+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(t,JSON.stringify(v,null,2));fs.renameSync(t,p);};
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const sourceFile=path.join(work,'verified-sources.json');
const sources=JSON.parse(fs.readFileSync(sourceFile,'utf8').replace(/^\uFEFF/,''));
const config=JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'OpenCode-RTX5080','eve-reading-config','opencode.json'),'utf8'));
const base=config.providers.local.settings.baseURL.replace(/\/$/,'');
const models=await fetch(base+'/models',{signal:AbortSignal.timeout(10000)}).then(r=>{if(!r.ok)throw Error('models HTTP '+r.status);return r.json();});
const available=models.data.map(m=>m.id);
const configured=config.model.split('/').slice(1).join('/');
const model=available.includes(configured)?configured:available.length===1?available[0]:null;
if(!model)throw Error('モデルIDを一意に確認できません');
console.log('ローカル接続 '+base+' モデル '+model);
let processed=0;
for(const source of sources){
 const image=path.join(root,source.localImage);
 if(hash(image)!==source.sha256)throw Error('原典画像のハッシュ不一致 '+source.id);
 const output=path.join(work,'units',source.id,'draft.json');
 const inputHash=crypto.createHash('sha256').update(JSON.stringify(source)).digest('hex');
 if(fs.existsSync(output)){
  const prev=JSON.parse(fs.readFileSync(output));
  if(prev.inputHash===inputHash&&prev.schemaValidated){console.log('保存済みを保持 '+source.id);continue;}
 }
 const run=path.join(work,'runs',source.id+'-'+Date.now());fs.mkdirSync(run,{recursive:true});
 const state={id:source.id,inputHash,sourceHash:source.sha256,status:'inference_running',model,endpoint:base,startedAt:new Date().toISOString(),output};
 atomic(path.join(run,'state.json'),state);
 let gpuBefore='';try{gpuBefore=execFileSync('nvidia-smi',['--query-gpu=name,utilization.gpu,memory.used','--format=csv,noheader'],{encoding:'utf8'}).trim();}catch{}
 const body={model,temperature:0.1,max_tokens:1800,stream:false,response_format:{type:'json_object'},chat_template_kwargs:{enable_thinking:false},messages:[
  {role:'system',content:'日本語で回答。与えた確認済みページの要点だけを根拠に、Eveへの応用仮説を作る。書籍の他ページ、コード統合、試験成功、学習完了は主張しない。必ずJSONオブジェクトのみ。キーは problem, principle, assumptions, uses, counterexample, testPlan, limitations。problemとprincipleは文字列。assumptionsとlimitationsは文字列配列。usesは {userProblem, eveUse, measure, avoidWhen} の配列。counterexampleは文字列。testPlanは自作の検証案の文字列配列。用途は提案であり実測済みと書かない。'},
  {role:'user',content:JSON.stringify(source)}]};
 atomic(path.join(run,'request.json'),body);
 let res;
 try{
  console.log('処理開始 '+source.id+' 紙面 '+source.printedPage+'ページ');
  const response=await fetch(base+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(180000)});
  res=await response.json();atomic(path.join(run,'response.json'),res);
  if(!response.ok)throw Error('推論 HTTP '+response.status);
  const choice=res.choices?.[0];if(choice?.finish_reason!=='stop')throw Error('未完の出力 '+choice?.finish_reason);
  const content=JSON.parse(choice.message.content);
  for(const key of ['problem','principle','counterexample'])if(typeof content[key]!=='string'||!content[key].trim())throw Error('必須文字列 '+key);
  for(const key of ['assumptions','limitations','testPlan'])if(!Array.isArray(content[key])||content[key].length===0||!content[key].every(x=>typeof x==='string'&&x.trim()))throw Error('必須配列 '+key);
  if(!Array.isArray(content.uses)||!content.uses.length||!content.uses.every(u=>['userProblem','eveUse','measure','avoidWhen'].every(k=>typeof u[k]==='string'&&u[k].trim())))throw Error('用途構造が不完全');
  let gpuAfter='';try{gpuAfter=execFileSync('nvidia-smi',['--query-gpu=name,utilization.gpu,memory.used','--format=csv,noheader'],{encoding:'utf8'}).trim();}catch{}
  const record={id:source.id,inputHash,source,model,endpoint:base,usage:res.usage,finishReason:choice.finish_reason,schemaValidated:true,status:'応用案生成済み・内容レビュー待ち',readingScope:'確認済みサンプルの指定ページのみ。全巻精読・実装・学習は未完',content,gpuBefore,gpuAfter,run,completedAt:new Date().toISOString()};
  atomic(output,record);atomic(path.join(run,'state.json'),{...state,status:'draft_saved',completedAt:record.completedAt});
  console.log('保存完了 '+source.id+' '+output);processed++;
 }catch(e){atomic(path.join(run,'state.json'),{...state,status:'failed',error:e.message});throw e;}
}
atomic(path.join(work,'worker-status.json'),{checkedAt:new Date().toISOString(),model,processedThisRun:processed,verifiedSourcePages:sources.length,next:'追加の本文または公開サンプルを判読し、ページと根拠をverified-sources.jsonへ登録。既存の確定成果は再生成しない。',trainingCompleted:false});
console.log('登録済みページの処理完了。本文未確認の本を精読済みにしていません。');
