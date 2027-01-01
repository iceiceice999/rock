import * as workflow from './workflow.mjs'
import * as evidence from './evidence.mjs'
import * as ledger from './ledger.mjs'
import * as schedule from './schedule.mjs'
export const names=['工程の継続','設計モデル比較','会議メモから担当表','公開資料の照合','中断作業の引き継ぎ','報酬と入金の照合','Dove 応募案の比較','X 予約の予行演習','公開告知の整理','mii 見守り','毎週のリマインド']
export const ids=names.map((_,i)=>String(i+1).padStart(2,'0'))
const modules=[workflow,workflow,workflow,evidence,evidence,ledger,evidence,schedule,evidence,schedule,schedule]
export const examples=Object.assign({},...modules.map(m=>m.examples))
export const help={...schedule.help}
export function validate(x,depth=0){
 if(depth>32)throw Error('入力の階層が深すぎます')
 if(x&&typeof x==='object')for(const [k,v] of Object.entries(x)){
   if(['__proto__','prototype','constructor'].includes(k))throw Error('使用できない項目名です')
   validate(v,depth+1)
 }
 if(typeof x==='number'&&!Number.isFinite(x))throw Error('数値を確認してください')
}
export function canonical(x){
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']'
 if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}'
 return JSON.stringify(x)
}
export async function execute(id,input,state,ctx){
 if(!ids.includes(id)||!input||typeof input!=='object'||Array.isArray(input))throw Error('対象と入力を確認してください')
 validate(input)
 const draft=structuredClone(state)
 const result=await modules[ids.indexOf(id)].run(id,structuredClone(input),draft,ctx)
 if(!['done','partial','failed','pending','blocked'].includes(result?.status))throw Error('結果の状態が不正です')
 if (id==='01'||id==='02'||id==='03') delete result.state
 validate(draft)
 return {id,runId:ctx.runId,at:ctx.now,result,state:['failed','blocked'].includes(result.status)?state:draft}
}
