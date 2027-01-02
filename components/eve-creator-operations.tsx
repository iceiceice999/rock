'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Download, X } from 'lucide-react';
import { ideaWork } from '../lib/eve-creator-intake';
import { draftMaterial, forgetDevice, grant, renewEditor, reviewEdition, revoke } from '../lib/eve-creator-operator';
import { cashTotals, validateCashBook } from '../lib/eve-creator-cash';
import type { CreatorDesk } from './eve-creator-desk';
import CreatorCashPanel from './eve-creator-cash';
import { origins, type Origin } from '../lib/eve-studio';
import { advice, advanceEdition, channelIds, channels, chooseRoutes, goals, media,
  releaseSteps, type Channel, type Work, type Route, type Stats, type Edition } from '../lib/eve-creator-routing';
import { emptyBook, readBook, rememberEdition, serializeBook } from '../lib/eve-creator-book';
import { Amount, Archive, Check, Select, downloadFile, yen } from './eve-creator-shared';
import CreatorJobs from './eve-creator-jobs';
import CreatorEconomy from './eve-creator-economy';
import ui from './eve-story.module.css';
import css from './eve-creator.module.css';

const tabs = { work:'届け先', log:'運用記録', jobs:'仕事', money:'収支の試算' };
type Tab = keyof typeof tabs;

