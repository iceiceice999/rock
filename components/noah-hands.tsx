'use client';
/**
 * Agent の手と委任状（作業票 293 の 3.7）。続けて任せる（noah-standing.tsx）の中に置く。新しいページは作らない。
 * 開いていない時（GET が { open: false }）・読み込み中・この Agent が手を持たない時は、HTML に何も足さない。
 * 委任状の段: 持つ手・どの段の本人情報まで・相手・24 時間の数・30 日の登録の数・期限・進め方。同意すると、範囲の中は聞かずに進む。
 * 手の記録（いつ・どの手・どこに・結果）と、止めるボタン（mandate.revoke）。押す所は 44px 以上（noah-standing.module.css）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import NoahHandsAfter, { NOAH_AFTER_HAND_NAMES } from './noah-hands-after';
import styles from './noah-standing.module.css';

type Level = 'none' | 'contact' | 'payout' | 'document';
type HandsView = {
  open: true; ownerScope: string;
  ledger: { name: string; kind: string; status: string; label: string; summary: string; connected?: boolean }[];
  agentHands?: string[];
  /** この Agent の合格の条件を、納品の検収が機械で読めない。 */
  acceptanceUnread?: boolean;
  destinations: { id: string; level: Level; label: string; needsAck?: boolean }[];
  device?: { id: string; name: string; lastSeenAt: number | null } | null;
  proposals?: { callId: string; venue: string; url: string; message: string; price: number; due: string; expiresAt: number }[];
  dove?: { waiting: number; unknown: number; sentToday: number };
  mandate: { text: string; textVersion: string; ackText: string };
  limits: { sendsPerDayDefault: number; sendsPerDayMax: number; signupsPerMonthDefault: number; signupsPerMonthMax: number; repliesPerDay?: number; deliveriesPerDay?: number; monthsDefault: number; monthsMax: number };
  mandates: { id: string; agentId: string; hands: string[]; level: Level; destinations: string[]; future: 'ask' | 'auto'; sendsPerDay: number; signupsPerMonth: number; mode: 'auto' | 'confirm'; expiresAt: number; revokedAt: number | null }[];
  calls: { id: string; hand: string; destination: string; target: string | null; decision: string; reason: string | null; state: string; after?: string; createdAt: number; handoff?: { name: string; url: string; fields: string[] } }[];
};
const LEVEL_LABEL: Record<Level, string> = { none: '本人情報を渡さない', contact: '連絡先まで', payout: '受取口座まで', document: '本人確認の書類まで' };
const STATE_LABEL: Record<string, string> = { claimed: '動かしています', sent: '渡しました', failed: '失敗しました', unknown: '結果が分かりません（送り直していません）', skipped: '見送りました' };
/** 返信と納品の、まだ終わっていない時の言葉。送っていない物を「渡しました」と書かない。確かめている間は、本人にも送ってもらわない（2 回届くため）。 */
const AFTER_WAITING: Record<string, string> = { waiting_owner: 'あなたが送るのを待っています', sending: '売り場の記録で確かめています', unknown: '売り場の記録で確かめています' };
const UNSENT_LABEL: Record<string, string> = { owner_declined: '送らないと決めました', expired_unsent: '「送った」の返事がないまま、期限が来ました' };
const AFTER_SEND_HANDS: readonly string[] = ['earn.reply.send', 'earn.delivery.submit'];
const callStateText = (call: Pick<HandsView['calls'][number], 'hand' | 'state' | 'reason' | 'after'>): string => (
  AFTER_SEND_HANDS.includes(call.hand) && call.state === 'claimed' ? AFTER_WAITING[call.after ?? 'waiting_owner'] ?? AFTER_WAITING.waiting_owner
    : call.state === 'failed' && call.reason && UNSENT_LABEL[call.reason] ? UNSENT_LABEL[call.reason] : STATE_LABEL[call.state] ?? call.state);

/** 操作の後に読んだ時刻（描く時には呼ばない）。 */
const clock = () => Date.now();

