'use client';

import { ArrowUpRight, RefreshCw, FolderOpen } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { companyStats, companyTimeline, eveCompanies, measuredRows, myCompanies, publicCompanies,
  type CompanyEvent, type CompanySource } from '@/lib/noah-company-timeline';
import type { NoahFeedPage } from '@/lib/noah-feed';
import type { NoahAskItem } from '@/lib/noah-ask-view';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { useNoahLocale } from './noah-locale';
import { noahPanelRunFromCloud } from '@/lib/noah-work-panels';
import { NoahWorkPanels } from './noah-work-panels';
import pins from './noah-pins.module.css';
import styles from './noah-company-timeline.module.css';

const tabs = [['public','公開情報'], ['mine','自分の依頼'], ['eve','Eveの記録']] as const;
const note = {
  public: '読み込んだ公開版と掲載情報を新しい順に表示します。依頼の成果は本人だけが確認できます。',
  mine: '自分の直近の依頼です。応答が届いても、内容の確認は必要です。',
  eve: 'この端末だけで開きます。集計から模擬回答と承認前の計画を除きます。',
};

type Directory = { cards?: Parameters<typeof myCompanies>[1] };
export default function NoahCompanyTimeline({cards}:Directory) {
  const {t} = useNoahLocale();
  const [source,setSource] = useState<CompanySource>('public');
  const [revision,refresh] = useState(0);
  return <section className={styles.page} aria-labelledby="company-heading">
    <header className={styles.heading}>
      <h2 id="company-heading">{t('活動記録')}</h2>
      {source !== 'eve' && <button type="button" aria-label={t('更新')} onClick={()=>refresh(n=>n+1)}><RefreshCw size={17}/></button>}
    </header>
    <div className={pins.timelineTools}><fieldset className={pins.timelineTabs} aria-label={t('表示する記録')}>
      {tabs.map(([key,label])=><button key={key} type="button" aria-pressed={source === key}
        onClick={()=>setSource(key)}>{t(label)}</button>)}
    </fieldset></div>
    <p className={styles.note}>{t(note[source])}</p>
    <CompanyList cards={cards} key={source + revision} source={source} retry={()=>refresh(n=>n+1)} />
  </section>;
}