export default function EveCreatorOperations({ close, desk }: { desk:CreatorDesk; close: () => void }) {
  const [active, show] = useState<Tab>('work');
  const {book,update:setBook,owner} = desk;
  const [generation,reload] = useState(0);
  const [idea, write] = useState('');
  const [ongoing, allow] = useState(false);
  const totals=book.editions.map(e=>cashTotals(e.cash));
  const sum=(key:keyof ReturnType<typeof cashTotals>)=>yen(totals.reduce((n,t)=>n+t[key],0));
  const [dirty, setDirty] = useState(false);
  const [seed, suggest] = useState('');
  const [income, compare] = useState({ amount: 100000 });
  const [message, say] = useState('');
  const shell = useRef<HTMLDivElement>(null);
  const work = book.draft;
  const plan = chooseRoutes(work);
  function edit(patch: Partial<Work>) {
    const contentChanged = Object.keys(patch).some(key=>!['cleared','affiliateApproved','rights','paused'].includes(key));
    setBook(b => ({ ...b, draft: {...b.draft, ...(contentChanged?{rights:false,cleared:undefined,affiliateApproved:false}:{}), ...patch} }));
    allow(false);
    say(''); setDirty(true);
  }
  function move(tab: Tab) {
    show(tab); say(''); (shell.current?.closest('dialog') ?? window).scrollTo(0,0);
  }
  function quit() {
    if (!dirty || window.confirm('仕事・試算は閉じると消えます。自動改稿を許可していない作品はこのタブを離れる前に保存してください。閉じますか？')) close();
  }
  useEffect(() => {
    const dialog = shell.current?.closest('dialog');
    const cancel = (e: Event) => { e.preventDefault(); quit(); };
    const unload = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); } };
    dialog?.addEventListener('cancel', cancel);
    window.addEventListener('beforeunload', unload);
    return () => { dialog?.removeEventListener('cancel', cancel); window.removeEventListener('beforeunload', unload); };
  });

  async function makeCopy(id: Channel) {
    try {
      const {zipSync, strToU8} = await import('fflate');
      const {files} = draftMaterial(work, id);
      downloadFile('Eve-' + id + '-draft.zip', zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)]))));
      say('紹介文と告知文の保存を開始しました。外部には送信していません。');
    } catch { say('保存できませんでした。作品の条件と端末の空き容量を確認してください。'); }
  }
  function existing(id:Channel) {
    return book.editions.find(e=>e.id===id && e.work.title.trim()===work.title.trim() &&
      e.work.medium===work.medium && e.work.by.trim()===work.by.trim() && e.trail.at(-1)?.step!=='取り下げ');
  }
  function register(id: Channel) {
    try {
      const permitted = [...plan.main, ...plan.promo].map(r => r.id);
      const saved=existing(id);
      if (ongoing && !desk.warning && saved) {
        const renewed=renewEditor(saved,work,owner);
        setBook({draft:emptyBook().draft,editions:book.editions.map(item=>item===saved?renewed:item)});
        allow(false);setDirty(true);move('log');return;
      }
      const next = rememberEdition(book, id, permitted);
      if (ongoing && !desk.warning) {
        const created=next.editions[0];
        const delegated=grant({...created,work},owner);
        next.editions[0]={...delegated,work:created.work};
      }
      setBook(next); allow(false); setDirty(true); move('log');
    } catch (error) { say(error instanceof Error ? error.message : '記録できません。'); }
  }
  function route(row: Route) {
    const label = channels[row.id];
    const pack = draftMaterial(work,row.id);
    return <article key={row.id} className={css.section}>
      <div className={css.line}><h3>{label.name}</h3><span className={css.caption}>{row.purpose}・未送信</span></div>
      <p>{row.reason}</p>
      <strong>{pack.format}</strong><p>{pack.acquisition}</p>
      <details open={row===plan.main[0]}><summary>原稿と告知を確認</summary>
        <p className={css.copy}>{pack.copy}</p><h3>告知</h3><p>{pack.teaser}</p>
      </details>
      {label.url && <a href={label.url} target="_blank" rel="noreferrer">公式の条件を確認 ↗</a>}
      <div className={ui.row}>
        <button type="button" onClick={()=>void makeCopy(row.id)}><Download size={16}/>原稿一式を保存</button>
        <button type="button" className={row === plan.main[0] ? ui.primary : undefined} onClick={()=>register(row.id)}>{ongoing && existing(row.id)?'この版の自動改稿を再度許可する':row===plan.main[0]?'この案で担当を作る':'この候補で担当を作る'}<ArrowRight size={16}/></button>
      </div>
    </article>;
  }
  return <div className={ui.shell + ' ' + css.panel} ref={shell}>
    <header className={ui.header}><h2>作品と仕事</h2><button type="button" aria-label="閉じる" onClick={quit}><X size={20}/></button></header>
    <nav className={css.nav} aria-label="作品と仕事">{(Object.keys(tabs) as Tab[]).map(k=><button type="button" key={k}
      aria-pressed={k===active} onClick={()=>move(k)}>{tabs[k]}{k==='log' && book.editions.length>0 ? ' ' + book.editions.length : ''}</button>)}</nav>
    {desk.warning && <p role="alert" className={css.notice}>{desk.warning}</p>}
    <div hidden={active!=='work'} className={css.grid}>
      <section className={css.flow}>
        <h3>作品や気づきから始める</h3>
        {desk.waiting.length>0 && <details><summary>ほかの制作物・下書き（{desk.waiting.length}）</summary>
          <div className={ui.row}>{desk.waiting.map((w,i)=><button key={i} type="button" onClick={()=>{desk.capture(w);allow(false);}}>{w.title||media[w.medium]}</button>)}</div>
        </details>}
        <p>ゲームや漫画の制作後は、ここに候補が届きます。原稿や秘密は入力せず、外に出せる部分だけを使います。</p>
        <details open={!work.title && work.medium==='comic' && !work.brief || undefined}><summary>一言から原稿を作る</summary>
          <label>公開してよい着想<textarea rows={2} maxLength={600} value={idea} placeholder="例　朝の散歩で決めるのは、今日やらないことを一つだけ。" onChange={e=>write(e.target.value)}/></label>
          <button type="button" disabled={!idea.trim()} onClick={()=>{const next=ideaWork(idea,true);if(next){desk.capture(next);write('');allow(false);say('');}}}>売り方を考える</button>
        </details>
        {work.medium==='method' && <p className={css.notice}>元のデータ・所属名・未公開の数値は入れません。別の場面でも使える関係式や手順と、ゼロから作った例だけにします。</p>}
        <label>作品名<input value={work.title} placeholder="例　雨の日の喫茶店" maxLength={80} onChange={e=>edit({title:e.target.value})}/></label>
        <div className={css.fields}>
          <Select label="作品の種類" options={media} value={work.medium} set={medium=>edit({medium, rights:false, origin:'unknown', invited:false,
            ...(medium==='method'||work.medium==='method'?{title:'',by:'',sample:'',brief:'',adult:false}:{} )})}/>
          <Select label="目的" options={goals} value={work.goal} set={goal=>edit({goal})}/>
        </div>
        {work.medium==='game' && <>
          <Select label="ゲームの形式" value={work.gameBuild} options={{pc:'PC',web:'Web',roblox:'Roblox Studio',other:'その他・未定'}}
            set={gameBuild=>edit({gameBuild,invited:false})}/>
          {work.gameBuild==='web' && <Check value={work.invited} set={v=>edit({invited:v})}>YouTube Playablesへの招待と権限を確認済み</Check>}
        </>}
        <Select label="本編へのAI利用（紹介文だけの利用を除く）" options={origins} value={work.origin} set={(origin:Origin)=>edit({origin,rights:false})}/>
        <Check value={work.adult} set={v=>edit({adult:v, rights:false})}>成人向けの創作作品</Check>
        <Check value={work.ownSite} set={v=>edit({ownSite:v})}>自分のサイトやブログに掲載できる</Check>
        <details><summary>使わない掲載先を選ぶ</summary>
          {channelIds.map(id=><Check key={id} value={work.excluded.includes(id)}
            set={v=>edit({excluded:v?[...work.excluded,id]:work.excluded.filter(k=>k!==id)})}>{channels[id].name}を除外</Check>)}
        </details>
        <label>名義（任意）<input value={work.by} maxLength={48} onChange={e=>edit({by:e.target.value})}/></label>
        <label>{work.medium==='method'?'公開可能な一般則・式・コツ':'伝えたいこと'}<textarea rows={3} maxLength={600} placeholder={work.medium==='method'?'例　1個あたりの待ち時間＝合計時間÷個数':'あらすじや、楽しんでほしいところ'} value={work.brief} onChange={e=>edit({brief:e.target.value})}/></label>
        <label>{work.medium==='method'?'架空の使用例（必須）':'見本に使う抜粋（任意）'}<textarea rows={2} maxLength={1200} value={work.sample} onChange={e=>edit({sample:e.target.value, rights:false})}/></label>
        <Check value={!!work.exclusive} set={v=>edit({exclusive:v})}>独占・先行公開など、ほかの配信を制限する条件がある</Check>
        {work.medium==='method' && <>
          <Check value={!!work.cleared?.affiliation} set={v=>edit({cleared:{...work.cleared,affiliation:v},rights:false})}>所属先・共同研究者・契約上の権利と必要な許諾を確認した</Check>
          <Check value={!!work.cleared?.publication} set={v=>edit({cleared:{...work.cleared,publication:v},rights:false})}>守秘・未発表・出願の扱いを確認し、この内容の公表・販売が許されている</Check>
          <Check value={!!work.cleared?.privacy} set={v=>edit({cleared:{...work.cleared,privacy:v},rights:false})}>個人情報を除き、架空の例から元資料や対象者を特定できないと確認した</Check>
        </>}
        {work.medium==='affiliate' && <Check value={!!work.affiliateApproved} set={v=>edit({affiliateApproved:v,rights:false})}>この案件の提携・掲載先・広告表示と利用条件を確認した</Check>}
        <Check value={work.rights} set={v=>edit({rights:v})}>{work.adult?'18歳以上で、登場人物が全員成人の創作であること、':'対象年齢、'}本編と見本の権利・公表・併売条件を確認しました</Check>
      </section>
      <section className={css.result} aria-live="polite">
        <div className={css.line}><strong>届け先の提案</strong>
          <button type="button" onClick={()=>edit({paused:!work.paused})}>{work.paused?'再開':'提案を止める'}</button>
        </div>
        {plan.stop ? <p>{plan.stop}</p> : <>
          {!!(plan.main.length || plan.promo.length) && !desk.warning && <Check value={ongoing} set={allow}>この作品の運用記録をこの端末に保存し、30日間、反応に応じた告知の改稿を任せる（外部送信なし）</Check>}
          {plan.main.length ? route(plan.main[0]) : <p>本編の候補がありません。下の理由を確認してください。</p>}
          {plan.main.length > 1 && <details><summary>ほかの候補</summary>{plan.main.slice(1).map(route)}</details>}
          {plan.promo.map(route)}
          {(plan.main.length>0 || plan.promo.length>0) && <>
            <p>原稿一式には公開用の文章・告知・確認事項を入れます。仕事・入金の記録は含めません。掲載・契約・支払いは行いません。</p>
          </>}
          <details open={!plan.main.length}><summary>候補から外した理由</summary>
            {plan.excluded.map(r=><p key={r.id}>{channels[r.id].name}　{r.blocked}</p>)}
          </details>
        </>}
        {message && <output className={css.notice}>{message}</output>}
      </section>
    </div>
    <section hidden={active!=='log'} className={css.flow}>
      <p>本人が公式画面で確認した経過を記録します。外部と同期せず、売上や残高には反映しません。</p>
      {book.editions.some(e=>e.cash?.entries.length) && <div className={css.result}>
        <h3>本人の記録に基づく集計</h3><p>直接受取分 {sum('direct')}　会社から受取済み {sum('distributed')}</p>
        <strong>本人の差引 {sum('net')}</strong><p>会社受領分 {sum('company')} は本人の合計に含めません。未入力の費用や口座との一致は未確認です。</p>
      </div>}
      {!book.editions.length && <div className={css.result}><h3>最初の作品を登録しましょう</h3><button type="button" onClick={()=>move('work')}>届け先を選ぶ</button></div>}
      {book.editions.map((entry,index)=><Journal key={JSON.stringify([generation,entry.cash?.editionId,entry.id,entry.work.title,entry.work.by,entry.work.medium,index,entry.stats,entry.trail])}
        entry={entry} owner={owner} save={next=>{
          validateCashBook(book.editions.map((e,i)=>i===index?next.cash:e.cash));
          const reviewed=desk.warning?revoke(next):reviewEdition(next,owner,Date.now());
          setBook(b=>({...b, editions:b.editions.map((v,i)=>i===index?reviewed:v)}));setDirty(true);
        }}
        useDraft={()=>{if (!work.title && !work.brief && !work.sample || window.confirm('現在の下書きと入れ替えますか？')) {
          edit({...entry.work, rights:false, origin:'unknown', invited:false,cleared:undefined,affiliateApproved:false}); move('work');
        }}}
        offer={()=>{ suggest(entry.work.title); move('jobs'); }}/>)}
      {book.editions.length>0 && <button type="button" onClick={()=>{
        if (window.confirm('全作品の記録と下書き、端末の自動改稿用の控えを消しますか？ 保存したファイルは残ります。')) setBook(emptyBook());
      }}>画面の作品記録を消す</button>}
    </section>
    {(active==='log'||active==='work') && <Archive name="作品の記録" save={()=>serializeBook(book)} load={text=>{setBook(readBook(text));allow(false);reload(v=>v+1);setDirty(true);say('');}}/>}
    <div hidden={active!=='jobs'}><CreatorJobs seed={seed} onChange={()=>setDirty(true)} onCompare={n=>{compare({ amount: n });move('money');}}/></div>
    <div hidden={active!=='money'}><CreatorEconomy openJobs={()=>move('jobs')} income={income} onChange={()=>setDirty(true)}/></div>
  </div>;
}

