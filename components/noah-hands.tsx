'use client';
/**
 * Agent の手と委任状（作業票 293 の 3.7）。続けて任せる（noah-standing.tsx）の中に置く。新しいページは作らない。
 * 開いていない時（GET が { open: false }）・読み込み中・この Agent が手を持たない時は、HTML に何も足さない。
 * 委任状の段: 持つ手・どの段の本人情報まで・相手・1 日の数・月の登録の数・期限・進め方。同意すると、範囲の中は聞かずに進む。
 * 手の記録（いつ・どの手・どこに・結果）と、止めるボタン（mandate.revoke）。押す所は 44px 以上（noah-standing.module.css）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-standing.module.css';

type Level = 'none' | 'contact' | 'payout' | 'document';
type HandsView = {
  open: true; ownerScope: string;
  ledger: { name: string; kind: string; status: string; label: string; summary: string }[];
  agentHands?: string[];
  destinations: { id: string; level: Level; label: string }[];
  mandate: { text: string; textVersion: string; ackText: string };
  limits: { sendsPerDayDefault: number; sendsPerDayMax: number; signupsPerMonthDefault: number; signupsPerMonthMax: number; monthsDefault: number; monthsMax: number };
  mandates: { id: string; agentId: string; hands: string[]; level: Level; destinations: 'verified' | string[]; sendsPerDay: number; signupsPerMonth: number; mode: 'auto' | 'confirm'; expiresAt: number; revokedAt: number | null }[];
  calls: { id: string; hand: string; destination: string; target: string | null; decision: string; reason: string | null; state: string; createdAt: number }[];
};
const LEVEL_LABEL: Record<Level, string> = { none: '本人情報を渡さない', contact: '連絡先まで', payout: '受取口座まで', document: '本人確認の書類まで' };
const STATE_LABEL: Record<string, string> = { claimed: '動かしています', sent: '渡しました', failed: '失敗しました', unknown: '結果が分かりません（送り直していません）', skipped: '見送りました' };

export default function NoahHands({ personalAgentId }: { personalAgentId: string }) {
  const { t, locale } = useNoahLocale();
  const [view, setView] = useState<HandsView | null>(null), [error, setError] = useState(''), [pending, setPending] = useState(false);
  const [picked, setPicked] = useState<string[] | null>(null), [level, setLevel] = useState<Level>('contact');
  const [sends, setSends] = useState<number | null>(null), [signups, setSignups] = useState<number | null>(null), [months, setMonths] = useState<number | null>(null);
  const [mode, setMode] = useState<'auto' | 'confirm'>('auto'), [agreed, setAgreed] = useState(false);
  // 委任状が生きているかは、読んだ時刻で見る（描く時に時計を読まない）。
  const [readAt, setReadAt] = useState(0);
  const endpoint = useMemo(() => '/api/noah/hands?' + new URLSearchParams({ agentId: personalAgentId }), [personalAgentId]);

  const read = useCallback(async () => {
    try {
      const response = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' });
      const body = await response.json().catch(() => null) as { open?: unknown } | null;
      setReadAt(Date.now());
      setView(response.ok && body?.open === true ? body as HandsView : null);
    } catch { /* 読めない時は何も出さない */ }
  }, [endpoint]);
  useEffect(() => { const id = setTimeout(() => void read(), 0); return () => clearTimeout(id); }, [read]);

  async function act(body: Record<string, unknown>) {
    if (!view || pending) return false;
    setPending(true); setError('');
    try {
      const response = await fetch('/api/noah/hands', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope }, body: JSON.stringify(body),
      });
      const next = await response.json().catch(() => null) as { error?: unknown } | null;
      if (!response.ok) { setError(typeof next?.error === 'string' ? next.error : '保存できませんでした。'); return false; }
      setReadAt(Date.now());
      setView(next as unknown as HandsView);
      return true;
    } catch { setError('保存できませんでした。'); return false; } finally { setPending(false); }
  }

  const hands = view?.agentHands ?? [];
  if (!view || !hands.length) return null;
  const live = view.mandates.find(m => m.agentId === personalAgentId && m.revokedAt === null && m.expiresAt > readAt);
  const label = (name: string) => t(view.ledger.find(h => h.name === name)?.label ?? name);
  const chosen = picked ?? hands;
  const L = view.limits;
  const sendsValue = sends ?? L.sendsPerDayDefault, signupsValue = signups ?? L.signupsPerMonthDefault, monthsValue = months ?? L.monthsDefault;
  const ready = chosen.length > 0 && agreed && Number.isInteger(sendsValue) && sendsValue >= 0 && sendsValue <= L.sendsPerDayMax
    && Number.isInteger(signupsValue) && signupsValue >= 0 && signupsValue <= L.signupsPerMonthMax && Number.isInteger(monthsValue) && monthsValue >= 1 && monthsValue <= L.monthsMax;
  const time = (ms: number) => new Date(ms).toLocaleString(locale);

  return <div className={styles.messages} data-noah-hands="">
    <h4>{t('この Agent が持つ手')}</h4>
    <ul>{hands.map(name => <li key={name}>{label(name)}</li>)}</ul>
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    {!live ? <form onSubmit={event => {
      event.preventDefault();
      if (!ready) return;
      void act({ action: 'mandate.agree', agentId: personalAgentId, hands: chosen, level, destinations: 'verified', sendsPerDay: sendsValue, signupsPerMonth: signupsValue, months: monthsValue, mode, acks: [], textVersion: view.mandate.textVersion })
        .then(done => { if (done) setAgreed(false); });
    }}>
      <h5>{t('委任状')}</h5>
      <fieldset className={styles.choices}>
        <legend>{t('任せる手')}</legend>
        {hands.map(name => <label key={name} className={styles.check}><input type="checkbox" checked={chosen.includes(name)} disabled={pending}
          onChange={event => { setPicked(event.target.checked ? [...chosen, name] : chosen.filter(h => h !== name)); setAgreed(false); }} />{label(name)}</label>)}
      </fieldset>
      <label>{t('どの段の本人情報まで')}<select value={level} disabled={pending} onChange={event => { setLevel(event.target.value as Level); setAgreed(false); }}>
        {(Object.keys(LEVEL_LABEL) as Level[]).map(value => <option key={value} value={value}>{t(LEVEL_LABEL[value])}</option>)}
      </select></label>
      <p className={styles.note}>{t('相手: 確かめた相手の全部')}</p>
      <label>{t('1 日の数（応募）')}<input type="number" min={0} max={L.sendsPerDayMax} value={sendsValue} disabled={pending} onChange={event => { setSends(Number(event.target.value)); setAgreed(false); }} /></label>
      <label>{t('月の新しい登録の数')}<input type="number" min={0} max={L.signupsPerMonthMax} value={signupsValue} disabled={pending} onChange={event => { setSignups(Number(event.target.value)); setAgreed(false); }} /></label>
      <label>{t('期限（か月）')}<input type="number" min={1} max={L.monthsMax} value={monthsValue} disabled={pending} onChange={event => { setMonths(Number(event.target.value)); setAgreed(false); }} /></label>
      <label>{t('進め方')}<select value={mode} disabled={pending} onChange={event => { setMode(event.target.value === 'confirm' ? 'confirm' : 'auto'); setAgreed(false); }}>
        <option value="auto">{t('範囲の中は聞かずに進める')}</option>
        <option value="confirm">{t('範囲の外の時だけ聞く')}</option>
      </select></label>
      <p className={styles.body}>{t(view.mandate.text)}</p>
      <label className={styles.check}><input type="checkbox" checked={agreed} disabled={pending} onChange={event => setAgreed(event.target.checked)} />{t('委任状の内容を読んで、同意します。')}</label>
      <button type="submit" disabled={!ready || pending}>{t('同意する')}</button>
    </form> : <div className={styles.status}>
      <p>{t('委任状: {hands}。{level}。1 日 {sends} 件・月 {signups} 件まで。{date} まで。', {
        hands: live.hands.map(label).join('・'), level: t(LEVEL_LABEL[live.level]), sends: live.sendsPerDay.toLocaleString(locale), signups: live.signupsPerMonth.toLocaleString(locale), date: new Date(live.expiresAt).toLocaleDateString(locale),
      })}</p>
      <div className={styles.actions}>
        <button type="button" disabled={pending} onClick={() => void act({ action: 'mandate.revoke', agentId: personalAgentId })}>{t('委任状を止める')}</button>
      </div>
    </div>}
    {!!view.calls.length && <>
      <h5>{t('手の記録')}</h5>
      <ul className={styles.rows}>{view.calls.map(call => <li key={call.id} className={styles.row} data-hand-state={call.state}>
        <strong>{label(call.hand)}</strong>
        <span>{time(call.createdAt)}</span>
        <span>{call.destination}</span>
        <span>{t(STATE_LABEL[call.state] ?? call.state)}</span>
      </li>)}</ul>
    </>}
  </div>;
}
