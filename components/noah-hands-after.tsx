'use client';
/**
 * 受注の後の手の画面（W-noah-job-fetch-3）。手と委任状（noah-hands.tsx）の中に置く。新しいページは作らない。
 * 開いていない時（GET が { open: false }）・読み込み中・出す物が無い時は、HTML に何も足さない。
 * 出すのは 2 つ: あなたが送る返信・納品（文は作ってある。送るのは本人）と、照合が済んだ着金。見込みの額・照合の前の額は出さない。
 * 売り場の手が止まっている間の物も、「今、止めています」の理由つきで残す（黙って消さない）。
 * 押す所は 44px 以上（noah-standing.module.css）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-standing.module.css';

/** この画面を出す手（設計に、どれかがある Agent だけ）。 */
export const NOAH_AFTER_HAND_NAMES: readonly string[] = ['earn.payment.readback', 'earn.reply.send', 'earn.delivery.submit'];
type Group = 'rule' | 'unread' | 'desk' | 'ask' | 'look' | 'failed';
type Item = { callId: string; kind: 'reply' | 'delivery'; venue: string; url: string | null; order?: string; item?: string; why?: string | null; group: Group; text: string; expiresAt: number };
type AfterView = {
  open: true; ownerScope: string;
  items: Item[];
  /** 売り場の手が、今、止まっている物。 */
  stopped?: Item[];
  payments: { id: string; venue: string; order: string; bankYen: number; postedOn: string }[];
};
const KIND_LABEL: Record<'reply' | 'delivery', string> = { reply: '返信', delivery: '納品' };
const GROUP_TEXT: Record<Group, string> = {
  rule: '売り場の決まりで、自動では送りません。あなたが送ってください。',
  unread: 'この売り場の決まりで、自動の送信が許されているかを、まだ確かめられていません。あなたが送ってください。',
  desk: 'この売り場へ自動で送る道が、まだありません。あなたが送ってください。',
  ask: '値段・納期・個人の情報に関わる話です。あなたが決めて、送ってください。',
  look: '受け取りの確認だけの返信ではないので、自動では送りません。中身を見て、あなたが送ってください。',
  failed: '自動では届きませんでした。あなたが送ってください。',
};
/** 同じ group でも、値段・納期・個人の情報の話ではない物は、理由の印（why）ごとの文を先に出す。 */
const WHY_TEXT: Readonly<Record<string, string>> = {
  reply_waiting: '同じ受注に、まだ片付いていない返信があります。先の話まで受けたと読まれないように、自動では送りません。続けて読んで、あなたが送ってください。',
  unanswered: '相手の文が、ほかにもまだ答えずに残っています。自動では送りません。売り場の頁で全部の文を見て、あなたが送ってください。',
  attachment: '相手の文に添付があります。添付の中身は読めないので、自動では送りません。売り場の頁で見て、あなたが送ってください。',
  message_unread: '相手の文を読めなかったので、自動では送りません。売り場の頁で相手の文を見て、あなたが送ってください。',
  ask_person: '電話・面談・資格など、あなた本人が要る条件が入っています。あなたが決めて、送ってください。',
};
const STOPPED_TEXT = 'この売り場は、今、止めています。Noah からは何も送りません。あなたが送る時は、売り場の頁で、今の様子を確かめてからにしてください。';
const reasonText = (item: Item) => (item.why && Object.hasOwn(WHY_TEXT, item.why) ? WHY_TEXT[item.why] : GROUP_TEXT[item.group] ?? GROUP_TEXT.rule);
const isView = (body: unknown): body is AfterView => {
  const view = body as Partial<AfterView> | null;
  return !!view && view.open === true && typeof view.ownerScope === 'string' && Array.isArray(view.items) && (view.stopped === undefined || Array.isArray(view.stopped)) && Array.isArray(view.payments);
};

