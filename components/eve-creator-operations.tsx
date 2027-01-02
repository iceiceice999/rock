'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Download, X } from 'lucide-react';
import { origins, type Origin } from '../lib/eve-studio';
import { advice, advanceEdition, channelIds, channels, chooseRoutes, describeWork, goals, media, prepareCopy,
  releaseSteps, type Channel, type Work, type Route, type Stats, type Edition } from '../lib/eve-creator-routing';
import { emptyBook, readBook, rememberEdition, serializeBook } from '../lib/eve-creator-book';
import { Amount, Archive, Check, Select, downloadFile } from './eve-creator-shared';
import CreatorJobs from './eve-creator-jobs';
import CreatorEconomy from './eve-creator-economy';
import ui from './eve-story.module.css';
import css from './eve-creator.module.css';

const tabs = { work:'届け先', log:'運用記録', jobs:'仕事', money:'収支の試算' };
type Tab = keyof typeof tabs;

export default function EveCreatorOperations({ close }: { close: () => void }) {
  const [active, show] = useState<Tab>('work');
  const [book, setBook] = useState(emptyBook);
  const [dirty, setDirty] = useState(false);
  const [seed, suggest] = useState('');
  const [income, compare] = useState({ amount: 100000 });
  const [message, say] = useState('');
  const shell = useRef<HTMLDivElement>(null);
  const work = book.draft;
  const plan = chooseRoutes(work);
  function edit(patch: Partial<Work>) {
    setBook(b => ({ ...b, draft: {...b.draft, ...patch} }));
    say(''); setDirty(true);
  }
  function move(tab: Tab) {
    show(tab); say(''); (shell.current?.closest('dialog') ?? window).scrollTo(0,0);
  }
  function quit() {
    if (!dirty || window.confirm('画面内の入力は消えます。必要な記録は保存しましたか？')) close();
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
      const files = prepareCopy(work, id);
      downloadFile('Eve-' + id + '-draft.zip', zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)]))));
      say('紹介文と告知文の保存を開始しました。外部には送信していません。');
    } catch { say('保存できませんでした。作品の条件と端末の空き容量を確認してください。'); }
  }
  function register(id: Channel) {
    try {
      const permitted = [...plan.main, ...plan.promo].map(r => r.id);
      setBook(rememberEdition(book, id, permitted)); setDirty(true); move('log');
    } catch (error) { say(error instanceof Error ? error.message : '記録できません。'); }
  }
  function route(row: Route) {
    const label = channels[row.id];
    return <article key={row.id} className={css.section}>
      <div className={css.line}><h3>{label.name}</h3><span className={css.caption}>{row.purpose}・未送信</span></div>
      <p>{row.reason}</p>
      {label.url && <a href={label.url} target="_blank" rel="noreferrer">公式の条件を確認 ↗</a>}
      <div className={ui.row}>
        <button type="button" onClick={()=>void makeCopy(row.id)}><Download size={16}/>紹介文を保存</button>
        <button type="button" className={row === plan.main[0] ? ui.primary : undefined} onClick={()=>register(row.id)}>記録を始める<ArrowRight size={16}/></button>
      </div>
    </article>;
  }
  return <div className={ui.shell + ' ' + css.panel} ref={shell}>
    <header className={ui.header}><h2>作品と仕事</h2><button type="button" aria-label="閉じる" onClick={quit}><X size={20}/></button></header>
    <nav className={css.nav} aria-label="作品と仕事">{(Object.keys(tabs) as Tab[]).map(k=><button type="button" key={k}
      aria-pressed={k===active} onClick={()=>move(k)}>{tabs[k]}{k==='log' && book.editions.length>0 ? ' ' + book.editions.length : ''}</button>)}</nav>
    <div hidden={active!=='work'} className={css.grid}>
      <section className={css.flow}>
        <h3>何を、どう届けたいですか？</h3>
        <label>作品名<input value={work.title} placeholder="例　雨の日の喫茶店" maxLength={80} onChange={e=>edit({title:e.target.value})}/></label>
        <div className={css.fields}>
          <Select label="作品の種類" options={media} value={work.medium} set={medium=>edit({medium, rights:false, origin:'unknown', invited:false})}/>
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
        <label>伝えたいこと<textarea rows={3} maxLength={600} placeholder="あらすじや、楽しんでほしいところ" value={work.brief} onChange={e=>edit({brief:e.target.value})}/></label>
        <label>見本に使う抜粋（任意）<textarea rows={2} maxLength={1200} value={work.sample} onChange={e=>edit({sample:e.target.value, rights:false})}/></label>
        <Check value={work.rights} set={v=>edit({rights:v})}>{work.adult?'18歳以上で、登場人物が全員成人の創作であること、':'対象年齢、'}本編と見本の権利・利用条件を確認しました</Check>
      </section>
      <section className={css.result} aria-live="polite">
        <div className={css.line}><strong>届け先の提案</strong>
          <button type="button" onClick={()=>edit({paused:!work.paused})}>{work.paused?'再開':'提案を止める'}</button>
        </div>
        {plan.stop ? <p>{plan.stop}</p> : <>
          {plan.main.length ? route(plan.main[0]) : <p>本編の候補がありません。下の理由を確認してください。</p>}
          {plan.main.length > 1 && <details><summary>ほかの候補</summary>{plan.main.slice(1).map(route)}</details>}
          {plan.promo.map(route)}
          {(plan.main.length>0 || plan.promo.length>0) && <>
            <div className={css.section}><h3>告知文の下書き</h3><p>{describeWork(work).announcement}</p></div>
            <p>保存するのは紹介文・告知文・確認事項と入力した見本です。本編と仕事の記録は含みません。</p>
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
      {!book.editions.length && <div className={css.result}><h3>最初の作品を登録しましょう</h3><button type="button" onClick={()=>move('work')}>届け先を選ぶ</button></div>}
      {book.editions.map((entry,index)=><Journal key={JSON.stringify([entry.id,entry.work.title,entry.work.by,entry.work.medium,index,entry.stats,entry.trail])}
        entry={entry} save={next=>{setBook(b=>({...b, editions:b.editions.map((v,i)=>i===index?next:v)}));setDirty(true);}}
        useDraft={()=>{if (!work.title && !work.brief && !work.sample || window.confirm('現在の下書きと入れ替えますか？')) {
          edit({...entry.work, rights:false, origin:'unknown', invited:false}); move('work');
        }}}
        offer={()=>{ suggest(entry.work.title); move('jobs'); }}/>)}
      {book.editions.length>0 && <button type="button" onClick={()=>{
        if (window.confirm('全作品の記録と下書きを画面から消しますか？ 保存したファイルは残ります。')) setBook(emptyBook());
      }}>画面の作品記録を消す</button>}
    </section>
    {(active==='log'||active==='work') && <Archive name="作品の記録" save={()=>serializeBook(book)} load={text=>{setBook(readBook(text));setDirty(true);say('');}}/>}
    <div hidden={active!=='jobs'}><CreatorJobs seed={seed} onChange={()=>setDirty(true)} onCompare={n=>{compare({ amount: n });move('money');}}/></div>
    <div hidden={active!=='money'}><CreatorEconomy openJobs={()=>move('jobs')} income={income} onChange={()=>setDirty(true)}/></div>
  </div>;
}

function Journal({entry, save, offer, useDraft}: {entry: Edition; save:(e:Edition)=>void; offer:()=>void; useDraft:()=>void}) {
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
    {entry.trail.map(e=><p key={e.step}>{e.step}　{new Date(e.at).toLocaleDateString('ja-JP')}　{e.ref}</p>)}
    {current!=='取り下げ' && <>
      <div className={ui.row}>
        <button type="button" onClick={()=>save({...entry, work:{...entry.work, paused:!stopped}})}>{stopped?'記録を再開':'運用を止める'}</button>
        {!stopped && <button type="button" onClick={useDraft}>別の届け先を検討</button>}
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
    {error && <output role="alert">{error}</output>}
  </article>;
}