export default function NoahHands({ personalAgentId }: { personalAgentId: string }) {
  const { t, locale } = useNoahLocale();
  const [view, setView] = useState<HandsView | null>(null), [error, setError] = useState(''), [pending, setPending] = useState(false);
  const [picked, setPicked] = useState<string[] | null>(null), [level, setLevel] = useState<Level>('contact');
  const [sends, setSends] = useState<number | null>(null), [signups, setSignups] = useState<number | null>(null), [months, setMonths] = useState<number | null>(null);
  const [mode, setMode] = useState<'auto' | 'confirm'>('auto'), [agreed, setAgreed] = useState(false);
  // 決まりに何も書いていない相手への注意（読んで同意した時だけ、その相手へ応募できる）。
  const [acked, setAcked] = useState(false);
  // つないだパソコンの鍵。見せるのは、足した直後の 1 回だけ。
  const [deviceKey, setDeviceKey] = useState('');
  // 同意の後に Noah が足した相手の扱い。初めの値は auto（本人の言葉「もう全く俺は触らん」）。
  const [future, setFuture] = useState<'ask' | 'auto'>('auto'), [notice, setNotice] = useState('');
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

  /** 手が頼んだ登録を、今ある登録の画面で開く（その仕事だけの鍵を受け取り、登録の入口に状況を聞く）。 */
  async function openRegistration(callId: string) {
    if (!view || pending) return;
    setPending(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/noah/hands', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope }, body: JSON.stringify({ action: 'registration.open', callId }),
      });
      const ticket = await response.json().catch(() => null) as { jobId?: string; key?: string; error?: unknown } | null;
      if (!response.ok || !ticket?.jobId || !ticket.key) { setError(typeof ticket?.error === 'string' ? ticket.error : '開ける登録が見つかりません。'); return; }
      const status = await fetch('/api/noah/registration?' + new URLSearchParams({ job: ticket.jobId }), { cache: 'no-store', headers: { 'X-Noah-Registration-Key': ticket.key } });
      const job = (await status.json().catch(() => null) as { job?: { verificationUrl?: unknown } } | null)?.job;
      if (typeof job?.verificationUrl === 'string' && job.verificationUrl) window.location.assign(job.verificationUrl);
      else setNotice('本人の確かめは、今は要りません。');
    } catch { setError('開ける登録が見つかりません。'); } finally { setPending(false); }
  }

  async function act(body: Record<string, unknown>) {
    if (!view || pending) return false;
    setPending(true); setError('');
    try {
      const response = await fetch('/api/noah/hands', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope }, body: JSON.stringify(body),
      });
      const next = await response.json().catch(() => null) as { error?: unknown; deviceKey?: unknown } | null;
      if (!response.ok) { setError(typeof next?.error === 'string' ? next.error : '保存できませんでした。'); return false; }
      setReadAt(clock());
      setDeviceKey(typeof next?.deviceKey === 'string' ? next.deviceKey : '');
      setView(next as unknown as HandsView);
      return true;
    } catch { setError('保存できませんでした。'); return false; } finally { setPending(false); }
  }

  const hands = view?.agentHands ?? [];
  if (!view || !hands.length) return null;
  const live = view.mandates.find(m => m.agentId === personalAgentId && m.revokedAt === null && m.expiresAt > readAt);
  const label = (name: string) => t(view.ledger.find(h => h.name === name)?.label ?? name);
  // つながっていない手は「予定」と出し、選べない（connected が無い返事は、前のとおり全部選べる）。
  const usable = (name: string) => view.ledger.find(h => h.name === name)?.connected !== false;
  const chosen = (picked ?? hands).filter(usable);
  const L = view.limits;
  const sendsValue = sends ?? L.sendsPerDayDefault, signupsValue = signups ?? L.signupsPerMonthDefault, monthsValue = months ?? L.monthsDefault;
  const ready = chosen.length > 0 && agreed && Number.isInteger(sendsValue) && sendsValue >= 0 && sendsValue <= L.sendsPerDayMax
    && Number.isInteger(signupsValue) && signupsValue >= 0 && signupsValue <= L.signupsPerMonthMax && Number.isInteger(monthsValue) && monthsValue >= 1 && monthsValue <= L.monthsMax;
  const ackFor = chosen.includes('earn.proposal.send') ? view.destinations.filter(d => d.needsAck) : [];
  const acks = acked ? ackFor.map(d => d.id) : [];
  const sendsProposals = hands.includes('earn.proposal.send') && view.device !== undefined;
  const time = (ms: number) => new Date(ms).toLocaleString(locale);

  return <div className={styles.messages} data-noah-hands="">
    <h4>{t('この Agent が持つ手')}</h4>
    <ul>{hands.map(name => <li key={name} data-hand-planned={usable(name) ? undefined : ''}>{label(name)}{usable(name) ? '' : t('（予定）')}</li>)}</ul>
    {!hands.every(usable) && <p className={styles.note}>{t('「予定」の手は、まだつながっていないので動きません。委任状にも入りません。')}</p>}
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    {notice && <p className={styles.note}>{t(notice)}</p>}
    {!live ? <form onSubmit={event => {
      event.preventDefault();
      if (!ready) return;
      void act({ action: 'mandate.agree', agentId: personalAgentId, hands: chosen, level, destinations: view.destinations.map(d => d.id), future, sendsPerDay: sendsValue, signupsPerMonth: signupsValue, months: monthsValue, mode, acks, textVersion: view.mandate.textVersion })
        .then(done => { if (done) { setAgreed(false); setAcked(false); } });
    }}>
      <h5>{t('委任状')}</h5>
      <fieldset className={styles.choices}>
        <legend>{t('任せる手')}</legend>
        {hands.filter(usable).map(name => <label key={name} className={styles.check}><input type="checkbox" checked={chosen.includes(name)} disabled={pending}
          onChange={event => { setPicked(event.target.checked ? [...chosen, name] : chosen.filter(h => h !== name)); setAgreed(false); }} />{label(name)}</label>)}
      </fieldset>
      <label>{t('どの段の本人情報まで')}<select value={level} disabled={pending} onChange={event => { setLevel(event.target.value as Level); setAgreed(false); }}>
        {(Object.keys(LEVEL_LABEL) as Level[]).map(value => <option key={value} value={value}>{t(LEVEL_LABEL[value])}</option>)}
      </select></label>
      <p className={styles.note}>{t('相手: 今、確かめた相手の全部')}</p>
      <ul>{view.destinations.map(d => <li key={d.id}>{d.label}</li>)}</ul>
      <label className={styles.check}><input type="checkbox" checked={future === 'auto'} disabled={pending}
        onChange={event => { setFuture(event.target.checked ? 'auto' : 'ask'); setAgreed(false); }} />{t('同意の後に Noah が足した相手にも、聞かずに進める（本人確認の書類を渡す相手は、1 回だけ知らせます）')}</label>
      <label>{t('24 時間に送る応募の数')}<input type="number" min={0} max={L.sendsPerDayMax} value={sendsValue} disabled={pending} onChange={event => { setSends(Number(event.target.value)); setAgreed(false); }} /></label>
      {hands.some(name => AFTER_SEND_HANDS.includes(name)) && L.repliesPerDay !== undefined && L.deliveriesPerDay !== undefined && <p className={styles.note} data-hands-after-limits="">{t('返信は 24 時間に {replies} 件まで、納品は {deliveries} 件までです。応募の数には入れません。', { replies: L.repliesPerDay.toLocaleString(locale), deliveries: L.deliveriesPerDay.toLocaleString(locale) })}</p>}
      <label>{t('30 日の新しい登録の数')}<input type="number" min={0} max={L.signupsPerMonthMax} value={signupsValue} disabled={pending} onChange={event => { setSignups(Number(event.target.value)); setAgreed(false); }} /></label>
      <label>{t('期限（か月）')}<input type="number" min={1} max={L.monthsMax} value={monthsValue} disabled={pending} onChange={event => { setMonths(Number(event.target.value)); setAgreed(false); }} /></label>
      <label>{t('進め方')}<select value={mode} disabled={pending} onChange={event => { setMode(event.target.value === 'confirm' ? 'confirm' : 'auto'); setAgreed(false); }}>
        <option value="auto">{t('範囲の中は聞かずに進める')}</option>
        <option value="confirm">{t('範囲の外の時だけ聞く')}</option>
      </select></label>
      {!!ackFor.length && <>
        <p className={styles.body}>{ackFor.map(d => d.label).join('・')}: {t(view.mandate.ackText)}</p>
        <label className={styles.check}><input type="checkbox" checked={acked} disabled={pending} data-hands-ack=""
          onChange={event => { setAcked(event.target.checked); setAgreed(false); }} />{t('この注意を読んで、それでも応募を任せます。（入れない間は、応募を送りません）')}</label>
      </>}
      {view.acceptanceUnread && chosen.includes('earn.delivery.submit') && <p className={styles.note} data-hands-acceptance="">{t('この Agent の合格の条件は、機械で読めないか、語が 1 つだけです。このままでは「納品する」の手は納められません。条件を「〇〇」と「△△」を含む、のような形に直すか、あなたが確かめて納めてください。')}</p>}
      <p className={styles.body}>{t(view.mandate.text)}</p>
      <label className={styles.check}><input type="checkbox" checked={agreed} disabled={pending} onChange={event => setAgreed(event.target.checked)} />{t('委任状の内容を読んで、同意します。')}</label>
      <button type="submit" disabled={!ready || pending}>{t('同意する')}</button>
    </form> : <div className={styles.status}>
      <p>{t('委任状: {hands}。{level}。応募は 24 時間に {sends} 件・新しい登録は 30 日に {signups} 件まで。{date} まで。', {
        hands: live.hands.map(label).join('・'), level: t(LEVEL_LABEL[live.level]), sends: live.sendsPerDay.toLocaleString(locale), signups: live.signupsPerMonth.toLocaleString(locale), date: new Date(live.expiresAt).toLocaleDateString(locale),
      })}</p>
      <div className={styles.actions}>
        <button type="button" disabled={pending} onClick={() => void act({ action: 'mandate.revoke', agentId: personalAgentId })}>{t('委任状を止める')}</button>
      </div>
    </div>}
    {sendsProposals && !!view.proposals?.length && <div data-noah-proposals="">
      <h5>{t('あなたが送る応募')}</h5>
      <p className={styles.note}>{t('文をコピーして、募集の頁に貼って送ってください。送った後に「送った」を押すと、Agent に伝わります。')}</p>
      <ul className={styles.rows}>{view.proposals.map(p => <li key={p.callId} className={styles.row}>
        <strong>{p.venue}</strong>
        <span>{t('{price} 円・納品 {due}・{until} まで', { price: p.price.toLocaleString(locale), due: p.due, until: time(p.expiresAt) })}</span>
        <p className={styles.body} style={{ whiteSpace: 'pre-wrap' }}>{p.message}</p>
        <div className={styles.actions}>
          <button type="button" onClick={() => void navigator.clipboard.writeText(p.message).then(() => setNotice('応募の文をコピーしました。'), () => setError('コピーできませんでした。文を長押しして選んでください。'))}>{t('文をコピー')}</button>
          <a href={p.url} target="_blank" rel="noopener noreferrer">{t('募集の頁を開く')}</a>
          <button type="button" disabled={pending} onClick={() => void act({ action: 'proposal.report', agentId: personalAgentId, callId: p.callId, result: 'sent' })}>{t('送った')}</button>
          <button type="button" disabled={pending} onClick={() => void act({ action: 'proposal.report', agentId: personalAgentId, callId: p.callId, result: 'failed' })}>{t('送らない')}</button>
        </div>
      </li>)}</ul>
    </div>}
    {sendsProposals && <div data-noah-dove="">
      <h5>{t('このパソコンで応募を送る')}</h5>
      {view.dove && <p className={styles.note}>{t('24 時間に送った応募: {sent} / {max} 件。待っている応募: {waiting} 件。結果が分からない応募: {unknown} 件。', {
        sent: view.dove.sentToday.toLocaleString(locale), max: (live?.sendsPerDay ?? L.sendsPerDayDefault).toLocaleString(locale), waiting: view.dove.waiting.toLocaleString(locale), unknown: view.dove.unknown.toLocaleString(locale),
      })}</p>}
      <p className={styles.note}>{t('受注の数: まだ数えていません。')}</p>
      {view.device ? <>
        <p>{t('つないだパソコン: {name}。最後に見えた時刻: {time}', { name: view.device.name, time: view.device.lastSeenAt === null ? t('まだありません') : time(view.device.lastSeenAt) })}</p>
        <div className={styles.actions}>
          {live && <button type="button" disabled={pending} onClick={() => void act({ action: 'mandate.revoke', agentId: personalAgentId })}>{t('全部止める')}</button>}
          <button type="button" disabled={pending} onClick={() => void act({ action: 'device.revoke', agentId: personalAgentId, deviceId: view.device!.id })}>{t('パソコンを外す')}</button>
        </div>
      </> : <>
        <p className={styles.note}>{t('パソコンをつなぐと、ココナラの応募を 1 件ずつ送ります。つながない間は、上の一覧からあなたが送ります。')}</p>
        <button type="button" disabled={pending} onClick={() => void act({ action: 'device.add', agentId: personalAgentId, name: 'Mac' })}>{t('パソコンを 1 台つなぐ')}</button>
      </>}
      {deviceKey && view.device && <output style={{ display: 'block' }}>
        <p>{t('鍵を見せるのは、この 1 回だけです。パソコンで下の命令を動かし、聞かれたら鍵を貼ってください。')}</p>
        <p className={styles.body}><code style={{ overflowWrap: 'anywhere' }}>node toolkits/noah-coconala/dove.mjs --setup</code></p>
        <p className={styles.body}><code style={{ overflowWrap: 'anywhere' }} data-device-key="">{deviceKey}</code></p>
      </output>}
    </div>}
    {hands.some(name => NOAH_AFTER_HAND_NAMES.includes(name)) && <NoahHandsAfter personalAgentId={personalAgentId} />}
    {!!view.calls.length && <>
      <h5>{t('手の記録')}</h5>
      <ul className={styles.rows}>{view.calls.map(call => <li key={call.id} className={styles.row} data-hand-state={call.state}>
        <strong>{label(call.hand)}</strong>
        <span>{time(call.createdAt)}</span>
        <span>{call.destination}</span>
        <span>{t(callStateText(call))}</span>
        {call.hand === 'registration.start' && call.state === 'sent' && readAt - call.createdAt < 86_400_000
          && <button type="button" disabled={pending} onClick={() => void openRegistration(call.id)}>{t('登録の続きを開く')}</button>}
        {call.handoff && <><span>{t('この登録は、あなたがします。登録情報から入る項目: {fields}', { fields: call.handoff.fields.map(field => t(field)).join('・') })}</span>
          <div className={styles.actions}><a href={call.handoff.url}>{t('登録の画面を開く')}</a></div></>}
      </li>)}</ul>
    </>}
  </div>;
}
