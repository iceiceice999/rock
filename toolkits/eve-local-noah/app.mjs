import {android,downloadInAndroid,embeddedModels} from './android-bridge.mjs'
import {weights} from './weights.mjs'
import {install,available,openEngine,removeWeights} from './runtime.mjs'
import {design,change,split,produce} from './pipeline.mjs'
import {active,revised,removable,localChange} from './dialogue.mjs'
import {read,list,forget,runOnce} from './store.mjs'
import {deliver,encode,hash,inspect,pathOK} from './noah.mjs'
import {classify} from './policy.mjs'

const el=id=>document.getElementById(id)
const elem=(tag,text)=>{const item=document.createElement(tag);item.textContent=text;return item}
let activeRun,engine,draft,jobId,ready=false,canChange=false
const urls=[]
const note=(text,error=false)=>{el('status').textContent=text;el('status').classList.toggle('error',error)}
function controls(){
 const busy=!!activeRun
 for(const element of document.querySelectorAll('button,input,textarea'))element.disabled=busy
 el('stop').hidden=!busy;el('stop').disabled=false
 el('plan').disabled=busy||!ready
 el('run').disabled=busy||!draft||!active(draft).length
 el('change').disabled=busy||!draft
 el('update').disabled=busy||!draft
}
function bind(id,fn,event='click'){
 el(id).addEventListener(event,async()=>{
  if(activeRun)return
  const controller=new AbortController()
  activeRun=controller
  controls()
  note('')
  try{await fn(controller.signal)}
  catch(e){note(controller.signal.aborted?'停止しました。原本は変更していません。':e.message||'処理を完了できませんでした。',true)}
  finally{activeRun=null;controls()}
 })
}
async function showModels(){
 const found=await available()
 ready=['base','design','extract'].every(k=>found.includes(k))
 canChange=found.includes('update')
 el('update').placeholder=canChange?'例　通知だけ取り消して':'例　2番を取り消して'
 el('parts').replaceChildren(...Object.entries(weights).map(([key,w])=>{
    const part=elem('div',w.label+'　'+w.name)
    if(found.includes(key))part.className='ok'
    return part
 }))
 el('amount').textContent=found.length+' / 4'
 el('setup').open=!ready
 if(ready&&!canChange)el('amount').textContent='3 / 4　番号で変更可'
 controls()
}
function present(){
 const live=active(draft)
 el('manualNote').textContent=canChange?'作業ごとに除外・復活を選ぶか、変更内容を下に入力できます。':'番号・項目名で変更できます。B-Dは未接続です。'
 el('lines').replaceChildren(...draft.lines.map((line,i)=>{
    const label=draft.labels[i],tag=label==='rule'?'条件':label==='no'?'禁止':'作業'
    const item=elem('li',tag+'　'+line)
    const off=draft.removed.includes(i+1)
    if(off)item.className='removed'
    if(removable(draft,i)){
      const toggle=elem('button',off?'作業を戻す':'この作業を除く')
      toggle.className='edit-line'
      toggle.setAttribute('aria-label',(i+1)+'番の'+toggle.textContent)
      toggle.onclick=()=>{
        if(activeRun)return
        const command=(off?'RESTORE ':'DROP ')+(i+1)
        draft=revised(draft,(i+1)+'番の作業を'+(off?'戻して。':'取り消して。'),command)
        jobId=Date.now()+'_'+crypto.randomUUID()
        present();controls();note('手動で変更しました。')
      }
      item.append(toggle)
    }
    return item
 }))
 const relevant=draft.labels.flatMap((v,i)=>Array.isArray(v)&&!draft.removed.includes(i+1)?v:[])
 el('roles').textContent=!relevant.length&&live.length?'文章のみ。操作は実行しません。':[...new Set(draft.agents.filter(a=>relevant.includes(a.work)).map(a=>a.role))].join('・')
 el('compose').hidden=true;el('preview').hidden=false
 el('changeResult').textContent=draft.waiting?'保留中です。依頼を編集して再開できます。':!live.length?'実行する作業はありません。':
   draft.command==='KEEP'?'変更していません。意図と違うときは依頼を編集してください。':
   draft.command?'取消線のない作業だけを実行します。':''
}
async function inputs(){
 const fields=el('fields').value.split(/[,，、\n]/u).map(x=>x.trim()).filter(Boolean)
 if(fields.length>6||new Set(fields).size!==fields.length)throw Error('項目は重複なしで6個までです。')
 const data=JSON.parse(el('data').value.trim()||'{}')
 if(!data||Array.isArray(data)||typeof data!=='object')throw Error('補足データの形式を確認してください。')
 const source=Object.create(null),files=[...el('files').files]
 if(files.length>32||files.reduce((n,f)=>n+f.size,0)>40*1024**2)throw Error('ファイルは32個、合計40 MiB以下にしてください。')
 for(const f of files){
    if(!pathOK(f.name)||Object.hasOwn(source,f.name))throw Error('ファイル名が重複しているか使用できません。')
    source[f.name]=new Uint8Array(await f.arrayBuffer())
 }
 if(files.length){
   data.files=files.map(f=>[f.name,f.name.split('.').pop().toLowerCase(),f.size])
   data.pdfs=files.filter(f=>/\.pdf$/i.test(f.name)).map(f=>[f.name,null])
 }
 const txt=files.filter(f=>/\.(?:txt|csv|md)$/i.test(f.name))
 let context=el('context').value
 if(txt.length&&fields.length){
   if(txt.some(f=>f.size>32000))throw Error('抽出する資料は短く分けてください。')
   context=[context,...await Promise.all(txt.map(f=>f.text()))].filter(Boolean).join('\n')
 }
 if(fields.length&&!context)throw Error('抜き出す資料の本文かテキストファイルを追加してください。')
 if(!data.list&&/リストに.+を追加/.test(el('request').value)) data.list=[]
 return {context,fields,api:el('api').value,data,source}
}
async function infer(task){
 const signal=activeRun.signal
 if(!engine){note('端末内でモデルを開いています…');engine=await openEngine()}
 signal.throwIfAborted()
 note(({design:'② 依頼を設計しています',extract:'⑤ 資料と照合しています',update:'B-D 変更する作業を確認しています',base:'成果物を作成しています'})[task.skill])
 return engine.infer(task,signal)
}
function clearResult(){
 for(const url of urls.splice(0))URL.revokeObjectURL(url)
 el('tablePreview').replaceChildren();el('downloads').replaceChildren();el('answer').textContent='';el('result').hidden=true
}
function show(value){
 clearResult();inspect(value.artifacts,value.checks)
 const {files,ops,blocked}=value.output
 if(value.artifacts['records.json'])previewTable(value.artifacts['records.json'])
 const notices=[]
 if(!files.length)notices.push('保存できる出力がありません。')
 if(blocked.length)notices.push('許可していない操作を除外しました。')
 if(ops.some(x=>!x.ok)||(!ops.length&&files.includes('sandbox/receipt.json')&&!value.output.records))notices.push('依頼された操作の一部または全部を実行できませんでした。')
 if(value.warnings?.length)notices.push(...value.warnings)
 if(files.length)notices.push('保存後に内容の一致を確認しました。依頼に合うかファイルを開いて確認してください。')
 el('summary').textContent=notices.join(' ')
 for(const name of files){
    const b=value.artifacts[name],a=elem('a',name.replace(/^sandbox\/result\//,'')+' を保存')
    const blob=new Blob([b],{type:'application/octet-stream'})
    a.href=URL.createObjectURL(blob);urls.push(a.href);downloadInAndroid(a,blob,note)
    a.download=name.split('/').pop();el('downloads').append(a)
    if(name==='answer.txt')el('answer').textContent=new TextDecoder().decode(b)
 }
 el('result').hidden=false;el('compose').hidden=true;el('preview').hidden=true
}
async function history(){
 el('jobs').replaceChildren()
 for(const id of (await list()).sort().reverse()){
   const row=elem('div',new Date(Number(id.split('_')[0])).toLocaleString('ja-JP'))
   const load=elem('button','保存結果を開く'),del=elem('button','この記録を消す')
   load.className='light';del.className='quiet'
   load.onclick=async()=>{
     const r=await read(id)
     if(r?.state!=='saved')return note('未保存です。原本への操作は行っていません。',true)
     try{show(r.value);note('保存済みの結果を開きました。')}catch(e){note(e.message,true)}
   }
   del.onclick=async()=>{if(confirm('この端末から記録を削除しますか？')){await forget(id);await history()}}
   row.append(load,del);el('jobs').append(row)
 }
 if(!el('jobs').childElementCount)el('jobs').append(elem('p','保存した作業はまだありません。'))
}
if(android){
 el('unpack').hidden=false
 el('androidTest').hidden=false
 bind('unpack',async signal=>{
   try{
     await engine?.exit();engine=null
     await embeddedModels(weights,install,note,signal,available)
     note('内蔵モデルの準備ができました。')
   }finally{await showModels()}
 })
}
bind('models',async signal=>{
 try{
   const files=[...el('models').files]
   const storage=await navigator.storage?.estimate?.()
   const existing=await available()
   const required=files.reduce((n,f)=>n+(existing.some(k=>weights[k].bytes===f.size)?0:f.size),0)
   if(storage?.quota&&storage.quota-storage.usage<required)throw Error('端末の保存容量が足りません。空きを増やしてください。')
   await engine?.exit();engine=null
   await install(files,note,signal)
   await navigator.storage?.persist?.().catch(()=>{})
   note('選択したファイルを照合しました。')
 }
 finally{el('models').value='';await showModels()}
},'change')
bind('clearModels',async()=>{
 if(!confirm('このブラウザの共有モデル4個を削除しますか？ Eveの別の画面でも再準備が必要になる場合があります。'))return
 await engine?.exit();engine=null;await removeWeights();await showModels();note('削除しました。')
})
el('files').onchange=()=>el('names').textContent=[...el('files').files].map(f=>f.name).join('、')
bind('plan',async()=>{
 const lines=split(el('request').value)
 if(!lines.length)throw Error('依頼を入力してください。')
 const input=await inputs()
 draft=await design(lines,infer)
 jobId=Date.now()+'_'+crypto.randomUUID()
 const policy=classify({...draft,data:input.data})
 present()
 note(policy.blocked.length?'この端末で対応できない操作があります。':'内容を確認してください。')
})
bind('change',async()=>{
 draft=canChange?await change(draft,el('update').value,infer):localChange(draft,el('update').value)
 jobId=Date.now()+'_'+crypto.randomUUID()
 el('update').value='';present();note(canChange?'B-Dで変更を確認しました。':'端末の規則で変更を確認しました。')
})
bind('run',async signal=>{
 const input=await inputs()
 const identity=hash(encode(JSON.stringify({draft,...input,source:Object.entries(input.source).map(([k,b])=>[k,hash(b)])})))
 const value=await runOnce(jobId,identity,async()=>{
   const {order,outputs}=await produce(draft,input,infer)
   note('⑥ 処理を確認し、ノアがこの端末で実行しています。')
   const v=await deliver({order,outputs,source:input.source,api:input.api,signal})
   v.warnings=[]
   if(order.extract&&!v.output.records)v.warnings.push('資料に一致する抽出結果を確認できませんでした。')
   if(order.roles.includes('image')&&!v.artifacts['image.svg'])v.warnings.push('安全に開ける画像を作成できませんでした。')
   return v
 },signal)
 show(value);note('');await history()
})
function edit(){clearResult();el('preview').hidden=true;el('compose').hidden=false;el('update').value='';draft=null;jobId=null}
bind('back',edit)
bind('again',()=>{edit();for(const id of ['request','context','fields','data','api','files'])el(id).value='';el('names').textContent=''})
el('stop').onclick=()=>{activeRun?.abort();note('停止処理中です。')}
controls()
Promise.all([showModels(),history()]).catch(()=>note('このブラウザでは端末保存を利用できません。通常のブラウザ画面で開いてください。',true))
if(location.protocol==='file:'&&!el('embedded-engine.js')){note('このファイルの直接起動には対応していません。準備手順から開いてください。',true)}
if(!android&&!el('embedded-engine.js')&&/^https?:$/.test(location.protocol)&&'serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>note('オフライン用の画面を保存できませんでした。',true))
for(const button of document.querySelectorAll('[data-preset]')){
 button.onclick=()=>{
   if(activeRun)return
   const mode=button.dataset.preset
   const options={
    table:['この資料から指定した項目を抜き出して表にして。','資料と、表にする項目名を入力してください。'],
    pdf:['このPDFをファイル名順に結合して。','結合したいPDFを複数選んでください。'],
    zip:['このファイルを一つのZIPにまとめて。','まとめるファイルを選んでください。']
   }
   if(el('request').value.trim()&&!confirm('依頼文を入れ替えますか？ 選択した資料と入力済みの項目は残ります。'))return
   el('request').value=options[mode][0]
   el('materials').open=true
   note(options[mode][1])
   el(mode==='table'?'context':'files').focus()
 }
}
function previewTable(bytes){
 const rows=JSON.parse(new TextDecoder().decode(bytes))
 if(!rows.length)return
 const columns=Object.keys(rows[0].fields)
 const table=elem('table',''),head=elem('tr','')
 for(const k of [...columns,'根拠行'])head.append(elem('th',k))
 table.append(head)
 for(const row of rows){
   const tr=elem('tr','')
   for(const v of [...columns.map(k=>row.fields[k]),row.source])tr.append(elem('td',v||'—'))
   table.append(tr)
 }
 el('tablePreview').append(table)
}
