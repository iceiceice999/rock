'use client';
/**
 * 任せ方（作業票 298・docs/services/noah-trust.md の「画面」）。操作の設定（app/noah/preferences/page.tsx）の中の節。
 * 一番上に「許可を待っている事 n 件」と一覧（種類・送り先・項目の種類・額・「許可する」「やめる」）。その下に 8 つの種類の行と、3 つの段の切り替え。
 * お金を払う・送るには、1 回の上限額の欄。その下に「1 日のまとめ」（前の日の、種類ごとの数だけ）と「最近の記録」（時刻・種類・送り先・たずねた／知らせた／まとめで知らせる／鳴らさず記録した。値は出さない）。
 * 開いていない時（GET が { open: false }）・読み込み中・読めない時は、HTML に何も足さない。変える操作は全部 POST（同じ Noah から・OWNER_SCOPE_HEADER・JSON）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { NOAH_PROFILE_FIELDS } from '@/lib/noah-profile-contract';
import { NOAH_TRUST_CAP_MAX, NOAH_TRUST_LEVELS, NOAH_TRUST_LEVEL_LABELS, NOAH_TRUST_SETTING_SOURCE, NOAH_TRUST_SETTING_TARGET, noahTrustDisabledLevels, noahTrustRule, type NoahTrustCategory, type NoahTrustLevel } from '@/lib/noah-trust';
import { noahTrustLevelText } from '@/lib/noah-i18n-trust';
import { useNoahLocale } from './noah-locale';
import styles from './noah-trust-settings.module.css';

type TrustCategoryView = { category: NoahTrustCategory; level: NoahTrustLevel; defaultLevel: NoahTrustLevel; floor: NoahTrustLevel | null; trustNeedsCap: boolean; capMinor: number | null; revision: number };
type TrustRequestView = { id: string; category: NoahTrustCategory; kind: 'ask' | 'tell'; state: string; source: string; quiet: boolean; digest?: boolean; createdAt: number; target: string; items: string[]; amountMinor: number | null; currency: string | null; expiresAt: number; revision: number };
export type TrustView = { open: true; ownerScope: string; categories: TrustCategoryView[]; waiting: TrustRequestView[]; recent: TrustRequestView[]; digest?: { day: string; counts: { category: NoahTrustCategory; count: number }[] } | null };

const ITEM_LABELS: Record<string, string> = { identityDocument: '本人確認の書類', paymentCard: 'カード', paymentAmount: '支払う額', message: '文', file: 'ファイル' };
/** 項目の種類の名前（日本語が元）。登録情報の欄は、その欄の名前。 */
export function trustItemLabel(item: string): string {
  return ITEM_LABELS[item] ?? (NOAH_PROFILE_FIELDS as Record<string, { label: string }>)[item]?.label ?? item;
}
export async function readTrust(): Promise<TrustView | null> {
  const response = await fetch('/api/noah/trust', { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  const value = await response.json().catch(() => null) as TrustView | null;
  if (!response.ok || value?.open !== true || !Array.isArray(value.categories) || !Array.isArray(value.waiting) || !Array.isArray(value.recent) || !value.ownerScope) return null;
  return value;
}
async function postTrust(ownerScope: string, body: Record<string, unknown>): Promise<TrustView> {
  const response = await fetch('/api/noah/trust', {
    method: 'POST', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
  });
  const value = await response.json().catch(() => ({})) as TrustView & { error?: string };
  if (!response.ok) throw Error(value.error || '任せ方を保存できません。');
  if (value.ownerScope !== ownerScope) throw Error('アカウントが変わりました。読み直してください。');
  return value;
}

export default function NoahTrustSettings() {
  const { t, locale } = useNoahLocale();
  const [view, setView] = useState<TrustView | null>(null), [error, setError] = useState(''), [pending, setPending] = useState(false);
  const [cap, setCap] = useState('');
  const generation = useRef(0);
  const read = useCallback(async () => {
    const n = ++generation.current;
    try {
      const value = await readTrust();
      if (n !== generation.current) return;
      setView(value);
      const money = value?.categories.find(c => c.category === 'money_out');
      if (money) setCap(money.capMinor === null ? '' : String(money.capMinor));
    } catch { /* 読めない時は、開いているか分からないので、何も出さない。 */ }
  }, []);
  useEffect(() => {
    const version = generation.current;
    const id = setTimeout(() => void read(), 0);
    return () => { clearTimeout(id); generation.current = version + 1; };
  }, [read]);
  // 合図を押して来た時は、読み終えてから、この節を画面に出す（読むまでは、節そのものが無い）。
  const open = view !== null;
  useEffect(() => {
    if (open && window.location.hash === '#noah-trust-title') document.getElementById('noah-trust-title')?.scrollIntoView({ block: 'start' });
  }, [open]);
  if (!view) return null;

  async function send(body: Record<string, unknown>) {
    if (!view || pending) return;
    setPending(true); setError('');
    try {
      const next = await postTrust(view.ownerScope, body);
      generation.current += 1;
      setView(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : '任せ方を保存できません。');
      void read();
    } finally { setPending(false); }
  }
  function capValue(): number | null | false {
    if (!cap.trim()) return null;
    const value = Number(cap);
    return Number.isSafeInteger(value) && value >= 1 && value <= NOAH_TRUST_CAP_MAX ? value : false;
  }
  function choose(row: TrustCategoryView, level: NoahTrustLevel) {
    if (row.category !== 'money_out') return void send({ action: 'set', category: row.category, level, revision: row.revision });
    const capMinor = capValue();
    if (capMinor === false) return setError('上限額を確認してください。');
    if (level === 'trust' && capMinor === null) return setError('任せる時は、1 回の上限額を決めてください。');
    void send({ action: 'set', category: row.category, level, capMinor, revision: row.revision });
  }
  const money = (amount: number, currency: string | null) => {
    try { return new Intl.NumberFormat(locale, { style: 'currency', currency: currency ?? 'JPY' }).format(currency === 'JPY' || !currency ? amount : amount / 100); }
    catch { return amount.toLocaleString(locale); }
  };

  return <section className={styles.panel} aria-labelledby="noah-trust-title" data-noah-trust="">
    <h2 id="noah-trust-title">{t('任せ方')}</h2>
    <p className={styles.note}>{t('Agent があなたの代わりに何かをする時、種類ごとに、たずねるか・知らせるか・任せるかを決めます。')}</p>
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    <div className={styles.waiting} aria-live="polite">
      <h3>{t('許可を待っている事 {n} 件', { n: view.waiting.length.toLocaleString(locale) })}</h3>
      {!!view.waiting.length && <ul className={styles.list}>
        {view.waiting.map(request => <li key={request.id} data-trust-request={request.id}>
          <strong>{t(noahTrustRule(request.category).label)}</strong>
          <span className={styles.target}>{request.target}</span>
          {!!request.items.length && <span>{t('項目: {items}', { items: request.items.map(item => t(trustItemLabel(item))).join('、') })}</span>}
          {request.amountMinor !== null && <span>{t('額: {amount}', { amount: money(request.amountMinor, request.currency) })}</span>}
          <span>{t('期限: {time}', { time: new Date(request.expiresAt).toLocaleString(locale) })}</span>
          <div className={styles.actions}>
            <button type="button" disabled={pending} onClick={() => void send({ action: 'decide', requestId: request.id, answer: 'approve', via: 'screen', revision: request.revision })}>{t('許可する')}</button>
            <button type="button" disabled={pending} onClick={() => void send({ action: 'decide', requestId: request.id, answer: 'deny', via: 'screen', revision: request.revision })}>{t('やめる')}</button>
          </div>
        </li>)}
      </ul>}
    </div>
    {view.categories.some(row => row.level === 'tell' && row.revision === 0) && <p className={styles.note}>{t('まだ選んでいない種類の「知らせる」は、1 件ごとに鳴らさず、1 日 1 回のまとめで知らせます。1 件ごとに知りたい時は、その種類の「知らせる」を押してください。')}</p>}
    <ul className={styles.rows}>
      {view.categories.map(row => {
        const rule = noahTrustRule(row.category), disabled = noahTrustDisabledLevels(row.category);
        const reason = Object.values(disabled)[0];
        return <li key={row.category} data-trust-category={row.category}>
          <div className={styles.label}><strong>{t(rule.label)}</strong><span>{t(rule.example)}</span></div>
          <fieldset className={styles.levels} aria-label={t(rule.label)}>
            {NOAH_TRUST_LEVELS.map(level => <button key={level} type="button" aria-pressed={row.level === level}
              disabled={pending || !!disabled[level]} onClick={() => choose(row, level)}>{noahTrustLevelText(NOAH_TRUST_LEVEL_LABELS[level], locale)}</button>)}
          </fieldset>
          {reason && <p className={styles.reason}>{t(reason)}</p>}
          {row.trustNeedsCap && <div className={styles.cap}>
            <p className={styles.reason}>{t('任せると、鳴らさずに記録だけを残します。上限額を超える時は、たずねます。')}</p>
            <label>{t('1 回の上限額（円）')}
              <input inputMode="numeric" value={cap} disabled={pending} onChange={event => setCap(event.target.value.replace(/[^0-9]/g, ''))} />
            </label>
            <button type="button" disabled={pending} onClick={() => choose(row, row.level)}>{t('上限額を保存')}</button>
          </div>}
        </li>;
      })}
    </ul>
    {view.digest && <div className={styles.recent} data-trust-digest="">
      <h3>{t('1 日のまとめ（{day}）', { day: new Date(`${view.digest.day}T00:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC' }) })}</h3>
      <ul className={styles.list}>
        {view.digest.counts.map(row => <li key={row.category}><strong>{t(noahTrustRule(row.category).label)}</strong><span>{t('{n} 件', { n: row.count.toLocaleString(locale) })}</span></li>)}
      </ul>
    </div>}
    {!!view.recent.length && <div className={styles.recent}>
      <h3>{t('最近の記録')}</h3>
      <ul className={styles.list}>
        {view.recent.map(row => <li key={row.id} data-trust-recent={row.id}>
          <strong>{t(noahTrustRule(row.category).label)}</strong>
          <span className={styles.target}>{row.source === NOAH_TRUST_SETTING_SOURCE ? t(NOAH_TRUST_SETTING_TARGET) : row.target}</span>
          <span>{t(row.kind === 'ask' ? 'たずねた' : row.quiet ? '鳴らさず記録した' : row.digest ? 'まとめで知らせる' : '知らせた')} · {new Date(row.createdAt).toLocaleString(locale)}</span>
        </li>)}
      </ul>
    </div>}
  </section>;
}
