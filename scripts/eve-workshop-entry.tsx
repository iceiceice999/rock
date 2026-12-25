import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDownToLine, ArrowUpRight, BookOpen, CircleCheck, HardDrive, Headphones, Layers, PenLine, Play, Square } from 'lucide-react';
import { plans, workshopProgram, chapterLines, protectDraft, freeTierRow, unlistedFreeTiers, FREE_TIER_REVIEW_DAYS, type PlanKey } from '../lib/eve-workshop.ts';
import { eveLocalSynth } from '../lib/eve-voice.ts';
import { guides } from '../lib/eve-workshop-guides.ts';
import { NOAH_MODELS } from '../lib/noah-model-catalog.mjs';
import common from '../components/noah-engineering.module.css';
import './eve-workshop.css';

declare const WORKSHOP_CATALOG: {
  source:{attribution:string;license:string;changes:string;revision:string};
  routes:Array<{provider:string;model:string;family:string;tier:string;card:boolean;checked:string;flags:string[];callNeuronsCap:number|null}>;
};
const catalog = WORKSHOP_CATALOG;
const choices = Object.keys(plans) as PlanKey[];

function save(name:string, text:string) {
  const a = document.createElement('a');
  a.download = name;
  a.href = URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 30000);
}

function Editor({read}:{read:(text:string)=>void}) {
  const [kind, setKind] = useState<PlanKey>('article');
  const [goal, setGoal] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<ReturnType<typeof workshopProgram> & {id:string}>();
  function reset() { setResult(undefined); setError(''); }
  function create() {
    reset();
    try { setResult({...workshopProgram(kind,goal,feedback),id:kind+'-'+Date.now()}); }
    catch (e) { setError(e instanceof Error ? e.message : '入力を確認してください。'); }
  }
  const brief = result && ['目標：'+result.team.goal,...result.team.children.map(c=>c.role + '：' + c.goal + '。' + c.expect)].join('\n');
  return <div className="split">
    <section>
      <h2>何を進めますか？</h2>
      <label>仕事の種類<select value={kind} onChange={e=>{reset(); setKind(e.target.value as PlanKey);}}>
        {choices.map(k=><option value={k} key={k}>{plans[k].label}</option>)}</select></label>
      <label>目標と分かっていること<textarea rows={5} value={goal} maxLength={1200} placeholder={plans[kind].example}
        onChange={e=>{reset();setGoal(e.target.value);}}/></label>
      <div className="tools"><button className="link" onClick={()=>{reset();setGoal(plans[kind].example);}} disabled={!!goal}>例を入れる</button>
        <button className="link" onClick={()=>{
          reset();
          try {setGoal(protectDraft(goal).masked);setFeedback(protectDraft(feedback).masked);}
          catch {setError('内容を短くしてください。');}
        }}>個人情報の候補を伏せる</button></div>
      <label>前回から直したいこと（任意）<input value={feedback} maxLength={480}
        placeholder="例　専門用語を減らしたい" onChange={e=>{reset();setFeedback(e.target.value);}}/></label>
      <p className="muted">入力はこの画面だけで使います。保存する前に、個人情報や秘密が残っていないか確認してください。</p>
      <button className={common.next} onClick={create}>分担を組む <Layers size={17}/></button>
      {error && <p role="alert">{error}</p>}
    </section>
    <section className="sheet" aria-live="polite">
      <span className="eyebrow">{result?'本人の確認待ち':'分担の見本'}</span>
      <h2>{plans[kind].label}</h2>
      <ol>{(result?.team.children.slice(0,-1).map(c=>[c.role,c.goal,c.expect]) ??
        plans[kind].steps.map(([name,,work,check])=>[name,work,check])).map(([name,work,check])=>
          <li key={name}><b>{name}</b>　{work}{result && <small>確認点　{check}</small>}</li>)}</ol>
      {result && brief && <>
        <p>取りまとめを含めて最大{result.team.budget}回の試行。ここでは設計まで行いました。</p>
        <div className="tools"><button onClick={()=>save(result.id+'.eve',result.source)}><ArrowDownToLine size={16}/>設計を保存</button>
        <button onClick={()=>read(brief)}><Headphones size={16}/>台本にする</button></div>
        <details><summary>端末のEveで実行するには</summary>
          <p>保存したファイルの内容を確認し、リポジトリのルートで端末内のモデルを指定して計画を作ります。実際の保存先と未使用の作業フォルダを指定してください。実行はAMCで別途承認してください。</p>
          <code>node scripts/eve-amc.mjs init ./team-{result.id} ~/Downloads/{result.id}.eve --model qwen2.5:1.5b</code>
        </details></>}
    </section>
  </div>;
}