function Journal({entry, owner, save, offer, useDraft}: {entry: Edition; owner:string; save:(e:Edition)=>void; offer:()=>void; useDraft:()=>void}) {
  const [ref, setRef] = useState('');
  const [error, warn] = useState('');
  const [stats, change] = useState<Stats>(entry.stats ?? {views:0, requests:0, orders:0, refunds:0});
  const current = entry.trail.at(-1)?.step ?? '準備中';
  const next = releaseSteps[releaseSteps.indexOf(current)+1];
  const fields = {views:'閲覧',requests:'問い合わせ',orders:'注文',refunds:'返品'};
  const stopped = entry.work.paused;
  function advance(step: typeof releaseSteps[number]) {
    try { save(advanceEdition(entry, step, ref.trim(), new Date().toISOString())); setRef(''); warn(''); }
    catch { warn('受付番号など、確認に使った記号を半角英数字で入力してください。'); }
  }
  return <article className={css.result}>
    <div className={css.line}><h3>{entry.work.title}</h3><strong>{stopped?'停止中':current}</strong></div>
    <p>{entry.work.by}　{channels[entry.id].name}　{goals[entry.work.goal]}</p>
    {entry.editor && <div className={css.section}>
      <strong>{entry.editor.task}担当　改稿 {entry.editor.reviews} 回</strong>
      <p>{entry.editor.note}</p>
      <p className={css.copy}>{entry.editor.revision}</p>
      {entry.editor.previous && <details><summary>前の告知に戻す</summary><p>{entry.editor.previous}</p>
        <button type="button" onClick={()=>{const a=entry.editor!;save({...entry,editor:{...a,revision:a.previous!,previous:a.revision}});}}>前稿を使う</button></details>}
      {entry.editor.until && entry.editor.owner===owner ? <>
        <p>端末内で改稿中 · {new Date(entry.editor.until!).toLocaleDateString('ja-JP')} まで。Eveを開くと再開します。</p>
        <button type="button" onClick={()=>save(revoke(entry))}>自動改稿を解除する</button>
      </> : <p>自動改稿は停止中です。条件を再確認し、同じ媒体で再度許可すると再開できます。</p>}
      {entry.editor.keptBy===owner && <button type="button" onClick={()=>{if(window.confirm('この作品の自動改稿を止めて端末の控えを消しますか？画面の記録は残ります。'))save(forgetDevice(entry));}}>この作品の端末の控えを消す</button>}
    </div>}
    {entry.trail.map(e=><p key={e.step}>{e.step}　{new Date(e.at).toLocaleDateString('ja-JP')}　{e.ref}</p>)}
    {current!=='取り下げ' && <>
      <div className={ui.row}>
        <button type="button" onClick={()=>save({...entry, work:{...entry.work, paused:!stopped}})}>{stopped?'記録を再開':'運用を止める'}</button>
        {!stopped && <button type="button" onClick={useDraft}>条件を再確認・別の届け先を検討</button>}
      </div>
      <label>公式画面で確認した番号・照合用の記号<input value={ref} onChange={e=>setRef(e.target.value)} maxLength={64}/></label>
      <div className={ui.row}>
        {!stopped && next && next!=='取り下げ' && <button type="button" onClick={()=>advance(next)}>{next}を記録</button>}
        <button type="button" onClick={()=>advance('取り下げ')}>取り下げを記録</button>
      </div>
      {current==='公開' && !stopped && <div className={css.section}>
        <div className={css.fields}>{(Object.keys(fields) as (keyof Stats)[]).map(k=><Amount key={k} label={fields[k]+'（件）'} value={stats[k]} set={v=>change({...stats,[k]:v})}/>)}</div>
        <button type="button" onClick={()=>{try { advice(stats); save({...entry,stats});warn(''); } catch { warn('件数は0以上の整数で、返品は注文数以内で入力してください。'); }}}>反応を記録する</button>
        {entry.stats && <><p>{advice(entry.stats)}</p>{entry.stats.requests>0 && <button type="button" onClick={offer}>依頼の条件を整理する</button>}</>}
      </div>}
    </>}
    {(current==='公開'||current==='取り下げ') && <details><summary>作品の入金・返金・紹介報酬</summary>
      <CreatorCashPanel cash={entry.cash} save={cash=>save({...entry,cash})}/>
    </details>}
    {error && <output role="alert">{error}</output>}
  </article>;
}
