'use client';
/**
 * 掲載中の Agent の詳細の「一番上の箱」（作業票 297。設計: docs/noah/memo-20261214-design.md の 3.3）。見本ごとに、型を全部変える。
 * - a「ひとこと」: 文字が主役（店の棚の札）。小さい表紙・名前・提供元・1 文・接続のボタン・数の行。
 * - b「やってみせる」: 動きが主役（実演）。渡す物 → 動いている所 → 返る物 の 3 コマが 1 回だけ順に進む。押すと、もう 1 回。
 * - c「箱」: 物が主役（商品の箱）。窓に表紙、札に名前、箱の中身にできる事を 3 つまで、シールに「つないだ人」。丸い大きいボタンが接続のボタン。
 * 接続のボタンは、呼ぶ側の action（NoahConnectButton と Pass の行）をそのまま置く。2 つ目の接続の道は作らない。
 * 数は 2 つだけ（つないだ人・コメント）。取れない数は出さない。動きを減らす設定の時は、動かない形で同じ中身を出す（CSS）。
 */
import { useState, type ReactNode } from 'react';
import { Plug } from 'lucide-react';
import { useNoahLocale } from './noah-locale';
import type { NoahDetailDemo, NoahDetailOutcome, NoahDetailQuality, NoahDetailTopSample, noahDetailDoing } from '@/lib/noah-detail-top';
import styles from './noah-detail-top.module.css';

