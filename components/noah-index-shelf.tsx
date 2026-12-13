'use client';
import {useState,useEffect,useEffectEvent} from 'react';
import {formulaOf,type Formula} from '@/lib/eve-market-index';
import {valueLabels,type Perspective} from '@/lib/eve-market-values';
import {OWNER_SCOPE_HEADER} from '@/lib/owner-intent';
import styles from './noah-market-analysis.module.css';

type Item={id:string;mine:number;following:number;created_at:number;formula:Formula & {interest:string;version:number}};
function describe(f:Formula){
  return [...valueLabels,...f.keys].flatMap((key,i)=>f.weights[i]?[key+' × '+f.weights[i]]:[]).join(' ／ ');
}
export function IndexShelf({agent,plan,open,busy}:{agent:string;plan:Perspective|null;open:(plan:Perspective)=>void;busy:boolean}){
  const url='/api/noah/indices?agent='+encodeURIComponent(agent);
  const [list,set]=useState<{scope:string|null;items:Item[];more:boolean}>({scope:null,items:[],more:false});
  const [message,note]=useState(''), [pending,wait]=useState(false), [interest,choose]=useState('');
  const [offset,page]=useState(0);
  const f=plan && formulaOf({...plan,keys:plan.keys??[]});
  async function load(action?:string,id?:string,start=0,signal?:AbortSignal){
    note('');wait(true);
    try {
      const res=await fetch(url+'&offset='+start,{signal,...(action?{method:'POST',headers:{'Content-Type':'application/json',[OWNER_SCOPE_HEADER]:list.scope??''},
        body:JSON.stringify(action==='publish'?{action,formula:f,interest,confirm:true}:{action,id})}:{})});
      const data=await res.json() as typeof list & {error?:string};
      if(!res.ok) {note(data.error||'更新できませんでした');return;}
      if(!signal?.aborted){set(data);page(start);choose('');note(action==='publish'?'公開しました':action==='withdraw'?'公開を取り下げました':action==='follow'?'フォローしました':action?'フォローを解除しました':'');}
    }catch{if(!signal?.aborted)note('通信できませんでした');}
    finally{if(!signal?.aborted)wait(false);}
  }
  const initial=useEffectEvent((signal:AbortSignal)=>load(undefined,undefined,0,signal));
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>void initial(controller.signal),0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[agent]);
  return <section className={styles.plot} aria-label="公開指数">
    <div className={styles.dates}><strong>みんなの指数</strong><button type="button" disabled={pending} onClick={()=>void load()}>再読み込み</button></div>
    <small>フォローした指数は自分の公開分の次に表示。開くたびに再計算します。予測実績は未検証です。</small>
    {f && <details><summary>この指数を公開する</summary>
      <p>{f.title} · v1<br/>{describe(f)}</p>
      <small>指数名・式・利害関係を全員に公開します。相談文と手入力の表は含みません。公開する権利と個人情報がないことを確認してください。</small>
      <div className={styles.row}><select aria-label="利害関係" value={interest} onChange={e=>choose(e.target.value)}>
        <option value="">作者・取引などの利害関係</option><option>関係なし</option><option>関係あり</option></select>
        <button type="button" disabled={!interest||busy||pending||!list.scope} onClick={()=>void load('publish')}>内容と権利を確認して公開</button></div>
    </details>}
    {!list.scope&&!pending&&!message&&<small>公開・フォローにはNoahへのログインが必要です。</small>}
    <output>{message || (pending?'読み込み中…':!list.items.length?'このAgentの公開指数はまだありません。':'')}</output>
    {list.items.map(({id,formula,mine,following,created_at})=><div key={id}>
      <b>{mine?'自分の公開 · ':following?'フォロー中 · ':''}{formula.title}</b>
      <p>{describe(formula)}</p>
      <small>v{formula.version} · {new Date(created_at).toLocaleDateString('ja-JP')} · 利害{formula.interest} · {id.slice(0,8)}</small>
      <div className={styles.row}><button type="button" disabled={busy||pending} onClick={()=>open(formula)}>市場と比較</button>
      {mine?<button type="button" disabled={pending} onClick={()=>{if(window.confirm('この指数の公開を取り下げ、フォローも削除しますか？'))void load('withdraw',id);}}>公開を取り下げる</button>:
      <button type="button" disabled={pending||!list.scope} onClick={()=>void load(following?'unfollow':'follow',id)}>{following?'フォロー解除':'フォロー'}</button>}</div>
    </div>)}
    {offset>0&&<button type="button" disabled={pending} onClick={()=>void load(undefined,undefined,offset-100)}>前の100件</button>}
    {list.more&&<button type="button" disabled={pending} onClick={()=>void load(undefined,undefined,offset+100)}>次の100件</button>}
  </section>;
}
