import {inspect} from './noah.mjs'
const wait=req=>new Promise((yes,no)=>{req.onsuccess=()=>yes(req.result);req.onerror=()=>no(req.error)})
const done=tx=>new Promise((yes,no)=>{tx.oncomplete=yes;tx.onabort=tx.onerror=()=>no(tx.error||Error('保存できません。'))})
async function database(){
 const request=indexedDB.open('eve-noah-local-v1',1)
 request.onupgradeneeded=()=>request.result.createObjectStore('jobs')
 return wait(request)
}
async function atomic(id,change){
 const db=await database()
 try{
  const tx=db.transaction('jobs','readwrite')
  const committed=done(tx);committed.catch(()=>{})
  const store=tx.objectStore('jobs'),current=await wait(store.get(id))
  const next=change(current)
  if(next===null)store.delete(id)
  else if(next!==current)store.put(next,id)
  await committed
  return next
 }finally{db.close()}
}
export const read=id=>atomic(id,x=>x)
export async function list(){
 const db=await database()
 try{return await wait(db.transaction('jobs').objectStore('jobs').getAllKeys())}
 finally{db.close()}
}
export async function forget(id){await atomic(id,()=>null)}
// Commit and recovery concern local copies only. No remote retries or background work.
export async function runOnce(id,fingerprint,execute,signal){
 if(!id||!fingerprint)throw Error('作業の識別子がありません。')
 const owner=crypto.randomUUID()
 const start=await atomic(id,old=>{
   if(old&&old.fingerprint!==fingerprint)throw Error('同じ番号の依頼が変更されています。')
   if(old?.state==='saved')return old
   if(old?.state==='running'&&Date.now()-old.updated<600000)throw Error('同じ作業が進行中です。')
   return {state:'running',owner,fingerprint,updated:Date.now()}
 })
 if(start.state==='saved'){inspect(start.value.artifacts,start.value.checks);return start.value}
 try{
   signal?.throwIfAborted()
   const value=await execute()
   signal?.throwIfAborted()
   inspect(value.artifacts,value.checks)
   await atomic(id,old=>{
     signal?.throwIfAborted()
     if(old?.owner!==owner)throw Error('作業が取り消されたか、別の実行に引き継がれました。')
     return {state:'saved',fingerprint,updated:Date.now(),value}
   })
   const saved=await read(id)
   if(saved?.state!=='saved'||saved.fingerprint!==fingerprint)throw Error('保存を確認できません。')
   inspect(saved.value.artifacts,saved.value.checks)
   return saved.value
 }catch(e){
   await atomic(id,old=>old?.owner===owner?{state:'interrupted',fingerprint,updated:Date.now()}:old)
   throw e
 }
}
