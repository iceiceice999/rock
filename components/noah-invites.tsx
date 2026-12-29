'use client';
import { NoahText, useNoahLocale } from '@/components/noah-locale';

import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import NoahDetailTemplate from './noah-detail-template';
import NoahLoading from './noah-loading';
import detailStyles from './noah-project-detail.module.css';
import { noahInviteCoverUrl } from '@/lib/noah-cover';
import type { NoahInvite, NoahSharedAgent } from '@/lib/noah-invites';
import type { NoahReferralView } from '@/lib/noah-referral';
import NoahManagedInstallation from './noah-managed-installation';
import { startNoahVisiblePolling } from '@/lib/noah-visible-polling';
import WorkspaceShell from './workspace-shell';
import styles from './noah-agent-catalog.module.css';

/** 友だちの紹介の番号と、紹介された番号の登録（W-noah-launch-6）。切り替え NOAH_REFERRAL が閉じている時は、何も出さない。
 *  scope が空の時（招待の入口を読めない eSIM のサインイン）は、紹介の入口が返した本人の印（ownerScope）を使う。 */
export function NoahReferralBox({ scope }: { scope: string }) {
  const { t } = useNoahLocale();
  const [view,setView] = useState<Extract<NoahReferralView,{open:true}>|null>(null), [code,setCode] = useState(''), [error,setError] = useState(''), [busy,setBusy] = useState(false), [copied,setCopied] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    const c=new AbortController();
    void fetch('/api/noah/referral',{cache:'no-store',signal:c.signal}).then(async r=>{
      const d=await r.json() as NoahReferralView;
      if(!c.signal.aborted)setView(r.ok && d.open && (!scope || d.ownerScope===scope)?d:null);
    }).catch(()=>{if(!c.signal.aborted)setView(null);});
    return ()=>c.abort();
  },[scope]);
  async function act(body:{action:'issue'}|{action:'claim';code:string}) {
    if(lock.current || !view)return;lock.current=true;setBusy(true);setError('');
    try {
      const r=await fetch('/api/noah/referral',{method:'POST',headers:{'Content-Type':'application/json',[OWNER_SCOPE_HEADER]:view.ownerScope},body:JSON.stringify(body)});
      const d=await r.json() as NoahReferralView & {error?:string};
      if(!r.ok || !d.open)throw new Error(d.error || '紹介を確かめられません。もう一度お試しください。');
      setView(d);setCode('');
    }catch(e){setError(e instanceof Error?e.message:'紹介を確かめられません。もう一度お試しください。');}finally{lock.current=false;setBusy(false);}
  }
  if(!view)return null;
  return <section className={styles.notice} aria-label={t('友だちを紹介する')}><h2>{t('友だちを紹介する')}</h2>
    <p>{t('紹介した人と、紹介された人の両方に、ニューロンを {points} ずつ渡します。',{points:view.terms.points.toLocaleString('en-US')})}</p>
    <p>{t('渡すのは、紹介された人が eSIM の最初の月を払い、最初の仕事を 1 つ終え、eSIM の回線を端末で確かめた後です。')}</p>
    <p>{t('ニューロンは Noah の中だけで使えます。紹介した人の分は、1 か月に {people} 人までです。',{people:view.terms.monthlyPeople})}</p>
    <p>{t('渡したニューロンを使えるのは {days} 日です。',{days:view.terms.validDays})}</p>
    <div className={styles.fields}>
      {view.code?<><label>{t('あなたの紹介の番号')}<input readOnly value={view.code} /></label>
        <button type="button" onClick={()=>{void navigator.clipboard.writeText(view.code!).then(()=>setCopied(true)).catch(()=>setCopied(false));}}>{t(copied?'番号をコピーしました':'番号をコピー')}</button>
        <p>{t('条件を待っている人 {waiting} 人・お礼を受け取った紹介 {rewarded} 人',{waiting:view.waiting,rewarded:view.rewarded})}</p>
        {view.link?.consented && <><h3>{t('紹介リンクから来た数')}</h3>
          <ul>{([['今日',view.link.counts.today],['7 日',view.link.counts.week],['30 日',view.link.counts.month]] as const).map(([label,n])=><li key={label}>{t(label)}: {t('開いた {opened} ・ つないだ {connected} ・ 使われた {used}',{opened:n.opened,connected:n.connected,used:n.used})}</li>)}</ul>
          <p>{t('自分で開いた分は数えません。だれが来たかは残しません。')}</p></>}
        {view.link?.stopped && <p>{t('この紹介の番号は、今は使えません。')}</p>}</>
        :<button type="button" disabled={busy} onClick={()=>{void act({action:'issue'});}}>{t('紹介の番号を出す')}</button>}
    </div>
    {view.linked?<p>{t('紹介の番号を登録してあります。')}</p>:<form className={styles.fields} onSubmit={e=>{e.preventDefault();void act({action:'claim',code});}}>
      <label>{t('紹介された番号')}<input value={code} maxLength={40} autoCapitalize="characters" autoComplete="off" onChange={e=>setCode(e.target.value)} /></label>
      <p>{t('登録できるのは 1 回だけです。後から変えられません。')}</p>
      <button disabled={busy || !code.trim()}>{t('番号を登録する')}</button>
    </form>}
    {error && <p className={styles.error} role="alert">{t(error)}</p>}
  </section>;
}

