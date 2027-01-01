import {DatabaseSync} from 'node:sqlite'
import {readFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {homedir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {createHash,randomUUID} from 'node:crypto'
import {ids,examples,names,canonical,execute} from './agents.mjs'
export function localModels(ports,signal){
 return async ({model,prompt,schema})=>{
  const port=Object.hasOwn(ports,model)&&ports[model]
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('未登録の端末内モデルです')
  const url='http://127.0.0.1:'+port+'/v1/'
  const opts={redirect:'error',signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(180000)])}
  const info=await fetch(url+'models',opts)
  if(!info.ok||!(await info.json()).data?.some(m=>m.id===model))throw Error('準備済みモデルと指定版が一致しません')
  const response=await fetch(url+'chat/completions',{...opts,method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({model,...(schema?{response_format:{type:'json_object',schema}}:{}),messages:[{role:'user',content:prompt}],temperature:0,max_tokens:1100,stream:false})})
  if(!response.ok)throw Error('ローカル推論の応答 '+response.status)
  const reply=await response.json(),choice=reply.choices?.[0]
  if(reply.model!==model)throw Error('model_mismatch')
  if(choice?.message?.refusal||choice?.finish_reason==='content_filter')throw Error('refusal')
  if(choice?.finish_reason!=='stop')throw Error('incomplete_'+(choice?.finish_reason||'unknown'))
  if(!choice?.message?.content?.trim())throw Error('empty')
  return {text:choice.message.content,model}
 }
}
export function openStore(file){
 const db=new DatabaseSync(file)
 db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS jobs (key TEXT PRIMARY KEY, agent TEXT, digest TEXT, started TEXT, report TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS busy ON jobs(agent) WHERE report IS NULL;
 CREATE TABLE IF NOT EXISTS agents (id TEXT PRIMARY KEY, snapshot TEXT);
 CREATE TABLE IF NOT EXISTS inbox (seq INTEGER PRIMARY KEY, agent TEXT, event TEXT, payload TEXT, UNIQUE(agent,event));`)
 function atomic(fn){
  db.exec('BEGIN IMMEDIATE')
  try{const value=fn();db.exec('COMMIT');return value}catch(e){db.exec('ROLLBACK');throw e}
 }
 return {
 close:()=>db.close(),
 inbox:()=>db.prepare('SELECT * FROM inbox ORDER BY seq DESC LIMIT 100').all().map(x=>({...x,payload:JSON.parse(x.payload)})),
 history:()=>db.prepare("SELECT key,agent,started,json_extract(report,'$.result.status') AS status FROM jobs ORDER BY rowid DESC LIMIT 100").all(),
 get:key=>db.prepare('SELECT * FROM jobs WHERE key=?').get(key),
 abandon:key=>db.prepare("UPDATE jobs SET report=? WHERE key=? AND report IS NULL").run(JSON.stringify({runId:key,result:{status:'blocked',reason:'abandoned_unknown'}}),key).changes,
 async run(id,input,key=randomUUID(),options={}){
  if(!ids.includes(id)||!key||key.length>160)throw Error('実行IDまたは担当が不正です')
  const digest=createHash('sha256').update(canonical([id,input])).digest('hex')
  const now=options.now||new Date().toISOString()
  const prior=atomic(()=>{
   const previous=this.get(key)
   if(previous){
    if(previous.digest!==digest)throw Error('同一実行IDの内容が変わりました')
    if(!previous.report)throw Error('処理中または前回結果が不明です。自動再送しません')
    return JSON.parse(previous.report)
   }
   if(db.prepare('SELECT key FROM jobs WHERE agent=? AND report IS NULL').get(id))throw Error('前回の処理を確認してください')
   db.prepare('INSERT INTO jobs VALUES(?,?,?,?,NULL)').run(key,id,digest,now)
  })
  if(prior)return prior
  const snapshot=JSON.parse(db.prepare('SELECT snapshot FROM agents WHERE id=?').get(id)?.snapshot||'{}')
  let data
  try{
   data=await execute(id,input,snapshot,{now,runId:key,infer:options.infer})
  }catch(e){
   data={id,runId:key,at:now,state:snapshot,result:{status:'failed',reason:e.message}}
  }
  const {state,...report}=data
  return atomic(()=>{
   if(!db.prepare('UPDATE jobs SET report=? WHERE key=? AND report IS NULL').run(JSON.stringify(report),key).changes)throw Error('破棄済みの実行です')
   db.prepare('INSERT OR REPLACE INTO agents VALUES(?,?)').run(id,JSON.stringify(state))
   if(['10','11'].includes(id)&&!['failed','blocked'].includes(report.result.status)){
    for(const n of report.result.notifications||[])db.prepare('INSERT OR IGNORE INTO inbox(agent,event,payload) VALUES(?,?,?)').run(id,n.id,JSON.stringify(n))
   }
   return report
  })
 }}
}
async function main(){
 process.umask(0o077)
 const [cmd,id,file,key]=process.argv.slice(2)
 if(cmd==='list')return Object.fromEntries(ids.map((x,i)=>[x,names[i]]))
 if(cmd==='example'&&ids.includes(id))return examples[id]
 const dir=resolve(process.env.EVE_HOME||join(homedir(),'.eve-eleven'))
 mkdirSync(dir,{recursive:true,mode:0o700})
 const db=openStore(join(dir,'records.db'))
 try{
  if(cmd==='history')return db.history()
  if(cmd==='get')return JSON.parse(db.get(id)?.report||'null')
  if(cmd==='abandon')return {abandoned:db.abandon(id)}
  if(cmd==='inbox')return db.inbox()
  if(cmd==='run'&&file){
   const input=JSON.parse(readFileSync(file==='-'?0:file,'utf8'))
   const opt=process.env.EVE_PORTS?{infer:localModels(JSON.parse(process.env.EVE_PORTS))}:{}
   const report=await db.run(id,input,key,opt)
   if(['failed','blocked'].includes(report.result.status))process.exitCode=2
   return report
  }
  if(cmd==='tick'||cmd==='watch'){
   do{
    const now=new Date().toISOString()
    for(const a of ['08','11']){
     const record=await db.run(a,{action:'tick'},a+'-'+now.slice(0,16),{now})
     if(cmd==='tick'||record.result.notifications?.length)console.log(JSON.stringify(record))
    }
    if(cmd==='watch')await new Promise(r=>setTimeout(r,60000))
   }while(cmd==='watch')
   return
  }
  throw Error('node cli.mjs list | example 01 | run 01 input.json [runId] | history | get ID | inbox | tick | watch | abandon ID')
 }finally{db.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().then(x=>{if(x!==undefined)console.log(JSON.stringify(x,null,2))}).catch(e=>{console.error(e.message);process.exitCode=1})
