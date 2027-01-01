import measured from './records/structured-report.json'
import challenge from './records/structured.json'
import {calendar} from './calendar.mjs'
import {names,ids,examples,execute,help,validate} from './agents.mjs'
import {attachDeviceAdapter} from './device.mjs'
const el=id=>document.getElementById(id),node=(tag,label)=>{const n=document.createElement(tag);if(label!=null)n.textContent=label;return n}
const hints=['工程同士の依存と停止理由を指定。残せる成果と保留する工程を分けます。','4つの回答を読み込み、金額・例外処理と採点根拠を比較します。実モデルへの接続はPC版で行います。','「青木は原稿を1月10日まで。」の形式で入力してください。ここでは規則で抽出します。','出典と本文を入力し、日付や版の違いを照合。URLだけの資料は未確認として残します。','保存済みの資料と下書きを区別し、次に確認する質問を1つに絞ります。','円単位で試算。手数料と作者の配分は1万分率です。1000 は 10% に相当します。','案件と提供できる実績から3つの下書きを作り、匿名で採点。実際の応募は行いません。','','公開告知の本文を比較。再掲候補と、まだ読めていない資料を区別します。','','']
const jp={action:'操作',summary:'状況',title:'題名',notes:'会議メモ',id:'識別子',target:'対象',text:'本文',body:'本文',subject:'調査対象',order:'注文番号',sales:'売上（円）',cost:'直接費（円）',feeBps:'手数料率（万分率）',authorBps:'作者配分（万分率）',events:'入出金',amount:'金額',type:'種類',facts:'確認済みの実績',brief:'募集条件',materials:'資料',url:'参照先',publicationDate:'日付',publisher:'発行者',state:'状態',kind:'種類',eventId:'イベント番号',recipientId:'宛先',publishAt:'予約時刻（時差付き）',hour:'時刻（日本時間・時）',adapterResult:'模擬応答',completedArtifacts:'完成済み',draftArtifacts:'下書き',name:'名称',source:'根拠',status:'判定',assignee:'担当',task:'作業',due:'期限',fee:'手数料',profit:'利益',operator:'運営分',author:'作者分',gross:'売上',loss:'損失',phase:'入金状況',net:'差引着金',received:'入金額',estimate:'試算',adjusted:'再計算',pending:'確認待ち',reason:'理由',version:'版',nextAt:'次回（日本時間）',singleQuestion:'確認したいこと',duplicateOf:'重複元',nearDuplicateOf:'転載候補',groundedExcerpt:'本文の抜粋',error:'要確認',model:'モデル',total:'得点',rank:'順位',score:'点数',weeks:'停止する週数',key:'キー',csv:'CSV',completed:'確定済み',question:'質問',mode:'方式',runId:'実行ID',answers:'モデル別の回答',steps:'工程',failures:'停止の種類',outputs:'確定出力'}
const status={done:'処理済み',partial:'一部確認待ち',failed:'処理失敗',pending:'確認待ち',blocked:'保留'}
const pretty=x=>JSON.stringify(x,null,2),key='eve.eleven.1'+(document.querySelector('main').dataset.scope?'.'+document.querySelector('main').dataset.scope:'')
const read=()=>JSON.parse(localStorage.getItem(key)||'{"states":{},"recent":[]}')
const lock=fn=>navigator.locks?navigator.locks.request(key,fn):fn()
let id='03',payload,current,request
const hosted=window.parent!==window && location.href==='about:srcdoc'
function infer({model,prompt,schema}){
 return new Promise((resolve,reject)=>{
  const request=crypto.randomUUID()
  const timer=setTimeout(()=>finish({error:'端末内モデルの時間切れ'}),180000)
  function finish(data){clearTimeout(timer);window.removeEventListener('message',receive);if(data.error)reject(Error(data.error));else resolve(data)}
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
 n.value=value??'';n.oninput=()=>{obj[k]=n.type==='number'?n.value===''?null:Number(n.value):n.type==='checkbox'?n.checked:n.value;el('json').value=pretty(payload);request=null}
 lab.append(n);parent.append(lab)
}
function load(value){
 validate(value);payload=structuredClone(value);request=null
 el('form').replaceChildren();el('json').value=pretty(payload)
 for(const k of Object.keys(payload))field(el('form'),payload,k)
 el('alert').textContent=''
}
function select(i){
 id=i;current=null;el('answer').hidden=true;el('advanced').open=false
 el('mobile').value=id;el('title').textContent=names[Number(i)-1];el('index').textContent='AGENT　'+id+' / 11'
 document.querySelectorAll('nav button').forEach((b,j)=>b.setAttribute('aria-current',String(j===Number(i)-1)))
 el('description').textContent=hints[Number(i)-1]||help[i]
 el('choices').replaceChildren()
 let x=structuredClone(examples[i])
 if(i==='01')x=x.input||x
 if(i==='02'){action('実測した4回答を読み込む',()=>load({csv:challenge.csv,modelIds:challenge.modelIds,answers:Object.fromEntries(measured.result.comparisons.map(r=>[r.model,r.answer]))}));x.answers=Object.fromEntries(x.modelIds.map(m=>[m,'']));delete x.rubric}
 if(i==='03'&&hosted){
  action('端末内モデルで設計・抽出',()=>load({...x,notes:payload.notes,mode:'local-model',designModel:'eve-design-local',executionModel:'eve-extract-local'}))
  action('規則で抽出',()=>load({...x,notes:payload.notes}))
 }
 if(i==='08'){x.publishAt=new Date(Date.now()+86400000).toISOString();x.id='x-'+Date.now()}
 if(i==='10'){el('description').textContent='「本人宛を有効にする」を選択して実行し、新規から信号を登録します。異なるイベントIDで無信号が3回続いた場合に画面内で通知します。';x.eventId=crypto.randomUUID();delete x.consent;action('本人宛を有効にする',()=>load({action:'consent',recipientId:'owner'}))}
 if(i==='11'){x.hour=9;delete x.weeks}
 if(['08','10','11'].includes(i)){
  action('一覧',()=>load({action:'list'}))
  action('新規',()=>load(i==='10'?{...x,eventId:crypto.randomUUID()}:x))
  const choices=i==='11'?{edit:'変更',pause:'2週間停止',resume:'再開',delete:'削除',tick:'時刻確認'}:i==='08'?{cancel:'取消',tick:'模擬応答'}:{consent:'宛先追加',revoke:'宛先削除',stop:'停止',resume:'再開'}
  for(const [a,label] of Object.entries(choices))action(label,()=>{
   const target=payload.id||x.id
   const p={action:a}
   if(i==='10'){if(['consent','revoke'].includes(a))p.recipientId='A'}
   else if(a!=='tick')p.id=target
   if(a==='edit')Object.assign(p,{text:payload.text||x.text,hour:10})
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
 }
 if(i==='06'){action('未入金から開始',()=>load({...x,events:[]}));action('入金する',()=>load({order:payload.order,events:[x.events[0]]}));action('返金額を確定',()=>load({order:payload.order,events:[{...x.events[2],amount:200}]}))}
 load(x)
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
 if(r.task)rows({正解の金額:r.task.validTotal,重複:r.task.duplicateCount,日付欠損:r.task.missingDayCount,検算合格:r.comparisons?.filter(c=>c.evaluation.taskCheck.pass).length||0})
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
function history(){
 const box=el('recent');box.replaceChildren()
 for(const item of read().recent){
  const b=node('button',item.id+'　'+names[Number(item.id)-1]+'　'+new Date(item.at).toLocaleString('ja-JP'))
  b.onclick=()=>{select(item.id);display(item);el('answer').scrollIntoView()};box.append(b)
 }
 if(!box.children.length)box.textContent='まだ記録はありません。'
}
async function launch(agent,input,auto=false){
 const job=auto?crypto.randomUUID():(request||=crypto.randomUUID())
 return lock(async()=>{
  const data=read()
  if(auto&&!data.states[agent])return
  const old=data.recent.find(r=>r.runId===job)
  if(old)return old
  const {state,...report}=await execute(agent,input,data.states[agent]||{},{now:new Date().toISOString(),runId:job,...(hosted?{infer}:{})})
  const notices=report.result.notifications||[]
  data.states[agent]=state
  if(!auto||notices.length)data.recent=[report,...data.recent].slice(0,25)
  localStorage.setItem(key,JSON.stringify(data))
  if(notices.length)el('notice').textContent=notices.map(n=>n.title+'　'+n.body).join('\n')
  history();return report
 })
}
const eveDevice=attachDeviceAdapter({onEvent:event=>{
 const ten=read().states['10']?.ten
 if(ten?.recipients?.owner?.consent!==true)return
 return launch('10',{action:'event',eventId:event.eventId,kind:event.kind,sensorId:event.sensorId,recipientId:'owner'})
}})
function fail(e){el('alert').textContent='保存・実行できませんでした。'+e.message}
el('run').onclick=async()=>{
 el('run').disabled=true;el('alert').textContent='';el('answer').hidden=true
 try{
  const agent=id,input=JSON.parse(el('json').value)
  if(agent==='02'&&input.answers)for(const m of Object.keys(input.answers))if(!input.answers[m])delete input.answers[m]
  const report=await launch(agent,input)
  if(agent===id){display(report);el('answer').scrollIntoView({block:'nearest'})}
  request=null
 }catch(e){fail(e)}finally{el('run').disabled=false}
}
el('json').oninput=()=>{request=null}
el('json').onchange=()=>{try{load(JSON.parse(el('json').value))}catch(e){fail(e)}}
el('upload').onchange=async e=>{try{load(JSON.parse(await e.target.files[0].text()))}catch(err){fail(err)}}
el('download').onclick=()=>save('Eve-'+current.id+'-'+current.runId+'.json',pretty(current))
el('ics').onclick=()=>{try{const r=current.result.item;const live=read().states['11']?.eleven?.items.find(x=>x.id===r.id)
 if(!live||live.version!==r.version||live.state!=='active')throw Error('現在有効な予約を選んでください')
 save('Eve.ics',calendar(live,Date.now()),'text/calendar;charset=utf-8')}catch(e){fail(e)}}
el('csv').onclick=()=>save('Eve-03.csv','\ufeff'+current.result.csv,'text/csv;charset=utf-8')
el('save').onclick=()=>save('input-'+id+'.json',el('json').value)
el('export').onclick=()=>save('eve-records.json',pretty(read()))
el('erase').onclick=()=>{if(confirm('このブラウザーの履歴、台帳、予約をすべて消去しますか？'))lock(()=>{localStorage.removeItem(key);history();select(id);el('notice').textContent=''})}
el('reset').onclick=()=>select(id)
ids.forEach((i,j)=>{const b=node('button');b.append(node('span',i),names[j]);b.onclick=()=>select(i);document.querySelector('nav').append(b);el('mobile').append(new Option(i+'　'+names[j],i))})
el('mobile').onchange=e=>select(e.target.value)
select('03')
try{history()}catch(e){fail(e)}
const tick=()=>launch('11',{action:'tick'},true).catch(fail)
setInterval(tick,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()});tick()
