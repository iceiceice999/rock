'use client';
import { NoahText, useNoahLocale } from '@/components/noah-locale';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { noahSchemaDeliveryFields } from './noah-detail-delivery';
import NoahDetailPending from './noah-detail-pending';
import NoahGuidedDetail from './noah-guided-detail';
import NoahReleaseDownloads from './noah-release-downloads';
import detailStyles from './noah-project-detail.module.css';
import { noahReleaseCoverUrl } from '@/lib/noah-cover';
import type { SkyToolPackage } from '@/lib/sky-tool-package';
import styles from './noah-agent-catalog.module.css';
type Release = { id: string; packageKey: string; manifestSha256: string; manifest: SkyToolPackage };
export default function NoahReleaseDetail({ digest }: { digest: string }) {
  const [release,setRelease] = useState<Release|null>(null),[error,setError] = useState(''),[attempt,setAttempt] = useState(0);
  const { t, locale } = useNoahLocale();
  useEffect(()=>{
    const c=new AbortController();
    void fetch(`/api/noah/releases?manifest=${encodeURIComponent(digest)}`,{cache:'no-store',signal:c.signal}).then(async r=>{
      const d=await r.json() as { release?:Release; error?:string };
      if(!r.ok||!d.release)throw new Error(d.error||'配布版を読み込めません。');
      if(!c.signal.aborted){setRelease(d.release);setError('');}
    }).catch(e=>{if(!c.signal.aborted){setRelease(null);setError(e instanceof Error?e.message:'配布版を読み込めません。');}});
    return()=>c.abort();
  },[digest,attempt]);
  if (release) {
    const { manifest, packageKey, manifestSha256 } = release;
    return <NoahGuidedDetail
      id={packageKey}
      name={manifest.name}
      provider={manifest.developer.displayName}
      summary={manifest.summary}
      // 紹介文を「届くものの例」と呼ばない（R-noah-detail-04）。配布版の定義が返すと言っている項目だけを「返る項目」として出す。無い時は「まだ分からない」。
      delivery={{ destination: 'mac', example: noahSchemaDeliveryFields(manifest.io?.outputSchema, { locale, t }) || undefined, fields: true }}
      facts={[`v${manifest.version}`, manifest.source.license]}
      steps={[
        '購入した配布版と利用条件を確認する',
        '「自分のMacで接続・実行」を押し、Noahで起動する',
        '起動時の確認を終えた配布版をMacの隔離環境で使う',
      ]}
      cover={manifest.cover ? {type:manifest.cover.type, url:noahReleaseCoverUrl(packageKey,manifestSha256)} : undefined}
      action={<Link className={detailStyles.primary} href={`/noah/launch?agent=${release.id}`}>自分のMacで接続・実行</Link>}
      intro={<><section className={styles.notice}><p>{manifest.pricing.note}</p><p>このMacの隔離環境で実行します。購入した配布版を固定し、起動時に利用権と配布状態を再確認します。</p></section><NoahReleaseDownloads packageKey={packageKey} digest={manifestSha256} /></>}
      detailsLabel="配布版の照合情報"
    >
      <p>{packageKey}</p><p className={styles.digest}>{manifestSha256}</p><p className={styles.digest}>{manifest.source.artifact?.sha256}</p>
    </NoahGuidedDetail>;
  }

  if (!error) return <NoahDetailPending href={`/noah/releases/${encodeURIComponent(digest)}`} />;

  return <main className={styles.page}>
    <nav className={styles.nav}><Link href="/noah/saved?tab=agents"><NoahText text={"自分のAgent"} /></Link><Link href="/noah"><NoahText text={"ホーム"} /></Link><Link href="/noah/purchases">購入履歴</Link></nav>
    <section className={styles.notice}><h1>配布版の利用条件を確認してください</h1><p role="alert">{error}</p><button onClick={()=>setAttempt(n=>n+1)}><NoahText text={"再確認"} /></button><p>購入・審査・配布の有効性を確認してから接続します。購入履歴から支払い状況を確認できます。</p></section>
  </main>;
}
