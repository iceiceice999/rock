'use client';
import { NoahText } from '@/components/noah-locale';

/**
 * 運営の画面（/noah/review）の「試行」の節: 今の段、段ごとの 4 つの数と割合、足りない条件、経路ごとの数と、また使った人（5 人以上）、カードごとの報告の合計（5 人以上）。
 * 経路の札を足す（カードを結べる）・閉じる。札を足しても、切り替え（NOAH_TRIAL_OPEN）が閉の間は、リンクから入口はできない。
 * 300 人の到達を確定する・数え直す（確定した人と時刻と、その時の数が残る）。定期便の本人の分と有料の差し引きは、確定した次の月から。
 * 審査者でなければ、入口が 404 を返すので、何も出さない。仕様: docs/noah/trial-300.md の 3・4・7・9・11 章。
 */
import { useEffect, useState } from 'react';
import styles from './noah-intake-review.module.css';

type Counts = { pressed: number; connected: number; firstResult: number; returned: number };
type Wave = { wave: number; people: number; counts: Counts; done: boolean; rates: { connect: number; firstResult: number; returned: number }; text: string[] };
type Decision = { seq: number; kind: 'confirm' | 'recount'; counts: Counts; startMonth: string | null; previousStartMonth: string | null; reason: string | null; decidedBy: string; decidedAt: number };
type State = {
  current: number; waves: Wave[]; open: boolean; ownerScope: string;
  funnel: { via: string; entered: number; connected: number; firstResult: number }[];
  reuse: { via: string; firstResult: number; returned: number }[];
  earn: { packageId: string; summary: string }[];
  channels: { via: string; label: string; wave: number; createdAt: number; closedAt: number | null; packageId?: string }[];
  cards: { id: string; title: string }[];
  reach: { people: number; counted: number; startMonth: string | null; canConfirm: boolean; canRecount: boolean; needsReason: boolean; decisions: Decision[] };
  error?: string;
};
const percent = (value: number) => `${Math.round(value * 100)}%`;
/** 日本時間の日時（決めた時刻を、定期便の月と同じ暦で読む）。 */
const jst = (ms: number) => new Date(ms).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

