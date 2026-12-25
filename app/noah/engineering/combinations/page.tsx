import { NoahText } from '@/components/noah-locale';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { env } from 'cloudflare:workers';
import { eveEngineeringNavigation } from '@/lib/eve-engineering-navigation';
import columns from '@/components/noah-engineering-columns.module.css';
import { EVE_DEMAND_LEDGER, EVE_STATUS_LABEL, eveCombinationCatalog, eveTemplateShapeCount, eveVerifiedCount } from '@/lib/eve-combination-catalog';
import { createNoahOpenPainCache } from '@/lib/noah-pain-ledger';
import { loadNoahOpenPain } from '@/lib/noah-open-pain-view';
import OpenPain from './open-pain';
import styles from './eve-combinations.module.css';

export const metadata: Metadata = {
  title: '組み合わせ例 — Agent Engineering',
  description: 'エージェントの出力を別のエージェントの入力につなぎ、最後に外部の入金の記録が出る組み合わせ。',
  robots: { index: false, follow: false },
};

// みんなの困りごと（W-noah-data-commons-4・7）。設定 NOAH_OPEN_DATA が on でない間は、枠ごと出さない。集計は 10 分に 1 回。
const openPainCache = createNoahOpenPainCache();
async function OpenPainSection() {
  const view = await loadNoahOpenPain(env as unknown as { DB?: D1Database; NOAH_OPEN_DATA?: string }, openPainCache);
  return view && <OpenPain view={view} />;
}

export default async function EveCombinationsPage({ searchParams }: { searchParams: Promise<{ engineering?: string; lang?: string }> }) {
  const { engineering, lang } = await searchParams;
  const links = eveEngineeringNavigation(engineering, lang);
  const items = eveCombinationCatalog();
  const shapes = eveTemplateShapeCount();
  const verified = eveVerifiedCount();
  return (
    <div className={styles.shell}>
      <article className={`${styles.page} ${columns.container}`}>
        <nav className={styles.trail}>
          <Link href={links.consultation}>Agent Engineering</Link>
        </nav>
        <header className={styles.hero}>
          <h1><NoahText text={"組み合わせ例"} /></h1>
          <p className={styles.lead}><NoahText text={"エージェントの出力を、別のエージェントの入力につなぎます。ここでは、ASP・売り場・銀行の入金を確認するまでの設計例を読めます。"} /></p>
          <div className={styles.stats}>
            <div><strong>{items.length}</strong><span><NoahText text={"組み合わせ"} /></span></div>
            <div><strong>{EVE_DEMAND_LEDGER.length}</strong><span><NoahText text={"出典付きの需要"} /></span></div>
            <div><strong>{verified}</strong><span><NoahText text={"確かめたエージェント"} /></span></div>
          </div>
        </header>

        <div className={columns.columns} data-engineering-columns>
          <section className={`${styles.section} ${columns.primary}`} data-engineering-primary aria-labelledby="eve-combos">
            <h2 id="eve-combos"><NoahText text={"何で稼ぐ？"} /></h2>
            <p><NoahText text={"手で書いた物と、Eve が型に当てはめた物・見つけた物。どれも同じ検査と試運転を通ります。"} /></p>
            <ul className={styles.list}>
              {items.map((c) => (
                <li key={c.id}>
                  <Link className={styles.card} href={`/noah/engineering/combinations/${encodeURIComponent(c.id)}${links.search}`}>
                    <p className={styles.cardTitle}>{c.title}</p>
                    <span className={styles.badges}>
                      <span className={`${styles.badge} ${styles[c.status]}`}><NoahText text={EVE_STATUS_LABEL[c.status]} /></span>
                      <span className={styles.badge}><NoahText text={c.origin === 'template' ? '型への当てはめ' : '型に無い組み合わせ'} /></span>
                      <span className={styles.badge}>{c.author.kind === 'eve' ? <NoahText text="Eve が作った" /> : <NoahText text="{author} が作った" values={{ author: c.author.id }} />}</span>
                    </span>
                    <p className={styles.meta}>
                      <NoahText text="工程 {steps} · 本人の番 {owner} · 部品が無い {missing} · 本人の手間 1 回 {minutes} 分" values={{ steps: c.counts.steps, owner: c.counts.owner, missing: c.counts.missing, minutes: c.ownerMinutesPerRun }} />
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <aside className={columns.secondary} data-engineering-secondary>
            <section className={styles.section} aria-labelledby="eve-demand">
              <h2 id="eve-demand"><NoahText text={"需要の地図"} /></h2>
              <p><NoahText text={"誰が、何に、いくら払っているか。受注の募集・ASP の案件・売り場の公開価格から、出典の URL と確かめた日の付いた物だけを入れます。"} /></p>
              {EVE_DEMAND_LEDGER.length === 0 ? (
                <p className={styles.empty}><NoahText text={"出典付きの需要が、まだありません。集まるまで、見込みの利益の順位は出しません。"} /></p>
              ) : (
                <ul className={styles.list}>
                  {EVE_DEMAND_LEDGER.map((d) => (
                    <li key={d.id} className={styles.card}>
                      <p className={styles.cardTitle}>{d.label}</p>
                      <p className={styles.meta}>{d.place} · <NoahText text="{amount} 円" values={{ amount: d.priceYen.toLocaleString('ja-JP') }} /> · <NoahText text="確認日 {date}" values={{ date: d.checkedAt.slice(0, 10) }} /></p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 集計が遅い時も、頁のほかの所を待たせない。 */}
            <Suspense fallback={null}><OpenPainSection /></Suspense>

            <section className={styles.section} aria-labelledby="eve-discover">
              <h2 id="eve-discover"><NoahText text={"発見の候補"} /></h2>
              <p>
                <NoahText text="設計図 {blueprints} 通りの「作る」部分は、{shapes} 通りの作り方に収まります。需要と確かめたエージェントがそろうと、型に無い組み合わせを、見込みの利益の順に並べます。" values={{ blueprints: shapes.blueprints, shapes: shapes.shapes }} />
              </p>
              <p className={styles.empty}><NoahText text="候補はまだありません（需要 {demand} 件・確かめたエージェント {verified} 件）。" values={{ demand: EVE_DEMAND_LEDGER.length, verified }} /></p>
            </section>

          </aside>
        </div>
        <p className={styles.note}><NoahText text={"eve.si は送金も公開もしません。登録・申込・公開・入金の確認は本人が押す工程で、中身と手順を用意して止めます。採点は Jev が外部の記録だけで行い、Eve が作った物を Eve が合格にすることはありません。"} /></p>
      </article>
    </div>
  );
}
