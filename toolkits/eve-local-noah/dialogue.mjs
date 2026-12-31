// This adapter edits a proposed job. It cannot run, undo, or authorize an action.
const system = 'Read the numbered tasks and the subsequent user messages in order. Classify ONLY the last message. Output one command: KEEP for no change or a negated cancellation, WAIT when the user has not decided, CLEAR to cancel all, DROP n to cancel task n, RESTORE n to reinstate task n. Use the original line number. Do not do the work.'
export function updateRequest(draft, update) {
  if (!draft.lines.length || !update.trim() || draft.updates.length >= 12) throw Error('依頼と変更内容を確認してください。変更は12回までです。')
  const rows = [...draft.lines.map((s,i)=>(i+1)+'. '+s), ...[...draft.updates,update].map(s=>'Update: '+s.replace(/[\r\n]/g,' '))]
  const command = ['KEEP','WAIT','CLEAR',...draft.lines.flatMap((_,i)=>['DROP '+(i+1),'RESTORE '+(i+1)])]
  const grammar = 'root ::= '+command.map(s=>JSON.stringify(s)).join(' | ')
  return {skill:'update', grammar, n_predict:24, prompt:'<|im_start|>system\n'+system+'<|im_end|>\n<|im_start|>user\n'+rows.join('\n').replaceAll('<|','< |')+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'}
}
// A clock time can cause ② to mark an explicit reminder request as a rule.
// Only permit its removal from the preview. This does not grant permission to run it.
export const removable=(d,i)=>Array.isArray(d.labels[i])||
 (d.labels[i]==='rule' && /(?:通知を設定して|リマインダーを入れて)[。！!]?$/u.test(d.lines[i]) &&
 !/禁止|ないで|しない|場合|なら|[「」『』]/u.test(d.lines[i]))
export function revised(draft, message, response) {
  const command = response.trim()
  if (!/^(?:KEEP|WAIT|CLEAR|(?:DROP|RESTORE) [1-9]\d?)$/.test(command)) throw Error('どの作業を変えるか特定できません。')
  const [verb,index] = command.split(' '), removed = new Set(draft.removed)
  const work = draft.labels.map((v,i)=>removable(draft,i)?i+1:null).filter(Boolean)
  if (index && !work.includes(+index)) throw Error('作業番号を確認してください。条件や禁止は自動で取り消しません。')
  if (verb==='CLEAR') for (const n of work) removed.add(n)
  if (verb==='DROP') removed.add(+index)
  if (verb==='RESTORE') removed.delete(+index)
  const waiting=verb==='WAIT'||(draft.waiting && verb==='KEEP')
  return {...draft,command,waiting,removed:[...removed],updates:[...draft.updates,message]}
}
export function active(draft) {
  if(draft.waiting) return []
  if(!draft.labels.some((v,i)=>Array.isArray(v)&&!draft.removed.includes(i+1))){
    // Preserve the existing phone planner's writing-only fallback for rule-only requests.
    return !draft.removed.length && draft.labels.includes('rule') ? draft.lines : []
  }
  return draft.lines.filter((_,i)=>!draft.removed.includes(i+1))
}
