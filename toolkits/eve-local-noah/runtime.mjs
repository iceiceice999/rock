import {browserModelStore} from '../noah-llm-trial/store.mjs'
import {createSha256} from '../../lib/noah-model-fetch.mjs'
import {weights} from './weights.mjs'
const local=new Map()
const roles=['design','extract','update']
export const selection=skill=>roles.map((role,id)=>({id,scale:Number(skill===role)}))
export async function available() {
 const keys=[]
 for(const [key,part] of Object.entries(weights)){
  if(local.has(key)){keys.push(key);continue}
  const store=await browserModelStore(part.sha)
  if(await store.verified()&&await store.size()===part.bytes)keys.push(key)
 }
 return keys
}
export async function install(files,progress,signal) {
 for (const file of files){
  const entry=Object.entries(weights).find(([,w])=>w.bytes===file.size)
  if(!entry)throw Error('ファイルのサイズが一致しません。'+file.name)
  const [key,w]=entry,hash=createSha256()
  const block=4*1024*1024
  for(let at=0;at<file.size;at+=block){
    signal?.throwIfAborted()
    hash.update(new Uint8Array(await file.slice(at,at+block).arrayBuffer()))
    progress(w.label+'を照合中 '+Math.round(100*Math.min(at+block,file.size)/file.size)+'%')
  }
  if(hash.hex()!==w.sha)throw Error(w.label+'の内容が登録版と違います。')
  const store=await browserModelStore(w.sha)
  if(await store.verified()&&await store.size()===w.bytes) continue
  await store.reset()
  let stamp
  for(let at=0;at<file.size;at+=block){
    signal?.throwIfAborted()
    await store.append(at,new Uint8Array(await file.slice(at,at+block).arrayBuffer()))
    if(!at)stamp=await store.stamp()
    progress(w.label+'を端末に保存中 '+Math.round(100*Math.min(at+block,file.size)/file.size)+'%')
  }
  if(!await store.markVerified(stamp,w.bytes))throw Error('モデルを保存できませんでした。')
  local.set(key,file)
 }
}
export async function removeWeights(){
 local.clear()
 for(const w of Object.values(weights)) await (await browserModelStore(w.sha)).reset()
}
async function asset(name){
 const inline=document.getElementById('embedded-'+name)
 if(inline){
   const encoded=inline.textContent,blocks=[]
   for(let i=0;i<encoded.length;i+=262144){
     const chunk=atob(encoded.slice(i,i+262144)),out=new Uint8Array(chunk.length)
     for(let j=0;j<chunk.length;j++)out[j]=chunk.charCodeAt(j)
     blocks.push(out)
   }
   return URL.createObjectURL(new Blob(blocks,{type:name.endsWith('.wasm')?'application/wasm':'text/javascript'}))
 }
 const response=await fetch('./'+name,{credentials:'omit',redirect:'error'})
 if(!response.ok)throw Error('端末用の実行ファイルがありません。')
 return URL.createObjectURL(await response.blob())
}
export async function openEngine(){
 const loaded=await available()
 if(!['base','design','extract'].every(k=>loaded.includes(k)))throw Error('共通モデルと②・⑤を読み込んでください。')
 const enabled=roles.filter(k=>loaded.includes(k))
 const files=await Promise.all(['base',...enabled].map(async key=>local.get(key)||await (await browserModelStore(weights[key].sha)).blob()))
 const urls=[]
 let engine
 try{
   for(const name of ['engine.js','wllama.wasm','wllama-compat.wasm'])urls.push(await asset(name))
   const runtime=await import(/* @vite-ignore */ urls[0])
   engine=new runtime.Wllama({default:urls[1]},{logger:runtime.LoggerWithoutDebug,suppressNativeLog:true,cacheManager:{}})
   engine.setCompat({wasm:urls[2]})
   await engine.loadModel([files[0]],{n_ctx:2048,n_batch:64,n_threads:1,n_gpu_layers:0,
    lora_adapters:files.slice(1).map(blob=>({blob,scale:0})),lora_init_without_apply:true})
 }catch(e){await engine?.exit().catch(()=>{});throw e}
 finally{urls.forEach(url=>URL.revokeObjectURL(url))}
 let working=false
 return {
  exit:()=>engine.exit(),
  async infer({skill,prompt,grammar,n_predict,stop},signal){
   signal?.throwIfAborted()
   if(!loaded.includes(skill))throw Error('この担当のモデルがありません。')
   if(working||!Object.hasOwn(weights,skill))throw Error('担当を切り替えられません。')
   working=true
   try{
    if((await engine.tokenize(prompt)).length+n_predict+20>2048)throw Error('資料か依頼を短く分けてください。')
    const result=await engine.createCompletion({prompt,grammar,temperature:0,seed:1,max_tokens:n_predict,stop,lora:selection(skill).slice(0,enabled.length),abortSignal:signal})
    signal?.throwIfAborted()
    return result.choices[0]?.text||''
   }finally{working=false}
  }
 }
}
