import {drafts} from './drafts.mjs'
import measured from './records/structured-report.json'
import challenge from './records/structured.json'
import {calendar} from './calendar.mjs'
import {names,ids,examples,execute,help,validate} from './agents.mjs'
import {attachDeviceAdapter} from './device.mjs'
import {createSocialAdapters} from './social.mjs'
const el=id=>document.getElementById(id),node=(tag,label)=>{const n=document.createElement(tag);if(label!=null)n.textContent=label;return n}
const hints=['工程同士の依存と停止理由を指定。残せる成果と保留する工程を分けます。','4つの回答を読み込み、金額・例外処理と採点根拠を比較します。実モデルへの接続はPC版で行います。','「青木は原稿を1月10日まで。」の形式で入力してください。ここでは規則で抽出します。','出典と本文を入力し、日付や版の違いを照合。URLだけの資料は未確認として残します。','保存済みの資料と下書きを区別し、次に確認する質問を1つに絞ります。','円単位で試算。手数料と作者の配分は1万分率です。1000 は 10% に相当します。','案件と提供できる実績から3つの下書きを作り、匿名で採点。実際の応募は行いません。','','公開告知の本文を比較。再掲候補と、まだ読めていない資料を区別します。','','']
const jp={action:'操作',summary:'状況',title:'題名',notes:'会議メモ',id:'識別子',target:'対象',text:'本文',body:'本文',subject:'調査対象',order:'注文番号',sales:'売上（円）',cost:'直接費（円）',feeBps:'手数料率（万分率）',authorBps:'作者配分（万分率）',events:'入出金',amount:'金額',type:'種類',facts:'確認済みの実績',brief:'募集条件',materials:'資料',url:'参照先',publicationDate:'日付',publisher:'発行者',state:'状態',kind:'種類',eventId:'イベント番号',recipientId:'宛先',publishAt:'予約時刻（時差付き）',hour:'時刻（日本時間・時）',adapterResult:'模擬応答',completedArtifacts:'完成済み',draftArtifacts:'下書き',name:'名称',source:'根拠',status:'判定',assignee:'担当',task:'作業',due:'期限',fee:'手数料',profit:'利益',operator:'運営分',author:'作者分',gross:'売上',loss:'損失',phase:'入金状況',net:'差引着金',received:'入金額',estimate:'試算',adjusted:'再計算',pending:'確認待ち',reason:'理由',version:'版',nextAt:'次回（日本時間）',singleQuestion:'確認したいこと',duplicateOf:'重複元',nearDuplicateOf:'転載候補',groundedExcerpt:'本文の抜粋',error:'要確認',model:'モデル',total:'得点',rank:'順位',score:'点数',weeks:'停止する週数',key:'キー',csv:'CSV',completed:'確定済み',question:'質問',mode:'方式',runId:'実行ID',answers:'モデル別の回答',steps:'工程',failures:'停止の種類',outputs:'確定出力'}
const status={done:'処理済み',partial:'一部確認待ち',failed:'処理失敗',pending:'確認待ち',blocked:'保留'}
const pretty=x=>JSON.stringify(x,null,2),key='eve.eleven.1'+(document.querySelector('main').dataset.scope?'.'+document.querySelector('main').dataset.scope:'')
const read=()=>JSON.parse(localStorage.getItem(key)||'{"states":{},"recent":[]}')
const lock=fn=>navigator.locks?navigator.locks.request(key,fn):fn()
let id='03',payload,current,request,active,revision=0
let draft
try{draft=drafts(sessionStorage,key,ids)}catch{}
function changed(){
 request=null;revision++
 el('answer').hidden=true
 try{
  if(!draft)throw Error()
  draft.write(id,el('json').value)
  el('draft').textContent='このタブに下書きを保存しました'
 }catch{el('draft').textContent='下書きを保存できません。「入力を保存」で書き出せます。'}
}
const social=createSocialAdapters({baseUrl:window.origin,origin:window.origin})
let socialDraft=null
let telegramVersion=''
const hosted=window.parent!==window && location.href==='about:srcdoc'
function infer({model,prompt,schema},signal){
 signal?.throwIfAborted()
 return new Promise((resolve,reject)=>{
  const request=crypto.randomUUID()
  function cancel(){parent.postMessage({type:'eve-eleven-cancel',request},window.origin);finish({error:signal?.aborted?'停止しました':'端末内モデルの時間切れ'})}
  signal?.addEventListener('abort',cancel,{once:true})
  const timer=setTimeout(cancel,180000)
  function finish(data){signal?.removeEventListener('abort',cancel);clearTimeout(timer);window.removeEventListener('message',receive);if(data.error)reject(Error(data.error));else resolve(data)}
  function receive(e){if(e.source===parent&&e.origin===window.origin&&e.data?.type==='eve-eleven-answer'&&e.data.request===request)finish(e.data)}
  window.addEventListener('message',receive)
  parent.postMessage({type:'eve-eleven-infer',request,model,prompt:prompt+(schema?'\nこの形式のJSONだけを返す。'+JSON.stringify(schema):'')},window.origin)
 })
}
function save(file,body,type='application/json'){
 const a=node('a');a.href=URL.createObjectURL(new Blob([body],{type}));a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function action(label,fn){const b=node('button',label);b.onclick=fn;el('choices').append(b)}
function field(parent,obj,k,depth=0){
 const value=obj[k],label=jp[k]||k
 if(depth>4||['rubric','requiredTerms','modelIds','dependsOn','history','claims','evidence','period','designModel','executionModel','timezone','mode','titleInternal'].includes(k))return
 if(value!==null&&typeof value==='object'){
  if(!Object.keys(value).length)return
  const d=node('details');d.open=depth===0;d.append(node('summary',Array.isArray(obj)?String(Number(k)+1)+'　'+(value.name||value.title||value.id||''):label))
  for(const name of Object.keys(value))field(d,value,name,depth+1)
  parent.append(d);return
 }
 const lab=node('label',label)
 const choices={adapterResult:['success','429','expired','unknown'],kind:['no_signal','motion','low_battery','no_detect'],B:['refusal','timeout','empty','unsent','unavailable','unknown']}
 const select=choices[k]?.includes(value)&&!(k==='kind'&&id!=='10')
 const area=['notes','body','summary','brief','csv','text'].includes(k)||String(value).length>60||obj===payload.answers
 const n=node(select?'select':area?'textarea':'input')
 if(select)for(const v of choices[k])n.append(new Option(v,v))
 else if(area)n.rows=k==='notes'?5:3
 else if(typeof value==='number'||value===null&&k==='amount')n.type='number'
 else if(typeof value==='boolean'){n.type='checkbox';n.checked=value}
 n.value=value??'';n.oninput=()=>{obj[k]=n.type==='number'?n.value===''?null:Number(n.value):n.type==='checkbox'?n.checked:n.value;el('json').value=pretty(payload);changed()}
 lab.append(n);parent.append(lab)
}
function load(value,edited=true){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('入力にはJSONオブジェクトが必要です')
 validate(value);payload=structuredClone(value);request=null
 el('form').replaceChildren();el('json').value=pretty(payload)
 if(edited)changed()
 for(const k of Object.keys(payload))field(el('form'),payload,k)
 el('alert').textContent=''
}
function select(i){
 revision++
 el('draft').textContent=''
 if(!active)el('progress').textContent=''
 deviceControls.hidden=!['10','11'].includes(i)
 id=i;current=null;el('answer').hidden=true;el('advanced').open=false
 socialDraft=null
 telegramVersion=''
 el('mobile').value=id;el('title').textContent=names[Number(i)-1];el('index').textContent='AGENT　'+id+' / 11'
 document.querySelectorAll('nav button').forEach((b,j)=>b.setAttribute('aria-current',String(j===Number(i)-1)))
 el('description').textContent=hints[Number(i)-1]||help[i]
 el('choices').replaceChildren()
 let x=structuredClone(examples[i])
 if(i==='01')x=x.input||x
 if(i==='02'){
  x.csv=x.input.csv;delete x.input
  el('description').textContent='CSVだけで合計と行別の判定を確認できます。4回答を読み込むと、各モデルの答えと検算結果を比較します。'
  const file=node('input');file.type='file';file.accept='.csv,text/csv';file.hidden=true
  file.onchange=async()=>{
   const f=file.files[0]
   if(!f)return
   try{
    if(f.size>262144)throw Error('CSVは256KB以内に分けてください')
    const csv=await f.text()
    if(id==='02'&&file.isConnected)load({...x,csv})
   }catch(e){fail(e)}finally{file.value=''}
  }
  el('choices').append(file);action('CSVを読み込む',()=>file.click())
  action('実測した4回答を読み込む',()=>load({csv:challenge.csv,modelIds:challenge.modelIds,answers:Object.fromEntries(measured.result.comparisons.map(r=>[r.model,r.answer]))}));x.answers=Object.fromEntries(x.modelIds.map(m=>[m,'']));delete x.rubric}
 if(i==='03'&&hosted){
  action('端末内モデルで設計・抽出',()=>load({...x,notes:payload.notes,mode:'local-model',designModel:'eve-design-local',executionModel:'eve-extract-local'}))
  action('規則で抽出',()=>load({...x,notes:payload.notes}))
 }
 if(i==='08'){x.publishAt=new Date(Date.now()+86400000).toISOString();x.id='x-'+Date.now()}
 if(i==='10'){el('description').textContent='「本人宛を有効にする」を選択して実行し、新規から信号を登録します。異なるイベントIDで無信号が3回続いた場合に画面内で通知します。';x.eventId=crypto.randomUUID();delete x.consent;action('本人宛を有効にする',()=>load({action:'consent',recipientId:'owner'}))}
 if(i==='11'){x.id='weekly-'+crypto.randomUUID();x.hour=9;delete x.weeks}
 if(['08','10','11'].includes(i)){
  action('一覧',()=>load({action:'list'}))
  action('新規',()=>load(i==='10'?{...x,eventId:crypto.randomUUID()}:{...x,id:i+'-'+crypto.randomUUID()}))
  const choices=i==='11'?{edit:'変更',pause:'2週間停止',resume:'再開',delete:'削除',tick:'時刻確認'}:i==='08'?{cancel:'取消',tick:'模擬応答'}:{consent:'宛先追加',revoke:'宛先削除',stop:'停止',resume:'再開'}
  for(const [a,label] of Object.entries(choices))action(label,()=>{
   const target=payload.id||x.id
   const p={action:a}
   if(i==='10'){if(['consent','revoke'].includes(a))p.recipientId='A'}
   else if(a!=='tick')p.id=target
   if(a==='edit'){
    const saved=read().states['11']?.eleven?.items.find(v=>v.id===target)
    Object.assign(p,{text:payload.text||saved?.text||x.text,hour:payload.hour??saved?.hour??10})
   }
   if(a==='pause')p.weeks=2
   if(a==='tick'&&i==='08'){p.id=target;p.adapterResult='success'}
   load(p)
  })
 }
 if(i==='08'){
   action('文案を作る',()=>load({action:'draft',title:'新しい読み物',url:'https://example.invalid'}))
   action('編集',()=>load({...x,id:payload.id||x.id,action:'edit'}))
   action('照会',()=>load({action:'reconcile',id:payload.id||x.id,mockId:'mock:'+(payload.id||x.id)+':v1',adapterResult:'success'}))
   action('模擬再認証',()=>load({action:'reauth',id:payload.id||x.id,target:x.target,authId:'demo'}))
   if(hosted){
   const xAccount=async()=>{
    const result=await social.x.accounts()
    const accounts=(result.accounts||[]).filter(a=>a.provider==='x'&&a.status==='active'&&a.sending==='on')
    if(accounts.length!==1)throw Error('Noahで送信中のXアカウントを1件だけ接続してください。')
    return accounts[0]
   }
   socialAction('X接続を確認',async()=>({url:social.x.connectUrl(),note:'このURLを開く操作は本人が行います。'}))
   socialAction('X下書きをNoahへ保存',async()=>{
    const account=await xAccount(),source=payload?.body?payload:x,date=new Date(source.publishAt||x.publishAt)
    if(Number.isNaN(date.getTime()))throw Error('Xの予約時刻を確認してください。')
    const result=await social.x.createDraft({accountId:account.accountId,body:source.body||x.body||'新しい読み物を公開しました。',imageRefs:Array.isArray(source.imageRefs)?source.imageRefs:[],localTime:date.toISOString().slice(0,16),timeZone:'UTC'})
    socialDraft=result?.post||null
    return result
   })
   socialAction('X予約を確定',async()=>{
    if(!socialDraft?.id||!socialDraft.snapshotSha256)throw Error('先にXの下書きを保存して、中身を確認してください。')
    if(!confirm('保存した下書きを実際にXで予約しますか？\n'+JSON.stringify(socialDraft)))throw Error('確定を取り消しました。')
    const scheduled=await social.x.schedule({id:socialDraft.id,revision:socialDraft.revision,snapshotSha256:socialDraft.snapshotSha256,confirm:true})
    socialDraft=scheduled.post||null;return scheduled
   })
   socialAction('X予約を取消',async()=>{
    if(!socialDraft?.id)throw Error('取消するX予約をこの画面で選んでください。')
    const cancelled=await social.x.cancel({id:socialDraft.id,revision:socialDraft.revision});socialDraft=null;return cancelled
   })
   socialAction('X予約の一覧',()=>social.x.posts())
   }

 }
 if(i==='09'&&hosted){
   socialAction('Telegram連携の状態',()=>social.telegram.status())
   socialAction('Telegram連携を開始',async()=>{
    const result=await social.telegram.begin();telegramVersion=result?.version||'';return result
   })
   socialAction('Telegram確認番号を入力',async()=>{
    const state=await social.telegram.status(),version=state?.version||telegramVersion
    if(!version)throw Error('先にTelegram連携を開始してください。')
    const code=window.prompt('Telegramに届いた6桁の確認番号を入力してください。')
    if(code===null)throw Error('確認番号の入力をキャンセルしました。')
    return social.telegram.confirm({version,code})
   })
   socialAction('Telegram連携を解除',async()=>{
    const state=await social.telegram.status()
    if(!state?.version)throw Error('解除するTelegram連携がありません。')
    if(!confirm('Telegram連携を解除しますか？'))throw Error('解除を取り消しました。')
    return social.telegram.revoke({version:state.version})
   })
 }
 if(i==='06'){action('未入金から開始',()=>load({...x,events:[]}));action('入金する',()=>load({order:payload.order,events:[x.events[0]]}));action('返金額を確定',()=>load({order:payload.order,events:[{...x.events[2],amount:200}]}))}
 load(x,false)
 try{
  draft?.select(i)
  const raw=draft?.read(i)
  if(raw!=null){
   try{load(JSON.parse(raw),false);el('draft').textContent='このタブの下書きを復元しました'}
   catch{el('json').value=raw;el('advanced').open=true;el('draft').textContent='編集中のJSONを復元しました。内容を確認してください。'}
  }
 }catch{el('draft').textContent='下書きを復元できませんでした'}
}
function display(item){
 const r=item.result
 current=item;el('answer').hidden=false;el('badge').textContent=status[r.status]||r.status
 el('raw').textContent=pretty(item);el('summary').replaceChildren();el('csv').hidden=!r.csv
 const rows=(obj)=>{
  const dl=node('dl')
  for(let [k,v] of Object.entries(obj)){
   if(v==null)v='未確定'
   if(k==='nextAt'&&Date.parse(v))v=new Date(v).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})
   dl.append(node('dt',jp[k]||k),node('dd',typeof v==='object'?pretty(v):String(v)))
  }
  el('summary').append(dl)
 }
 el('ics').hidden=item.id!=='11'||r.item?.state!=='active'
 if(item.id==='02'&&r.task){
  const t=r.task,answers=r.comparisons||[],box=el('summary')
  const reasons={conflicting_duplicate:'同じキーの内容が異なります',invalid_integer_amount:'金額は整数で入力してください',missing_key:'キーが空です',unsafe_accumulated_total:'合計が扱える範囲を超えています',unsafe_integer_amount:'金額が扱える範囲を超えています'}
  if(t.ok===false){
   el('badge').textContent='CSVの確認が必要です'
   rows({該当行:t.firstErrorLine,理由:reasons[t.error]||'CSVの列・引用符・金額を確認してください',詳細:t.error})
  }else{
   el('badge').textContent=answers.length===4?'4回答を照合済み':'CSV検算済み'
   rows({検算合計:t.validTotal.toLocaleString('ja-JP')+'円',採用:t.validRows.length,重複:t.duplicateCount,日付欠損:t.missingDayCount})
   if(answers.length)rows({検算合格:answers.filter(c=>c.evaluation.taskCheck.pass).length+' / '+answers.length+' 件'})
   for(const a of answers){
    const check=a.evaluation.taskCheck
    rows({モデル:a.model,回答の合計:check.observed?.validTotal??'未記載',検算:check.pass?'一致':'不一致・未記載あり'})
   }
  }
  const details=node('details');details.append(node('summary','行ごとの判定'))
  for(const d of t.lineDecisions||[]){
   const label=d.decision==='accepted'?'採用':d.decision==='duplicate'?'重複のため除外':d.decision==='refused'?'要確認':'日付なしで除外'
   details.append(node('p',d.line+'行目　'+(d.key||'')+'　'+label+(d.amount!=null?'　'+d.amount+'円':'')))
  }
  if(t.lineDecisions?.length)box.append(details)
  return
 }
 if(item.id==='11'&&r.items){
  if(!r.items.length)el('summary').append(node('p','まだ予定がありません。'))
  for(const entry of r.items){
   rows({予定:entry.text,時刻:'毎週金曜 '+entry.hour+'時（日本時間）',状態:({active:'有効',paused:'停止中',deleted:'削除済み',canceled:'取消済み'})[entry.state]||entry.state})
   if(!['active','paused'].includes(entry.state))continue
   const b=node('button','この予定を選ぶ')
   b.onclick=()=>{
    const live=read().states['11']?.eleven?.items.find(x=>x.id===entry.id)
    if(!live||!['active','paused'].includes(live.state)){fail(Error('最新の一覧を開いてください'));return}
    load({action:'edit',id:live.id,text:live.text,hour:live.hour})
    el('title').scrollIntoView()
   }
   el('summary').append(b)
  }
  return
 }
 if(r.error||r.reason)rows({reason:r.error||r.reason})
 if(r.estimate){rows(r.estimate);rows({phase:r.phase,received:r.received,net:r.net})}
 else if(r.steps)rows(r.steps)
 else if(r.singleQuestion||r.artifact){rows({singleQuestion:r.singleQuestion});rows(r.artifact||{})}
 else if(r.item)rows(r.item)
 else{
  const list=r.rows||r.comparisons||r.ranking||r.drafts||r.sources||r.items
  if(Array.isArray(list)&&list.length)for(const v of list)rows(typeof v==='object'?v:{text:v})
  else rows(r)
  if(r.blindScores)rows({匿名採点:r.blindScores,改善判断:r.learning})
  if(r.contradictions)rows({相違点:r.contradictions})
 }
}
function socialRecord(result){
 const report={id,runId:'social-'+crypto.randomUUID(),at:new Date().toISOString(),result:{status:'done',...result}}
 display(report);return report
}
function socialAction(label,fn){
 action(label,()=>void (async()=>{
  const selected=id;el('alert').textContent=''
  try{const result=await fn();if(id===selected)socialRecord(result)}catch(e){fail(e)}
 })())
}
function history(){
 const box=el('recent');box.replaceChildren()
 for(const item of read().recent){
  const b=node('button',item.id+'　'+names[Number(item.id)-1]+'　'+new Date(item.at).toLocaleString('ja-JP'))
  b.onclick=()=>{select(item.id);display(item);el('answer').scrollIntoView()};box.append(b)
 }
 if(!box.children.length)box.textContent='まだ記録はありません。'
}
async function launch(agent,input,auto=false,signal){
 const job=signal?(request||=crypto.randomUUID()):crypto.randomUUID()
 return lock(async()=>{
  signal?.throwIfAborted()
  const data=read()
  if(auto&&!data.states[agent])return
  const old=data.recent.find(r=>r.runId===job)
  if(old)return old
  const {state,...report}=await execute(agent,input,data.states[agent]||{},{now:new Date().toISOString(),runId:job,...(hosted?{infer:args=>infer(args,signal)}:{})})
  signal?.throwIfAborted()
  const notices=report.result.notifications||[]
  data.states[agent]=state
  if(!auto||notices.length)data.recent=[report,...data.recent].slice(0,25)
  localStorage.setItem(key,JSON.stringify(data))
  if(notices.length){
   el('notice').textContent=notices.map(n=>n.title+'　'+n.body).join('\n')
   for(const notice of notices)globalThis.eveDevice?.notify(notice)
  }
  history();return report
 })
}
const eveDevice=attachDeviceAdapter({onEvent:event=>{
 const ten=read().states['10']?.ten
 if(ten?.recipients?.owner?.consent!==true)return
 return launch('10',{action:'event',eventId:event.eventId,kind:event.kind,sensorId:event.sensorId,recipientId:'owner'})
}})
const deviceControls=node('div');deviceControls.id='deviceControls';deviceControls.className='row';deviceControls.setAttribute('aria-label','端末センサーと通知の操作')
const deviceStatus=node('small','端末: 権限未確認');deviceStatus.id='deviceStatus';deviceControls.append(deviceStatus)
const deviceButton=(label,handler)=>{const b=node('button',label);b.onclick=async()=>{b.disabled=true;try{await handler()}catch(e){deviceStatus.textContent='端末: '+e.message}finally{b.disabled=false}};deviceControls.append(b);return b}
const refreshDeviceStatus=()=>{const s=eveDevice.status();deviceStatus.textContent='端末: モーション '+(s.motion?'稼働中':'停止')+' / 通知 '+s.notificationPermission}
deviceButton('本人同意を有効化',async()=>{const r=await launch('10',{action:'consent',recipientId:'owner',label:'本人'});deviceStatus.textContent='端末: 本人同意 '+(r.result.status==='done'?'有効':'保留')})
deviceButton('モーションを許可して開始',async()=>{const p=await eveDevice.requestMotionPermission();if(!p.granted)throw Error('モーション権限が許可されませんでした');const started=eveDevice.startMotion();if(!started.started)throw Error(started.reason||'モーションを開始できません');refreshDeviceStatus()})
deviceButton('通知を許可',async()=>{const p=await eveDevice.requestNotificationPermission();deviceStatus.textContent='端末: 通知 '+p.permission;if(!p.granted)throw Error('通知権限が許可されませんでした')})
deviceButton('監視を停止',async()=>{eveDevice.stopMotion();await eveDevice.disconnectBluetooth();const r=await launch('10',{action:'stop'});deviceStatus.textContent='端末: 監視停止 '+(r.result.status==='done'?'済み':'保留')})
deviceButton('監視を再開',async()=>{const r=await launch('10',{action:'resume'});if(r.result.status!=='done')throw Error('再開できません');const started=eveDevice.startMotion();deviceStatus.textContent='端末: 監視再開 '+(started.started?'済み':'権限を確認してください')})
document.querySelector('main').insertBefore(deviceControls,document.querySelector('section'))
function fail(e){el('alert').textContent='保存・実行できませんでした。'+e.message}
el('stop').onclick=()=>active?.abort()
el('run').onclick=async()=>{
 if(active)return
 const controller=active=new AbortController(),started=revision
 el('stop').hidden=false
 el('progress').textContent=names[Number(id)-1]+'を実行中…'
 el('run').disabled=true;el('alert').textContent='';el('answer').hidden=true
 try{
  const agent=id,input=JSON.parse(el('json').value)
  if(agent==='02'&&input.answers)for(const m of Object.keys(input.answers))if(!input.answers[m])delete input.answers[m]
  const report=await launch(agent,input,false,controller.signal)
  el('progress').textContent=started===revision?'':'実行時の入力に対する結果を履歴に保存しました'
  if(agent===id&&started===revision){display(report);el('answer').scrollIntoView({block:'nearest'})}
  request=null
 }catch(e){
  el('progress').textContent=''
  if(controller.signal.aborted){request=null;el('progress').textContent='停止しました。入力はそのまま残っています。'}
  else fail(e)
 }finally{active=null;el('run').disabled=false;el('stop').hidden=true}
}
el('json').oninput=changed
el('json').onchange=()=>{try{load(JSON.parse(el('json').value))}catch(e){fail(e)}}
el('upload').onchange=async e=>{try{load(JSON.parse(await e.target.files[0].text()))}catch(err){fail(err)}}
el('download').onclick=()=>save('Eve-'+current.id+'-'+current.runId+'.json',pretty(current))
el('ics').onclick=()=>{try{const r=current.result.item;const live=read().states['11']?.eleven?.items.find(x=>x.id===r.id)
 if(!live||live.version!==r.version||live.state!=='active')throw Error('現在有効な予約を選んでください')
 save('Eve.ics',calendar(live,Date.now()),'text/calendar;charset=utf-8')}catch(e){fail(e)}}
el('csv').onclick=()=>save('Eve-03.csv','\ufeff'+current.result.csv,'text/csv;charset=utf-8')
el('save').onclick=()=>save('input-'+id+'.json',el('json').value)
el('export').onclick=()=>save('eve-records.json',pretty(read()))
el('erase').onclick=()=>{if(active)return fail(Error('実行を停止してから消去してください'));if(confirm('このブラウザーの履歴、台帳、予約をすべて消去しますか？'))lock(()=>{localStorage.removeItem(key);draft?.clear();history();select(id);el('notice').textContent=''})}
el('reset').onclick=()=>{draft?.discard(id);select(id)}
ids.forEach((i,j)=>{const b=node('button');b.append(node('span',i),names[j]);b.onclick=()=>select(i);document.querySelector('nav').append(b);el('mobile').append(new Option(i+'　'+names[j],i))})
el('mobile').onchange=e=>select(e.target.value)
try{select(draft?.selected()||'03')}catch{select('03')}
try{history()}catch(e){fail(e)}
const tick=()=>launch('11',{action:'tick'},true).catch(fail)
setInterval(tick,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()});tick()
