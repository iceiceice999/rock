'use client';
/**
 * 予測リーグの画面（/noah/league。codex/tasks/224 の 4.2）。お金を賭けない。当たっても、お金や物は、もらえない。
 * - 出す物: 対象の Agent・直近 12 か月の名義に入った額の棒・「上がる」「同じくらい」「下がる」・くわしい出し方（3 つの数）・締め切り・自分の予測と答え合わせ・順位（件数も）。
 * - ほかの人の予測を集めた数・「上がる」「下がる」を選んだ数は、出さない（審査者の画面だけ）。
 * - 入口が 404 の時（開いていない・一覧に無い人）は「まだ開いていません」とだけ出す。
 */
import { useEffect, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-akira-money.module.css';

type Q = { p10Yen: number; p50Yen: number; p90Yen: number };
type Agent = { agentRef: string; name: string | null; months: { month: string; titleMinor: number }[]; month: string; deadline: number | null; picks: { up: Q | null; flat: Q | null; down: Q | null } };
type Mine = { id: string; agentRef: string; month: string; choice: string; p10Yen: number; p50Yen: number; p90Yen: number; counted: boolean; state: 'open' | 'resolved'; actualYen: number | null; hit: boolean | null; skill: number | null };
type View = { notice: string; agents: Agent[]; forecasts: Mine[]; rank: { score: number; count: number; tier: number }; ownerScope: string };

const API = '/api/noah/league';
const CHOICES: ['up' | 'flat' | 'down', string][] = [['up', '上がる'], ['flat', '同じくらい'], ['down', '下がる']];

export default function NoahForecastLeague({ agentRef }: { agentRef?: string } = {}) {
  const { t, locale } = useNoahLocale();
  const yen = (value: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }).format(value);
  const [view, setView] = useState<View | null>(null);
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [detail, setDetail] = useState<{ agentRef: string; p10: string; p50: string; p90: string } | null>(null);
  useEffect(() => {
    let live = true;
    const endpoint = agentRef ? `${API}?agentRef=${encodeURIComponent(agentRef)}` : API;
    fetch(endpoint, { cache: 'no-store' })
      .then(async (response) => {
        if (!live) return;
        if (!response.ok) { setClosed(true); return; }
        setView((await response.json()) as View);
      })
      .catch(() => { if (live) setClosed(true); });
    return () => { live = false; };
  }, [agentRef]);
  async function send(body: Record<string, unknown>) {
    if (!view) return;
    setBusy(true); setNotice('');
    try {
      const response = await fetch(API, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope }, body: JSON.stringify(body) });
      const result = (await response.json().catch(() => ({}))) as Partial<View> & { error?: string };
      if (!response.ok) { setNotice(result.error ? t(result.error) : t('うまくいきませんでした。')); return; }
      setView({ ...view, forecasts: result.forecasts ?? view.forecasts, rank: result.rank ?? view.rank });
      setDetail(null);
      setNotice(t('予測を記録しました。'));
    } catch {
      setNotice(t('うまくいきませんでした。'));
    } finally {
      setBusy(false);
    }
  }
  const done = (agentRef: string, month: string) => view?.forecasts.some((row) => row.agentRef === agentRef && row.month === month);
  const Root = agentRef ? 'div' : 'main';
  const forecasts = view?.forecasts.filter((row) => !agentRef || row.agentRef === agentRef) ?? [];
  return <Root className={agentRef ? undefined : styles.page} data-noah-forecast-league>
    <header className={styles.hero}>
      {!agentRef && <h1>{t('予測リーグ')}</h1>}
      <p>{t('これは、お金を賭けない予測です。当たっても、お金や物は、もらえません。')}</p>
      <p className={styles.muted}>{t('次の月に、その Agent の名義に入る額を当てて、うまさを比べます。')}</p>
    </header>
    {closed && <p className={styles.box}>{t('予測リーグは、まだ開いていません。')}</p>}
    {view && !agentRef && <section className={styles.box}>
      <h2>{t('自分の順位の数')}</h2>
      <p className={styles.figure}>{view.rank.score} · {t('採点した予測 {count} 件', { count: view.rank.count })}</p>
      {view.rank.tier > 0 && <p>{t('予測 {tier} 段', { tier: view.rank.tier })}</p>}
    </section>}
    {view?.agents.map((agent) => <article key={agent.agentRef} className={styles.box}>
      <h2>{agent.name ?? agent.agentRef}</h2>
      <figure className={styles.bars} aria-label={t('直近 12 か月の、名義に入った額')}>
        {agent.months.map((month) => {
          const top = Math.max(1, ...agent.months.map((row) => row.titleMinor));
          return <span key={month.month} title={`${month.month} ${yen(month.titleMinor)}`} style={{ height: `${Math.max(4, Math.round((Math.max(0, month.titleMinor) / top) * 100))}%` }} />;
        })}
      </figure>
      <p className={styles.muted}>{t('当てる月: {month}', { month: agent.month })}{agent.deadline !== null && ` · ${t('締め切り: {at}', { at: new Date(agent.deadline).toLocaleString(locale) })}`}</p>
      {done(agent.agentRef, agent.month) ? <p>{t('この月の予測は、もう出しました。')}</p> : <>
        <div className={styles.row}>
          {CHOICES.map(([key, label]) => <button key={key} type="button" className={styles.secondary} disabled={busy || !agent.picks[key]}
            onClick={() => void send({ action: 'forecast', agentRef: agent.agentRef, choice: key })}>
            {t(label)}{agent.picks[key] ? ` ${yen(agent.picks[key]!.p50Yen)}` : ''}
          </button>)}
        </div>
        {detail?.agentRef === agent.agentRef ? <div className={styles.row}>
          {(['p10', 'p50', 'p90'] as const).map((key) => <label key={key} className={styles.field}>
            <span>{t({ p10: '低め（円）', p50: '真ん中（円）', p90: '高め（円）' }[key])}</span>
            <input inputMode="numeric" value={detail[key]} onChange={(event) => setDetail({ ...detail, [key]: event.target.value })} />
          </label>)}
          <button type="button" className={styles.primary} disabled={busy} onClick={() => void send({
            action: 'forecast', agentRef: agent.agentRef, choice: 'numbers', p10Yen: Number(detail.p10), p50Yen: Number(detail.p50), p90Yen: Number(detail.p90),
          })}>{t('3 つの数で出す')}</button>
        </div> : <button type="button" className={styles.secondary} onClick={() => setDetail({ agentRef: agent.agentRef, p10: '', p50: '', p90: '' })}>{t('くわしく出す（3 つの数）')}</button>}
      </>}
    </article>)}
    {view && view.agents.length === 0 && <p className={styles.box}>{t('今、予測の対象の Agent はありません。')}</p>}
    {forecasts.length > 0 && <section className={styles.box}>
      <h2>{t('自分の予測')}</h2>
      <ul className={styles.list}>{forecasts.map((row) => <li key={row.id}>
        <span>{row.agentRef} · {row.month}</span>
        <span>{yen(row.p10Yen)} 〜 {yen(row.p90Yen)}（{t('真ん中')} {yen(row.p50Yen)}）</span>
        {row.state === 'resolved' && row.actualYen !== null ? <strong>{t('答え')} {yen(row.actualYen)} · {row.hit ? t('幅の中') : t('幅の外')}</strong> : <span className={styles.muted}>{t('答え合わせを待っています')}</span>}
        {!row.counted && <span className={styles.muted}>{t('順位に数えない予測です（その Agent に関わる人のため）')}</span>}
      </li>)}</ul>
    </section>}
    {notice && <p role="alert" className={styles.alert}>{notice}</p>}
  </Root>;
}
