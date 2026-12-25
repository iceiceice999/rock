'use client';
import Link from 'next/link';
import { NoahText, useNoahLocale } from '@/components/noah-locale';
import type { NoahOpenPainLine, NoahOpenPainView } from '@/lib/noah-open-pain-view';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import styles from './eve-combinations.module.css';

/**
 * 「Eve で使う」。渡し方は、詳細の「このデータで次を作る」（components/noah-agent-data.tsx）と同じ:
 * 文を sessionStorage に置いて Eve の相談の入口を開くと、欄に下書きとして入る。本人が送るまで、何も作らない。URL には載せない。
 * 入口の形は lib/noah-engineering-eve.ts の engineeringEveHref('create', locale) と同じ（試験で見張る。その lib は全部の言葉の辞書を読むので、ここでは読まない）。
 */
function UseInEve({ name, words }: { name: string; words: string }) {
  const { t, locale } = useNoahLocale();
  const handOver = () => { try { window.sessionStorage.setItem(NOAH_WISH_EVE_KEY, words); } catch { /* 渡せない時は、開いた先で書いてもらう。 */ } };
  return (
    <Link className={styles.eveLink} href={`/noah/engineering?${new URLSearchParams({ step: 'create', lang: locale })}#eve-compose`}
      aria-label={t('Eve で使う: {name}', { name })} data-use-in-eve="" onClick={handOver}>{t('Eve で使う')}</Link>
  );
}
const HandOverNote = () => <p className={styles.muted}><NoahText text="Eve の相談の欄に、下書きが入って開きます。あなたが送るまで、何も作りません。" /></p>;

/** 「みんなの困りごと」（noah-data-commons の W-4・W-7）。一番上は「こう使えます」の文。表はその下に畳む。表を外へ保存する口は置かない。view はサーバーで作った物。 */
export default function OpenPain({ view }: { view: NoahOpenPainView }) {
  const { t } = useNoahLocale();
  const { table, datasets } = view;
  /** 渡すのは、型と道の鍵だけ。消えた道がまだ無い行は、型だけ。 */
  const lineWords = ({ want, routeKey }: NoahOpenPainLine) => (routeKey === null
    ? t('型「{want}」のデータをもとに、次の Agent を作りたいです。', { want })
    : t('型「{want}」・道「{route}」のデータをもとに、次の Agent を作りたいです。', { want, route: routeKey }));
  return (
    <section className={styles.section} aria-labelledby="open-pain" data-open-pain>
      <h2 id="open-pain"><NoahText text="みんなの困りごと" /></h2>
      {table === null ? (
        <p className={styles.empty}><NoahText text="今は表を開けません。少し待ってから、もう一度開いてください。" /></p>
      ) : (
        <>
          {table.uses.length === 0 ? (
            <p className={styles.empty} data-open-pain-uses><NoahText text="まだ計算できるだけの記録がありません" /></p>
          ) : (
            <ul className={styles.list} data-open-pain-uses>
              {table.uses.map((use, index) => <li key={index} className={styles.card}><NoahText text={use.text} values={use.values} /></li>)}
            </ul>
          )}
          {table.stale && <p className={styles.problem}><NoahText text="新しい集計を作れなかったので、{at}（日本時間）に作った前の表を出しています。" values={{ at: table.madeAt }} /></p>}
          {table.lines.length === 0 ? (
            <p className={styles.empty}><NoahText text="まだ 3 人そろった困りごとがありません" /></p>
          ) : (
            <details className={styles.made}>
              <summary><NoahText text="表を見る（{count} 行）" values={{ count: table.lines.length }} /></summary>
              <div className={styles.article}>
                <HandOverNote />
                <table className={styles.shareExample}>
                  <thead>
                    <tr>
                      <th scope="col"><NoahText text="困りごとの型" /></th>
                      <th scope="col"><NoahText text="人数" /></th>
                      <th scope="col"><NoahText text="一番消えた道" /></th>
                      <th scope="col"><NoahText text="消えた割合" /></th>
                    </tr>
                  </thead>
                  {table.lines.map((line) => (
                    <tbody key={line.want}>
                      <tr className={styles.lineFacts}>
                        <th scope="row"><NoahText text={line.name} /></th>
                        <td><NoahText text="{count} 人" values={{ count: line.people }} /></td>
                        <td><NoahText text={line.route ?? 'まだありません'} /></td>
                        <td><NoahText text="{percent}%（試した {tried} 人のうち {accepted} 人）" values={{ percent: line.percent, tried: line.tried, accepted: line.accepted }} /></td>
                      </tr>
                      <tr><td colSpan={4}><UseInEve name={t(line.name)} words={lineWords(line)} /></td></tr>
                    </tbody>
                  ))}
                </table>
                {table.more && <p className={styles.muted}><NoahText text="人数の多い順に、{count} 行までを出しています。" values={{ count: table.lines.length }} /></p>}
              </div>
            </details>
          )}
          <p className={styles.meta}>
            {table.period && <><NoahText text="集めた期間 {from} 〜 {to}" values={table.period} /><br /></>}
            <NoahText text={table.terms} />
          </p>
        </>
      )}
      <h3><NoahText text="公開データの案内" /></h3>
      {datasets.length === 0 ? (
        <p className={styles.empty}><NoahText text="運営が確かめた公開データの案内は、まだありません。" /></p>
      ) : (
        <>
          <ul className={styles.datasets} data-open-datasets>
            {datasets.map((dataset) => (
              <li key={dataset.url} className={styles.dataset}>
                <span className={`${styles.badge} ${styles.live}`}><NoahText text="無料" /></span>
                <p className={styles.trail}><a href={dataset.url} rel="noopener noreferrer">{dataset.name}</a></p>
                <dl className={styles.facts}>
                  <div><dt><NoahText text="データの持ち主" /></dt><dd>{dataset.holder}</dd></div>
                  <div><dt><NoahText text="利用の条件" /></dt><dd>{dataset.license}</dd></div>
                  <div><dt><NoahText text="確かめた日" /></dt><dd>{dataset.checkedAt}</dd></div>
                </dl>
                <UseInEve name={dataset.name} words={t('型「{want}」のための Agent を、公開データ「{name}」（{url}）を使って作りたいです。', { want: dataset.for, name: dataset.name, url: dataset.url })} />
              </li>
            ))}
          </ul>
          <HandOverNote />
        </>
      )}
      <p className={styles.trail}><a href="/api/noah/collection" target="_blank" rel="noopener noreferrer"><NoahText text="集めた Agent の一覧も、無料で見られます（JSON）" /></a></p>
    </section>
  );
}