function Reader({text, setText, active}:{text:string;setText:(t:string)=>void;active:boolean}) {
  const [message, setMessage] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [casting, setCasting] = useState(new Map<string,string>());
  const [chapter, setChapter] = useState('');
  const [playing, setPlaying] = useState(false);
  const activeVoice = useRef<string | undefined>(undefined);
  const cancel = useRef<(()=>void)|null>(null);
  useEffect(()=>{
    const engine = window.speechSynthesis;
    const sync = ()=>{
      const available = engine?.getVoices().filter(v=>v.localService && /^ja(-|$)/iu.test(v.lang)) ?? [];
      setVoices(available);
      if (activeVoice.current && !available.some(v=>v.voiceURI===activeVoice.current)) cancel.current?.();
    };
    sync();
    engine?.addEventListener('voiceschanged',sync);
    const stop = ()=>cancel.current?.();
    window.addEventListener('pagehide',stop);
    return ()=>{ stop();engine?.removeEventListener('voiceschanged',sync);window.removeEventListener('pagehide',stop); };
  },[]);
  useEffect(()=>{if (!active) cancel.current?.();},[active]);
  let lines:ReturnType<typeof chapterLines> = [], issue = '';
  try { lines = chapterLines(text); } catch (e) {issue = (e as Error).message;}
  const chapters = Array.from(new Set(lines.map(l=>l.chapter)));
  const parts = lines.filter(l=>!chapter||chapter===l.chapter);
  const speakers = Array.from(new Set(lines.map(l=>l.speaker)));
  const chosen = (s:string) => casting.get(s) ?? voices[speakers.indexOf(s)%voices.length]?.voiceURI;
  function play() {
    let index = 0, stopped = false;
    function stop(reason = '停止しました。') {
      if (stopped) return;
      stopped = true;
      activeVoice.current = undefined;
      cancel.current = null;
      setPlaying(false);setMessage(reason);
      window.speechSynthesis?.cancel();
    }
    function next() {
      if (stopped) return;
      const line = parts[index++];
      if (!line) return stop('最後まで読みました。');
      const fail = ()=>stop('指定した端末内の声を使えません。声を選び直してください。');
      const uri = chosen(line.speaker);
      if (!uri) return fail();
      activeVoice.current = uri;
      try {
        const synth = eveLocalSynth(window.speechSynthesis,window.SpeechSynthesisUtterance,uri,fail);
        if (!synth) return fail();
        setMessage(index + ' / ' + parts.length + '　' + line.speaker + '　' + line.text);
        synth.speak(line.text,()=>queueMicrotask(next));
      } catch {fail();}
    }
    cancel.current = stop;
    setPlaying(true);
    next();
  }
  return <div className="split"><section>
    <h2>台本を読み上げる</h2><p>「# 章名」で章を分け、「話者：本文」で声を割り当てます。名前のない行は語りです。</p>
    <label>台本<textarea rows={11} maxLength={50000} value={text} disabled={playing}
      onChange={e=>{setText(e.target.value);setChapter('');setMessage('');}}/></label>
    <div className="tools">
    <button className="link" disabled={playing} onClick={()=>{try {setText(protectDraft(text).masked);setChapter('');setMessage('伏せた箇所と本文を確認してください。');} catch {setMessage('章ごとに分けてください。');}}}>個人情報の候補を伏せる</button>
    <button disabled={!!issue||!lines.length} onClick={()=>save('chapters.json',JSON.stringify(lines,null,2))}>章と話者を保存</button></div>
  </section><section className="sheet"><h2>声の割り当て</h2>
    <label>範囲<select value={chapter} disabled={playing} onChange={e=>setChapter(e.target.value)}>
      <option value="">全章</option>{chapters.map(c=><option key={c}>{c}</option>)}</select></label>
    {voices.length ? speakers.map(s=><label key={s}>{s}<select disabled={playing} value={chosen(s)} onChange={e=>setCasting(new Map(casting).set(s,e.target.value))}>
      {voices.map(v=><option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}</select></label>)
      : <p>端末内の日本語の声が見つかりません。端末で音声を追加すると再生できます。</p>}
    <button className={common.next} disabled={!playing && (!parts.length||!voices.length)} onClick={()=>playing?cancel.current?.():play()}>
      {playing?<><Square size={15}/>停止</>:<><Play size={15}/>読み上げる</>}</button>
    <p role="status">{issue || message}</p>
  </section></div>;
}

const tiers:Record<string,string> = {permanent:'継続枠',renewable:'定期補充',trial:'初回のみ'};
type ListedRoute = (typeof catalog.routes)[number];
export function ModelRow({route:r,today,records}:{route:ListedRoute | (typeof unlistedFreeTiers)[number];today:string;records?:Parameters<typeof freeTierRow>[2]}) {
  const free = freeTierRow(r,today,records), listed = 'checked' in r ? r : null;
  return <div className="route"><div><b>{r.model}</b>
    <small>{r.provider} · {listed ? '一覧の調査日 '+listed.checked : '外部の一覧に無い'} {r.flags.length ? ' · 条件の再確認が必要':''}</small>
    <small>無料枠の上限　{free.limit} · 期限　{free.until} · カード　{free.card}</small>
    <small>公式のページ　{free.page ? <a href={free.page} target="_blank" rel="noreferrer">{free.page}</a> : '未確認'}</small></div>
    <div><b>{free.label}</b><small>確かめた日　{free.confirmed ?? 'なし'}</small>{listed ? tiers[listed.tier] : '枠の種類は未確認'}{listed && listed.callNeuronsCap !== null && <small>Noahで入力4,096バイトの場合、上限 {listed.callNeuronsCap} Neurons</small>}</div></div>;
}
// 今日の日付は端末の時刻と地域で決まる。確かめた日より日付が遅れた地域では「未確認」の側に倒れる。
const localDay = (d = new Date()) =>
  [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export function Models() {
  const today = localDay();
  const [term, setTerm] = useState('');
  const [tier, setTier] = useState('');
  const [noCard, setNoCard] = useState(false);
  const [limit,setLimit] = useState(15);
  const found = (...words:string[]) => words.some(s=>s.toLowerCase().includes(term.trim().toLowerCase()));
  const rows = catalog.routes.filter(r=>(!tier||tier===r.tier)&&(!noCard||!r.card)&&found(r.provider,r.model,r.family));
  // 枠の種類は分からないので、種類で絞った時は出さない。カードの要否が未確認の物を「カード不要」に入れない。
  const unlisted = unlistedFreeTiers.filter(r=>!tier&&(!noCard||r.card===false)&&found(r.provider,r.model));
  return <section><h2>会話モデルの無料枠を比べる</h2>
    <p>調査時点の候補です。利用条件や残量は各社で確認してください。入力や設定は送信しません。枠の種類とカードの要否は、外部の一覧の値です。公式のページで確かめた記録が無い行は「未確認」と出します。確かめた日から {FREE_TIER_REVIEW_DAYS} 日（候補）を過ぎると「見直しが要る」と出ます。</p>
    <div className="tools">
      <label>モデル名・提供元<input type="search" placeholder="例　gpt-oss-20b" value={term} onChange={e=>{setTerm(e.target.value);setLimit(15);}}/></label>
      <label>枠の種類<select value={tier} onChange={e=>{setTier(e.target.value);setLimit(15);}}><option value="">すべて</option>
        {Object.entries(tiers).map(([k,label])=><option value={k} key={k}>{label}</option>)}</select></label>
      <label className="tick"><input type="checkbox" checked={noCard} onChange={()=>setNoCard(!noCard)}/>カード不要</label>
    </div>
    <p role="status"><b>{new Set(rows.map(r=>r.provider)).size}社　{new Set(rows.map(r=>r.family)).size}系統　{rows.length}経路</b></p>
    {rows.slice(0,limit).map(r=><ModelRow route={r} today={today} key={r.provider+' '+r.model}/>)}
    {limit<rows.length && <button onClick={()=>setLimit(limit+15)}>次の15件を表示</button>}
    {unlisted.length>0 && <><p>外部の一覧に無い候補（上の数に入れない）</p>
      {unlisted.map(r=><ModelRow route={r} today={today} key={r.provider+' '+r.model}/>)}</>}
    <details><summary>端末内モデルと必要な容量</summary><p>実際に使うときは端末側で版と同意を照合します。この画面からインストールは行いません。</p>
      {NOAH_MODELS.filter(m=>!('unfiltered' in m && m.unfiltered)).map(m=><p key={m.id}>{m.name} · {(m.bytes/1e9).toFixed(2)} GB · {m.license}</p>)}</details>
    <p className="muted"><a href="https://github.com/RitOnchain/awesome-free-ai-apis" target="_blank" rel="noreferrer">Awesome Free AI APIs · @RitOnchain</a>　<a href={catalog.source.license} target="_blank" rel="noreferrer">CC BY 4.0</a>　{catalog.source.changes}</p>
  </section>;
}

function Guide() {
  const [id,setId]=useState(0);
  const [checked,setChecked]=useState(new Set<string>());
  const [hours,setHours]=useState(3);
  const guide=guides[id];
  const list=guide.checks.map((item,i)=>({item,key:id+'-'+i}));
  return <div className="split"><section><h2>学習と事前確認</h2>
    <label>テーマ<select value={id} onChange={e=>setId(Number(e.target.value))}>
      {guides.map((g,i)=><option value={i} key={g.title}>{g.title}</option>)}</select></label>
    <p>{guide.note}</p>
    {guide.hours && <label>週に使える時間<select value={hours} onChange={e=>setHours(Number(e.target.value))}>
      {[1,2,3,5,8,10,15,20].map(h=><option key={h} value={h}>{h}時間</option>)}</select>
      <small>目安は約{Math.ceil(guide.hours/hours)}週間です。</small></label>}
    <a className={common.textLink} href={guide.link} target="_blank" rel="noreferrer">資料を開く <ArrowUpRight size={16}/></a>
  </section><section className="sheet">
    <span className="eyebrow">{list.filter(l=>checked.has(l.key)).length} / {list.length} 件を確認</span>
    <h2>{guide.title}</h2>
    {list.map(({item,key})=><label className="tick" key={key}><input type="checkbox" checked={checked.has(key)} onChange={()=>{
      const next=new Set(checked);if(!next.delete(key)) next.add(key);setChecked(next);
    }}/>{item}</label>)}
    <button className={common.next} onClick={()=>save('review.txt',[guide.title,guide.note,guide.link,
      ...(guide.hours ? ['週'+hours+'時間で約'+Math.ceil(guide.hours/hours)+'週間'] : []),
      ...list.map(({key,item})=>(checked.has(key)?'[x] ':'[ ] ')+item)].join('\n'))}><ArrowDownToLine size={16}/>確認メモを保存</button>
  </section></div>;
}

const tabs = [['分担',PenLine],['読み上げ',Headphones],['モデル',Layers],['学ぶ',BookOpen]] as const;
function Studio() {
  const [tab,setTab]=useState(0);
  const [script,setScript]=useState('');
  const [revision,setRevision]=useState(0);
  return <main className={common.page}>
    <header><strong>Eve<span>.</span></strong><small><HardDrive size={16}/>端末内で作業</small></header>
    <div className="mast"><div><span className="eyebrow">avokado　/　Eve</span><h1>制作室</h1></div>
    <nav aria-label="作業">{tabs.map(([label,Icon],i)=>
      <button key={label} aria-pressed={tab===i} onClick={()=>setTab(i)}><Icon size={18}/>{label}</button>)}</nav></div>
    <div hidden={tab!==0}><Editor read={brief=>{
      if (script && script!==brief && !confirm('読み上げの台本を今回の分担に置き換えますか？')) return;
      setScript(brief);setRevision(revision+1);setTab(1);
    }}/></div>
    <div hidden={tab!==1}><Reader key={revision} active={tab===1} text={script} setText={setScript}/></div>
    <div hidden={tab!==2}><Models/></div><div hidden={tab!==3}><Guide/></div>
    <footer><CircleCheck size={16}/>外部への送信なし。画面を閉じる前に、必要なファイルを保存してください。</footer>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Studio/>);