export default function NoahTrialReview({ ownerScope }: { ownerScope: string }) {
  const [state, setState] = useState<State | null>(null), [error, setError] = useState(''), [refresh, setRefresh] = useState(0), [pending, setPending] = useState(false);
  const [via, setVia] = useState(''), [label, setLabel] = useState(''), [wave, setWave] = useState('1'), [card, setCard] = useState(''), [why, setWhy] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/noah/trial?state=1', { signal: controller.signal, cache: 'no-store' }).then(async (response) => {
      if (response.status === 404) return;
      const data = await response.json() as State;
      if (!response.ok) throw Error(data.error ?? '試行を確認できません。');
      if (data.ownerScope !== ownerScope) throw Error('アカウントが変わりました。再読込してください。');
      if (!controller.signal.aborted) { setState(data); setError(''); }
    }).catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '試行を確認できません。'); });
    return () => controller.abort();
  }, [ownerScope, refresh]);

  async function send(body: Record<string, unknown>) {
    if (pending || !state || state.ownerScope !== ownerScope) return false;
    setPending(true); setError('');
    try {
      const response = await fetch('/api/noah/trial', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': ownerScope }, body: JSON.stringify(body) });
      const result = await response.json() as { ownerScope?: string; error?: string };
      if (!response.ok || result.ownerScope !== ownerScope) throw Error(result.error ?? '再読込してから操作してください。');
      setRefresh((n) => n + 1);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : '保存できません。'); return false; } finally { setPending(false); }
  }

  if (!state && !error) return null;
  const titleOf = (id: string) => state?.cards.find((item) => item.id === id)?.title ?? id;
  const who = (scope: string) => (scope === ownerScope ? 'あなた' : `審査者 ${scope.slice(9, 17)}…`);
  const reach = state?.reach;
  /** 決定の 1 行（1 つの文にする。JSX の改行で、句点の後に空白が入らないように）。 */
  const decisionLine = (item: Decision) => {
    const start = item.kind === 'confirm' ? `${item.startMonth} から` : item.startMonth === null ? `${item.previousStartMonth} を取り消し` : `${item.startMonth} のまま`;
    return `${item.seq}. ${item.kind === 'confirm' ? '確定' : '数え直し'}：${jst(item.decidedAt)}・${who(item.decidedBy)}。成果まで行った人 ${item.counts.firstResult}`
      + `（「接続」を押した人 ${item.counts.pressed} ／ つながった人 ${item.counts.connected} ／ また使った人 ${item.counts.returned}）。開始の月：${start}${item.reason ? `。理由：${item.reason}` : ''}`;
  };
  return <section className={styles.intake} aria-labelledby="noah-trial-heading">
    <h2 id="noah-trial-heading">試行</h2>
    {error && <p role="alert">{error}</p>}
    <button type="button" disabled={pending} onClick={() => setRefresh((n) => n + 1)}>更新する</button>
    {state && <>
      <p>切り替え（リンクからの入口と、本人の報告）：{state.open ? '開' : '閉'} ／ 今の段：{state.current}</p>
      {state.waves.map((item) => <div key={item.wave}>
        <h3>段 {item.wave}（成果まで行った人 {item.people} 人まで）</h3>
        <p>「接続」を押した人 {item.counts.pressed} ／ つながった人 {item.counts.connected} ／ 成果まで行った人 {item.counts.firstResult} ／ また使った人 {item.counts.returned}</p>
        <p>つながる割合 {percent(item.rates.connect)} ／ 成果まで行く割合 {percent(item.rates.firstResult)} ／ また使う割合 {percent(item.rates.returned)}</p>
        {item.text.map((line) => <p key={line}>{line}</p>)}
      </div>)}
      <h3>経路ごと（5 人以上の経路だけ）</h3>
      {state.funnel.length === 0 ? <p>まだありません。</p> : state.funnel.map((row) => {
        const reuse = state.reuse.find((item) => item.via === row.via);
        return <p key={row.via}>{row.via}：入った人 {row.entered} ／ つながった人 {row.connected} ／ 成果まで行った人 {row.firstResult}{reuse ? ` ／ また使った人 ${reuse.returned}` : ''}</p>;
      })}
      <p className={styles.quiet}>成果は、経路に結んだカードの道具で、試行に入った後に成功した依頼だけを数えます（カードを決めない経路は、どのカードでも）。また使った人は、最初の成果の次の日以降に、同じ数え方の依頼をもう一度頼んだ人です。</p>
      <h3>カードごとの報告（5 人以上のカードだけ）</h3>
      {state.earn.length === 0 ? <p>まだありません。</p> : state.earn.map((row) => <p key={row.packageId}>{row.packageId}：{row.summary}</p>)}
      <p className={styles.quiet}>本人が任意で入れた数で、確かめていません。集計だけに使い、300 人の到達と、定期便の入金の判定には使いません（定期便の入金は、台帳の受領番号つきの記録で判定します）。</p>
      <h3>経路の札</h3>
      {state.channels.length === 0 && <p>札は、まだありません。</p>}
      {state.channels.map((row) => <p key={row.via}>{row.via}（{row.label}・段 {row.wave}{row.packageId ? `・カード ${titleOf(row.packageId)}` : ''}）{row.closedAt === null
        ? <> <button type="button" disabled={pending} onClick={() => { void send({ action: 'close', via: row.via }); }}><NoahText text={"閉じる"} /></button></>
        : ' ・閉じました'}</p>)}
      <form onSubmit={(event) => { event.preventDefault(); void send({ action: 'channel', via: via.trim(), label: label.trim(), wave: Number(wave), ...(card ? { packageId: card } : {}) }).then((ok) => { if (ok) { setVia(''); setLabel(''); setCard(''); } }); }}>
        <label>札（リンクの ?via= に付ける。英小文字・数字・ハイフン）<input value={via} maxLength={40} onChange={(event) => setVia(event.target.value)} /></label>
        <label>名前（この画面にだけ出す）<input value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)} /></label>
        <label>段 <select className={styles.choice} value={wave} onChange={(event) => setWave(event.target.value)}><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label>
        <label>カード（この経路で成果を数えるカード。後から変えられません）<select className={styles.choice} value={card} onChange={(event) => setCard(event.target.value)}>
          <option value="">決めない（どのカードの成果も数える）</option>
          {state.cards.map((item) => <option key={item.id} value={item.id}>{item.title}（{item.id}）</option>)}
        </select></label>
        <button type="submit" disabled={pending || !via.trim() || !label.trim()}>札を足す</button>
      </form>
      {reach && <>
        <h3>{reach.people} 人の到達（定期便を始める月）</h3>
        <p>成果まで行った人（段 3 までの累計）：{reach.counted} / {reach.people}</p>
        {reach.startMonth
          ? <p>確定しています。定期便の本人の分と有料の差し引きは、{reach.startMonth} の締めからです。</p>
          : <p>まだ確定していません。確定するまでの月は、定期便を本人の分の率 0・有料の差し引きなしで締めます。{reach.canConfirm ? '' : `${reach.people} 人に届くと、確定できます。`}</p>}
        {reach.decisions.length > 0 && <ul>{reach.decisions.map((item) => <li key={item.seq}>{decisionLine(item)}</li>)}</ul>}
        {/* 確定と数え直しは、同時には押せない（確定していない時は確定だけ、確定した後は数え直しだけ）。 */}
        {(reach.canConfirm || reach.canRecount) && <form onSubmit={(event) => {
          event.preventDefault();
          void send(reach.canRecount ? { action: 'recount', reason: why.trim() } : { action: 'reach', ...(reach.needsReason ? { reason: why.trim() } : {}) }).then((ok) => { if (ok) setWhy(''); });
        }}>
          {(reach.canRecount || reach.needsReason) && <label>理由（数え直す時と、取り消した後に確定し直す時に残します。200 字まで）<input value={why} maxLength={200} onChange={(event) => setWhy(event.target.value)} /></label>}
          <button type="submit" disabled={pending || ((reach.canRecount || reach.needsReason) && !why.trim())}>{reach.canRecount ? '数え直す' : `${reach.people} 人の到達を確定する`}</button>
        </form>}
      </>}
    </>}
  </section>;
}