export default function NoahHandsAfter({ personalAgentId }: { personalAgentId: string }) {
  const { t, locale } = useNoahLocale();
  const [view, setView] = useState<AfterView | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [pending, setPending] = useState(false);
  const endpoint = useMemo(() => '/api/noah/hands/after?' + new URLSearchParams({ agentId: personalAgentId }), [personalAgentId]);

  const read = useCallback(async () => {
    try {
      const response = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' });
      const body = await response.json().catch(() => null) as unknown;
      setView(response.ok && isView(body) ? body : null);
    } catch { /* 読めない時は何も出さない */ }
  }, [endpoint]);
  useEffect(() => { const id = setTimeout(() => void read(), 0); return () => clearTimeout(id); }, [read]);

  async function report(callId: string, result: 'sent' | 'declined') {
    if (!view || pending) return;
    setPending(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/noah/hands/after', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: view.ownerScope }, body: JSON.stringify({ action: 'item.report', agentId: personalAgentId, callId, result }),
      });
      const next = await response.json().catch(() => null) as { error?: unknown } | null;
      if (!response.ok || !isView(next)) { setError(typeof next?.error === 'string' ? next.error : '保存できませんでした。'); return; }
      setView(next);
    } catch { setError('保存できませんでした。'); } finally { setPending(false); }
  }

  const rows = view ? [...view.items.map(item => ({ item, stopped: false })), ...(view.stopped ?? []).map(item => ({ item, stopped: true }))] : [];
  if (!view || (!rows.length && !view.payments.length)) return null;
  const time = (ms: number) => new Date(ms).toLocaleString(locale);

  return <div data-noah-hands-after="">
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    {notice && <p className={styles.note}>{t(notice)}</p>}
    {!!rows.length && <div data-noah-after-items="">
      <h5>{t('あなたが送る返信・納品')}</h5>
      <p className={styles.note}>{t('文をコピーして、売り場の頁に貼って送ってください。送った後に「送った」を押すと、Agent に伝わります。')}</p>
      <ul className={styles.rows}>{rows.map(({ item, stopped }) => <li key={item.callId} className={styles.row} data-after-kind={item.kind} {...(stopped ? { 'data-after-stopped': '' } : {})}>
        <strong>{t(KIND_LABEL[item.kind])}</strong>
        <span>{t('{venue}・{until} まで', { venue: item.venue, until: time(item.expiresAt) })}</span>
        {item.order && item.item && <span data-after-order="">{t(item.kind === 'reply' ? '受注 {order}・相手の文 {item} への返事' : '受注 {order}・{item} 版目の納品', { order: item.order, item: item.item })}</span>}
        {stopped && <span>{t(STOPPED_TEXT)}</span>}
        <span>{t(reasonText(item))}</span>
        <p className={styles.body} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.text}</p>
        <div className={styles.actions}>
          <button type="button" onClick={() => void navigator.clipboard.writeText(item.text).then(() => setNotice('文をコピーしました。'), () => setError('コピーできませんでした。文を長押しして選んでください。'))}>{t('文をコピー')}</button>
          {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">{t('売り場の頁を開く')}</a>}
          <button type="button" disabled={pending} onClick={() => void report(item.callId, 'sent')}>{t('送った')}</button>
          <button type="button" disabled={pending} onClick={() => void report(item.callId, 'declined')}>{t('送らない')}</button>
        </div>
      </li>)}</ul>
    </div>}
    {!!view.payments.length && <div data-noah-after-payments="">
      <h5>{t('照合が済んだ着金')}</h5>
      <p className={styles.note}>{t('売り場の入金の記録と、口座の着金が合った物だけを出しています。')}</p>
      <ul className={styles.rows}>{view.payments.map(payment => <li key={payment.id} className={styles.row}>
        <strong>{payment.venue}</strong>
        <span>{t('{date} に着金・{amount} 円', { date: payment.postedOn, amount: payment.bankYen.toLocaleString(locale) })}</span>
      </li>)}</ul>
    </div>}
  </div>;
}
