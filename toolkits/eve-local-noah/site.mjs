// The normal Eve screen and its offline fallback use the same planner and the
// same browser worker. No fixture reader, simulated service or HTTP client here.
import { design, split, change, produce } from './pipeline.mjs'
import { active, localChange, removable, revised } from './dialogue.mjs'
import { deliver, encode, hash, inspect, pathOK } from './noah.mjs'
import { runOnce, list, forget, read } from './store.mjs'
import { weights } from './weights.mjs'
import { install } from './runtime.mjs'
export { active, removable }
export const updatePart = weights.update
export async function importParts(files, signal, progress) {
  if (!files.length || files.length>4 || new Set(files.map(f=>f.size)).size!==files.length)
    throw Error('端末のモデルを重複せずに選んでください。')
  await install(files,progress,signal)
}
export async function importUpdate(file, signal, progress) {
  if(file.size!==weights.update.bytes)throw Error('B-Dの完全なファイルを指定してください。')
  await install([file],progress,signal)
}
export async function planLocal(text,infer){
  if(!text.trim()||text.length>3000)throw Error('依頼を1〜3000文字で入力してください。')
  return design(split(text),infer)
}
export async function editLocal(draft,message,infer,model){
  if(!message.trim())throw Error('変更する作業を指定してください。')
  if(!model)return localChange(draft,message)
  return change(draft,message,infer)
}
export function toggleLocal(draft,num){
  const off=draft.removed.includes(num)
  return revised(draft,num+'番を'+(off?'戻して':'取り消して'),(off?'RESTORE ':'DROP ')+num)
}
export async function collectInput(files,body,fields,api,signal){
  const columns=fields.split(/[,，、\n]/u).map(f=>f.trim()).filter(Boolean)
  if(columns.length>6||new Set(columns).size!==columns.length)throw Error('項目を重複なしで6個まで指定してください。')
  if(files.length>32||files.reduce((n,f)=>n+f.size,0)>40*1024**2)throw Error('ファイルは32個、合計40 MiBまでです。')
  const source=Object.create(null),data={},texts=[body.trim()]
  for(const f of files){
    signal.throwIfAborted()
    if(!pathOK(f.name)||Object.hasOwn(source,f.name))throw Error('ファイル名が使えないか重複しています。')
    source[f.name]=new Uint8Array(await f.arrayBuffer())
    if(columns.length&&/\.(?:txt|csv|md)$/iu.test(f.name)){
      if(f.size>32000)throw Error('抽出する資料を短く分けてください。')
      texts.push(new TextDecoder('utf-8',{fatal:true}).decode(source[f.name]))
    }
  }
  if(files.length){
    data.files=files.map(f=>[f.name,f.name.split('.').pop().toLowerCase(),f.size])
    data.pdfs=files.filter(f=>/\.pdf$/iu.test(f.name)).map(f=>[f.name,null])
  }
  const context=texts.filter(Boolean).join('\n')
  if(columns.length&&!context)throw Error('項目を抜き出す本文かテキストファイルが必要です。')
  return {source,fields:columns,context,api,data}
}
const prefix=scope=>'site-v1-'+hash(encode(scope))+'-'
export const newId=scope=>prefix(scope)+Date.now()+'_'+crypto.randomUUID()
export async function historyLocal(scope){
  return (await list()).filter(k=>k.startsWith(prefix(scope))).sort().reverse()
}
export async function reopenLocal(scope,id,remove=false){
  if(!id.startsWith(prefix(scope)))throw Error('この会話の保存結果を選んでください。')
  if(remove){await forget(id);return null}
  const result=await read(id)
  if(result?.state!=='saved')throw Error('未完了の作業です。依頼と資料を確認してもう一度実行してください。')
  inspect(result.value.artifacts,result.value.checks)
  return result.value
}
export async function executeLocal(id,draft,input,infer,signal,temporary=false){
  const {source,...details}=input
  if(!active(draft).length)throw Error('保留中、または作業がありません。')
  const fingerprint=hash(encode(JSON.stringify([draft,details,Object.entries(source).map(([k,v])=>[k,hash(v)])])))
  const work=async()=>{
    const data={...details.data}
    if(/リストに.+を追加/u.test(active(draft).join('')))data.list=[]
    const lines=active(draft)
    const tableOnly=details.fields.length>0 && lines.length===1 &&
      /(?:一覧表|表|CSV)(?:にして|にまとめて|を作って|で出して)[。！!]?$/iu.test(lines[0]) &&
      !/要約|説明|報告|文章|解説|メール|送信|コード|添付|ZIP|PDF|翻訳|考察|分析|比較|さらに|加えて|それと/iu.test(lines[0])
    const {order,outputs}=await produce(draft,{...details,data,tableOnly},infer)
    signal.throwIfAborted()
    const value=await deliver({order,outputs,api:details.api,source,signal})
    const messages=[]
    if(order.extract&&!value.output.records)messages.push('原文で確認できる行がありませんでした。')
    if(order.roles.includes('image')&&!value.artifacts['image.svg'])messages.push('開ける画像を作れませんでした。')
    if(value.output.blocked.length||value.output.ops.some(x=>!x.ok))messages.push('実行できなかった操作があります。')
    if(!value.output.files.some(k=>k!=='sandbox/receipt.json'))messages.push('成果物はありません。資料と依頼を確認してください。')
    return {...value,messages}
  }
  if(temporary){
    const result=await work()
    signal.throwIfAborted()
    inspect(result.artifacts,result.checks)
    return result
  }
  return runOnce(id,fingerprint,work,signal)
}
