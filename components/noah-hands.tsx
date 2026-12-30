'use client';
/**
 * Agent の手と委任状（作業票 293 の 3.7）。続けて任せる（noah-standing.tsx）の中に置く。新しいページは作らない。
 * 開いていない時（GET が { open: false }）・読み込み中・この Agent が手を持たない時は、HTML に何も足さない。
 * 委任状の段: 持つ手・どの段の本人情報まで・相手・24 時間の数・30 日の登録の数・期限・進め方。同意すると、範囲の中は聞かずに進む。
 * 1 日のまとめ（最後に送った日の、手ごとの数）・手の記録（いつ・どの手・どこに・結果）と、止めるボタン（mandate.revoke）。押す所は 44px 以上（noah-standing.module.css）。
 * 出し直しが要る委任状（reagree。文の版・設計・範囲の行のどれかが今と合わない）には、「期限を延ばす」ではなく、同意の欄を出す。欄は、前の委任状の範囲から始める。
 * 返事に scope がある時（範囲の表がある時）だけ: 委任状に「仕事の種類」と「1 件の金額の上限」を足し、期限が近い時と切れた時に「期限を延ばす」を出す。
 */
import { HAND_REGISTRATION_SEAT } from '@/lib/noah-hands-registration';
import { NOAH_PROFILE_DATA_HREF, noahManagementHref } from '@/lib/noah-management-routes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  destinations: { id: string; level: Level; label: string; needsAck?: boolean; venue?: string }[];
  device?: { id: string; name: string; lastSeenAt: number | null } | null;
  proposals?: { callId: string; venue: string; url: string; message: string; price: number; due: string; expiresAt: number }[];
  /** 採点が割れた応募（本人が 1 つ選ぶ）と、送った応募の結果（作業票 361。採点の設定が閉じている時は無い）。 */
  choices?: { callId: string; venue: string; options: { label: string; text: string }[] }[];
  outcomes?: { callId: string; posting: string; sentAt: string; outcome: string }[];
  dove?: { waiting: number; unknown: number; sentToday: number };
  mandate: { text: string; textVersion: string; ackText: string };
  limits: { sendsPerDayDefault: number; sendsPerDayMax: number; signupsPerMonthDefault: number; signupsPerMonthMax: number; repliesPerDay?: number; deliveriesPerDay?: number; monthsDefault: number; monthsMax: number };
  /** 委任状の範囲（仕事の種類・1 件の金額の上限）。範囲の表がある時だけ届く。数字は、サーバーの表から届いた物（候補）。 */
  scope?: { workKinds: { id: string; label: string }[]; priceCapYenDefault: number; priceCapYenMax: number; firstDays: number; firstPerDay: number; widen: boolean };
  mandates: {
    id: string; agentId: string; hands: string[]; level: Level; destinations: string[]; future: 'ask' | 'auto'; sendsPerDay: number; signupsPerMonth: number; mode: 'auto' | 'confirm'; expiresAt: number; permanent?: boolean; revokedAt: number | null;
    workKinds?: string[]; priceCapYen?: number; renewable?: boolean; reagree?: boolean;
  }[];
  summary?: { day: string; counts: { hand: string; count: number }[] } | null;
  calls: { id: string; hand: string; destination: string; target: string | null; decision: string; reason: string | null; state: string; after?: string; createdAt: number; handoff?: { name: string; url: string; fields: string[] }; missing?: string[] }[];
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
/** 送った応募の結果。next は、今の結果から押せる物だけ（戻せない向きは出さない）。 */
type Outcome = 'replied' | 'hired' | 'none';
const OUTCOME_BUTTON: Record<Outcome, string> = { replied: '返事が来た', hired: '採用された', none: '返事なし' };
const OUTCOMES: Record<string, { label: string; next: Outcome[] }> = {
  pending: { label: 'まだ分かりません', next: ['replied', 'hired', 'none'] }, viewed: { label: '読まれた', next: ['replied', 'hired', 'none'] },
  replied: { label: '返事が来た', next: ['hired'] }, none: { label: '返事なし', next: ['replied', 'hired'] }, hired: { label: '採用された', next: [] },
};

/** この Agent の、出し直しが要る委任状（止めていない物）か。 */
const needsReagree = (m: HandsView['mandates'][number], agentId: string) => m.agentId === agentId && m.revokedAt === null && !!m.reagree;
/** 操作の後に読んだ時刻（描く時には呼ばない）。 */
const clock = () => Date.now();

