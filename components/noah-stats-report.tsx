import { Fragment } from 'react';
import { NoahText } from '@/components/noah-locale';
import Link from 'next/link';
import type { NoahStatsServerReport } from '@/lib/noah-stats-server';
import { NOAH_OWNER_KIND_LABELS, type NoahOwnerKind, type NoahPublicStatsReport } from '@/lib/noah-stats';
import type { NoahHomeSignalsReport } from '@/lib/noah-home-signals';
import { NOAH_MARKET_READINESS, type NoahMarketReadiness, type NoahReadinessCriterion } from '@/lib/noah-market-readiness';
import { NOAH_PIN_TOPIC_LABELS, type NoahPinTopic } from '@/lib/noah-pins';
import pins from './noah-pins.module.css';
import service from './noah-service.module.css';
import styles from './noah-stats.module.css';

// Agent の種類と利用の集計（審査者だけ。lib/noah-stats.ts）。人の ID は出さない。数だけ。
const n = (value: number) => value.toLocaleString('ja-JP');
const KINDS: NoahOwnerKind[] = ['reviewer', 'account', 'browser'];
const REASONS: Record<string, string> = {
  later_mouth: '手元で動かす配布（スマホから動かす口が無い）', needs_key: '鍵が要る', needs_permission: 'サインイン（OAuth）が要る',
  not_checked: 'まだ握手していない', bulk: '量産の系列', not_responding: '応答なし', needs_payment: '支払いが要る', withdrawn: '取り下げ',
};
const jst = (at: number) => new Date(at + 9 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');

const percent = (value: number | null) => value === null ? '—' : `${Math.round(value * 100)}%`;

/** ホームの数（直近 14 日。lib/noah-home-signals.ts）。審査者だけ。人を見分けない数と分野だけ。 */
function NoahHomeSignalsSection({ report }: { report: NoahHomeSignalsReport }) {
  const topics = (Object.keys(NOAH_PIN_TOPIC_LABELS) as NoahPinTopic[])
    .map(topic => ({ topic, count: report.total.zeroTopics[topic] ?? 0 }))
    .filter(row => row.count > 0).sort((a, b) => b.count - a.count);
  return (
    <section className={styles.section} aria-labelledby="stats-home-signals">
      <h2 id="stats-home-signals"><NoahText text={'ホームの数（直近 14 日）'} /></h2>
      <p><NoahText text={'ホームを開いた数と、カードを 1 枚でも押した数は、タブごとに 1 回だけ数えます。検索は、同じタブの同じ言葉を 1 回だけ数えます。入れた言葉は残さず、0 件だった検索の分野だけを残します。'} /></p>
      <p className={styles.note}>
        <NoahText text={'14 日の合計: ホームを開いた {open} · カードを押した {card}（{cardRate}） · 検索 {search} · 0 件 {zero}（{zeroRate}）'} values={{ open: n(report.total.homeOpen), card: n(report.total.homeCard), cardRate: percent(report.total.cardRate), search: n(report.total.search), zero: n(report.total.searchZero), zeroRate: percent(report.total.zeroRate) }} />
      </p>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <caption><NoahText text={'日ごとの、ホームを開いた数・カードを押した数・検索の数・0 件の数'} /></caption>
          <thead><tr><th scope="col"><NoahText text={'日付'} /></th><th scope="col"><NoahText text={'ホームを開いた'} /></th><th scope="col"><NoahText text={'カードを押した'} /></th><th scope="col"><NoahText text={'割合'} /></th><th scope="col"><NoahText text={'検索'} /></th><th scope="col"><NoahText text={'0 件'} /></th><th scope="col"><NoahText text={'割合'} /></th></tr></thead>
          <tbody>{report.days.map(row => (
            <tr key={row.date}><th scope="row">{row.date}</th><td>{n(row.homeOpen)}</td><td>{n(row.homeCard)}</td><td>{percent(row.cardRate)}</td><td>{n(row.search)}</td><td>{n(row.searchZero)}</td><td>{percent(row.zeroRate)}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <h3><NoahText text={'0 件だった検索の分野（14 日の合計）'} /></h3>
      {topics.length ? (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <caption><NoahText text={'0 件だった検索の、分野ごとの件数'} /></caption>
            <thead><tr><th scope="col"><NoahText text={'分野'} /></th><th scope="col"><NoahText text={'件数'} /></th></tr></thead>
            <tbody>{topics.map(row => (
              <tr key={row.topic}><th scope="row"><span className={`${styles.name} ${pins.tone}`} data-topic={row.topic}><span className={styles.swatch} aria-hidden="true" />{NOAH_PIN_TOPIC_LABELS[row.topic]}</span></th><td>{n(row.count)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className={styles.note}><NoahText text={'直近 14 日に、0 件だった検索はありません。'} /></p>}
    </section>
  );
}

function NoahStatsOverview({ report }: { report: NoahPublicStatsReport }) {
  const { listed, usage } = report;
  const most = Math.max(1, ...report.topics.map(row => row.listed));
  const external = listed.total - listed.connectable;
  return (
    <>
      <p className={styles.meta}><NoahText text={'集計 {time}（日本時間）· 公開の一覧と同じ物を数えています'} values={{ time: jst(report.generatedAt) }} /></p>
      <p className={styles.lead}>
        <NoahText text={'一覧に出ている {total} 件のうち、Noah からつなげる物は {connectable} 件、外のサイトへ飛ぶ物は {external} 件です。1 人以上が使って成果が返った物は {used} 件で、使った人は {people} 人です。'} values={{ total: n(listed.total), connectable: n(listed.connectable), external: n(external), used: n(usage.agentsUsed), people: n(usage.people) }} />
      </p>
      <span className={service.srOnly} id="stats-overview-kpis"><NoahText text="要点の数" /></span>
      <ul className={styles.kpis} aria-labelledby="stats-overview-kpis">
        <li className={styles.kpi}><p><NoahText text={'一覧に出ている'} /></p><strong>{n(listed.total)}</strong></li>
        <li className={styles.kpi}><p><NoahText text={'Noah からつなげる'} /></p><strong>{n(listed.connectable)}</strong></li>
        <li className={styles.kpi}><p><NoahText text={'1 人以上が使った'} /></p><strong>{n(usage.agentsUsed)}</strong></li>
        <li className={styles.kpi}><p><NoahText text={'使った人'} /></p><strong>{n(usage.people)}</strong></li>
      </ul>

      <section className={styles.section} aria-labelledby="stats-topics">
        <h2 id="stats-topics"><NoahText text={'分野ごと'} /></h2>
        <p><NoahText text={'分野は名前と説明の語で決めています（人が分野を付けた Agent は、その分野）。「いろいろ」は、語で分野が決まらなかった物です。'} /></p>
        <div className={styles.scroll}>
          <table className={styles.table}>
            <caption><NoahText text={'分野ごとの、出ている数・つなげる数・使われた数・使った人数'} /></caption>
            <thead><tr><th scope="col"><NoahText text={'分野'} /></th><th scope="col"><NoahText text={'出ている'} /></th><th scope="col"><span className={service.srOnly}><NoahText text={'割合'} /></span></th><th scope="col"><NoahText text={'つなげる'} /></th><th scope="col"><NoahText text={'外へ飛ぶ'} /></th><th scope="col"><NoahText text={'使われた'} /></th><th scope="col"><NoahText text={'使った人'} /></th></tr></thead>
            <tbody>
              {report.topics.map(row => (
                <tr key={row.topic}>
                  <th scope="row"><span className={`${styles.name} ${pins.tone}`} data-topic={row.topic}><span className={styles.swatch} aria-hidden="true" />{row.label}</span></th>
                  <td>{n(row.listed)}</td>
                  <td className={styles.bar}>
                    <span className={service.srOnly}>{listed.total ? Math.round((100 * row.listed) / listed.total) : 0}%</span>
                    <div className={styles.track} aria-hidden="true"><div className={styles.fill} style={{ width: `${(100 * row.listed) / most}%` }} /></div>
                  </td>
                  <td>{n(row.connectable)}</td>
                  <td>{n(row.external)}</td>
                  <td>{n(row.used)}</td>
                  <td>{n(row.people)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function NoahStatsSources({ report }: { report: NoahPublicStatsReport }) {
  return (
    <section className={styles.section} aria-labelledby="stats-sources">
      <h2 id="stats-sources"><NoahText text={'見つけた場所ごと'} /></h2>
      <p><NoahText text={'1 件が複数の場所で見つかる事があるので、合計は一覧の数より多くなります。'} /></p>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <caption><NoahText text={'見つけた場所ごとの件数'} /></caption>
          <thead><tr><th scope="col"><NoahText text={"場所"} /></th><th scope="col"><NoahText text={"件数"} /></th></tr></thead>
          <tbody>{report.sources.map(row => <tr key={row.source}><th scope="row">{row.label}</th><td>{n(row.listed)}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

export function NoahPublicStats({ report }: { report: NoahPublicStatsReport }) {
  return <>
    <NoahStatsOverview report={report} />
    <NoahStatsSources report={report} />
  </>;
}

const READINESS_NAMES: Record<NoahReadinessCriterion, string> = {
  people: 'つないだ人の数', jobs30d: '直近 30 日に完了した仕事', delivered: '成果が届いた割合', listedDays: '掲載からの日数', comments: 'コメントの数',
};

/** 売り買いを開けられるかの物差し（作業票 297。lib/noah-market-readiness.ts）。1 行。測れない条件がある時は「測れません」。読むだけ。 */
function NoahMarketReadinessRow({ readiness }: { readiness: NoahMarketReadiness }) {
  const limits = NOAH_MARKET_READINESS;
  return (
    <section className={styles.section} aria-labelledby="stats-market-readiness" data-noah-market-readiness>
      <h2 id="stats-market-readiness"><NoahText text={'売り買いを開けられる Agent'} /></h2>
      <p><strong>{readiness.ready === null
        ? <NoahText text={'売り買いを開けられる Agent: 測れません'} />
        : <NoahText text={'売り買いを開けられる Agent: {count} / {target}'} values={{ count: n(readiness.ready), target: n(readiness.target) }} />}</strong>
        {readiness.open !== null && <> · <NoahText text={readiness.open ? '開けられます（切り替えを開けるのは本人です）' : 'まだ開けられません'} /></>}</p>
      {readiness.unmeasured.length > 0 && <p className={styles.note}><NoahText text={'測れない条件'} />: {readiness.unmeasured.map((key, index) => <Fragment key={key}>{index > 0 ? '、' : ''}<NoahText text={READINESS_NAMES[key]} /></Fragment>)}</p>}
      <p className={styles.note}><NoahText text={'「いい Agent」は、つないだ人 {people} 人以上・直近 30 日に完了した仕事 {jobs} 件以上・成果が届いた割合 {rate}% 以上・掲載から {days} 日以上・コメント {comments} 件以上の 5 つを全部満たす Agent です（数は候補）。{target} 体に届いたら「開けられます」と出します。切り替えを開けるのは本人です。'}
        values={{ people: limits.people, jobs: limits.jobs30d, rate: Math.round(limits.delivered * 100), days: limits.listedDays, comments: limits.comments, target: limits.target }} /></p>
    </section>
  );
}

export default function NoahStatsReport({ report }: { report: NoahStatsServerReport }) {
  const { usage } = report;
  return (
    <>
      <NoahStatsOverview report={report} />

      {report.marketReadiness && <NoahMarketReadinessRow readiness={report.marketReadiness} />}

      <section className={styles.section} aria-labelledby="stats-people">
        <h2 id="stats-people"><NoahText text={'使った人の種類'} /></h2>
        <p>
          <NoahText text={'審査者は運営のアカウントです。ブラウザだけの人は、サインインせずに Cookie で使った人です。全部の Agent を動かす検査（task 146）は、ブラウザだけの人を作って動かすので、ここに入ります。'} />
        </p>
        <div className={styles.scroll}>
          <table className={styles.table}>
            <caption><NoahText text={'使った人の種類ごとの人数'} /></caption>
            <thead><tr><th scope="col"><NoahText text={"種類"} /></th><th scope="col"><NoahText text={'人数'} /></th></tr></thead>
            <tbody>{KINDS.map(kind => <tr key={kind}><th scope="row"><NoahText text={NOAH_OWNER_KIND_LABELS[kind]} /></th><td>{n(usage.kinds[kind])}</td></tr>)}</tbody>
          </table>
        </div>
        <p className={styles.note}>
          <NoahText text={'1 件を使った人の数: 1 人 {one} 件 · 2〜4 人 {twoToFour} 件 · 5 人以上 {fiveOrMore} 件。'} values={{ one: n(usage.agentsByPeople.one), twoToFour: n(usage.agentsByPeople.twoToFour), fiveOrMore: n(usage.agentsByPeople.fiveOrMore) }} />
          {usage.unlisted.pairs > 0 && <> <NoahText text={'一覧に出ていない系列（取り下げなど）でも {agents} 件・{pairs} 組の成果が返っています。'} values={{ agents: n(usage.unlisted.agents), pairs: n(usage.unlisted.pairs) }} /></>}
        </p>
      </section>

      <section className={styles.section} aria-labelledby="stats-days">
        <h2 id="stats-days"><NoahText text={'初めて成果が返った日（直近 30 日）'} /></h2>
        <p><NoahText text={'Agent と人の組が、初めて成果を受け取った日ごとの数です。検査をした日に急に増えていないかを見ます。'} /></p>
        {usage.firstSuccessByDay.length ? (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <caption><NoahText text={'初めて成果が返った日ごとの組の数'} /></caption>
              <thead><tr><th scope="col"><NoahText text={'日付'} /></th><th scope="col"><NoahText text={'組'} /></th></tr></thead>
              <tbody>{usage.firstSuccessByDay.map(row => <tr key={row.day}><th scope="row">{row.day}</th><td>{n(row.pairs)}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <p className={styles.note}><NoahText text={'直近 30 日に、初めて成果が返った組はありません。'} /></p>}
      </section>

      {usage.top.length > 0 && (
        <section className={styles.section} aria-labelledby="stats-top">
          <h2 id="stats-top"><NoahText text={'使った人が多い Agent'} /></h2>
          <div className={styles.scroll}>
            <table className={styles.table}>
              <caption><NoahText text={'使った人が多い Agent の上位'} /></caption>
              <thead><tr><th scope="col">Agent</th><th scope="col"><NoahText text={'分野'} /></th><th scope="col"><NoahText text={'使った人'} /></th>{KINDS.map(kind => <th key={kind} scope="col"><NoahText text={NOAH_OWNER_KIND_LABELS[kind]} /></th>)}</tr></thead>
              <tbody>{usage.top.map(row => (
                <tr key={row.name}><th scope="row">{row.name}</th><td>{row.label}</td><td>{n(row.people)}</td>{KINDS.map(kind => <td key={kind}>{n(row.kinds[kind])}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      {report.homeSignals && <NoahHomeSignalsSection report={report.homeSignals} />}

      <NoahStatsSources report={report} />

      {report.intake && (
        <section className={styles.section} aria-labelledby="stats-intake">
          <h2 id="stats-intake"><NoahText text={'本番の取り込みの台帳'} /></h2>
          <p>
            <NoahText text={'本番に取り込んだ系列のうち、一覧に載っている物は {listed} 件です（人が動かして成果が出た {ran} 件、握手まで確かめた {handshake} 件）。クラウドの収集機の台帳と、Mac の巡回の台帳（握手済み 17,046 系列）は、本番とは別の場所にあります。'} values={{ listed: n(report.intake.listed), ran: n(report.intake.confirmed.ran), handshake: n(report.intake.confirmed.handshake) }} />
          </p>
          <div className={styles.scroll}>
            <table className={styles.table}>
            <caption><NoahText text={'取り込みの出どころごとの数'} /></caption>
            <thead><tr><th scope="col"><NoahText text={'出どころ'} /></th><th scope="col"><NoahText text={'見つけた'} /></th><th scope="col"><NoahText text={'取り下げ'} /></th><th scope="col"><NoahText text={'最後に成功'} /></th><th scope="col"><NoahText text={'止まった理由'} /></th></tr></thead>
              <tbody>{report.intake.sources.map(source => (
                <tr key={source.id}><th scope="row">{source.id}</th><td>{n(source.observed)}</td><td>{n(source.withdrawn)}</td><td>{source.lastSuccessAt ? jst(source.lastSuccessAt) : '—'}</td><td>{source.errorCode ?? '—'}</td></tr>
              ))}</tbody>
            </table>
          </div>
          {Object.keys(report.intake.reasons).length > 0 && (
            <p className={styles.note}>
              <NoahText text={'一覧に出ない理由'} />: {Object.entries(report.intake.reasons).sort((a, b) => b[1] - a[1]).map(([reason, count], index) => <Fragment key={reason}>{index > 0 ? ' · ' : ''}<NoahText text={REASONS[reason] ?? reason} /> {n(count)}</Fragment>)}
            </p>
          )}
        </section>
      )}
      <Link className={styles.back} href="/noah/review"><NoahText text={'運営の画面へ戻る'} /></Link>
    </>
  );
}
