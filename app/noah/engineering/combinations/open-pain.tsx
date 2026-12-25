import { NoahText } from '@/components/noah-locale';
import type { NoahOpenPainView } from '@/lib/noah-open-pain-view';
import styles from './eve-combinations.module.css';

/** 「みんなの困りごと」（noah-data-commons の W-4・W-7）。一番上は「こう使えます」の文。表はその下に畳む。view はサーバーで作った物。 */
export default function OpenPain({ view }: { view: NoahOpenPainView }) {
  const { table, datasets } = view;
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
                <table className={styles.shareExample}>
                  <thead>
                    <tr>
                      <th scope="col"><NoahText text="困りごとの型" /></th>
                      <th scope="col"><NoahText text="人数" /></th>
                      <th scope="col"><NoahText text="一番消えた道" /></th>
                      <th scope="col"><NoahText text="消えた割合" /></th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.lines.map((line) => (
                      <tr key={line.want}>
                        <th scope="row"><NoahText text={line.name} /></th>
                        <td><NoahText text="{count} 人" values={{ count: line.people }} /></td>
                        <td><NoahText text={line.route ?? 'まだありません'} /></td>
                        <td><NoahText text="{percent}%（試した {tried} 人のうち {accepted} 人）" values={{ percent: line.percent, tried: line.tried, accepted: line.accepted }} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {table.more && <p className={styles.muted}><NoahText text="人数の多い順に、{count} 行までを出しています。" values={{ count: table.lines.length }} /></p>}
                <p className={styles.trail}><a href="/api/noah/pain-ledger?view=open" download="noah-open-pain.json"><NoahText text="表を保存する（JSON）" /></a></p>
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
        <ul className={styles.list} data-open-datasets>
          {datasets.map((dataset) => (
            <li key={dataset.url} className={styles.card}>
              <p className={styles.trail}><a href={dataset.url} rel="noopener noreferrer">{dataset.name}</a></p>
              <dl className={styles.facts}>
                <div><dt><NoahText text="データの持ち主" /></dt><dd>{dataset.holder}</dd></div>
                <div><dt><NoahText text="利用の条件" /></dt><dd>{dataset.license}</dd></div>
                <div><dt><NoahText text="確かめた日" /></dt><dd>{dataset.checkedAt}</dd></div>
                <div><dt><NoahText text="使う困りごとの型" /></dt><dd><NoahText text={dataset.for} /></dd></div>
              </dl>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.trail}><a href="/api/noah/collection" target="_blank" rel="noopener noreferrer"><NoahText text="集めた Agent の一覧も、無料で見られます（JSON）" /></a></p>
    </section>
  );
}
