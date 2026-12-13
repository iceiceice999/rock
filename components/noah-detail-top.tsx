'use client';
/**
 * 掲載中の Agent の詳細の「一番上の箱」（作業票 297。設計: docs/noah/memo-20261214-design.md の 3.3）。見本は 3 つで、型を全部変える。
 * - a「ひとこと」: 文字が主役（店の棚の札）。小さい表紙・名前・提供元・1 文・接続のボタン・数の行。
 * - b「やってみせる」: 動きが主役（実演）。渡す物 → 動いている所 → 返る物 の 3 コマが 1 回だけ順に進む。押すと、もう 1 回。
 * - c「箱」: 物が主役（商品の箱）。窓に表紙、札に名前、箱の中身にできる事を 3 つまで、シールに「つないだ人」。丸い大きいボタンが接続のボタン。
 * 接続のボタンは、呼ぶ側の action（NoahConnectButton と Pass の行）をそのまま置く。2 つ目の接続の道は作らない。
 * 数は 2 つだけ（つないだ人・コメント）。取れない数は出さない。動きを減らす設定の時は、動かない形で同じ中身を出す（CSS）。
 */
import { useState, type ReactNode } from 'react';
import { useNoahLocale } from './noah-locale';
import type { NoahDetailDemo, NoahDetailTopSample } from '@/lib/noah-detail-top';
import styles from './noah-detail-top.module.css';

export type NoahDetailTopProps = {
  sample: NoahDetailTopSample;
  name: string;
  provider?: string;
  /** 料金・送信先などの小さい行（今の詳細の meta）。 */
  meta?: ReactNode;
  icon: ReactNode;
  /** 表紙（動画・図解・作者の絵）。b の 2 コマ目と、c の窓と、a の小さい表紙に使う。 */
  visual: ReactNode;
  /** a の 80 px の小さい表紙（動画・作者の絵。無い時は Agent の印）。 */
  thumb?: ReactNode;
  /** a の 1 文。 */
  line: { give: string; get: string } | { text: string } | null;
  /** b の材料。無い時は、呼ぶ側が a にする。 */
  demo: NoahDetailDemo | null;
  /** c の「箱の中身」（できる事の名前。3 つまで）。 */
  uses: readonly string[];
  holders: number | null;
  comments: number | null;
  /** 今の主な操作（接続・依頼する・Pass の行）。 */
  action: ReactNode;
  actionNote?: ReactNode;
  /** つながっているか（c のふたを開けたままにする）。 */
  connected: boolean;
};

function Counts({ holders, comments }: { holders: number | null; comments: number | null }) {
  const { t, locale } = useNoahLocale();
  const number = new Intl.NumberFormat(locale);
  if (holders === null && comments === null) return null;
  return <p className={styles.counts} data-noah-detail-counts>
    {holders !== null && <span data-noah-count="holders">{t('つないだ人 {count}', { count: number.format(holders) })}</span>}
    {comments !== null && <a href="#noah-detail-feedback" data-noah-count="comments">{t('コメント {count}', { count: number.format(comments) })}</a>}
  </p>;
}

function Who({ name, provider, meta, level = 1 }: { name: string; provider?: string; meta?: ReactNode; level?: 1 | 2 }) {
  const { t } = useNoahLocale();
  const Heading = level === 1 ? 'h1' : 'h2';
  return <div className={styles.who}>
    <Heading className={styles.name}>{name}</Heading>
    {provider && <p className={styles.provider}>{t('提供:')} <a href={`/noah?${new URLSearchParams({ q: provider })}#noah-collection`} title={t('{provider}のAgentを探す', { provider })}>{provider}</a></p>}
    {meta && <div className={styles.meta}>{meta}</div>}
  </div>;
}

export default function NoahDetailTop(props: NoahDetailTopProps) {
  const { t, locale } = useNoahLocale();
  const [run, setRun] = useState(0);
  const [opened, setOpened] = useState(false);
  const { sample, name, provider, meta, icon, visual, thumb, line, demo, uses, holders, comments, action, actionNote, connected } = props;

  if (sample === 'b' && demo) return <section className={`${styles.top} ${styles.show}`} data-noah-detail-top="b" aria-label={name}>
    <div className={styles.showHead}>
      <span className={styles.icon} aria-hidden="true">{icon}</span>
      <Who name={name} provider={provider} meta={meta} />
    </div>
    <ol className={styles.frames} key={run} aria-label={t('{name} の実演', { name })} data-run={run}>
      <li className={styles.frame} data-frame="1"><span className={styles.frameLabel}>{t('渡す物')}</span><p className={styles.frameText}>{demo.give}</p></li>
      <li className={`${styles.frame} ${styles.frameVisual}`} data-frame="2"><span className={styles.frameLabel}>{t('動いている所')}</span><div className={styles.frameArt} aria-hidden="true">{visual}</div></li>
      <li className={styles.frame} data-frame="3"><span className={styles.frameLabel}>{t('返る物')}</span><p className={styles.frameText}>{demo.get}</p></li>
    </ol>
    <button type="button" className={styles.again} onClick={() => setRun((n) => n + 1)}>{t('もう一度見る')}</button>
    <div className={styles.action}>{action}</div>
    {actionNote && <p className={styles.note}>{actionNote}</p>}
    <Counts holders={holders} comments={comments} />
  </section>;

  if (sample === 'c') return <section className={`${styles.top} ${styles.package}`} data-noah-detail-top="c" aria-label={name}>
    <div className={styles.box} data-open={opened || connected || undefined}>
      <div className={styles.lid} aria-hidden="true" />
      <div className={styles.boxBody}>
        <div className={styles.window} aria-hidden="true">{visual}</div>
        <div className={styles.label}>
          <Who name={name} provider={provider} meta={meta} />
          {uses.length > 0 && <div className={styles.contents}>
            <h2>{t('箱の中身')}</h2>
            <ul>{uses.map((use) => <li key={use}>{use}</li>)}</ul>
          </div>}
        </div>
        {holders !== null && <span className={styles.seal} data-noah-count="holders">{t('つないだ人 {count}', { count: new Intl.NumberFormat(locale).format(holders) })}</span>}
      </div>
    </div>
    {/* 押した時に、ふたが開く（短い動き。CSS だけ）。押した物は、今の接続のボタンそのもの。 */}
    <div className={`${styles.action} ${styles.round}`} onClickCapture={() => setOpened(true)}>{action}</div>
    {actionNote && <p className={styles.note}>{actionNote}</p>}
    <Counts holders={null} comments={comments} />
  </section>;

  return <section className={`${styles.top} ${styles.tag}`} data-noah-detail-top="a" aria-label={name}>
    <div className={styles.tagHead}>
      <div className={styles.thumb} aria-hidden="true">{thumb ?? icon}</div>
      <Who name={name} provider={provider} meta={meta} />
    </div>
    {line && ('text' in line ? <p className={styles.line}>{line.text}</p>
      : <p className={styles.line}><span>{line.give}</span><span className={styles.arrow} aria-hidden="true">→</span><span>{line.get}</span></p>)}
    <div className={styles.action}>{action}</div>
    {actionNote && <p className={styles.note}>{actionNote}</p>}
    <Counts holders={holders} comments={comments} />
  </section>;
}