export type NoahDetailTopProps = {
  delivery?: ReactNode;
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
  /** 共有のカードの見出しと同じ、困りごとの 1 行（作業票 400）。カードを押して来た人が、同じ言葉を最初に見る。 */
  pain?: string | null;
  /** b の材料。無い時は、呼ぶ側が a にする。 */
  demo: NoahDetailDemo | null;
  /** c の「箱の中身」（できる事の名前。3 つまで）。 */
  uses: readonly string[];
  holders: number | null;
  comments: number | null;
  /** 質の言葉（R-noah-detail-13。lib/noah-detail-top.ts の noahDetailQuality）。Noah が確かめた記録だけ。無い時は、何も出さない。 */
  quality?: readonly NoahDetailQuality[];
  /** 今の主な操作（接続・依頼する・Pass の行）。 */
  action: ReactNode;
  actionNote?: ReactNode;
  /** つながっているか（c のふたを開けたままにする）。 */
  connected: boolean;
  outcome?: NoahDetailOutcome;
  doing?: ReturnType<typeof noahDetailDoing>;
  outcomeScoped?: boolean;
  peers?: { owners: number; medianPaidYen: number } | null;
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

/** 質の言葉の文。点数や星は作らない（R-noah-detail-13）。returned の段は、成果が空の時・画像が未受取の時にも付くので、「成果が返った」とは書かない。 */
const QUALITY_TEXT: Record<NoahDetailQuality, string> = { responded: '応答を確認済み', returned: 'Noah から動かした記録あり' };

/** 人気の数（2 つまで）と、その隣の質の言葉。質の言葉が無い時は、今までどおり数の行だけ。 */
function Signals({ holders, comments, quality }: { holders: number | null; comments: number | null; quality?: readonly NoahDetailQuality[] }) {
  const { t } = useNoahLocale();
  if (!quality?.length) return <Counts holders={holders} comments={comments} />;
  return <div className={styles.signals}>
    <Counts holders={holders} comments={comments} />
    {/* Noah が確かめた記録なので、Eye で書き換えられない印を付ける（印の種類は、中身に一番近い「何が届くか」。R-noah-eye-18）。 */}
    <ul data-eye-lock="what" className={styles.quality} aria-label={t('Noah が確かめた事')} data-noah-detail-quality>
      {quality.map((word) => <li key={word} data-noah-quality={word}>{t(QUALITY_TEXT[word])}</li>)}
    </ul>
  </div>;
}

/**
 * 詳細の一番下の「つなぐ」（R-noah-detail-08）。一番上の箱と同じ接続のボタン（呼ぶ側の操作）を、そのまま置く。2 つ目の接続の道は作らない。
 * つながっているかの状態は、呼ぶ側に 1 つ。見出しは、その状態で変わる。
 */
export function NoahDetailEnd({ connected, action }: { connected: boolean; action: ReactNode }) {
  const { t } = useNoahLocale();
  const title = connected ? t('つながっています') : t('この Agent をつなぎますか');
  return <section className={styles.end} aria-label={title} data-noah-detail-end={connected ? 'connected' : 'open'}>
    <h2 className={styles.endTitle}><Plug size={20} strokeWidth={1.8} aria-hidden="true" />{title}</h2>
    <div data-eye-lock="connect" className={styles.action}>{action}</div>
  </section>;
}

function Who({ name, provider, meta, pain, level = 1 }: { name: string; provider?: string; meta?: ReactNode; pain?: string | null; level?: 1 | 2 }) {
  const { t } = useNoahLocale();
  const Heading = level === 1 ? 'h1' : 'h2';
  return <div className={styles.who}>
    <Heading className={styles.name}>{name}</Heading>
    {pain && <p className={styles.line} data-noah-card-pain>{pain}</p>}
    {provider && <p className={styles.provider}>{t('提供:')} <a href={`/noah?${new URLSearchParams({ q: provider })}#noah-collection`} title={t('{provider}のAgentを探す', { provider })}>{provider}</a></p>}
    {meta && <div className={styles.meta}>{meta}</div>}
  </div>;
}

function Outcome({ outcome, line, scoped }: { outcome: NoahDetailOutcome; line: NoahDetailTopProps['line']; scoped?: boolean }) {
  const { t, locale } = useNoahLocale();
  const number = new Intl.NumberFormat(locale);
  const currency = new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 });
  const yen = (value: number) => currency.format(value).replace('￥', '¥');
  if (outcome.kind === 'unknown') return null;
  return <div data-eye-lock="money" className={styles.outcome} data-noah-outcome={outcome.kind}>
    {outcome.kind === 'paid' && <>
      <h2>{scoped ? t('今月の着金') : t('今月の着金（あなたの全部の Agent）')}</h2>
      <p className={styles.amount}>{yen(outcome.paidYen)}</p>
      {(outcome.matched !== null || outcome.pending !== null) && <p>{[
        outcome.matched === null ? null : t('照合済み {count} 件', { count: number.format(outcome.matched) }),
        outcome.pending === null ? null : t('進めている仕事 {count} 件', { count: number.format(outcome.pending) }),
      ].filter(Boolean).join(t('・'))}</p>}
      {outcome.partial && <p>{t('照合の途中です')}</p>}
      {outcome.costYen !== null && outcome.netYen !== null && <p>{t('費用 {cost}・差し引き {net}', { cost: yen(outcome.costYen), net: yen(outcome.netYen) })}</p>}
    </>}
    {outcome.kind === 'none' && <>
      <h2 className={styles.line}>{t('まだ着金はありません')}</h2>
      {outcome.pending !== null && outcome.pending > 0 && <p>{t('進めている仕事 {count} 件', { count: number.format(outcome.pending) })}</p>}
    </>}
    {outcome.kind === 'signed-out' && <>
      {line && ('text' in line ? <p className={styles.line}>{line.text}</p>
        : <p className={styles.line}><span>{line.give}</span><span className={styles.arrow} aria-hidden="true">→</span><span>{line.get}</span></p>)}
      <p>{t('今月、照合済みの着金があれば、ここに出ます。')}</p>
    </>}
    {outcome.kind === 'over-limit' && <p>{t('件数が多いため、ここでは合計を出せません')}</p>}
  </div>;
}

function Doing({ doing }: { doing: NonNullable<NoahDetailTopProps['doing']> }) {
  const { t, locale } = useNoahLocale();
  const [now] = useState(() => Date.now());
  const minutes = 'at' in doing && doing.at !== null ? Math.max(0, Math.floor((now - doing.at) / 60_000)) : null;
  return <p className={styles.note} data-noah-doing>
    {'pending' in doing
      ? t('いま: 仕事を {count} 件進めています', { count: new Intl.NumberFormat(locale).format(doing.pending) })
      : t('いま: {text}', { text: doing.text })}
    {minutes !== null && t('（{time}）', { time: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(minutes < 60 ? -minutes : -Math.floor(minutes / 60), minutes < 60 ? 'minute' : 'hour') })}
  </p>;
}

