'use client';
import { useNoahLocale } from './noah-locale';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { profileField, type NoahProfileView } from '@/lib/noah-profile-contract';
import type { RegistrationProvider } from '@/lib/noah-registration-contract';
import type { NoahReadyItem } from '@/lib/noah-ready-view';
import type { ProfileUnlocks } from '@/lib/noah-profile-unlocks';
import { NoahAgentPin, NoahAgentPinGrid } from './noah-agent-pin';
import styles from './noah-profile.module.css';
export default function NoahProfileReadiness({profile}:{profile:NoahProfileView}){
  const {t}=useNoahLocale();

  const [remote,setRemote]=useState<NoahReadyItem[]>([]),[providers,setProviders]=useState<RegistrationProvider[]>([]),[error,setError]=useState(false);
  useEffect(()=>{const controller=new AbortController();
    void Promise.all([fetch('/api/noah/intake?',{cache:'no-store',signal:controller.signal}),fetch('/api/noah/registration?',{cache:'no-store',signal:controller.signal})]).then(async responses=>{
      if(responses.some(r=>!r.ok))throw Error('unavailable');
      const [intake,registration]=await Promise.all([responses[0].json() as Promise<{items?:NoahReadyItem[]}>,responses[1].json() as Promise<{providers?:RegistrationProvider[]}>]);
      if(!controller.signal.aborted){setRemote(intake.items??[]);setProviders(registration.providers??[]);}
    }).catch(()=>{if(!controller.signal.aborted)setError(true);});return()=>controller.abort();
  },[profile.ownerScope]);
  const [unlocks,setUnlocks]=useState<ProfileUnlocks|null>(null);
  // 売り場の表と設計図は大きいので、この欄を出す時にだけ読む。計算は端末の中だけで、登録情報をどこにも送らない。
  useEffect(()=>{let active=true;
    void import('@/lib/noah-profile-unlocks').then(m=>{if(active)setUnlocks(m.profileUnlocks(profile,new Date().toISOString().slice(0,10)));}).catch(()=>{if(active)setUnlocks(null);});
    return()=>{active=false;};
  },[profile]);
  const names=(items:readonly string[])=>items.map(item=>t(item)).join('・');
  // 書類は新しく足せない。前に預けた書類が使えない時、書類が必須の登録先は、本人が登録先の画面で登録する（direct）。足りない情報には数えない。
  const documentUsable=Boolean(profile.documents.length&&!(profile.fields.identityExpiry&&profile.fields.identityExpiry<new Date().toISOString().slice(0,10)));
  const extra=providers.filter(provider=>!provider.accountState).map(provider=>({provider,direct:!documentUsable&&provider.fields.some(f=>f.required&&f.profileField==='identityDocument'),missing:provider.fields.filter(f=>f.required&&(!profile.reuseEnabled||(f.profileField!=='identityDocument'&&(!profileField(f.profileField)||!profile.fields[f.profileField])))).map(f=>f.label)}));
  const pending = providers.filter(p => p.accountState === 'pending' || p.accountState === 'unavailable');
  return <section className={styles.readiness} aria-label={t('使えるAgent')}>
    <h2>{t('今使える')}</h2>
    <NoahAgentPinGrid>
      {providers.filter(p => p.accountState === 'ready').map(p => <NoahAgentPin key={p.id} id={p.agentIds[0] || p.id}
        name={p.name} href={`/noah/ready/agent?id=${encodeURIComponent(p.agentIds[0])}`} meta={<>{t('登録済み')} · {t('使う →')}</>} />)}
      {remote.filter(item => !providers.some(p => p.agentIds.includes(item.id))).slice(0, 3).map(item => <NoahAgentPin key={item.id}
        id={item.id} name={item.name} href={`/noah/ready/agent?id=${encodeURIComponent(item.id)}`}
        meta={<>{t('追加の登録情報なし・接続時に利用可否を確認')} · {t('使う →')}</>} />)}
      {extra.filter(e => !e.direct && !e.missing.length).map(({ provider }) => <NoahAgentPin key={provider.id} id={provider.agentIds[0] || provider.id}
        name={provider.name} href={`/noah/registration?agent=${encodeURIComponent(provider.agentIds[0])}`}
        meta={<>{t('保存情報で登録できます')} · {t('確認 →')}</>} />)}
    </NoahAgentPinGrid>
    <Link href="/noah/ready">{t('今の情報でAgentを探す →')}</Link>
    {extra.some(e => e.direct || e.missing.length > 0) && <><h2>{t('追加で使える')}</h2>
      <NoahAgentPinGrid>{extra.filter(e => e.direct || e.missing.length > 0).map(({ provider, direct, missing }) => <NoahAgentPin
        key={provider.id} id={provider.agentIds[0] || provider.id} name={provider.name}
        href={`/noah/registration?agent=${encodeURIComponent(provider.agentIds[0])}`}
        meta={direct ? <>{t('この登録は、登録先の画面で、あなたが直接します。')} · {t('確認 →')}</> : <>{t('必要な情報：')}{missing.join('・')} · {t('追加 →')}</>} />)}</NoahAgentPinGrid>
    </>}
    {!!unlocks?.steps.length && <><h2>{t('足すと、できるようになる事')}</h2>
      <ul className={styles.unlocks}>{unlocks.steps.map((step, n) => <li key={step.add.join()}>
        <strong>{t(n ? 'さらに{info}を足すと' : '{info}を足すと', { info: names(step.add) })}</strong>
        {!!step.venues.length && <span>{t('応募に要る情報がそろう売り場が {count} つ増えます', { count: step.venues.length })}<small>{names(step.venues)}</small></span>}
        {!!step.kinds.length && <span>{t('始めるのに要る情報がそろう仕事の種類が {count} つ増えます', { count: step.kinds.length })}<small>{names(step.kinds)}</small></span>}
      </li>)}</ul>
      <p>{t('本人確認・載せる場所の用意・売り場の審査は、ここに情報を足しても終わりません。あなたがします。')}</p>
    </>}
    {!!unlocks?.touch.length && <details className={styles.receipts}><summary>{t('あなたが自分でする工程の数')}</summary>
      <p>{t('仕事の種類ごとに、あなたの工程が一番少ない進め方で数えています。')}</p>
      <ul className={styles.unlocks}>{unlocks.touch.map(row => <li key={row.kind}>
        <strong>{t('{kind}: {count} つ', { kind: t(row.kind), count: row.count })}</strong>
        <small>{row.reasons.map(reason => `${t(reason.label)} ${reason.count}`).join('・')}</small>
      </li>)}</ul>
    </details>}
    {!!pending.length && <NoahAgentPinGrid>{pending.map(p => <NoahAgentPin key={p.id} id={p.agentIds[0] || p.id}
      name={p.name} href={`/noah/registration?agent=${encodeURIComponent(p.agentIds[0])}`} meta={t('登録状況を確認')} />)}</NoahAgentPinGrid>}
    {error && <p>{t('接続候補を取得できません。「Agentを探す」から確認できます。')}</p>}
  </section>;
}
