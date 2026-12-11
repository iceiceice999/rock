'use client';
import { NoahText } from '@/components/noah-locale';

/**
 * 運営の画面「Eve のファンド（PAPER）」（審査者だけ。指示書 4.11。設計: docs/services/eve-noah-agent-fund.md の 2026-12-04 の節）。日本語だけ。
 * 上から: 段の説明 → Agent ごとの見込みと実績・帳簿の値（予測を記録する所つき）→ 予測と答え合わせ → Agent に結び付いていない入金。
 * お金を集める・配る操作、賭け金・入金・出金・参加の操作は無い。数はすべて、提供元が署名した入金の記録から出す。
 */
import { useEffect, useState } from 'react';
import type { EveFundAgentView, EveFundForecastView, EveFundOverview, EveFundRuntime, EveFundWorthView } from '@/lib/eve-fund-api';
import type { NoahValuation } from '@/lib/noah-agent-worth';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import styles from './noah-fund-review.module.css';
import NoahLeagueReview from './noah-league-review';

type Overview = EveFundOverview & { judged?: number; held?: number };
type Send = (body: Record<string, unknown>) => Promise<boolean>;

const RUNTIME_LABELS: Record<EveFundRuntime, string> = {
  available: '接続: 動いている',
  connected: '接続: つながった（成果はまだ）',
  stale: '接続: 確かめが古い',
  unverified: '接続: まだ確かめていない',
  unavailable: '接続: 止まっている',
  none: '接続の記録なし',
};
// 負の額は、差と同じ「−」で書く（「-500 円」と「−1,758 円」が混ざらないように）。
const yen = (value: number) => `${value < 0 ? '−' : ''}${Math.abs(value).toLocaleString('ja-JP')} 円`;
const signedYen = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : '±'}${Math.abs(value).toLocaleString('ja-JP')} 円`;
const day = (at: number) => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(at));
const whole = (text: string) => {
  // 全角の数字と、日本語の入力で出やすいマイナス（−・‐ など）も受ける。
  const compact = text.normalize('NFKC').replace(/[,\s円]/gu, '').replace(/^[−‐‑–—ー]/u, '-');
  return /^-?\d{1,10}$/u.test(compact) ? Number(compact) : Number.NaN;
};

function statusText(forecast: EveFundForecastView) {
  switch (forecast.status) {
    case 'open': return '期日の前です。';
    case 'waiting': return '期日を過ぎました。遅れて届く入金の記録を、判定の日まで待っています。';
    case 'due': return '答え合わせができます。';
    case 'held':
      if (forecast.heldReason === 'receiving') return '保留: 入金の記録の受け口が未接続です（記録が無い事を 0 円の実績にしません）。';
      if (forecast.heldReason === 'rule') return '保留: 数え方の版が違います。';
      return forecast.inFlightWorks
        ? `保留: 期間の中に入金か費用が届き、まだそろっていない仕事が ${forecast.inFlightWorks} 件あります。`
        : '保留: 仕事が多すぎて数え切れません。';
    case 'resolved': {
      const r = forecast.result!;
      return `実績 ${yen(r.actualYen)}・${r.hit ? '当たり（10%〜90% の幅の中）' : '外れ（幅の外）'}・誤差 ${signedYen(r.errorYen)}・ピンボール損失 ${yen(r.pinballYen)}`;
    }
  }
}

/** 試算の評価額の欄（審査者だけ。task 203 の 3.4・3.6）。出せない時は理由を出し、0 円とは書かない。 */
function worthValue(valuation: NoahValuation | null, note: string | null) {
  if (!valuation) return { value: 'まだ記録がありません', sub: note ?? '' };
  if (!valuation.ok) return { value: 'まだ出せません', sub: valuation.reason ?? '' };
  return {
    value: yen(valuation.midYen),
    sub: `幅 ${yen(valuation.lowYen)}〜${yen(valuation.highYen)}・月の見込み ${yen(Math.round(valuation.expectedMonthlyYen))} × 12 × 年数 ${Math.round(valuation.years * 100) / 100}。`,
  };
}
const percent = (value: number | null) => (value === null ? '—' : `${Math.round(value * 1000) / 10} %`);
const maybeYen = (value: number | null) => (value === null ? '—' : yen(value));

function WorthDetails({ worth }: { worth: EveFundWorthView }) {
  const w = worth.whole;
  const rows = [['第 2 版（今の式）', worth.backtest.v2], ['第 1 版の決まり', worth.backtest.v1], ['前の月と同じ額', worth.backtest.naive]] as const;
  return (
    <details className={styles.more}>
      <summary>試算の評価額の根拠と検算</summary>
      <div className={styles.moreBody}>
        <p className={styles.help}>
          {`締まった月 ${worth.months.length} か月（全部の版を合わせた数）`}
          {worth.pendingMonths.length > 0 && `・照合待ちで並べていない月 ${worth.pendingMonths.join('・')}`}
          。続いた月数 {w.tenureMonths} か月・急な伸びとして数えなかった額 月 {yen(Math.round(w.spikeCutMonthlyYen))}・
          {worth.laborRecorded ? `持ち主の手間として引いた額 月 ${yen(Math.round(w.laborMonthlyYen))}` : '手間の記録なし（引いていません）'}。
        </p>
        {w.notes.map((text) => <p key={text} className={styles.sub}>{text}</p>)}
        {worth.pedigree.length > 0 && (
          <p className={styles.sub}>親からの見込み: {worth.pedigree.map((parent) => `${parent.line}（血 ${percent(parent.share)}・月 ${yen(Math.round(parent.expectedMonthlyYen))}）`).join('・')}</p>
        )}
        <p className={styles.sub}>検算: その月より前の月だけで見込みを出し、その月の実績と比べました（4 か月目から）。</p>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th scope="col">見込み</th><th scope="col">月</th><th scope="col">当たった<wbr />割合</th><th scope="col">誤差の<wbr />平均</th><th scope="col">ピンボール<wbr />損失の平均</th></tr></thead>
            <tbody>
              {rows.map(([label, row]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{row.months}</td>
                  <td>{percent(row.hitRate)}</td>
                  <td>{maybeYen(row.meanAbsErrorYen)}</td>
                  <td>{maybeYen(row.meanPinballYen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {worth.rarity
          ? <p className={styles.sub}>{`珍しさ（お金の数には足しません）: ${Math.round(worth.rarity.bits * 100) / 100} ビット${worth.rarity.first ? '・この動物の組み合わせは初めて' : ''}。内訳 ${worth.rarity.parts.map((part) => `${part.label} ${part.value}（${Math.round(part.bits * 100) / 100}）`).join('・')}`}</p>
          : <p className={styles.sub}>珍しさ: 遺伝子の記録が無いので、出していません。</p>}
      </div>
    </details>
  );
}

function AgentCard({ agent, busy, send }: { agent: EveFundAgentView; busy: boolean; send: Send }) {
  const { expectation: e, valuation: v, recent, baseline, worth } = agent;
  const fromWhole = worthValue(worth.whole, null), fromTitle = worthValue(worth.title, worth.titleNote);
  const last = agent.months[0];
  async function record(form: HTMLFormElement) {
    const data = new FormData(form);
    const value = (name: string) => {
      const entry = data.get(name);
      return typeof entry === 'string' ? entry : '';
    };
    const ok = await send({ action: 'forecast', agentId: agent.agentId, version: agent.version, basis: 'person',
      p10Yen: whole(value('p10')), p50Yen: whole(value('p50')), p90Yen: whole(value('p90')), ...(value('note').trim() ? { note: value('note') } : {}) });
    if (ok) form.reset();
  }
  return (
    <article className={styles.card} aria-labelledby={`agent-${agent.agentId}-${agent.version}`}>
      {worth.backtest.v2Worse && <p className={styles.warn}>検算で、第 2 版の式の方が、第 1 版の決まりより外れています（ピンボール損失の平均 {maybeYen(worth.backtest.v2.meanPinballYen)}・第 1 版 {maybeYen(worth.backtest.v1.meanPinballYen)}）。足した決まりを外すかは、本人が決めます。</p>}
      <header className={styles.cardHead}>
        <div>
          <h3 id={`agent-${agent.agentId}-${agent.version}`}>{agent.title}</h3>
          <p className={styles.meta}>{agent.agentId}・版 {agent.version}・作者 {agent.author}</p>
        </div>
        <span className={styles.runtime}>{RUNTIME_LABELS[agent.runtime]}</span>
      </header>
      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt>見込み（1 人 1 か月あたり）</dt>
          <dd className={styles.value}>{e.meanYen === null ? '算定不能' : yen(e.meanYen)}</dd>
          <dd className={styles.sub}>
            {e.meanYen === null
              ? '確定した人月がまだありません（0 円ではありません）。'
              : `確定 ${e.confirmedPersonMonths} 人月（${e.people} 人）の平均・中央 ${yen(e.medianYen!)}・0 円の月 ${e.zeroMonths}/${e.confirmedPersonMonths}・赤字の月 ${e.deficitMonths}/${e.confirmedPersonMonths}・幅 ${yen(e.minYen!)}〜${yen(e.maxYen!)}・初月 ${e.first.meanYen === null ? 'なし' : yen(e.first.meanYen)}（${e.first.confirmedPersonMonths} 人月）・継続月 ${e.continuing.meanYen === null ? 'なし' : yen(e.continuing.meanYen)}（${e.continuing.confirmedPersonMonths} 人月）`}
            {e.pendingPersonMonths > 0 && `。未確定 ${e.pendingPersonMonths} 人月は数えていません（確定分だけの暫定）。`}
          </dd>
        </div>
        <div className={styles.fact}>
          <dt>実績（{last ? `${last.month}、1 人あたり` : '締まった月'}）</dt>
          <dd className={styles.value}>{last?.actualYen == null ? '算定不能' : yen(last.actualYen)}</dd>
          <dd className={styles.sub}>
            {last
              ? `その月の前までの見込み ${last.expectedYen === null ? '算定不能' : yen(last.expectedYen)}${last.differenceYen === null ? '' : `・差 ${signedYen(last.differenceYen)}`}・確定 ${last.confirmedPersonMonths} 人月・未確定 ${last.pendingPersonMonths} 人月`
              : '締まった月の記録がありません。'}
          </dd>
        </div>
        <div className={styles.fact}>
          <dt>直近 30 日の確定した純収益（この Agent 全体）</dt>
          <dd className={styles.value}>{recent.countedWorks ? yen(recent.netYen) : '確定した入金なし'}</dd>
          <dd className={styles.sub}>
            {`確定 ${recent.countedWorks} 件（入金 ${yen(recent.paidYen)} − 費用 ${yen(recent.costYen)} − 作者の分 ${yen(recent.authorShareYen)}）・照合待ち ${recent.pendingWorks} 件（うち入金が途中 ${recent.inFlightWorks} 件）`}
          </dd>
        </div>
        <div className={styles.fact}>
          <dt>帳簿の値（PAPER）</dt>
          <dd className={styles.value}>{v.bookYen === null ? '算定不能' : yen(v.bookYen)}</dd>
          <dd className={styles.sub}>
            {`確定した純収益の累計 ${yen(v.confirmedNetYen)} ＋ 準備金 ${yen(v.reserveYen)}（確定 ${v.confirmedWorks} 件）`}
            {v.inFlightWorks > 0 && `。入金が途中の ${v.inFlightWorks} 件は入れていません（暫定）`}
            。接続の状態は使いません。持分・残高・払い戻せる額ではありません。
          </dd>
        </div>
        <div className={styles.fact}>
          <dt>試算の評価額（Agent 全体の純収益から）</dt>
          <dd className={styles.value}>{fromWhole.value}</dd>
          <dd className={styles.sub}>{fromWhole.sub} 確かめた入金 − 費用 − 作者の分を、全部の版で合わせた数です。</dd>
        </div>
        <div className={styles.fact}>
          <dt>試算の評価額（名義に入る額から）</dt>
          <dd className={styles.value}>{fromTitle.value}</dd>
          <dd className={styles.sub}>{fromTitle.sub} 売買に使うのは、こちらの数です。</dd>
        </div>
      </dl>
      <WorthDetails worth={worth} />
      {agent.months.length > 0 && (
        <details className={styles.more}>
          <summary>月ごとの見込みと実績（1 人あたり）</summary>
          <div className={`${styles.moreBody} ${styles.tableWrap}`}>
            <table className={styles.table}>
              <thead><tr><th scope="col">月</th><th scope="col">前までの<wbr />見込み</th><th scope="col">実績</th><th scope="col">差</th><th scope="col">確定・<wbr />未確定</th></tr></thead>
              <tbody>
                {agent.months.map((row) => (
                  <tr key={row.month}>
                    <td>{row.month}</td>
                    <td>{row.expectedYen === null ? '—' : yen(row.expectedYen)}</td>
                    <td>{row.actualYen === null ? '—' : yen(row.actualYen)}</td>
                    <td>{row.differenceYen === null ? '—' : signedYen(row.differenceYen)}</td>
                    <td>{row.confirmedPersonMonths}・{row.pendingPersonMonths}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <details className={styles.more}>
        <summary>次の 30 日の予測を記録する</summary>
        <div className={styles.moreBody}>
          <p className={styles.help}>賭け金・景品・換金はありません。記録した後は直せません。期間は次の日本時間 0 時から 30 日で、答え合わせは期間の 7 日後からです。</p>
          <div className={styles.actions}>
            <button type="button" className={styles.button} disabled={busy || !baseline}
              onClick={() => void send({ action: 'forecast', agentId: agent.agentId, version: agent.version, basis: 'expectation' })}>
              {baseline
                ? `既定の予測を記録（中央 ${yen(baseline.p50Yen)}、幅 ${yen(baseline.p10Yen)}〜${yen(baseline.p90Yen)}）`
                : '既定の予測は作れません（直近 90 日に確定した仕事が無い）'}
            </button>
          </div>
          <form className={styles.form} onSubmit={(event) => { event.preventDefault(); void record(event.currentTarget); }}>
            <label>10% の値（これより少ないのは 1 割）<input name="p10" inputMode="numeric" autoComplete="off" required /></label>
            <label>50% の値（真ん中）<input name="p50" inputMode="numeric" autoComplete="off" required /></label>
            <label>90% の値（これより多いのは 1 割）<input name="p90" inputMode="numeric" autoComplete="off" required /></label>
            <label className={styles.wide}>メモ（任意・200 文字まで）<input name="note" maxLength={200} autoComplete="off" /></label>
            <button type="submit" className={`${styles.primary} ${styles.submit}`} disabled={busy}>この数で予測を記録する</button>
          </form>
        </div>
      </details>
    </article>
  );
}

function ForecastItem({ forecast }: { forecast: EveFundForecastView }) {
  const who = forecast.basis === 'expectation' ? '既定（過去の数だけ）' : forecast.byMe ? 'あなた' : '別の審査者';
  return (
    <li className={styles.forecast}>
      <p><strong>{forecast.title}</strong>・版 {forecast.version}・{who}</p>
      <p>10% {yen(forecast.p10Yen)}・50% {yen(forecast.p50Yen)}・90% {yen(forecast.p90Yen)}</p>
      <p className={styles.sub}>期間 {day(forecast.startAt)}〜{day(forecast.endAt - 1)}・判定 {day(forecast.judgeAt)} から・記録 {day(forecast.createdAt)}</p>
      <p className={styles.state}>{statusText(forecast)}</p>
      {forecast.result && (
        <p className={styles.sub}>期間の中で確定した仕事 {forecast.result.countedWorks} 件・期間の中でそろわなかった仕事 {forecast.result.pendingWorks} 件（その後の期間に数えます）</p>
      )}
      {forecast.note && <p className={styles.sub}>メモ: {forecast.note}</p>}
    </li>
  );
}

export default function NoahFundReview() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [denied, setDenied] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/noah/fund', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) return setDenied(true);
        const body = (await response.json()) as Overview & { error?: string };
        if (!response.ok) setNotice(body.error ?? '読み込めませんでした。');
        else setOverview(body);
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice('読み込めませんでした。通信を確かめてください。');
      });
    return () => controller.abort();
  }, []);

  const send: Send = async (body) => {
    if (!overview || busy) return false;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/noah/fund', {
        method: 'POST', cache: 'no-store', body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: overview.ownerScope },
      });
      const next = (await response.json()) as Overview & { error?: string };
      if (!response.ok) {
        setNotice(next.error ?? '記録できませんでした。');
        return false;
      }
      setOverview(next);
      setNotice(next.judged === undefined ? '予測を記録しました。' : `答え合わせ ${next.judged} 件・保留 ${next.held ?? 0} 件。`);
      return true;
    } catch {
      setNotice('記録できませんでした。通信を確かめてください。');
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (denied) return <main className={styles.page}><h1>Eve のファンド</h1><p>審査担当のアカウントで開いてください。</p></main>;
  const due = overview?.forecasts.filter((forecast) => forecast.status === 'due').length ?? 0;
  const c = overview?.calibration;
  const fe = overview?.unattributed.firstEarnings;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>運営だけ・お金を動かさない段（PAPER）</p>
        <h1>Eve のファンド：見込みと予測</h1>
        <p className={styles.lead}>
          Agent ごとに「1 人 1 か月あたりの平均の稼ぎ」を、提供元が署名した入金の記録（入金と最終の費用がそろった物）だけで出します。
          本人の申告だけの売上は数えません。お金を集める・配る操作はありません。予測に賭け金・景品・換金はありません。
        </p>
        {overview && (
          <dl className={styles.rules}>
            <div><dt>入金の記録の受け口</dt><dd>{overview.receiving === 'connected' ? 'つながっています。' : '未接続です。実績は出ず、0 円とも言いません。'}</dd></div>
            <div><dt>帳簿の値の決め方</dt><dd>確定した純収益の累計 ＋ 準備金（PAPER では {yen(overview.rules.reserveYen)}）。Agent が動いているかは使いません。帳簿の値 ＝ 今までに確かめた額。</dd></div>
            <div><dt>試算の評価額の決め方</dt><dd>試算の評価額 ＝ これからの見込み × 年数（式は第 2 版）。目安で、値段ではありません。審査者だけが見ます。実際の値段は、売る人と買う人が決めます。</dd></div>
            <div><dt>予測の期間と判定</dt><dd>次の日本時間 0 時から {overview.rules.forecastDays} 日。判定はその {overview.rules.settleDays} 日後から。</dd></div>
          </dl>
        )}
      </header>
      {notice && <output className={styles.notice}>{notice}</output>}
      {!overview && !notice && <p className={styles.help}><NoahText text={"読み込んでいます…"} /></p>}
      {overview?.overLimit && (
        <p className={styles.warn}>収益の仕事が上限（{overview.limits.works.toLocaleString('ja-JP')} 件・証憑 {overview.limits.receipts.toLocaleString('ja-JP')} 件）を超えたので、一部だけの数は出しません。</p>
      )}
      {overview && (
        <section className={styles.section} aria-labelledby="fund-agents">
          <h2 id="fund-agents">Agent ごとの見込みと実績</h2>
          <p className={styles.help}>見込みは、締まった月の確定した人月（1 人の 1 か月）の平均です。0 円と赤字の月も入れ、未確定の月は別に数えます。実績は、その月に確定した人月の平均です。</p>
          <div className={styles.cards}>
            {overview.agents.map((agent) => <AgentCard key={`${agent.agentId}@${agent.version}`} agent={agent} busy={busy} send={send} />)}
          </div>
        </section>
      )}
      {overview && (
        <section className={styles.section} aria-labelledby="fund-forecasts">
          <h2 id="fund-forecasts">予測と答え合わせ</h2>
          {!overview.forecastsReady && <p className={styles.warn}>予測の表がまだありません（migration 0070。本番の D1 には、本人の許可の後に当てます）。</p>}
          {c && (
            <dl className={styles.summary}>
              {(['expectation', 'person'] as const).map((basis) => (
                <div key={basis} className={styles.fact}>
                  <dt>{basis === 'expectation' ? '既定の予測（過去の数だけ）' : '審査者の予測'}</dt>
                  <dd>{c[basis].resolved ? `答え合わせ ${c[basis].resolved} 件・当たり ${c[basis].hits} 件・誤差の絶対値の平均 ${yen(c[basis].meanAbsErrorYen!)}・ピンボール損失の平均 ${yen(c[basis].meanPinballYen!)}` : '答え合わせはまだありません。'}</dd>
                </div>
              ))}
            </dl>
          )}
          {due > 0 && (
            <div className={styles.actions}>
              <button type="button" className={styles.primary} disabled={busy} onClick={() => void send({ action: 'judge' })}>
                期日を過ぎた予測 {due} 件の答え合わせをする
              </button>
            </div>
          )}
          {overview.forecasts.length
            ? <ul className={styles.forecasts}>{overview.forecasts.map((forecast) => <ForecastItem key={forecast.id} forecast={forecast} />)}</ul>
            : overview.forecastsReady && <p className={styles.help}>記録した予測はまだありません。</p>}
        </section>
      )}
      {overview && (
        <section className={styles.section} aria-labelledby="fund-unattributed">
          <h2 id="fund-unattributed">Agent に結び付いていない入金</h2>
          <p className={styles.help}>初回の実売上の表には、どの Agent で稼いだかの印がありません。Agent ごとの数には入れず、ここに分けて出します。</p>
          {fe
            ? (
              <dl className={styles.summary}>
                <div className={styles.fact}><dt>照合済み（別の担当が銀行の着金を確かめた）</dt><dd>{fe.confirmedCases} 件・{yen(fe.confirmedYen)}</dd></div>
                <div className={styles.fact}><dt>本人の申告だけ（まだ照合していない）</dt><dd>{fe.reportedCases} 件・{yen(fe.reportedYen)}</dd></div>
              </dl>
            )
            : <p className={styles.help}>初回の実売上の表が、この D1 にまだありません。</p>}
        </section>
      )}
      {overview && <NoahLeagueReview />}
    </main>
  );
}
