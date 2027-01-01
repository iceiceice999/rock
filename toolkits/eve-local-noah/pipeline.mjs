import {phoneGrammar,phoneLines,phonePrompt,readPhoneLabels,buildPhonePlan} from '../../lib/eve-phone.ts'
import {extractGrammar,extractPrompt,readExtract} from '../../lib/eve-extract.ts'
import {demos,assignments} from './assign.mjs'
import {active,revised,updateRequest} from './dialogue.mjs'

// Keep punctuation inside quoted examples, preserving the numbered input boundaries.
const punctuation='。！？!?；;.'
const shield=s=>s.replace(/[。！？!?；;.]+/gu,m=>[...m].map(c=>String.fromCharCode(0xe000+punctuation.indexOf(c))).join(''))
const restore=s=>s.replace(/[\ue000-\ue007]/gu,c=>punctuation[c.charCodeAt(0)-0xe000])
export function split(raw) {
 if (/[\ue000-\ue007]/u.test(raw)) throw Error('特殊文字を取り除いてください。')
 return phoneLines(raw.replace(/「[^」]*」|『[^』]*』|“[^”]*”|"[^"]*"/gu,shield)).map(restore)
}
function masked(lines) {
 if (!lines.length || lines.length>20 || lines.some(s=>!s.trim() || /[\ue000-\ue007]/u.test(s))) throw Error('依頼を1〜20文で入力してください。')
 const raw=lines.map(s=>shield(s.slice(0,-1))+s.slice(-1)).join('\n')
 if (JSON.stringify(phoneLines(raw).map(restore))!==JSON.stringify(lines)) throw Error('文の区切りを確認してください。')
 return raw
}
export function planRequest(lines) {
 const input=masked(lines)
 const prompt=restore(phonePrompt(input)).replace('<|im_end|>', '\n'+demos+'<|im_end|>')
 return {skill:'design',prompt,grammar:phoneGrammar(input),n_predict:400}
}
export function plan(lines,answer) {
 const raw=masked(lines),labels=readPhoneLabels(raw,answer)
 const agents=JSON.parse(restore(JSON.stringify(buildPhonePlan(raw,labels).agents)))
 return {lines,labels,agents,roles:[...new Set(agents.map(a=>a.work))],
    bans:lines.filter((_,i)=>labels[i]==='no'),rules:lines.filter((_,i)=>labels[i]==='rule')}
}
export async function design(lines,infer) {
 return {...plan(lines,await infer(planRequest(lines))),updates:[],waiting:false,removed:[]}
}
export async function change(draft,update,infer) {
 const answer=await infer(updateRequest(draft,update))
 return revised(draft,update,answer)
}
export function prepareJob(base,{context='',fields=[],data={}}={}) {
 const text=[context,...Object.entries(data).flatMap(([k,v])=>Array.isArray(v)&&v.some(Array.isArray)?v.map(t=>k+' '+JSON.stringify(t)):k+' '+JSON.stringify(v))].join('\n')
 const item={...base,context,data}
 if(fields.length && text && base.roles.some(x=>['search','write','chores'].includes(x))) {
    item.extract={ask:{find:base.lines.join(''),fields},text}
 }
 return item
}
export function extraction(job) {
 const {ask,text}=job.extract
 return {skill:'extract',prompt:extractPrompt(ask,text),grammar:extractGrammar(ask),n_predict:256}
}
export function evidence(job,answer) {
 if(!job.extract) return {...job,evidence:null}
 const {ask,text}=job.extract
 try{return {...job,evidence:readExtract(ask,text,answer)}}
 catch{return {...job,evidence:{rows:[],missing:ask.fields.length,error:'invalid'}}}
}
// A fresh plan for the remaining work preserves constraints and cannot restore a removed task.
export async function produce(draft,input,infer) {
 const lines=active(draft)
 if(!lines.length) {
   if(!draft.updates.length&&draft.labels.every(v=>v==='no'))return {order:prepareJob(draft,input),outputs:{}}
   throw Error('保留中、または実行対象がありません。')
 }
 const base=draft.removed.length?await design(lines,infer):draft
 const job=prepareJob(base,input)
 if(!job.roles.length)throw Error('実行する作業を教えてください。')
 const order=evidence(job,job.extract?await infer(extraction(job)):null)
 const outputs={}
 // For an explicit table-only request, the grounded rows are the entire
 // deliverable. A second free-form answer can contradict the verified cells.
 for (const task of assignments(order,input.api)) {
   if(input.tableOnly && job.extract && (task.role==='text'||task.role==='action'))continue
   outputs[task.role]=await infer(task)
 }
 return {order,outputs}
}
