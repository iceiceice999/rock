'use client';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { NOAH_PROFILE_DATA_HREF } from '@/lib/noah-management-routes';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { NoahIdentityFillSlot } from './noah-identity-fill';
import { useNoahLocale } from './noah-locale';
import NoahLoading from './noah-loading';
import NoahCharacterLine from './noah-character-line';
import { NOAH_COMPANION_SLOT } from '@/lib/noah-worn-character';
import { registrationCompanionLine, type RegistrationCompanionStage } from '@/lib/noah-companion-registration';
import { noahHaptic } from '@/lib/noah-haptics';
import Link from 'next/link';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { useNoahProfile } from './use-noah-profile';
import { NOAH_PROFILE_FIELDS, PROFILE_CONSENT_VERSION, PROFILE_CONSENT_TEXT, PROFILE_CONSENT_DETAILS, hasCurrentProfileConsent, profileField } from '@/lib/noah-profile-contract';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import type { RegistrationField, RegistrationProvider, RegistrationStatus } from '@/lib/noah-registration-contract';
import NoahRegistrationSeal from './noah-registration-seal';
import styles from './noah-registration.module.css';
function reopeningTime(seconds: number) { return Date.now() + seconds * 1_000; }
const LEGACY_STORAGE = 'noah-registration-work-v1';
const GUEST_STORAGE = 'noah-registration-work-v2';
type Pending = { id: string; key: string };

const isPending = (v: unknown): v is Pending => !!v && typeof v === 'object' && 'id' in v && 'key' in v && typeof v.id === 'string' && /^[a-f0-9-]{36}$/.test(v.id) && typeof v.key === 'string' && /^[a-f0-9]{64}$/.test(v.key);
const labels = { running: '登録Agentが処理しています', needs_user: '本人による確認を待っています', completed: '登録Agentから完了報告が届きました', failed: '登録を完了できませんでした', unknown: '登録の結果を確認できていません' };
// identityFill: Apple・Google で名前とメールを入れる部品を描く関数（noah-registration-page.tsx・noah-registration-sheet.tsx が渡す）。
type RegistrationProps = { agentId: string; onReturn?: () => void; identityFill?: (slot: NoahIdentityFillSlot) => ReactNode };
type TicketCache = Map<string, Pending>;
export default function NoahRegistration(props: RegistrationProps) {
  const vault = useNoahProfile();
  const [tickets] = useState<TicketCache>(() => new Map());
  // A capability is enough to read a job. Never restore it for another account,
  // including the interval before the browser knows who is signed in.
  const storage = vault.profile?.ownerScope ? `${GUEST_STORAGE}:${vault.profile.ownerScope}` : vault.guest ? GUEST_STORAGE : '';
  return <RegistrationPanel key={JSON.stringify([storage, props.agentId])} {...props} vault={vault} storage={storage} tickets={tickets} />;
}