function CompanyList({source,retry,cards}:Directory & {source:CompanySource;retry:()=>void}) {
  const {t,locale} = useNoahLocale();
  const [rows,setRows] = useState<CompanyEvent[]>([]);
  const [selected,select] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(source !== 'eve');
  const [signedOut,setSignedOut] = useState(false);
  const [cursor,setCursor] = useState<string | null>(null);
  const [next,load] = useState('');
  const scope = useRef<string | null>(null);
  const fileVersion = useRef(0);
  useEffect(()=>{
    if (source === 'eve') return;
    let active = true;
    let generation = 0;
    let request: AbortController | undefined;
    async function read() {
      request?.abort();
      const version = ++generation;
      request = new AbortController();
      const options = {cache:'no-store',signal:request.signal} as const;
      const current = () => active && generation === version;
      setBusy(true);
      try {
        if (source === 'mine') {
          const response = await fetch('/api/noah/ask',options);
          if (!current()) return;
          setSignedOut(response.status === 401);
          if (response.status === 401) {
            scope.current = null; setRows([]); select(''); setMessage('');
            return;
          }
          const data = await response.json() as {asks:NoahAskItem[]; ownerScope:string};
          if (!current()) return;
          if (!response.ok || !Array.isArray(data.asks) || !data.ownerScope) throw Error();
          if (scope.current !== data.ownerScope) select('');
          scope.current = data.ownerScope;
          setRows(companyTimeline(myCompanies(data.asks,cards)));
          setMessage('');
          return;
        }
        const [feed,catalog] = await Promise.allSettled([
          fetch('/api/noah/feed?order=latest' + (next ? '&cursor=' + encodeURIComponent(next) : ''), options)
            .then(async response => { if (!response.ok) throw Error(); return response.json() as Promise<NoahFeedPage>; }),
          next ? Promise.resolve([]) : fetch('/api/noah/combinations',options)
            .then(async response => { if (!response.ok) throw Error(); return response.json(); }),
        ]);
        if (!current()) return;
        const page = feed.status === 'fulfilled' && Array.isArray(feed.value?.entries) ? feed.value : null;
        const items = catalog.status === 'fulfilled' && Array.isArray(catalog.value) ? catalog.value : null;
        if (next && (!page || scope.current !== page.ownerScope)) throw Error();
        scope.current = page?.ownerScope ?? null;
        const updates = publicCompanies(page?.entries ?? [],items ?? []);
        setRows(old=>companyTimeline(next ? [...old,...updates] : updates));
        setCursor(page?.nextCursor ?? null);
        if (!next) setMessage(!page && !items ? '公開情報を読み込めませんでした。' :
          !page ? '公開版を読み込めませんでした。' : !items ? '掲載情報を読み込めませんでした。' : '');
      } catch {
        if (!current()) return;
        setCursor(null); select('');
        setRows([]);
        setMessage('記録を読み込めませんでした。');
      } finally {
        if (current()) setBusy(false);
      }
    }
    function hide() {
      generation++;
      request?.abort();
      setRows([]); select(''); setBusy(true);
    }
    function visibility() {
      if (document.hidden) hide(); else void read();
    }
    if (source === 'mine') {
      document.addEventListener('visibilitychange',visibility);
      window.addEventListener('pagehide',hide);
      window.addEventListener('pageshow',visibility);
    }
    void read();
    return ()=>{
      active = false; request?.abort();
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',visibility);
    };
  },[source,next,cards]);

  async function openReport(file: File) {
    const version = ++fileVersion.current;
    setRows([]); select(''); setMessage(''); setBusy(true);
    try {
      if (file.size > 4100000) throw Error();
      const events = companyTimeline(eveCompanies(await file.text()));
      if (version === fileVersion.current) setRows(events);
    } catch {
      if (version === fileVersion.current) setMessage('Eveの記録を開けません。ファイルの形式と容量を確認してください。');
    } finally {
      if (version === fileVersion.current) setBusy(false);
    }
  }
  const companies = new Map<string,string>();
  for (const row of rows) if (!companies.has(row.company)) companies.set(row.company,row.name);
  const names = new Set<string>(), duplicates = new Set<string>();
  for (const name of companies.values()) {
    if (names.has(name)) duplicates.add(name);
    names.add(name);
  }
  const visible = selected ? rows.filter(row=>row.company===selected) : rows;
  const counted = measuredRows(visible);
  const format = new Intl.DateTimeFormat(locale,{year:'numeric',month:'short',day:'numeric'});
  const newest = counted.length ? format.format(counted[0].at) : '';
  const oldest = counted.length ? format.format(counted[counted.length-1].at) : '';
  return <>
    {source === 'eve' && <div className={styles.import}>
      <label className={styles.action}><FolderOpen size={17}/>{t('Eveの記録を開く')}
        <input type="file" accept="application/json,.json" onChange={event=>{
          const file = event.target.files?.[0]; event.target.value = '';
          if (file) void openReport(file);
        }}/>
      </label>
      {rows.length > 0 && <button type="button" className={styles.action} onClick={retry}>{t('閉じる')}</button>}
      <details><summary>{t('記録の作り方')}</summary>
        <p>{t('Macで依頼の保存先を指定し、成果を含む本人用のファイルを作ります。')}</p>
        <code>node scripts/eve-amc.mjs timeline DIR &gt; company.json</code>
        <p>{t('読み込んだ内容は第三者の検収証明には使えません。')}</p>
      </details>
    </div>}
    {signedOut && <Link data-eye-lock="signin" className={styles.action} href={noahEsimAccessHref('/noah?tab=activity#noah-activity')}>{t('サインイン')}</Link>}
    {message && <div role="alert">{t(message)} {source !== 'eve' && <button className={styles.action} type="button" onClick={retry}>{t('再試行')}</button>}</div>}
    {rows.length > 0 && <>
      <div className={styles.filter}>
        <select aria-label={t('会社で絞り込む')} value={selected} onChange={event=>select(event.target.value)}>
          <option value="">{t('すべての会社')}</option>
          {[...companies].map(([id,name])=><option key={id} value={id}>{name}{duplicates.has(name) ? " · " + id.slice(-8) : ""}</option>)}
        </select>
        {newest && !message && <small>{oldest === newest ? newest : oldest + ' – ' + newest}</small>}
      </div>
      <p className={styles.note}>{t('Noah の中の記録です。法律上の会社ではありません')}</p>
      {!message && <dl className={styles.stats} aria-label={t('表示中の記録の集計')}>
        {companyStats(visible,source).map(([label,n])=><div key={label}><dt>{t(label)}</dt><dd>{n}</dd></div>)}
      </dl>}
      <ol className={styles.feed}>
        {visible.map(row=><li key={row.key}><article>
          <span className={styles.mark} aria-hidden="true">{Array.from(row.name)[0]}</span>
          <div className={styles.body}>
            <div className={styles.meta}>
              <button type="button" onClick={()=>select(selected ? '' : row.company)} aria-pressed={!!selected}>{row.name}</button>
              <time dateTime={new Date(row.at).toISOString()}>{row.stage==='catalog' ? t('確認日') + ' ' + format.format(row.at) :
                new Date(row.at).toLocaleString(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time>
            </div>
            {/* 終わりの 1 枚だけ。応答が届いた依頼と、本人が受け入れた記録の行に出す（成果の文字は渡さない）。 */}
            {(row.stage === 'returned' || row.stage === 'accepted') && !row.replay && [row.company.slice(row.company.indexOf(':') + 1)]
              .map(id => ({ id, name: cards?.find(card => card.id === id || card.feedbackId === id)?.name }))
              .map(({ id, name }) => noahPanelRunFromCloud({ state: 'returned' }, name ? { id, name } : null))
              .map(run => run && <NoahWorkPanels key="panels" compact run={run} />)}
            <strong className={styles.status} data-stage={row.stage}>{row.replay && t('模擬回答') + ' · '}{t(row.label)} {row.stage==='release' && row.text}</strong>
            {row.stage!=='release' && row.text && <p dir="auto">{row.roles ? row.text.replace(/^## 担当[0-9]+\n/gm,'') : row.text}</p>}
            {row.roles && <details><summary>{t('担当と試行回数')} · {row.roles.length}</summary>
              {row.roles.map((r,i)=><p key={i}>{r.role} × {r.attempts}</p>)}
            </details>}
            {row.href && <Link prefetch={false} href={row.href}>{t(row.stage==='returned' ? '結果を見る' : '詳細を見る')}<ArrowUpRight size={15}/></Link>}
          </div>
        </article></li>)}
      </ol>
    </>}
    {busy && <output>{t('読み込んでいます…')}</output>}
    {!busy && !rows.length && !signedOut && !message && source!=='eve' &&
      <output>{t(cursor ? 'このページにAgentの公開版はありません。' : '表示できる記録はまだありません。')}</output>}
    {cursor && <button className={styles.action} disabled={busy} type="button" onClick={()=>load(cursor)}>{t('もっと見る')}</button>}
  </>;
}