export function NoahInviteManager({ agentId, scope, hasSource, hasRuntime }: { agentId: string; scope: string; hasSource: boolean; hasRuntime: boolean }) {
  const [invites,setInvites] = useState<NoahInvite[]>([]), [error,setError] = useState(''), [busy,setBusy] = useState(false), [tick,setTick] = useState(0);
  const [days,setDays] = useState('7'), [maxUses,setMaxUses] = useState('1'), [recipient,setRecipient] = useState(''), [source,setSource] = useState(false), [link,setLink] = useState('');
  const [execution,setExecution] = useState(false);
  const [copied,setCopied] = useState(false);
  const [checkedAt,setCheckedAt] = useState(0);
  const request = useRef<{fingerprint:string;body:Record<string,unknown>} | null>(null), lock = useRef(false);
  useEffect(() => {
    const c=new AbortController();
    void fetch(`/api/noah/invites?agentId=${agentId}`,{cache:'no-store',signal:c.signal}).then(async r=>{
      const d=await r.json() as {invites:NoahInvite[];ownerScope:string;error?:string};
      if(!r.ok || d.ownerScope!==scope)throw new Error(d.error || 'アカウントを確認できません。');
      if(!c.signal.aborted){setInvites(d.invites);setCheckedAt(Date.now());}
    }).catch(e=>{if(!c.signal.aborted){setInvites([]);setError(e.message);}});
    return ()=>c.abort();
  },[agentId,scope,tick]);
  useEffect(()=>{const timer=setInterval(()=>setCheckedAt(Date.now()),30000);return()=>clearInterval(timer);},[]);
  async function create() {
    if(lock.current || !scope)return;lock.current=true;setBusy(true);setError('');setLink('');setCopied(false);
    try {
      const fingerprint=JSON.stringify([agentId,days,maxUses,recipient,source,execution,scope]);
      if(request.current?.fingerprint!==fingerprint)request.current={fingerprint,body:{id:crypto.randomUUID(),agentId,token:Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join(''),recipient:recipient.trim()||null,access:source?'source':'view',executionAllowed:source&&execution,expiresAt:Date.now()+Number(days)*86400000,maxUses:Number(maxUses)}};
      const body=request.current.body;
      const r=await fetch('/api/noah/invites',{method:'POST',headers:{'Content-Type':'application/json',[OWNER_SCOPE_HEADER]:scope},body:JSON.stringify(body)});
      const d=await r.json() as {invite:NoahInvite;ownerScope:string;error?:string};
      if(!r.ok || d.ownerScope!==scope)throw new Error(d.error || '招待を発行できません。');
      if(d.invite.revokedAt!==null || d.invite.expiresAt<=Date.now())throw new Error('この発行操作の招待は終了しています。条件を変更して新しく発行してください。');
      setLink(`${window.location.origin}/noah/invites/${d.invite.id}#token=${String(body.token)}`);request.current=null;setTick(n=>n+1);
    }catch(e){setError(e instanceof Error?e.message:'招待を発行できません。');}finally{lock.current=false;setBusy(false);}
  }
  async function revoke(invite:NoahInvite) {
    if(lock.current)return;lock.current=true;setBusy(true);setError('');
    try {
      const r=await fetch(`/api/noah/invites/${invite.id}`,{method:'DELETE',headers:{'Content-Type':'application/json',[OWNER_SCOPE_HEADER]:scope},body:JSON.stringify({revision:invite.revision})});
      const d=await r.json() as {error?:string};if(!r.ok)throw new Error(d.error || '撤回できません。');
      if(link.includes(`/invites/${invite.id}#`))setLink('');setTick(n=>n+1);
    }catch(e){setError(e instanceof Error?e.message:'撤回できません。');}finally{lock.current=false;setBusy(false);}
  }
  return <><section className={styles.notice} aria-label="限定共有の招待"><h2>招待して限定共有</h2><p>この版の内容を指定した人数に共有します。受け取りにはNoahのサインインが必要です。公開タイムラインには載りません。</p>
    <fieldset className={styles.fields} disabled={busy || !scope}>
      <div className={styles.columns}><label>有効期間<select value={days} onChange={e=>setDays(e.target.value)}><option value="1">1日</option><option value="7">7日</option><option value="30">30日</option></select></label><label>受け取れる人数<input type="number" min={1} max={100} value={maxUses} onChange={e=>setMaxUses(e.target.value)} /></label></div>
      <label>受取人のアカウントID（任意）<input value={recipient} maxLength={200} onChange={e=>setRecipient(e.target.value)} placeholder="空欄ならリンクを持つ人が先着で受取" /></label>
      {hasSource && <label className={styles.check}><input type="checkbox" checked={source} onChange={e=>{setSource(e.target.checked);if(!e.target.checked)setExecution(false);}} />保存版コードのダウンロードも許可する</label>}
      {hasSource && hasRuntime && source && <label className={styles.check}><input type="checkbox" checked={execution} onChange={e=>setExecution(e.target.checked)} />Noahの専用環境で、この版の実行も許可する</label>}
      <p>撤回・期限切れ後の新しい取得は止まります。既に取得したコードは相手の端末から消せません。実行を許可した場合も、購入権・外部操作の許可は含みません。</p>
      <button type="button" onClick={()=>{void create();}}>招待リンクを発行</button>
    </fieldset>
    {link && <div className={styles.fields}><label>発行した招待リンク（この画面でのみ確認できます）<input readOnly value={link} /></label><button onClick={()=>{void navigator.clipboard.writeText(link).then(()=>setCopied(true)).catch(()=>setError('コピーできません。表示したリンクを選択してコピーしてください。'));}}>{copied?'コピーしました':'リンクをコピー'}</button><p>まだ相手には送信していません。</p></div>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {!!invites.length && <details><summary>発行済みの招待 · {invites.length}件</summary>{invites.map(i=><div key={i.id}><p>{i.recipient || 'リンクを持つ人'} · {i.usedCount}/{i.maxUses}人 · {i.executionAllowed?'閲覧・コード取得・実行':i.access==='source'?'閲覧とコード取得':'閲覧のみ'} · 期限{new Date(i.expiresAt).toLocaleString('ja-JP')}</p>{i.revokedAt!==null?<p>撤回済み</p>:i.expiresAt<=checkedAt?<p>期限切れ</p>:<button disabled={busy} onClick={()=>{void revoke(i);}}>この招待を撤回</button>}</div>)}</details>}
  </section>{scope && <NoahReferralBox key={scope} scope={scope} />}</>;
}

const subscribe=()=>()=>{};
const fragment=()=>window.location.hash;
export function NoahSharedDetail({id}:{id:string}) {
  const hash=useSyncExternalStore(subscribe,fragment,()=>''), token=new URLSearchParams(hash.slice(1)).get('token');
  const [agent,setAgent]=useState<NoahSharedAgent|null>(null),[scope,setScope]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[tick,setTick]=useState(0),[signedOut,setSignedOut]=useState(false);
  const lock=useRef(false);
  useEffect(()=>{
    return startNoahVisiblePolling(async signal => {
      const c = { signal };
      try{
        const r=await fetch('/api/noah/invites?received=1',{cache:'no-store',signal:c.signal});
        const d=await r.json() as {ownerScope:string;error?:string};
        if(r.status===401 && !c.signal.aborted)setSignedOut(true);
        if(!r.ok)throw new Error(d.error||'アカウントを確認できません。');
        const received=await fetch(`/api/noah/invites/${id}`,{cache:'no-store',signal:c.signal});
        const a=await received.json() as {agent:NoahSharedAgent;ownerScope:string;error?:string};
        if(c.signal.aborted)return;
        setSignedOut(false);setScope(d.ownerScope);
        if(received.ok && a.ownerScope===d.ownerScope){setAgent(a.agent);setError('');}
        else {setAgent(null);if(received.status!==404 || !token)setError(a.error||'有効な招待を確認できません。');}
      }catch(e){if(!c.signal.aborted){setAgent(null);setScope('');setError(e instanceof Error?e.message:'招待を確認できません。');}}
      finally{if(!c.signal.aborted)setLoaded(true);}
    },15000);
  },[id,token,tick]);
  async function claim(){
    if(!scope || !token || lock.current)return;lock.current=true;setBusy(true);setError('');
    try{
      const r=await fetch(`/api/noah/invites/${id}/claim`,{method:'POST',headers:{'Content-Type':'application/json',[OWNER_SCOPE_HEADER]:scope},body:JSON.stringify({token})});
      const d=await r.json() as {agent:NoahSharedAgent;ownerScope:string;error?:string};if(!r.ok || d.ownerScope!==scope)throw new Error(d.error||'受け取れませんでした。');
      setAgent(d.agent);window.history.replaceState(window.history.state,'',`/noah/invites/${id}`);setTick(n=>n+1);
    }catch(e){setError(e instanceof Error?e.message:'招待を確認できません。');}finally{lock.current=false;setBusy(false);}
  }
  if(agent) {
    const { manifest } = agent;
    const canInstall = Boolean(agent.executionAllowed && agent.source && manifest.runtime);
    return <NoahDetailTemplate
      id={agent.uploadId}
      name={manifest.name}
      provider={manifest.author}
      summary={manifest.summary}
      meta={<span>v{manifest.version} · {manifest.license}</span>}
      category="限定共有"
      cover={manifest.cover ? {type:manifest.cover.type,url:noahInviteCoverUrl(agent.inviteId)} : undefined}
      action={canInstall ? <a className={detailStyles.primary} href="#noah-shared-installation"><NoahText text={"接続する"} /></a> : undefined}
      intro={<><section className={styles.notice}>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <p>{manifest.priceNote}</p><p>共有の期限：{new Date(agent.expiresAt).toLocaleString('ja-JP')}</p>
        {agent.source && <p><a href={`/api/noah/invites/${id}/source`}>保存版コードを取得（{agent.source.name}）</a></p>}
        <p>{agent.executionAllowed?'接続すると専用環境を裏側で準備します。期限切れ・撤回時は実行を停止します。外部操作の許可は含みません。':'閲覧と、許可された場合のコード取得ができます。この招待では実行は許可されていません。'}</p>
      </section>{scope && <NoahReferralBox key={scope} scope={scope} />}</>}
      requestForm={canInstall && <div id="noah-shared-installation" className={detailStyles.toolInput}>
        <NoahManagedInstallation key={`${id}/${scope}/${agent.revision}`} id={`invite-${id}`} terminal />
      </div>}
      detailsLabel="共有された定義"
    ><pre className={detailStyles.sharedDefinition}>{JSON.stringify(manifest,null,2)}</pre></NoahDetailTemplate>;
  }

  return <WorkspaceShell title="Noah" tone="sky"><main className={`${styles.page} ${styles.formPage}`}><nav className={styles.nav}><Link href="/noah/saved?tab=agents"><NoahText text={"自分のAgent"} /></Link><Link href="/noah"><NoahText text={"タイムライン"} /></Link></nav><h1>Agentの限定共有</h1>
    {!loaded && <NoahLoading label="招待を確認中…" />}
    {loaded && token && scope && <section className={styles.notice}><p>このアカウントで招待を受け取ると、共有されたAgentの内容を確認できます。Agentの実行は開始しません。</p><button disabled={busy} onClick={()=>{void claim();}}>このアカウントで受け取る</button></section>}
    {signedOut && <p><Link href={noahEsimAccessHref(`/noah/invites/${id}`)}><NoahText text={"eSIMの利用案内"} /></Link>。接続後、招待リンクをもう一度開いてください。</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {loaded && <NoahReferralBox key={scope} scope={scope} />}
  </main></WorkspaceShell>;
}