function RegistrationPanel({ agentId, onReturn, identityFill, vault, storage, tickets }: RegistrationProps & {
  vault: ReturnType<typeof useNoahProfile>; storage: string; tickets: TicketCache;
}) {
  const {t,locale}=useNoahLocale();
  const [legacyNotice, setLegacyNotice] = useState(false);
  const historyKey = `${storage}-history`;
  const [excluded,setExcluded]=useState<string[]>([]),[saveNext,setSaveNext]=useState(true),[sealChoice,setSealChoice]=useState({to:'',id:''});
  const [providers, setProviders] = useState<RegistrationProvider[] | null>(null), [selected, setSelected] = useState(''), [agent, setAgent] = useState(agentId);
  const [history,setHistory]=useState<Pending[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [job, setJob] = useState<RegistrationStatus | null>(null), [pending, setPending] = useState<Pending | null>(null), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const [activity, setActivity] = useState<'idle' | 'preparing' | 'sending' | 'reading'>('idle');
  const busy = activity !== 'idle';
  const active = useRef({ generation: 0, mounted: false, busy: false });
  const celebrated=useRef(''),observedPending=useRef('');
  const statusBudget = useRef({ id: '', reads: 0 });
  const provider = providers?.find(p => p.id === selected), generation = active.current.generation;
  const [admissionUntil, setAdmissionUntil] = useState(0);
  const retryAt=provider?.accountState==='cooldown'?provider.retryAt:job?.state==='failed'?job.retryAt:admissionUntil || undefined;
  const [clock,setClock]=useState(()=>Date.now());
  const cooling=typeof retryAt==='number'&&retryAt>clock;
  useEffect(()=>{
    if(!retryAt)return;
    const refresh=()=>setClock(Date.now());
    const timer=setTimeout(refresh,Math.min(Math.max(retryAt-Date.now(),1),2147483647));
    document.addEventListener('visibilitychange',refresh);
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',refresh);};
  },[retryAt]);
  const cooldownNotice=retryAt?<p>{t('受付再開の目安: {time}',{time:new Date(retryAt).toLocaleString(locale)})}</p>:null;
  const reuseAllowed=Boolean(vault.profile?.reuseEnabled && vault.profile && hasCurrentProfileConsent(vault.profile));
  // 「この売り場に出す」は、選んだ時の登録先・版・本人だけに効く。どれかが変わったら、選び直すまで出さない。
  const sealAllowed=reuseAllowed&&!vault.profile?.browserOwned,sealTarget=provider?`${provider.id}:${provider.revision}:${vault.profile?.ownerScope??''}`:'';
  const sealId=sealAllowed&&sealChoice.to===sealTarget?sealChoice.id:'';
  const setSealId=(id:string)=>setSealChoice({to:sealTarget,id});
  const reusable=provider?.fields.filter(f=>reuseAllowed && f.profileField && f.type!=='password' && profileField(f.profileField) && vault.profile?.fields[f.profileField] && !excluded.includes(f.key)).map(f=>f.key)??[];
  const newFields = provider?.fields.filter(f => !f.seal && !reusable.includes(f.key)) ?? [];
  // 書類や顔の画像が必須の登録先には、Noah は何も入れない（前に預けた書類も使わない）。本人が登録先の画面で登録する。投函口の箱から出せる項目（seal）は newFields に入らないので、ここには来ない。
  const direct = newFields.some(f => f.required && f.type === 'file');
  // Apple・Google から入れるのは、保存した情報で埋まらない「氏名」と「メール」の欄だけ。長すぎる値は入れない。
  const identityKeys = { name: newFields.find(f => f.type === 'text' && f.profileField === 'name')?.key, email: newFields.find(f => f.type === 'email' || (f.type === 'text' && f.profileField === 'email'))?.key };
  const applyIdentity = (found: { name?: string; email?: string }) => setValues(v => { const next = { ...v }; for (const [slot, value] of [['name', found.name], ['email', found.email]] as const) { const key = identityKeys[slot], field = newFields.find(f => f.key === key); if (key && field && value && value.length <= field.maxLength) next[key] = value; } return next; });
  const missingCount = newFields.filter(field => field.required && (!values[field.key]?.trim() || field.type === 'file')).length;
  const missingRequired = !provider || missingCount > 0;
  const profileReady = Boolean(vault.profile || vault.guest);
  const saveable = newFields.filter(f => f.type !== 'password' && profileField(f.profileField));
  const canSave = Boolean(vault.profile?.available && saveable.some(f => f.required || values[f.key]?.trim()));
  const shownValue=(key:string)=>{const f=provider?.fields.find(f=>f.key===key);return reusable.includes(key)&&f?.profileField?(profileField(f.profileField)?vault.profile?.fields[f.profileField]:'')??'':values[key]??'';};
  useEffect(() => {
    const state = active.current; state.mounted = true;
    const controller = new AbortController(), current = ++state.generation;
    void fetch(`/api/noah/registration?${new URLSearchParams(agentId ? { agent: agentId } : {})}`, { signal: controller.signal, cache: 'no-store' }).then(async response => {
      const data = await response.json() as { providers?: RegistrationProvider[]; error?: string };
      if (!response.ok || !Array.isArray(data.providers)) throw Error(data.error ?? '登録先を取得できません。再読み込みしてください。');
      if (!controller.signal.aborted && current === state.generation) { setProviders(data.providers); setSelected(data.providers[0]?.id ?? ''); setAgent(agentId || data.providers[0]?.agentIds[0] || ''); }
    }).catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '登録先を確認できません。'); });
    if (storage) {
      // v1 holds bearer keys with no owner binding. Keep them quarantined even
      // after sign-out. Never copy or query them as the current guest or owner.
      let legacy = false;
      let restored = tickets.get(storage);
      let older: Pending[] = [];
      try {
        legacy = Boolean(sessionStorage.getItem(LEGACY_STORAGE) || sessionStorage.getItem(LEGACY_STORAGE + '-history'));
        const saved: unknown = JSON.parse(sessionStorage.getItem(storage) ?? 'null');
        if (!restored && isPending(saved)) restored = { id: saved.id, key: saved.key };
        const archive: unknown = JSON.parse(sessionStorage.getItem(historyKey) ?? '[]');
        if (Array.isArray(archive)) older = archive.filter(isPending);
      } catch { /* The open tab can still retain its own in-memory ticket. */ }
      queueMicrotask(() => {
        if (!state.mounted || current !== state.generation) return;
        setLegacyNotice(legacy);
        if (restored) setPending(restored);
        setHistory(older);
      });
    }
    return () => { state.mounted = false; state.generation++; controller.abort(); };
  }, [agentId, reload, storage, historyKey, tickets]);
  async function run(start: boolean) {
    if (active.current.busy || generation !== active.current.generation || !active.current.mounted || (start && (!storage || admissionUntil > clock || !provider || provider.accountState || pending || !profileReady || missingRequired || vault.busy))) return;
    active.current.busy = true; setActivity(start ? 'preparing' : 'reading'); setError('');
    const current = active.current.generation;
    let ticket = pending, dispatched = false;
    try {
      let profile=vault.profile;
      if(start && saveNext && canSave && profile?.available && provider && saveable.some(f => values[f.key]?.trim())){
        const fields={...profile.fields};
        for(const f of provider.fields)if(f.type!=='password' && profileField(f.profileField) && !reusable.includes(f.key) && values[f.key])fields[f.profileField]=values[f.key];
        const saved=await vault.save({action:'fields',fields,consentVersion:PROFILE_CONSENT_VERSION,reuse:true});if(!saved)throw Error('情報を保存できませんでした。内容を確認してください。');profile=saved;
      }
      if (!active.current.mounted || current !== active.current.generation) return;
      // 番号を出す時: この登録先に、この登録情報のアカウントで、1 回だけ出してよいと、この端末の鍵で署名する。署名できない時は、何も送らない。
      let permit: unknown;
      if (start && sealId && profile && provider) {
        const { signSealPermit } = await import('@/lib/noah-identity-signer');
        const account = Object.fromEntries(provider.fields.filter(f => !f.seal && shownValue(f.key).trim()).map(f => [f.key, shownValue(f.key)]));
        permit = await signSealPermit({ ownerScope: profile.ownerScope, sealId, destination: provider.id, revision: provider.revision, values: account }, 10 * 60_000);
        if (!permit) throw Error('番号を預けた端末でだけ、出せます。この端末から出す時は、番号を預け直してください。');
        if (!active.current.mounted || current !== active.current.generation) return;
      }
      if (start) {
        const key = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
        ticket = { id: crypto.randomUUID(), key };
        tickets.set(storage, ticket);
        setPending(ticket);
        try { sessionStorage.setItem(storage, JSON.stringify(ticket)); } catch { /* In-memory operation still works. */ }
      }
      if (!ticket) return;
      dispatched = start;
      if (start) setActivity('sending');
      const response = await fetch(`/api/noah/registration${start ? '' : `?job=${encodeURIComponent(ticket.id)}`}`, {
        method: start ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(start && sealId ? 65_000 : 25_000), headers: { 'X-Noah-Registration-Key': ticket.key, ...(start ? { 'Content-Type': 'application/json', ...(profile?{[OWNER_SCOPE_HEADER]:profile.ownerScope}:{}) } : {}) },
        ...(start ? { body: JSON.stringify({ action: 'start', id: ticket.id, providerId: provider!.id, agentId: agent, revision: provider!.revision, termsVersion: provider!.termsVersion, values:Object.fromEntries(Object.entries(values).filter(([key])=>!reusable.includes(key))), ...(profile&&(reusable.length||sealId)?{profile:{revision:profile.revision,fields:reusable,...(sealId?{sealId,permit}:{})}}:{}), consent: true, termsAccepted: true }) } : {}),
      });
      // No credentials survive a dispatch, including uncertain outcomes.
      if (current === active.current.generation) { setValues({}); setSealId(''); }
      const data = await response.json() as { job?: RegistrationStatus; error?: string; code?: string; id?: string; retryAfterSeconds?: number };
      if (!active.current.mounted || current !== active.current.generation) return;
      const seconds = data.retryAfterSeconds;
      if (start && response.status === 429 && data.code === 'registration_not_started'
          && !data.job && data.id === ticket.id && typeof seconds === 'number' && Number.isSafeInteger(seconds)
          && seconds > 0 && seconds <= 86460 && response.headers.get('Retry-After') === String(seconds)) {
        // Only a matched, explicit pre-dispatch rejection. A lost reply or an
        // upstream 429 still needs the original ticket for status-only reads.
        tickets.delete(storage);
        try {
          const stored: unknown = JSON.parse(sessionStorage.getItem(storage) ?? 'null');
          if (isPending(stored) && stored.id === ticket.id && stored.key === ticket.key) sessionStorage.removeItem(storage);
        } catch { /* No automatic resubmission, even without storage. */ }
        setAdmissionUntil(reopeningTime(seconds));
        setPending(null); setJob(null);
        return;
      }
      if (!response.ok || !data.job) throw Error(data.error ?? '受付結果が不明です。登録し直さず、状況を確認してください。');
      setJob(data.job);
      if(data.job.state==='running'||data.job.state==='needs_user')observedPending.current=data.job.id;
      if(data.job.state==='completed'&&(start||observedPending.current===data.job.id)&&celebrated.current!==data.job.id){celebrated.current=data.job.id;noahHaptic('success');}
    } catch (e) {
      if (active.current.mounted && current === active.current.generation) { if(dispatched){setValues({});setSealId('');} setError(e instanceof Error ? e.message : '結果を確認できません。同じ仕事の状況を確認してください。'); }
    } finally { if (active.current.mounted && current === active.current.generation) { active.current.busy = false; setActivity('idle'); } }
  }
  // 同じ登録の状態だけを読む。本人確認から戻った時も、登録情報は再送しない。
  // 画面が裏の間は通信せず、1回の表示につき自動照会は12回まで。
  useEffect(() => {
    if (!pending || job?.state === 'completed' || job?.state === 'failed') return;
    if (statusBudget.current.id !== pending.id) statusBudget.current = { id: pending.id, reads: 0 };
    const budget = statusBudget.current;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      clearTimeout(timer);
      if (stopped || budget.reads >= 12) return;
      if (!document.hidden && !active.current.busy) { budget.reads++; await run(false); }
      if (!stopped && budget.reads < 12) timer = setTimeout(() => { void read(); }, 5000);
    };
    const returned = () => { if (!document.hidden) { budget.reads = 0; void read(); } };
    timer = setTimeout(() => { void read(); }, job ? 5000 : 0);
    document.addEventListener('visibilitychange', returned);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', returned); };
    // 登録IDと状態が変わった時だけ、同じ仕事の確認を始め直す。
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [pending?.id, pending?.key, job?.state]);
  function retryFailed() {
    if(active.current.busy||job?.state!=='failed'||!pending||(job.retryAt&&job.retryAt>Date.now()))return;
    const older=[...history.filter(p=>p.id!==pending.id),pending];
    tickets.delete(storage);
    try{sessionStorage.setItem(historyKey,JSON.stringify(older));sessionStorage.removeItem(storage);}catch{/* The mounted screen still retains every ticket. */}
    setHistory(older);active.current.generation++;setJob(null);setPending(null);setValues({});setError('');
  }
  function restore(ticket:Pending){
    if(active.current.busy)return;
    active.current.generation++;setPending(ticket);setJob(null);setValues({});setError('');
    tickets.set(storage, ticket);
    try{sessionStorage.setItem(storage,JSON.stringify(ticket));}catch{/* In-memory operation still works. */}
  }
  function clear() {
    if (active.current.busy) return;
    active.current.generation++; setJob(null); setPending(null); setValues({});    setError('');
    tickets.delete(storage);
    try { sessionStorage.removeItem(storage); } catch { /* Private mode. */ }
  }
  function fieldInput(field: RegistrationField) {
    const autofill = profileField(field.profileField) ? NOAH_PROFILE_FIELDS[field.profileField].autocomplete : field.type === 'email' ? 'email' : field.type === 'password' ? 'new-password' : 'off';
    return <div className={styles.fieldRow} key={field.key}><label>
      <span>{t(field.label)}{field.required ? <span className={styles.required}>{t('必須')}</span> : null}</span>
      {field.type === 'file' ? <small>{t('本人確認の書類は、登録先の画面で、あなたが直接出してください。')} <bdi>{provider?.providerOrigin}</bdi></small> : <input
        type={field.type === 'text' && field.profileField === 'phone' ? 'tel' : field.type} name={field.key} id={`noah-registration-${field.key}`} required={field.required} maxLength={field.maxLength}
        value={values[field.key] ?? ''} disabled={busy} autoCapitalize={field.type === 'email' ? 'none' : undefined}
        autoComplete={autofill}
        onInput={e => {const value=e.currentTarget.value;setValues(v => ({ ...v, [field.key]: value }));}}
        onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))} />}
    </label></div>;
  }
  function companionLine(stage: RegistrationCompanionStage, heading = false) {
    const companion = vault.profile?.companion;
    if (!companion) return null;
    const { source, mood } = registrationCompanionLine(companion.characterId, stage);
    const message = t(source, { saved: reusable.length, missing: missingCount });
    return <NoahCharacterLine characterId={companion.characterId} slot={NOAH_COMPANION_SLOT} mood={mood}>
      {heading ? <h2>{message}</h2> : message}
    </NoahCharacterLine>;
  }
  let formStage: RegistrationCompanionStage = missingCount ? 'manualMissing' : 'manualReady';
  if (reusable.length) formStage = missingCount ? 'missing' : 'ready';
  const progressStage = activity === 'sending' ? 'sending' : error ? 'unknown' : job?.state ?? 'checking';
  const accountStages = { ready: 'connected', pending: 'checking', cooldown: 'cooldown', unavailable: 'unavailable' } as const;
  return <main className={styles.page}>
    <header>
      <p className={styles.eyebrow}>{provider?.name ?? 'Noah'}</p>
      <h1>{t(pending || provider?.accountState ? '利用の準備' : reusable.length && !newFields.some(f=>f.required) ? '入力は、もうできています。' : 'このAgentに、必要な分だけ。')}</h1>
      {!pending && !provider?.accountState && (direct ? <p>{t('この登録は、登録先の画面で、あなたが直接します。')}</p> : provider && vault.profile?.companion
        ? companionLine(formStage)
        : <p>{t('保存した情報を使って、次のAgentもスムーズに。送る内容を確認したら、そのまま続けられます。')}</p>)}
    </header>
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    {legacyNotice && !pending && <p>{t('旧版の登録はここでは照会できません。再登録の前に登録先で状況を確認してください。')}</p>}
    {providers === null && !error && <NoahLoading label={t("登録先を確認しています…")} />}
    {providers === null && error && <button disabled={busy} onClick={() => setReload(n => n + 1)}>{t("再読み込み")}</button>}
    {provider?.accountState&&providers&&providers.length>1&&<label>{t('登録するサービス')}<select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setAgent(agentId||providers.find(p=>p.id===e.target.value)?.agentIds[0]||'');setValues({});}}>{providers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    {provider?.accountState ? <section className={styles.panel}><h2>{provider.name}</h2>{companionLine(accountStages[provider.accountState]) ?? <p>{t(provider.accountState==='ready'?'登録済みです。保存した接続で使えます。':provider.accountState==='pending'?'登録を確認中です。情報は再送しません。':provider.accountState==='cooldown'?'登録先の受付が混み合っています。':'登録状況を取得できません。再読み込みしてください。')}</p>}{provider.accountState==='cooldown'&&cooldownNotice}{provider.accountState==='ready'?<Link className={styles.primary} href={`/noah/ready/agent?id=${encodeURIComponent(agent)}`} onClick={onReturn}>{t('Agentを使う')}<ArrowRight size={16}/></Link>:<button disabled={busy||cooling} onClick={()=>setReload(n=>n+1)}>{t('再読み込み')}</button>}{pending&&provider.accountState==='pending'&&<button disabled={busy} onClick={()=>{void run(false);}}>{t('登録の状況を確認')}</button>}</section> : pending ? <section className={styles.panel} aria-label={t("登録の進捗")}><div aria-live="polite" aria-atomic="true">{companionLine(progressStage, true) ?? <h2>{job ? t(labels[job.state]) : t("登録の受付状況を確認してください")}</h2>}</div>
      {job && <><p>{t("登録先：")}{job.providerName}（{job.providerOrigin}）</p><p>{t("確認期限：")}{new Date(job.expiresAt).toLocaleString(locale)}</p></>}
      {job?.state === 'needs_user' && <>{!vault.profile?.companion && <p>{t("本人による確認が必要です。")}</p>}{job.verificationUrl && (job.verificationUrl.startsWith('/noah/')?<Link href={job.verificationUrl}>{t("確認を続ける")}<ArrowRight size={16}/></Link>:<a href={job.verificationUrl} target="_blank" rel="noreferrer">{t("登録先で確認する")}<ArrowRight size={16} /></a>)}</>}
      {job?.state === 'completed' && <><p>{t("実際の利用可否は、元のAgentへの接続時に確認します。")}</p><Link className={styles.primary} href={job.returnTo} onClick={onReturn}>{t("Agentへ戻って続ける")}<ArrowRight size={16} /></Link></>}
      {(!job || ['running','needs_user','unknown'].includes(job.state)) && <><p>{t("同じ登録を繰り返さず、この仕事の状況を確認します。")}</p><button disabled={busy} onClick={() => { void run(false); }}>{busy ? t("確認中…") : t("登録の状況を確認")}</button></>}
      {job?.state==='failed'&&<>{retryAt&&<p>{t('登録先の受付が混み合っています。')}</p>}{cooldownNotice}<button disabled={busy||cooling} onClick={retryFailed}>{t('もう一度')}</button></>}
      <details><summary>{t("このブラウザから記録を消す")}</summary><p>{t("登録処理は取り消されません。確認用の情報を消すと、この画面から状況を確認できなくなります。結果が不明な時は、登録先で状況を確認してから新しい依頼を行ってください。")}</p><button disabled={busy} onClick={clear}>{t("ブラウザの確認情報を消す")}</button></details>
    </section> : providers?.length === 0 ? <section className={styles.panel}><h2>{t("このAgentの登録担当は準備中です")}</h2><p>{t("登録Agentの接続と必要項目が設定されると、ここから依頼できます。接続前に登録情報を集めることはありません。")}</p><Link href="/noah/explore">{t("Agentを探す")}</Link></section> : provider && !profileReady ? <section className={styles.panel}>{vault.error ? <><p role="alert">{t(vault.error)}</p><button type="button" onClick={()=>{void vault.reload();}}>{t('再読み込み')}</button></> : <NoahLoading label={t('保存情報を読み込んでいます…')}/>}</section> : provider?.requiresAccount && !vault.profile ? <section className={styles.panel}>{vault.guest?<><h2>{t("接続を安全に引き継ぐ")}</h2><p>{t("接続を確認すると、登録情報と成果を引き継げます。")}</p><a href={noahEsimAccessHref(`/noah/registration?agent=${encodeURIComponent(agent)}`)}>{t("接続を確認して続ける")}</a></>:vault.error?<><p role="alert">{vault.error}</p><button onClick={()=>{void vault.reload();}}>{t("再読み込み")}</button></>:<NoahLoading label={t("保存情報を読み込んでいます…")}/>}</section> : provider && admissionUntil > clock ? <section aria-live="polite" className={styles.panel}>
      <p>{t('登録の受付上限に達しました。登録先には送信していません。')}</p>
      {cooldownNotice}
      <p>{t('自動では送信しません。受付再開後に内容を確認して登録してください。')}</p>
    </section> : provider && <form onSubmit={e => { e.preventDefault(); void run(true); }}>
      <section className={styles.panel}>
        {providers&&providers.length>1?<label>{t('登録するサービス')}<select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setExcluded([]);setSealId('');setSaveNext(true);setAgent(agentId||providers.find(p=>p.id===e.target.value)?.agentIds[0]||'');setValues({});}}>{providers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>:null}
        {!agentId&&<label>{t('使うAgent')}<select value={agent} disabled={busy} onChange={e=>{setAgent(e.target.value);setValues({});}}>{provider.agentIds.map(id=><option key={id} value={id}>{id}</option>)}</select></label>}
        {reusable.length>0&&<section className={styles.savedGroup} aria-label={t('保存した情報')}><div className={styles.savedHeading}><LockKeyhole size={17} aria-hidden="true"/> {t('保存した情報')}<span>{t('再入力は不要')}</span></div>{provider.fields.filter(f=>reusable.includes(f.key)).map(field=><div className={styles.savedValue} key={field.key}><span>{t(field.label)}<small>{shownValue(field.key)}</small></span><button type="button" disabled={busy} onClick={()=>{setValues(v=>({...v,[field.key]:shownValue(field.key)}));setExcluded(v=>[...v,field.key]);}}>{t('編集')}</button></div>)}</section>}
        {direct ? <>
          {newFields.filter(f=>f.required&&f.type==='file').map(fieldInput)}
          {provider.notice && <p className={styles.providerNotice}>{provider.notice}</p>}
          <div className={styles.continueArea}><a className={styles.primary} href={provider.verificationUrl} target="_blank" rel="noreferrer">{t('登録先の画面を開く')}<ArrowRight size={17} aria-hidden="true"/></a></div>
        </> : <>
        {identityFill && vault.profile && (identityKeys.name || identityKeys.email) ? identityFill({ ownerScope: vault.profile.ownerScope, returnTo: agent ? `/noah/registration?${new URLSearchParams({ agent })}` : '/noah/registration', apply: applyIdentity, disabled: busy || vault.busy }) : null}
        {newFields.some(f=>f.type!=='password'&&f.type!=='file') && <p className={styles.hint}>{t('Safari・Chromeに保存した情報を、入力欄の自動入力候補から使えます。')}</p>}
        {newFields.filter(f=>f.required).map(fieldInput)}
        <NoahRegistrationSeal key={`${provider.id}:${vault.profile?.ownerScope??''}`} provider={provider} ownerScope={vault.profile?.ownerScope??''} allowed={sealAllowed} value={sealId} onChange={setSealId} disabled={busy}/>
        {newFields.some(f=>!f.required) && <details className={styles.optional} onInvalidCapture={event=>{event.currentTarget.open=true;}}><summary>{t('任意の情報を追加')}</summary>{newFields.filter(f=>!f.required).map(fieldInput)}</details>}
        {canSave && <div className={styles.reuseBanner}>
          <div><strong>{t('次のAgentでも、この情報を使う')}</strong><p>{t(saveNext ? '新しい入力をNoahに暗号化して保存します。' : '新しい入力は、今回の送信だけに使います。')}</p></div>
          <button type="button" role="switch" aria-checked={saveNext} aria-label={t('新しい入力を保存して再利用')} className={styles.saveSwitch} disabled={busy} onClick={()=>setSaveNext(v=>!v)}><span aria-hidden="true"/>{t(saveNext ? '保存する' : '今回だけ')}</button>
          {saveNext && <p className={styles.saveFields}>{saveable.some(f=>values[f.key]?.trim()) && <>{saveable.filter(f=>values[f.key]?.trim()).map(f=>t(f.label)).join(' · ')}<br/></>}<Link href={NOAH_PROFILE_DATA_HREF}>{t('保存情報の編集・再利用の停止は「登録情報」から。')}</Link></p>}
        </div>}
        {provider.fields.some(f=>f.type==='password') && <p data-eye-lock="caution" className={styles.hint}>{t('パスワードは登録先へ送り、Noahには保存しません。')}</p>}
        {canSave && saveNext && <details data-eye-lock="consent" className={styles.terms}>
          <summary>{t('保存・再利用の同意内容を読む')}</summary>
          <p>{t(PROFILE_CONSENT_TEXT)}</p>
          {PROFILE_CONSENT_DETAILS.map(section=><p key={section.title}><strong>{t(section.title)}</strong><br/>{t(section.text)}</p>)}
        </details>}
        <div data-eye-lock="destination" className={styles.disclosure}>
          <div><span>{t('送信先')}</span><p><strong>{provider.name}</strong><br/><bdi>{provider.providerOrigin}</bdi>{provider.executorOrigin !== provider.providerOrigin && <><br/>{provider.executorName} · <bdi>{provider.executorOrigin}</bdi></>}</p></div>
          <div><span>{t('料金')}</span><p>{t('この操作は外部サービスへの登録です。有料Agentの利用料は提供元の条件によります。')} <a href={provider.termsUrl} target="_blank" rel="noreferrer">{t('料金・利用条件を確認')} ↗</a></p></div>
        </div>
        {provider.notice && <p data-eye-lock="caution" className={styles.providerNotice}>{provider.notice}</p>}
        <details data-eye-lock="consent" className={styles.terms}><summary>{t('規約・送信情報')}</summary>
          <p>{t('送信先')}: {provider.name} ({provider.providerOrigin})</p><p>{provider.executorName} ({provider.executorOrigin})</p>
          <dl>{provider.fields.map(field=><div key={field.key}><dt>{t(field.label)}</dt><dd>{field.type==='password'?'••••••':field.seal?t(sealId?'封をした箱から出す':'あなたが直接入れる'):shownValue(field.key)||'—'}</dd></div>)}</dl>
          <a href={provider.termsUrl} target="_blank" rel="noreferrer">{provider.name} · {t('利用規約')} ({provider.termsVersion})</a>
        </details>
        <div className={styles.continueArea}>
          <p data-eye-lock="consent" className={styles.hint}>{t('登録ボタンで、規約と上記情報の送信に同意します。')}</p>
          <button className={styles.primary} type="submit" disabled={busy||vault.busy||missingRequired} aria-busy={busy || undefined}>{busy ? <NoahLoading compact label={t('準備しています…')}/> : t('同意して登録・続ける')}<ArrowRight size={17} aria-hidden="true"/></button>
          <p data-eye-lock="money" className={styles.hint}>{t('Noahの情報保存だけで、有料実行や支払いは始まりません。')}</p>
        </div>
        </>}
      </section>
    </form>}
    {history.some(p=>p.id!==pending?.id)&&<details><summary>{t('以前の登録')}</summary>{history.filter(p=>p.id!==pending?.id).map((ticket,index)=><button key={ticket.id} disabled={busy} onClick={()=>restore(ticket)}>{t('登録の状況を確認')} {index+1}</button>)}</details>}
    <Link href="/noah#timeline">{t('ホームへ戻る')}</Link>
  </main>;
}