export default function NoahDetailTop(props: NoahDetailTopProps) {
  const { t, locale } = useNoahLocale();
  const [run, setRun] = useState(0);
  const [opened, setOpened] = useState(false);
  const { sample, name, provider, meta, icon, visual, thumb, line, demo, uses, holders, comments, quality, action, actionNote, connected } = props;

  if (sample === 'd') return <section className={`${styles.top} ${styles.outcomes}`} data-noah-detail-top="d" aria-label={name}>
    <div className={styles.showHead}>
      <span className={styles.icon} aria-hidden="true">{icon}</span>
      <Who name={name} provider={provider} meta={meta} pain={props.pain} />
    </div>
    <Outcome outcome={props.outcome ?? { kind: 'unknown' }} line={line} scoped={props.outcomeScoped} />
    {props.delivery}
    <div data-eye-lock="connect" className={styles.action}>{action}</div>
    {actionNote && <p className={styles.note}>{actionNote}</p>}
    {props.doing && <Doing doing={props.doing} />}
    <Signals holders={holders} comments={comments} quality={quality} />
  </section>;

  if (sample === 'b' && demo) return <section className={`${styles.top} ${styles.show}`} data-noah-detail-top="b" aria-label={name}>
    <div className={styles.showHead}>
      <span className={styles.icon} aria-hidden="true">{icon}</span>
      <Who name={name} provider={provider} meta={meta} pain={props.pain} />
    </div>
    <ol className={styles.frames} key={run} aria-label={t('{name} の実演', { name })} data-run={run}>
      <li className={styles.frame} data-frame="1"><span className={styles.frameLabel}>{t('渡す物')}</span><p className={styles.frameText}>{demo.give}</p></li>
      <li className={`${styles.frame} ${styles.frameVisual}`} data-frame="2"><span className={styles.frameLabel}>{t('動いている所')}</span><div className={styles.frameArt} aria-hidden="true">{visual}</div></li>
      <li className={styles.frame} data-frame="3"><span className={styles.frameLabel}>{t('返る物')}</span><p className={styles.frameText}>{demo.get}</p></li>
    </ol>
    <button type="button" className={styles.again} onClick={() => setRun((n) => n + 1)}>{t('もう一度見る')}</button>
    {props.delivery}
    <div data-eye-lock="connect" className={styles.action}>{action}</div>
    {actionNote && <p className={styles.note}>{actionNote}</p>}
    <Signals holders={holders} comments={comments} quality={quality} />
  </section>;

  if (sample === 'c') return <section className={`${styles.top} ${styles.package}`} data-noah-detail-top="c" aria-label={name}>
    <div className={styles.box} data-open={opened || connected || undefined}>
      <div className={styles.lid} aria-hidden="true" />
      <div className={styles.boxBody}>
        <div className={styles.window} aria-hidden="true">{visual}</div>
        <div className={styles.label}>
          <Who name={name} provider={provider} meta={meta} pain={props.pain} />
          {uses.length > 0 && <div className={styles.contents}>
            <h2>{t('箱の中身')}</h2>
            <ul>{uses.map((use) => <li key={use}>{use}</li>)}</ul>
          </div>}
        </div>
        {holders !== null && <span className={styles.seal} data-noah-count="holders">{t('つないだ人 {count}', { count: new Intl.NumberFormat(locale).format(holders) })}</span>}
      </div>
    </div>
    {/* 押した時に、ふたが開く（短い動き。CSS だけ）。押した物は、今の接続のボタンそのもの。 */}
    {props.delivery}
    <div data-eye-lock="connect" className={`${styles.action} ${styles.round}`} onClickCapture={() => setOpened(true)}>{action}</div>
    {actionNote && <p className={styles.note}>{actionNote}</p>}
    <Signals holders={null} comments={comments} quality={quality} />
  </section>;

  return <section className={`${styles.top} ${styles.tag}`} data-noah-detail-top="a" aria-label={name}>
    <div className={styles.tagHead}>
      <div className={styles.thumb} aria-hidden="true">{thumb ?? icon}</div>
      <Who name={name} provider={provider} meta={meta} pain={props.pain} />
    </div>
    {line && ('text' in line ? <p className={styles.line}>{line.text}</p>
      : <p className={styles.line}><span>{line.give}</span><span className={styles.arrow} aria-hidden="true">→</span><span>{line.get}</span></p>)}
    {props.delivery}
    <div data-eye-lock="connect" className={styles.action}>{action}</div>
    {actionNote && <p className={styles.note}>{actionNote}</p>}
    <Signals holders={holders} comments={comments} quality={quality} />
  </section>;
}
