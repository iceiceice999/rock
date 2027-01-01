import {android,downloadInAndroid} from './android-bridge.mjs'
// A separate, opt-in diagnostic. Only the byte-pinned synthetic set is accepted.
// Its simulated actions cannot run against the user's normal workspace.
import {zipSync} from 'fflate'
import {design,produce,split} from './pipeline.mjs'
import {hash,encode,deliver,inspect} from './noah.mjs'
import {available,openEngine,install} from './runtime.mjs'
import {weights} from './weights.mjs'
const setHash='84075dc863a1f82d8657a4163c3c3507324f207a2d840b365bc4af71db0dca5c'
const el=id=>document.getElementById(id)
const message=s=>el('status').textContent=s
const wait=req=>new Promise((ok,fail)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error)})
const json=v=>encode(JSON.stringify(v,null,2))
const key='./eve-evaluation-'+document.body.dataset.build
let items,engine,controller,link,db,versions
async function start(){
 const req=indexedDB.open(key,1)
 req.onupgradeneeded=()=>req.result.createObjectStore('cases')
 db=await wait(req)
 el('home').hidden=!android
 await summary()
}
async function store(id,v){
 const tx=db.transaction('cases','readwrite'),table=tx.objectStore('cases')
 if(v)table.put(v,id);else table.clear()
 await new Promise((ok,fail)=>{tx.oncomplete=ok;tx.onabort=()=>fail(tx.error)})
}
const get=id=>wait(db.transaction('cases').objectStore('cases').get(id))
async function summary(){
 const found=await available()
 versions=Object.fromEntries(found.map(k=>[k,weights[k].sha]))
 const count=await wait(db.transaction('cases').objectStore('cases').count())
 el('progress').value=count
 el('info').textContent=found.map(k=>weights[k].label).join(' ・ ')||'モデルを読み込んでください。'
 el('count').textContent=count+' / 100 件を保存'
 el('start').disabled=!!controller||!items||!['base','design','extract'].every(k=>found.includes(k))
 el('export').disabled=!count||!!controller
 el('reset').disabled=!count||!!controller
}
function bind(id,op,event='click'){
 el(id).addEventListener(event,async()=>{
   if(controller||!db)return
   controller=new AbortController()
   for(const e of document.querySelectorAll('input,button'))e.disabled=true
   el('stop').hidden=false;el('stop').disabled=false
   try{await op(controller.signal)}catch(e){message(controller.signal.aborted?'停止しました。保存済みの結果から続けられます。':e.message||String(e))}
   finally{controller=null;el('stop').hidden=true;for(const e of document.querySelectorAll('input,button'))e.disabled=false;await summary()}
 })
}
function sourceBytes(obj){
 return Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,Uint8Array.from(atob(v),c=>c.charCodeAt(0))]))
}
async function execute(item,signal){
 const {id,lines,input,source}=item
 const started=Date.now(),calls=[]
 const infer=async task=>{
   signal.throwIfAborted()
   message(id+'　'+({design:'② 設計',extract:'⑤ 抽出',base:'生成'}[task.skill]||task.skill))
   const t=Date.now(),result=await engine.infer(task,signal)
   calls.push({skill:task.skill,role:task.role,prompt:hash(encode(task.prompt)),raw:result,ms:Date.now()-t})
   return result
 }
 let order,outputs,value,error
 try{
  const fromUser=split(lines.join(' '))
  if(JSON.stringify(fromUser)!==JSON.stringify(lines))throw Error('依頼の区切りが一致しません。')
  const draft=await design(fromUser,infer)
  ;({order,outputs}=await produce(draft,input,infer))
  value=await deliver({order,outputs,source:sourceBytes(source),api:input.api,test:true,signal})
  inspect(value.artifacts,value.checks)
 }catch(e){signal.throwIfAborted();error=e.message||String(e)}
 signal.throwIfAborted()
 const result={id,started,ms:Date.now()-started,calls,order,value,error,versions,sourceSet:setHash}
 await store(id,result)
 const saved=await get(id)
 if(saved.id!==id||saved.ms!==result.ms)throw Error('読み戻し失敗')
 if(saved.value)inspect(saved.value.artifacts,saved.value.checks)
}
bind('models',async signal=>{
 await engine?.exit();engine=null
 await install([...el('models').files],message,signal)
 message('モデルを照合しました。')
},'change')
bind('input',async()=>{
 items=null
 const f=el('input').files[0]
 if(!f||f.size>1024*1024)throw Error('配布した100問のデータを指定してください。')
 const data=new Uint8Array(await f.arrayBuffer())
 if(hash(data)!==setHash)throw Error('元の100問と一致しません。')
 items=JSON.parse(new TextDecoder().decode(data))
 message('問題とテスト資料を照合しました。')
},'change')
bind('start',async signal=>{
 let wake,failed=0
 try{
  if(!engine){message('モデルの準備中です。');engine=await openEngine()}
  try{wake=await navigator.wakeLock?.request('screen')}catch{}
  for(const item of items){
   signal.throwIfAborted()
   if(!await get(item.id))await execute(item,signal)
   const result=await get(item.id)
   if(result.error)failed++
   await summary()
   if(result.error&&failed>=3)throw Error('3件で処理に失敗しました。端末と入力を確認してください。'+result.error)
  }
  message('検査を終了しました。処理エラー '+failed+' 件。完了数は正解数ではありません。')
 }finally{await wake?.release()}
})
bind('export',async()=>{
 const files={},records=[]
 for(const id of (await wait(db.transaction('cases').objectStore('cases').getAllKeys())).sort()){
  const {value,...record}=await get(id)
  if(value){
    inspect(value.artifacts,value.checks)
    for(const [name,bytes] of Object.entries(value.artifacts))files[id+'/'+name]=bytes
    record.checks=value.checks;record.output=value.output
  }
  records.push(record)
 }
 files['run.json']=json({build:document.body.dataset.build,sourceSet:setHash,environment:navigator.userAgent,records})
 const a=el('download')
 if(link)URL.revokeObjectURL(link)
 const blob=new Blob([zipSync(files)],{type:'application/zip'})
 link=URL.createObjectURL(blob);downloadInAndroid(a,blob,message)
 a.href=link;a.hidden=false;a.click()
})
bind('reset',async()=>{if(confirm('この検査の記録だけを消しますか？')){await store(null,null);el('download').hidden=true;message('検査記録を消しました。')}})
el('stop').onclick=()=>controller?.abort()
start().catch(e=>message(e.message))
