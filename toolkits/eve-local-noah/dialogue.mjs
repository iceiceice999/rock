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

// An explicit local shortcut remains available if the optional adapter has
// not been installed. Ambiguous language never acquires an inferred target.
export function explicitChange(draft,raw) {
  const text=raw.normalize('NFKC').trim().replace(/[。.!！]+$/u,'').replace(/\s+/gu,'').replace(/^(?:やっぱり|やっぱ|では)/u,'')
  if(!text || draft.updates.length>=12)return null
  if(/^(?:いったん|一旦|今は|全部|すべて)?(?:保留|保留にして|保留して|待って|ちょっと待って)$/u.test(text))return 'WAIT'
  if(/^(?:何も変えないで|変更なし|そのままで|取り消さないで|キャンセルしないで)$/u.test(text))return 'KEEP'
  if(/^(?:全部|すべて|全て|全作業)(?:を)?(?:やめて|取り消して|取り消す|キャンセルして|中止して)$/u.test(text))return 'CLEAR'
  const m=text.match(/^(.{1,35}?)(?:だけ|を|だけを)?(取り消して|取り消す|キャンセルして|外して|やめて|除いて|戻して|復活して|元に戻して)$/u)
  if(!m)return null
  const target=m[1].replace(/(?:の作業|の依頼)$/u,''),num=target.match(/^(?:第)?([1-9]\d?)(?:番目|番|つ目|件目)$/u)
  const returnTask=/戻して|復活して/u.test(m[2])
  const matches=draft.lines.flatMap((line,i)=>{
    const n=i+1
    if(!removable(draft,i)||draft.removed.includes(n)!==returnTask)return []
    const matchesTarget=num?+num[1]===n:target.length>=2&&!/[「」『』“”"'?？、,]/u.test(target)&&line.normalize('NFKC').includes(target)
    return matchesTarget?[n]:[]
  })
  return matches.length===1?(returnTask?'RESTORE ':'DROP ')+matches[0]:null
}
export function localChange(draft,text){
  const c=explicitChange(draft,text)
  if(!c)throw Error('対象を一つに絞れません。「2番を取り消して」のように番号で指定してください。')
  return {...revised(draft,text,c),method:'local'}
}
