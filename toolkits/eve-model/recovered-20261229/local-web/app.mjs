import {rangeDownload} from './ranges.mjs';
import {Wllama} from '@wllama/wllama';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {workLabel,needsLabel,checkDraft} from './planner.mjs';
import cfg from './dist/models.json' with {type:"json"};
const $=id=>document.getElementById(id), selected=()=>cfg.models[+$('choose').value], filename=m=>m.hash+'.gguf';
const prompts=['録音アプリの保存方法を設計してから、Swiftで試作して。音声は端末にだけ保存したい。','録音アプリの競合3社の料金を公式サイトで調べ、結果を200字の紹介文にして。公開はしない。','エヴァの初期画面を音声入力ボタン1個に絞る設計案を作って。実装は不要。'];
let current=null;let engine=null,active='',job=null,root=null,stored=false,version=0;
const status=(s='',ratio=null,error=false)=>{
 $('state').hidden=!s;$('status').textContent=s;$('state').classList.toggle('err',error);
 $('progress').hidden=ratio==null;
 if(ratio!=null){if(ratio<0)$('progress').removeAttribute('value');else $('progress').value=ratio}
};
function lock(b){
 for(const id of ['choose','file','cpu','remove','input'])$(id).disabled=b;
 $('examples').hidden=b;$('demo').hidden=b;$('submit').hidden=b;$('cancel').hidden=!b;
}
function note(){
 const m=selected();
 $('note').textContent=engine&&active===m.id?'準備完了。この端末で設計します。':$('file').files.length?'選択したファイルを照合して設計します。':stored?'このブラウザに保存済みです。モデルを照合して設計します。':'初回はモデル（'+m.label+'）を取得します。Wi-Fi 推奨。';
 $('submit').textContent=engine&&active===m.id||stored||$('file').files.length?'設計する':'取得して設計';
 $('remove').hidden=!stored;
}
async function getLocal(m){
 if(!root)return null;
 try{const f=await(await root.getFileHandle(filename(m))).getFile();return f.size===m.size?f:null}catch{return null}
}
async function refresh(){
 const n=++version,m=selected();
 $('download').href=m.url;
 $('modeldesc').textContent=m.name+'（'+m.label+'）'+(m.id==='jp'?'。日本語向け旧版。開発元は現在この版を非推奨としています。':'。日本語での作業の振り分けに使う4ビット版です。');
 const f=await getLocal(m);
 if(n!==version)return;
 stored=!!f;note();$('submit').disabled=false;
}
async function checksum(blob,m,signal){
 if(blob.size!==m.size)throw Error('ファイル容量が違います。選択したモデルの「モデルを直接取得」から保存してください。');
 const hash=sha256.create(),step=4*1024*1024;
 for(let i=0;i<m.size;i+=step){
   signal.throwIfAborted();hash.update(new Uint8Array(await blob.slice(i,i+step).arrayBuffer()));
   status('モデルの内容を照合中',Math.min(1,(i+step)/m.size));
 }
 if(bytesToHex(hash.digest())!==m.hash)throw Error('モデルの照合に失敗しました。保存したモデルを削除して再取得してください。');
}
async function acquire(m,signal){
 const file=$('file').files[0]||await getLocal(m);
 if(file){await checksum(file,m,signal);return file}
 if(!root){throw Error('このブラウザでは自動保存できません。下の「モデルを直接取得」から保存し、ファイルを選んでください。')}
 let sink;
 try{
   status('モデルを取得中 · '+m.label,-1);
   const fh=await root.getFileHandle(filename(m),{create:true});
   if(!fh.createWritable)throw Error('手動で読み込んでください。');
   sink=await fh.createWritable();
   const hash=sha256.create();
   await rangeDownload(m.url,m.size,sink,hash,signal,ratio=>status('モデルを取得中 · '+Math.floor(ratio*100)+'% / '+m.label,ratio));
   if(bytesToHex(hash.digest())!==m.hash)throw Error('取得したファイルが一致しません。');
   await sink.close();sink=null;stored=true;return await fh.getFile();
 }catch(e){
   try{await sink?.abort()}catch{}
   signal.throwIfAborted();
   throw Error('自動取得を完了できませんでした（'+(e.name==='QuotaExceededError'?'容量不足':e.message?.startsWith('HTTP')?e.message:'通信または保存のエラー')+'）。「モデルを直接取得」から保存し、ファイルを選んでください。');
 }
}
async function closeEngine(){const w=engine;engine=null;active='';if(w)try{await w.exit()}catch{}}
async function init(m,signal){
 if(engine&&active===m.id)return;
 await closeEngine();const file=await acquire(m,signal);signal.throwIfAborted();
 const gpu=!!navigator.gpu&&!$('cpu').checked;
 for(const use of gpu?[true,false]:[false]){
   signal.throwIfAborted();
   status(use?'GPUでモデルを準備中':'CPUでモデルを準備中',-1);
   const w=new Wllama({default:new URL('./infer.wasm',location.href).href},{suppressNativeLog:true,logger:{log(){},debug(){},warn(){},error(){}}});
   w.setCompat({wasm:new URL('./compat.wasm',location.href).href});
   try{
     await w.loadModel([file],{n_ctx:3072,n_batch:192,n_ubatch:96,n_threads:3,n_gpu_layers:use?99:0,reasoning:false,warmup:false,jinja:true});
     signal.throwIfAborted();engine=w;active=m.id;return;
   }catch(e){
     try{await w.exit()}catch{}signal.throwIfAborted();
     if(!use)throw Error('このブラウザでモデルを開けませんでした。他のタブを閉じるか、軽量版またはスマホアプリをお試しください。');
   }
 }
}
const el=(tag,cls,txt)=>{const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e};
function show(data,req,context){
 const {plan,adjustments}=checkDraft(data,req);
 current={plan,req,context};$('raw').textContent=JSON.stringify(plan,null,2);$('steps').replaceChildren();
 for(const [i,a] of plan.agents.entries()){
   const box=el('article','step',''),header=el('div','row','');
   header.append(el('span','type',(i+1)+'　'+workLabel[a.work]),el('span','meta',needsLabel[a.needs]));
   box.append(header,el('h3','',a.role),el('p','',a.goal),el('p','accept','完了条件　'+a.expect));
   if(a.quote)box.append(el('p','meta','原文から抽出　'+a.keyword));$('steps').append(box);
 }
 $('summary').textContent=context+'。自動実行はしません。'+(adjustments.length?'形式を補正しました（'+adjustments.join('、')+'）。内容をご確認ください。':'');
 $('editor').hidden=true;$('bodyOut').hidden=false;$('results').hidden=false;$('jsonView').open=false;$('copy').textContent='JSONをコピー';
}
$('form').onsubmit=async e=>{
 e.preventDefault();const q=$('input').value.trim();if(job)return;
 if(!q){$('input').focus();return}
 const m=selected();job=new AbortController();const {signal}=job;lock(true);$('results').hidden=true;
 let started=false;
 try{
   await init(m,signal);signal.throwIfAborted();
   const t=performance.now();started=true;status('依頼を読んでいます。初回は時間がかかります。',-1);
   const params=structuredClone(cfg.params);
   params.messages[1].content=q;params.repeat_penalty=m.repeat;params.max_tokens=900;
   let answer='',at=t;
   await engine.createChatCompletion({...params,stream:true,abortSignal:signal,onData:x=>{
     answer+=x.choices?.[0]?.delta?.content||'';
     if(performance.now()-at>450){at=performance.now();status('設計中 · '+answer.length+'文字生成',-1)}
   }});
   signal.throwIfAborted();
   let data;try{data=JSON.parse(answer)}catch{throw Error('設計書を最後まで生成できませんでした。依頼を短くしてください。')}
   show(data,q,m.name+' · '+((performance.now()-t)/1000).toFixed(1)+' 秒');status();
   $('results').scrollIntoView({behavior:'smooth',block:'nearest'});
 }catch(e){
   if(signal.aborted){status('中止しました。');await closeEngine()}
   else{
     const message=e.message||'';
     status(/[ぁ-んァ-ン一-龥]/.test(message)?message:started?'生成に失敗しました。短い依頼か、CPUでの読み込みをお試しください。':'ブラウザでの起動に失敗しました。アプリでの利用もお試しください。',null,true);
     if(!started)$('modeldetails').open=true;
     if(started)await closeEngine();
   }
 }finally{job=null;lock(false);await refresh()}
};
$('cancel').onclick=()=>{job?.abort();status('中止しています…',-1)};
$('choose').onchange=async()=>{$('file').value='';status();$('results').hidden=true;await closeEngine();await refresh()};
$('cpu').onchange=async()=>{await closeEngine();note()};
$('file').onchange=async()=>{await closeEngine();status();note()};
$('remove').onclick=async()=>{
 if(!stored||!confirm(selected().name+' のブラウザ保存分を削除しますか？'))return;
 try{await closeEngine();await root.removeEntry(filename(selected()));status('保存したモデルを削除しました。')}catch{status('削除できませんでした。ほかのタブを閉じてください。',null,true)}
 await refresh()
};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('raw').textContent);$('copy').textContent='コピーしました'}catch{$('jsonView').open=true;const r=document.createRange();r.selectNodeContents($('raw'));window.getSelection().removeAllRanges();window.getSelection().addRange(r);$('copy').textContent='選択範囲をコピー'}};
$('input').oninput=()=>{$('results').hidden=true;status()};
[...$('examples').children].forEach((b,i)=>b.onclick=()=>{$('input').value=prompts[i];$('input').oninput();$('input').focus()});
const demo={"req": "iPhoneとAndroidの音声入力の仕様を公式資料で調べ、その結果を使いオフライン対応の画面を設計し、その設計をHTMLで試作して。", "answer": {"agents": [{"role": "search", "goal": "iPhoneとAndroidの音声入力の仕様を公式資料で調べる", "needs": "request", "expect": "調べた結果を取得", "keyword": "", "quote": false, "work": "search"}, {"role": "design", "goal": "調べた結果を使い、オフライン対応の画面を設計する", "needs": "previous", "expect": "設計案を作成し、成果物として画面設計", "keyword": "", "quote": false, "work": "design"}, {"role": "code", "goal": "設計をHTMLで試作する", "needs": "previous", "expect": "HTMLコードを作成し、試作画面を提供", "keyword": "", "quote": false, "work": "code"}]}};
$('demo').onclick=()=>{
  if(job)return;
  if($('input').value.trim()&&$('input').value!==demo.req&&!confirm('入力欄を見本の依頼に置き換えますか？'))return;
  status();$('input').value=demo.req;
  show(demo.answer,demo.req,'実測例 · LFM3の保存済み出力');
  $('results').scrollIntoView({behavior:'smooth',block:'nearest'});
};
$('edit').onclick=()=>{
 const {plan,req,context}=current;
 const edit=$('editor');edit.replaceChildren();
 const form=document.createElement('form');
 function addRow(i,a){
   const box=el('div','step','');
   for(const [key,label] of Object.entries({role:'役名',work:'作業',needs:'作業順',goal:'成果物と制約',expect:'完了条件',keyword:'必須語',quote:'原文のまま抽出'})){
     const lbl=el('label','ef',label);
     let field=document.createElement(key==='work'||key==='needs'?'select':['goal','expect'].includes(key)?'textarea':'input');
     if(key==='quote'){field.type='checkbox';field.checked=a[key]}
     else if(key==='work'||key==='needs'){
       for(const [val,txt] of Object.entries(key==='work'?workLabel:needsLabel))field.add(new Option(txt,val));
       field.value=a[key];if(!i&&key==='needs')field.disabled=true;
     }else{field.value=a[key];field.required=key!=='keyword'}
     field.name=key;lbl.append(field);box.append(lbl);
   }
   const del=el('button','action','この担当を削除');del.type='button';
   del.onclick=()=>{if(form.querySelectorAll('.step').length>1)box.remove()};box.append(del);
   form.insertBefore(box,form.querySelector('.ctrl'));
 }
 plan.agents.forEach((a,i)=>addRow(i,a));
 const add=el('button','pill','担当を追加');add.type='button';
 add.onclick=()=>{const n=form.querySelectorAll('.step').length;if(n>=6){alert('担当は6人までです。');return}
   addRow(n,{role:'',work:'design',goal:'',expect:'',needs:'previous',keyword:'',quote:false})};
 const save=el('button','primary','変更を反映');save.type='submit';
 const back=el('button','pill','戻る');back.type='button';back.onclick=()=>{edit.hidden=true;$('bodyOut').hidden=false};
 const controls=el('div','ctrl','');controls.append(back,add,save);form.append(controls);
 form.onsubmit=e=>{
   e.preventDefault();const agents=Array.from(form.querySelectorAll('.step'),box=>Object.fromEntries([...box.querySelectorAll('[name]')].map(f=>[f.name,f.name==='quote'?f.checked:f.value.trim()])));
   try{show({agents},req,'編集済み');status()}catch(err){alert(err.message)}
 };
 edit.append(form);edit.hidden=false;$('bodyOut').hidden=true;
};
try{root=await navigator.storage.getDirectory()}catch{}
await refresh();