/** 登録を頼んだ売り場の、今の状態（lib/noah-registration-after.ts の VenueState）。 */
const VENUE_LABELS: Readonly<Record<string, string>> = { usable: '登録済み・使えます', registering: '登録を進めています', check: '登録できたか、確かめてください', resting: '登録を休んでいます', failed: '登録できませんでした' };
export default function NoahHands({ personalAgentId }: { personalAgentId: string }) {
  const { t, locale } = useNoahLocale();
  const [view, setView] = useState<HandsView | null>(null), [error, setError] = useState(''), [pending, setPending] = useState(false);
  const [picked, setPicked] = useState<string[] | null>(null), [level, setLevel] = useState<Level>('contact');
  const [sends, setSends] = useState<number | null>(null), [signups, setSignups] = useState<number | null>(null), [months, setMonths] = useState<number | null>(null), [permanent, setPermanent] = useState(false);
  const [mode, setMode] = useState<'auto' | 'confirm'>('auto'), [agreed, setAgreed] = useState(false);
  // 仕事の種類（選ぶ前は全部）と、1 件の金額の上限（選ぶ前は、届いた初めの値）。範囲を選び直す時は、今の委任状があっても、同意の欄を出す。
  const [kinds, setKinds] = useState<string[] | null>(null), [cap, setCap] = useState<number | null>(null), [rescope, setRescope] = useState(false);
  // 決まりに何も書いていない相手への注意（読んで同意した時だけ、その相手へ応募できる）。
  const [acked, setAcked] = useState(false);
  // つないだパソコンの鍵。見せるのは、足した直後の 1 回だけ。
  const [deviceKey, setDeviceKey] = useState('');
  // 同意の後に Noah が足した相手の扱い。初めの値は auto（本人の言葉「もう全く俺は触らん」）。
  const [future, setFuture] = useState<'ask' | 'auto'>('auto'), [notice, setNotice] = useState('');
  // 委任状が生きているかは、読んだ時刻で見る（描く時に時計を読まない）。
  const [readAt, setReadAt] = useState(0);
  const endpoint = useMemo(() => '/api/noah/hands?' + new URLSearchParams({ agentId: personalAgentId }), [personalAgentId]);

  /** 同意の欄を、委任状の中身から始める（注意への同意と、委任状への同意は、もう一度入れてもらう）。今は無い手と仕事の種類は、欄に出せないので入れない。 */
  const fill = useCallback((from: HandsView, m: HandsView['mandates'][number]) => {
    setPicked(m.hands.filter(name => from.agentHands?.includes(name))); setLevel(m.level); setSends(m.sendsPerDay); setSignups(m.signupsPerMonth); setMode(m.mode); setFuture(m.future); setPermanent(m.permanent === true);
    setKinds(m.workKinds?.filter(id => from.scope?.workKinds.some(k => k.id === id)) ?? null); setCap(m.priceCapYen ?? null); setAgreed(false); setAcked(false);
  }, []);
  /** 欄を前の範囲から始めた、出し直しの委任状の ID（同じ委任状では 1 回だけ。本人が書きかけた欄を、読み直しで戻さない）。 */
  const filled = useRef('');
  const shownAgent = useRef(personalAgentId);
  const show = useCallback((next: HandsView | null) => {
    if (shownAgent.current !== personalAgentId) { shownAgent.current = personalAgentId; setPermanent(false); setAgreed(false); }
    const again = next?.mandates.find(m => needsReagree(m, personalAgentId));
    if (next && again && filled.current !== again.id) { filled.current = again.id; fill(next, again); }
    setView(next);
  }, [fill, personalAgentId]);

  const read = useCallback(async () => {
    try {
      const response = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' });
      const body = await response.json().catch(() => null) as { open?: unknown } | null;
      setReadAt(Date.now());
      show(response.ok && body?.open === true ? body as HandsView : null);
    } catch { /* 読めない時は何も出さない */ }
  }, [endpoint, show]);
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
      show(next as unknown as HandsView);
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
  const scope = view.scope;
  const kindsValue = kinds ?? scope?.workKinds.map(k => k.id) ?? [], capValue = cap ?? scope?.priceCapYenDefault ?? 0;
  const scopeReady = !scope || (kindsValue.length > 0 && Number.isInteger(capValue) && capValue >= 1 && capValue <= scope.priceCapYenMax);
  const ready = chosen.length > 0 && agreed && scopeReady && Number.isInteger(sendsValue) && sendsValue >= 0 && sendsValue <= L.sendsPerDayMax
    && Number.isInteger(signupsValue) && signupsValue >= 0 && signupsValue <= L.signupsPerMonthMax && (permanent || (Number.isInteger(monthsValue) && monthsValue >= 1 && monthsValue <= L.monthsMax));
  // 期限が切れた委任状（止めていない物）。本人が 1 回押せば、同じ範囲で延びる。
  const lapsed = live ? undefined : view.mandates.find(m => m.agentId === personalAgentId && m.revokedAt === null && m.renewable);
  // 出し直しが要る委任状（止めていない物。期限の内でも、切れた後でも）。
  const stale = view.mandates.find(m => needsReagree(m, personalAgentId));
  const kindLabel = (id: string) => t(scope?.workKinds.find(k => k.id === id)?.label ?? id);
  const extend = (mandateId: string) => void act({ action: 'mandate.extend', agentId: personalAgentId, mandateId });
  /** 範囲を選び直す時も、今の委任状の中身から始める。 */
  const reopen = (m: NonNullable<typeof live>) => { fill(view, m); setRescope(true); };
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
    {lapsed && <div className={styles.status} data-hands-lapsed="">
      <p>{t('委任状の期限が切れたので、手を止めました。続ける時は、委任状の「期限を延ばす」を 1 回押してください。')}</p>
      <div className={styles.actions}><button data-eye-lock="consent" type="button" disabled={pending} onClick={() => extend(lapsed.id)}>{t('期限を延ばす')}</button></div>
    </div>}
    {stale && <p className={styles.note} data-hands-reagree="">{t('この委任状は、出し直しが要ります。委任状を読み直して、もう一度同意してください。')}</p>}
    {!live || rescope || live.reagree ? <form onSubmit={event => {
      event.preventDefault();
      if (!ready) return;
      void act({
        action: 'mandate.agree', agentId: personalAgentId, hands: chosen, level, destinations: view.destinations.map(d => d.id), future, sendsPerDay: sendsValue, signupsPerMonth: signupsValue, months: permanent ? L.monthsMax : monthsValue, permanent, mode, acks, textVersion: view.mandate.textVersion,
        ...(scope ? { workKinds: kindsValue, priceCapYen: capValue } : {}),
      }).then(done => { if (done) { setAgreed(false); setAcked(false); setRescope(false); } });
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
      <ul>{view.destinations.map(d => <li key={d.id}>{d.label}{d.venue && VENUE_LABELS[d.venue] ? ` · ${t(VENUE_LABELS[d.venue])}` : ''}</li>)}</ul>
      <label className={styles.check}><input type="checkbox" checked={future === 'auto'} disabled={pending}
        onChange={event => { setFuture(event.target.checked ? 'auto' : 'ask'); setAgreed(false); }} />{t('同意の後に Noah が足した相手にも、聞かずに進める（本人確認の書類を渡す相手は、1 回だけ知らせます）')}</label>
      <label>{t('24 時間に送る応募の数')}<input type="number" min={0} max={L.sendsPerDayMax} value={sendsValue} disabled={pending} onChange={event => { setSends(Number(event.target.value)); setAgreed(false); }} /></label>
      {hands.some(name => AFTER_SEND_HANDS.includes(name)) && L.repliesPerDay !== undefined && L.deliveriesPerDay !== undefined && <p className={styles.note} data-hands-after-limits="">{t('返信は 24 時間に {replies} 件まで、納品は {deliveries} 件までです。応募の数には入れません。', { replies: L.repliesPerDay.toLocaleString(locale), deliveries: L.deliveriesPerDay.toLocaleString(locale) })}</p>}
      <label>{t('30 日の新しい登録の数')}<input type="number" min={0} max={L.signupsPerMonthMax} value={signupsValue} disabled={pending} onChange={event => { setSignups(Number(event.target.value)); setAgreed(false); }} /></label>
      <label className={styles.check}><input type="checkbox" checked={permanent} disabled={pending} onChange={event => { setPermanent(event.target.checked); setAgreed(false); }} />{t('停止するまで自動で任せる')}</label>
      {permanent ? <p className={styles.note}>{t('この範囲の委任は解除まで有効です。本人の設定や手の門が確認を求める場合は止まって知らせます。止める時は「委任状を止める」を押してください。')}{' '}{t('この委任状は選んだ手だけが対象です。仮想画面・ブラウザのVMはまだ接続されていません。')}</p>
        : <label>{t('期限（か月）')}<input type="number" min={1} max={L.monthsMax} value={monthsValue} disabled={pending} onChange={event => { setMonths(Number(event.target.value)); setAgreed(false); }} /></label>}
      {scope && <>
        <fieldset data-eye-lock="consent" className={styles.choices} data-hands-kinds="">
          <legend>{t('任せる仕事の種類')}</legend>
          {scope.workKinds.map(kind => <label key={kind.id} className={styles.check}><input type="checkbox" checked={kindsValue.includes(kind.id)} disabled={pending}
            onChange={event => { setKinds(event.target.checked ? [...kindsValue, kind.id] : kindsValue.filter(id => id !== kind.id)); setAgreed(false); }} />{t(kind.label)}</label>)}
        </fieldset>
        <label data-eye-lock="consent">{t('1 件の金額の上限（円）')}<input type="number" min={1} max={scope.priceCapYenMax} value={capValue} disabled={pending} data-hands-cap="" onChange={event => { setCap(Number(event.target.value)); setAgreed(false); }} /></label>
        <p className={styles.note}>{t('応募は、1 つの売り場で、始めの {days} 日は 24 時間に {first} 件までです。', { days: scope.firstDays.toLocaleString(locale), first: scope.firstPerDay.toLocaleString(locale) })}</p>
      </>}
      <label>{t('進め方')}<select value={mode} disabled={pending} onChange={event => { setMode(event.target.value === 'confirm' ? 'confirm' : 'auto'); setAgreed(false); }}>
        <option value="auto">{t('範囲の中は聞かずに進める')}</option>
        <option value="confirm">{t('範囲の外の時だけ聞く')}</option>
      </select></label>
      {!!ackFor.length && <>
        <p className={styles.body}>{ackFor.map(d => d.label).join('・')}: {t(view.mandate.ackText)}</p>
        <label data-eye-lock="caution" className={styles.check}><input type="checkbox" checked={acked} disabled={pending} data-hands-ack=""
          onChange={event => { setAcked(event.target.checked); setAgreed(false); }} />{t('この注意を読んで、それでも応募を任せます。（入れない間は、応募の文を作り、あなたが送ります）')}</label>
      </>}
      {view.acceptanceUnread && chosen.includes('earn.delivery.submit') && <p className={styles.note} data-hands-acceptance="">{t('この Agent の合格の条件は、機械で読めないか、語が 1 つだけです。このままでは「納品する」の手は納められません。条件を「〇〇」と「△△」を含む、のような形に直すか、あなたが確かめて納めてください。')}</p>}
      <p data-eye-lock="consent" className={styles.body}>{t(view.mandate.text)}</p>
      <label data-eye-lock="consent" className={styles.check}><input type="checkbox" checked={agreed} disabled={pending} onChange={event => setAgreed(event.target.checked)} />{t('委任状の内容を読んで、同意します。')}</label>
      <div className={styles.actions}>
        <button data-eye-lock="consent" type="submit" disabled={!ready || pending}>{t(permanent ? 'この範囲を解除まで自動で任せる' : '同意する')}</button>
        {live?.reagree && <button type="button" disabled={pending} onClick={() => void act({ action: 'mandate.revoke', agentId: personalAgentId })}>{t('委任状を止める')}</button>}
        {live && rescope && !live.reagree && <button type="button" disabled={pending} onClick={() => setRescope(false)}>{t('やめる')}</button>}
      </div>
    </form> : <div className={styles.status}>
      <p>{t(live.permanent ? '委任状: {hands}。{level}。応募は 24 時間に {sends} 件・新しい登録は 30 日に {signups} 件まで。停止するまで有効。' : '委任状: {hands}。{level}。応募は 24 時間に {sends} 件・新しい登録は 30 日に {signups} 件まで。{date} まで。', {
        hands: live.hands.map(label).join('・'), level: t(LEVEL_LABEL[live.level]), sends: live.sendsPerDay.toLocaleString(locale), signups: live.signupsPerMonth.toLocaleString(locale), date: live.permanent ? '' : new Date(live.expiresAt).toLocaleDateString(locale),
      })}</p>
      {live.workKinds && live.priceCapYen !== undefined && <p data-eye-lock="consent" className={styles.note}>{t('仕事の種類: {kinds}。1 件 {cap} 円まで。', { kinds: live.workKinds.map(kindLabel).join('・'), cap: live.priceCapYen.toLocaleString(locale) })}</p>}
      {live.renewable && <p className={styles.note}>{t('委任状の期限が近づいています。続ける時は、委任状の「期限を延ばす」を 1 回押してください。')}</p>}
      {scope?.widen && <p className={styles.note}>{t('範囲の外の仕事が続きました。範囲を広げる時は、範囲を選び直してください。')}</p>}
      <div className={styles.actions}>
        {live.renewable && <button data-eye-lock="consent" type="button" disabled={pending} onClick={() => extend(live.id)}>{t('期限を延ばす')}</button>}
        {scope?.widen && <button type="button" disabled={pending} onClick={() => reopen(live)}>{t('範囲を選び直す')}</button>}
        <button type="button" disabled={pending} onClick={() => void act({ action: 'mandate.revoke', agentId: personalAgentId })}>{t('委任状を止める')}</button>
      </div>
    </div>}
    {sendsProposals && !!(view.proposals?.length || view.choices?.length || view.outcomes?.length) && <div data-noah-proposals="">
      <h5>{t('あなたが送る応募')}</h5>
      {view.choices?.map(choice => <div key={choice.callId} data-noah-choice="">
        <p>{t('採点が割れました。1 つ選んでください。')}</p>
        <ul className={styles.rows}>{choice.options.map(option => <li key={option.label} className={styles.row}>
          <strong>{choice.venue}・{option.label}</strong>
          <p className={styles.body} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{option.text}</p>
          <div className={styles.actions}><button type="button" disabled={pending} onClick={() => void act({ action: 'proposal.choose', agentId: personalAgentId, callId: choice.callId, label: option.label })}>{t('これにする')}</button></div>
        </li>)}</ul>
      </div>)}
      {!!view.proposals?.length && <><p className={styles.note}>{t('文をコピーして、募集の頁に貼って送ってください。送った後に「送った」を押すと、Agent に伝わります。')}</p>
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
      </li>)}</ul></>}
      {!!view.outcomes?.length && <div data-noah-outcomes="">
        <h5>{t('送った応募の結果')}</h5>
        <p className={styles.note}>{t('採点の点は、返事が来るかどうかの予想です。')}</p>
        <ul className={styles.rows}>{view.outcomes.map(sent => <li key={sent.callId} className={styles.row}>
          <strong>{sent.posting}</strong>
          <span>{time(Date.parse(sent.sentAt))}</span>
          <span>{t(OUTCOMES[sent.outcome]?.label ?? sent.outcome)}</span>
          <div className={styles.actions}>{OUTCOMES[sent.outcome]?.next.map(result => <button key={result} type="button" disabled={pending}
            onClick={() => void act({ action: 'proposal.outcome', agentId: personalAgentId, callId: sent.callId, result })}>{t(OUTCOME_BUTTON[result])}</button>)}</div>
        </li>)}</ul>
      </div>}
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
    {view.summary && <div data-noah-hands-summary="">
      <h5>{t('1 日のまとめ（{day}）', { day: new Date(`${view.summary.day}T00:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC' }) })}</h5>
      <ul className={styles.rows}>{view.summary.counts.map(row => <li key={row.hand} className={styles.row}><strong>{label(row.hand)}</strong><span>{t('{n} 件', { n: row.count.toLocaleString(locale) })}</span></li>)}</ul>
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
        {!!call.missing?.length && <><span>{t('必要な情報：')}{call.missing.map(field => t(field)).join('・')}</span>
          <div className={styles.actions}>
            {call.missing.includes(HAND_REGISTRATION_SEAT) && <a href={noahManagementHref('cloud', 'esim')}>{t('eSIMの設定を見る')}</a>}
            {call.missing.some(field => field !== HAND_REGISTRATION_SEAT) && <a href={NOAH_PROFILE_DATA_HREF}>{t('登録情報を確認・保存する')}</a>}
          </div></>}
        {call.handoff && <><span>{t('この登録は、あなたがします。登録情報から入る項目: {fields}', { fields: call.handoff.fields.map(field => t(field)).join('・') })}</span>
          <div className={styles.actions}><a href={call.handoff.url}>{t('登録の画面を開く')}</a></div></>}
      </li>)}</ul>
    </>}
  </div>;
}
