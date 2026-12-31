'use client';
/**
 * 「お金」の画面（task 215。設計: docs/noah/akira-payment-design.md の 11 章）。管理の中の 1 枚（/noah/manage/cloud?view=money）。
 * 出す額は、入口（GET /api/noah/akira）が返した実数だけ。画面の中で、新しい額を作らない（R29）。
 * 文に入れる数は、入口の limits から読む。画面の file に、決めた数を書かない。
 * 入口が { open: false } の時は「準備中です。」だけを出す。タブ「お金」は、open が真の時だけ出す。
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Wallet } from 'lucide-react';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import { NOAH_SUPPORT_FEE_LABEL } from '@/lib/noah-support';
import NoahAkiraTitle, { type AkiraTitleLimits, type AkiraTradeItem } from './noah-akira-title';
import NoahPortDayLine from './noah-port-day-line';
import NoahTitleCare from './noah-title-care';
import styles from './noah-akira-money.module.css';
import type { NoahPortDayNotice } from '@/lib/noah-port-day';

type ReceiptRow = { key: string; amountMinor: number };
type Statement = {
  id: string; cause: 'instant' | 'threshold' | 'month'; month: string | null; lineCount: number; totalMinor: number;
  offsetMinor: number; collectMinor: number; state: 'open' | 'collecting' | 'paid' | 'past_due' | 'void'; /** null は、寄港日を待っている月の明細（期限は、寄港日から graceDays 日）。 */ dueAt: number | null; createdAt: number;
  waiting?: 'bank' | 'card' | null;
};
type Line = { id: string; label: string; amountMinor: number; createdAt: number; receipt?: ReceiptRow[] | null };
type Payout = { id?: string; month: string; amountMinor: number; costShareMinor: number; returnedMinor?: number; netMinor: number; state: string };
type Limits = {
  capDefaultMinor: number; capMaxMinor: number; thresholdMinor: number; minChargeMinor: number; graceDays: number; payoutMinMinor: number;
  payerTerms: string; payoutTerms: string; payoutStripeMonthlyMinor: number; payoutStripePerPayoutMinor: number; payoutStripeBps: number;
  payoutBankFeeMinor: number; bankFromMinor?: number | null;
} & AkiraTitleLimits;
export type AkiraView = {
  open: boolean; realm?: 'test' | 'live'; merchant?: string | null; payoutOpen?: boolean; portDayOnly?: boolean; portDay?: NoahPortDayNotice; limits?: Limits; ownerScope?: string;
  /** 買い切りを、残高とカードで払う道（task 219）が開いている時だけある。 */
  instantRail?: 'stripe_card';
  me?: {
    /** 登録の時の同意が、今の文の版か（支払い方法がある人だけ）。 */ payerAgreed?: boolean;
    /** 後払いの上限に届いている（新しい後払いを止めている）。 */ capReached?: boolean;
    balanceMinor: number; offset: boolean; capMinor: number; usageThisMonthMinor: number; unpaidMinor: number;
    method: { label: string } | null; restricted: boolean; payoutMinMinor: number | null; payoutAgreed: boolean;
    payoutQuote: { amountMinor: number; costMinor: number; netMinor: number; rail: string } | null;
  };
  openLines?: Line[]; statements?: Statement[]; payouts?: Payout[]; error?: string;
  titleOpen?: boolean; trades?: AkiraTradeItem[]; titles?: string[];
  /** 手入れを Eve に任せる選び方が開いているか（task 223 の段 2）。 */
  careOpen?: boolean;
};

const STATEMENT_STATES: Record<Statement['state'], string> = {
  open: '支払い待ち', collecting: '確認中', paid: '支払い済み', past_due: '支払いが必要', void: '取り消し',
};
const PAYOUT_STATES: Record<string, string> = {
  pending: '振込待ち', requested: '送金中', paid: '振込済み', failed: 'やり直し待ち', held: '保留', unknown: '確認中',
};
const PAYER_KEYS = [['paid', '払った額'], ['toCreator', '作者へ'], ['toCompany', 'Noah へ']] as const;
const CREATOR_KEYS = [['sold', '売れた額'], ['company', 'Noah の分'], ['pspShare', '決済の実費'], ['receive', '受け取る額']] as const;

/** 行の名前。応援の上乗せの行の名前だけは、こちらで決めた文なので、見る人の言葉にする。ほかの名前は、書いた人の文のまま。 */
function useLineName() {
  const { t } = useNoahLocale();
  return (label: string) => (label === NOAH_SUPPORT_FEE_LABEL ? t(label) : label);
}

function useYen() {
  const { locale } = useNoahLocale();
  return (value: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }).format(value);
}

/** 入口の状態を 1 回だけ読む（タブと、買う前の箱で使う）。読めない時は null。 */
export function useAkiraStatus() {
  const [view, setView] = useState<AkiraView | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/api/noah/akira', { cache: 'no-store' })
      .then(async (response) => (response.ok ? ((await response.json()) as AkiraView) : null))
      .then((body) => { if (live) setView(body); })
      .catch(() => { if (live) setView(null); });
    return () => { live = false; };
  }, []);
  return view;
}

/** 買う前の「払い方」の行（task 219 の手順 7）。残高とカードの内訳。その道が閉じている時は、今までの文。 */
export function AkiraPayWith({ akira, amountMinor }: { akira: AkiraView; amountMinor: number }) {
  const { t } = useNoahLocale();
  const yen = useYen();
  const on = akira.instantRail === 'stripe_card';
  const [quote, setQuote] = useState<{ offsetMinor: number; collectMinor: number } | null>(null);
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    fetch(`/api/noah/akira?quote=${amountMinor}`, { cache: 'no-store' })
      .then(async (response) => (response.ok ? (await response.json()) as { offsetMinor: number; collectMinor: number } : null))
      .then((body) => { if (live) setQuote(body); })
      .catch(() => { if (live) setQuote(null); });
    return () => { live = false; };
  }, [on, amountMinor]);
  if (!on || !quote) return <>{t('テスト取引（お金は動きません）')}</>;
  return <>
    {t('残高から {offset}・カードから {card}', { offset: yen(quote.offsetMinor), card: yen(quote.collectMinor) })}
    <br /><small>{t('実際の内訳は、買うボタンを押した時の残高で決まります。')} {t('テスト取引（お金は動きません）')}</small>
  </>;
}

/** 分け前レシート（購入履歴・明細の中・売上の 3 か所で同じ見え方）。 */
export function AkiraReceipt({ receipt, view, className }: { receipt: ReceiptRow[]; view: 'payer' | 'creator'; className?: string }) {
  const { t } = useNoahLocale();
  const yen = useYen();
  const value = (key: string) => receipt.find((row) => row.key === key)?.amountMinor ?? 0;
  const keys = view === 'creator' ? CREATOR_KEYS : PAYER_KEYS;
  return (
    <dl className={className ?? styles.receipt} aria-label={t('分け前（テスト取引の内訳）')}>
      <dt className={styles.receiptTitle}>{t('分け前（テスト取引の内訳）')}</dt>
      <dd className={styles.receiptTitle} />
      {keys.map(([key, label]) => (
        <div key={key} className={styles.receiptRow}><dt>{t(label)}</dt><dd>{yen(value(key))}</dd></div>
      ))}
      {/* 実費が 0 円の売上（1 円の応援など）でも出す（R-noah-payments-08）。 */}
      {view === 'creator' && value('company') === 0 && (
        <div className={styles.receiptRow} data-sub="true"><dt>{t('会社の取り分 0 円・決済の会社の実費 {cost}', { cost: yen(value('pspShare')) })}</dt><dd /></div>
      )}
      {/* 会社の取り分が 0 の時（アキラ決済の道。2026-12-11 の本人の決定）は、実費は作者の分から引いている。「Noah へ 0 円のうち」と読めないよう、作者の側と同じ文にする。 */}
      {view === 'payer' && value('toPsp') > 0 && value('toCompany') > 0 && (
        <div className={styles.receiptRow} data-sub="true"><dt>{t('このうち、Noah が決済会社へ払う額')}</dt><dd>{yen(value('toPsp'))}</dd></div>
      )}
      {view === 'payer' && value('toPsp') > 0 && value('toCompany') === 0 && (
        <div className={styles.receiptRow} data-sub="true"><dt>{t('会社の取り分 0 円・決済の会社の実費 {cost}', { cost: yen(value('toPsp')) })}</dt><dd /></div>
      )}
    </dl>
  );
}

/** 管理のタブ「お金」。入口が open の時だけ描く。閉・失敗・読み込み中は null。 */
export function NoahAkiraMoneyMenuItem({ onClick, href, current, editingAgent, activeRef }: {
  onClick?: () => void;
  href: string;
  current?: boolean;
  editingAgent?: boolean;
  activeRef?: (link: HTMLAnchorElement | null) => void;
}) {
  const { t } = useNoahLocale();
  const status = useAkiraStatus();
  if (status?.open !== true) return null;
  const props = { href, onClick, ref: activeRef, 'aria-current': current ? 'page' as const : undefined };
  const label = <><Wallet size={19} aria-hidden="true" /><span>{t('お金')}</span></>;
  return editingAgent ? <a {...props}>{label}</a> : <Link {...props} prefetch={false}>{label}</Link>;
}

export default function NoahAkiraMoney() {
  const { t, locale } = useNoahLocale();
  const yen = useYen();
  const lineName = useLineName();
  const [view, setView] = useState<AkiraView | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [capInput, setCapInput] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [settingsCap, setSettingsCap] = useState('');
  const [payoutMin, setPayoutMin] = useState('');
  const [opened, setOpened] = useState<{ id: string; lines: Line[] } | null>(null);
  const [salesMonth, setSalesMonth] = useState('');
  const [sales, setSales] = useState<{ month: string; lines: (Line & { receipt: ReceiptRow[] })[] } | null>(null);
  const [tradeId, setTradeId] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    const query = typeof window === 'undefined' ? '' : window.location.search;
    const params = new URLSearchParams(query);
    const setup = params.get('akira_setup');
    const back = params.get('statement');
    // 支払いの画面から戻った時は、先にその明細を読み直させる（入金は、決済会社の記録を読み直した結果でだけ決まる）。
    const before = back ? fetch(`/api/noah/akira?statement=${encodeURIComponent(back)}`, { cache: 'no-store' }).catch(() => null) : Promise.resolve(null);
    before.then(() => fetch(`/api/noah/akira${setup ? `?akira_setup=${encodeURIComponent(setup)}` : ''}`, { cache: 'no-store' }))
      .then(async (response) => {
        if (!response.ok) throw Error(String(response.status));
        const body = (await response.json()) as AkiraView;
        if (stopped) return;
        setTradeId(params.get('trade'));
        setView(body);
        if (body.limits) setCapInput(String(body.limits.capDefaultMinor));
        if (body.me) setSettingsCap(String(body.me.capMinor));
      })
      .catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; };
  }, []);

  async function send(body: Record<string, unknown>) {
    const scope = view?.ownerScope;
    if (!scope) return null;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/noah/akira', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope },
        body: JSON.stringify(body),
      });
      const next = (await response.json()) as AkiraView & { url?: string | null };
      if (!response.ok) {
        setNotice(next.error ?? t('読み込めませんでした。もう一度試してください。'));
        return null;
      }
      if (next.url) {
        window.location.assign(next.url);
        return next;
      }
      if (!next.me && body.action === 'pay.cancel') {
        // 取り消しの答えは明細だけなので、画面の数を読み直す。
        const fresh = await fetch('/api/noah/akira', { cache: 'no-store' });
        if (fresh.ok) {
          const reread = (await fresh.json()) as AkiraView;
          setView((current) => ({ ...current, ...reread, ownerScope: scope }));
        }
        return next;
      }
      if (next.me) setView((current) => ({ ...current, ...next, ownerScope: scope, limits: current?.limits }));
      return next;
    } catch {
      setNotice(t('読み込めませんでした。もう一度試してください。'));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function openStatement(id: string) {
    const response = await fetch(`/api/noah/akira?statement=${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (!response.ok) return;
    const body = (await response.json()) as { lines: Line[] };
    setOpened({ id, lines: body.lines });
  }

  async function readSales(month: string) {
    setSalesMonth(month);
    if (!/^\d{4}-\d{2}$/u.test(month)) return;
    const response = await fetch(`/api/noah/akira?sales=${encodeURIComponent(month)}`, { cache: 'no-store' });
    if (response.ok) setSales((await response.json()) as typeof sales);
  }

  const dayName = (at: number) => new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Tokyo' }).format(new Date(at));
  const statementName = (s: Statement) => (s.cause === 'month' && s.month
    ? new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${s.month}-01T00:00:00Z`))
    : t('{date} の明細', { date: dayName(s.createdAt) }));

  const statementAmounts = (s: Statement) => {
    const amounts = { total: yen(s.totalMinor), offset: yen(s.offsetMinor), card: yen(s.collectMinor) };
    return s.dueAt === null
      ? t('合計 {total}・残高から {offset}・カードで {card}・期限は寄港日から {days} 日', { ...amounts, days: view?.limits?.graceDays ?? 0 })
      : t('合計 {total}・残高から {offset}・カードで {card}・期限 {due}', { ...amounts, due: dayName(s.dueAt) });
  };

  if (!view) {
    return <main className={styles.page}>{failed ? <p role="alert">{t('読み込めませんでした。もう一度試してください。')}</p> : <p className={styles.muted}>{t('読み込んでいます…')}</p>}</main>;
  }
  if (!view.open || !view.me || !view.limits) {
    return <main className={styles.page}><section className={styles.box}><h1>{t('お金')}</h1><p>{t('準備中です。')}</p></section></main>;
  }
  const { me, limits } = view;
  const statements = view.statements ?? [];
  const due = statements.filter((s) => (s.state === 'open' || s.state === 'past_due') && s.collectMinor >= limits.minChargeMinor);
  const waitingBank = statements.filter((s) => s.state === 'collecting' && s.waiting === 'bank');
  const bankFrom = typeof limits.bankFromMinor === 'number' ? limits.bankFromMinor : null;
  const capNumber = Number(capInput);
  const capValid = capInput !== '' && /^\d+$/u.test(capInput) && capNumber <= limits.capMaxMinor;
  const minimum = me.payoutMinMinor ?? limits.payoutMinMinor;
  const bank = me.payoutQuote?.rail === 'bank_manual';

  /** 支払い方法の同意の文（登録の時と、文が新しくなった時に、同じ物を出す）。 */
  const payerTerms = (
    <>
      <ul className={styles.terms}>
        <li>{t('Noah の利用料を、後払いで請求します。')}</li>
        <li>{view.portDayOnly
          ? t('後払いの分は、月に 1 回の寄港日にまとめて、登録したカードへ請求します。まだ払っていない額が月の上限に届くと、次の寄港日まで、新しい後払いを止めます。')
          : t('まだ払っていない額が {threshold} に届いた時と、月の終わりに、登録したカードへ請求します。', { threshold: yen(limits.thresholdMinor) })}</li>
        <li>{t('この月に使った分の合計が、あなたが決めた月の上限を超える時は、有料の実行を始めません。上限を 0 円にすると、後払いを使いません。')}</li>
        <li data-eye-lock="money">{view.portDayOnly
          ? t('カードで払えなかった時は、お知らせします。次の寄港日にもう一度請求し、それでも払えず {days} 日を過ぎている時は、新しい有料の利用を止めます。データと、支払いと、問い合わせは使えます。', { days: limits.graceDays })
          : t('カードで払えなかった時は、お知らせします。明細ができてから {days} 日を過ぎると、新しい有料の利用を止めます。データと、支払いと、問い合わせは使えます。', { days: limits.graceDays })}</li>
        <li>{t('支払い方法は、いつでも外せます。')}</li>
      </ul>
      <label className={styles.check}>
        <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
        <span>{t('上の条件に同意します')}</span>
      </label>
    </>
  );

  return (
    <main data-eye-lock="money" className={styles.page}>
      {notice && <p role="alert" className={styles.alert}>{notice}</p>}
      {me.restricted && (
        <section className={styles.alertBox}>
          <p>{t('支払いが確認できるまで、新しい有料の利用を止めています。データと、支払いと、問い合わせは使えます。')}</p>
          <a href="#akira-due" className={styles.secondary}>{t('支払いが要る明細へ')}</a>
        </section>
      )}

      {view.titleOpen && tradeId && view.ownerScope && (
        <NoahAkiraTitle limits={limits} ownerScope={view.ownerScope} trades={view.trades ?? []} titles={view.titles ?? []} tradeId={tradeId} />
      )}

      <section className={styles.hero}>
        <span className={styles.label}>{me.balanceMinor < 0 ? t('お戻しいただく額') : t('受け取り残高')}</span>
        <strong className={styles.balance}>{yen(Math.abs(me.balanceMinor))}</strong>
        {view.realm === 'test' && <span className={styles.badge}>{t('テスト取引（お金は動きません）')}</span>}
      </section>

      {view.portDayOnly && view.portDay && <NoahPortDayLine portDay={view.portDay} />}

      <section className={styles.box}>
        <h2>{t('今月の利用')}</h2>
        <p className={styles.figure}>{t('今月の上限 {cap} のうち {used}', { cap: yen(me.capMinor), used: yen(me.usageThisMonthMinor) })}</p>
        <p>{t('まだ払っていない額 {amount}', { amount: yen(me.unpaidMinor) })}</p>
        {me.capReached && <p data-noah-cap-reached="">{t('上限に届きました。次の寄港日に請求します')}</p>}
        <ul className={styles.list}>
          {(view.openLines ?? []).slice(-20).reverse().map((line) => (
            <li key={line.id}><span>{lineName(line.label)}</span><span>{dayName(line.createdAt)}</span><strong>{yen(line.amountMinor)}</strong></li>
          ))}
        </ul>
      </section>

      <section className={styles.box} id="akira-due">
        <h2>{t('支払いが要る明細')}</h2>
        {due.length === 0 ? <p className={styles.muted}>{t('支払いが要る明細はありません。')}</p> : due.map((s) => (
          <article key={s.id} className={styles.statement}>
            <h3>{statementName(s)}</h3>
            <p>{statementAmounts(s)}</p>
            <div className={styles.row}>
              <button type="button" className={styles.primary} disabled={busy} onClick={() => void send({ action: 'pay', statement: s.id })}>{t('今すぐ払う')}</button>
              {bankFrom !== null && s.collectMinor >= bankFrom && (
                <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'pay', statement: s.id, method: 'bank' })}>{t('銀行振込で払う')}</button>
              )}
            </div>
          </article>
        ))}
        {waitingBank.map((s) => (
          <article key={s.id} className={styles.statement}>
            <h3>{statementName(s)}</h3>
            <p>{t('振込を待っています。')}</p>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'pay.cancel', statement: s.id })}>{t('振込をやめる')}</button>
          </article>
        ))}
      </section>

      <section className={styles.box}>
        <h2>{t('明細の記録')}</h2>
        {statements.length === 0 ? <p className={styles.muted}>{t('まだ明細はありません。')}</p> : (
          <ul className={styles.list}>
            {statements.map((s) => (
              <li key={s.id}>
                <span>{statementName(s)}</span>
                <span className={styles.state} data-state={s.state}>{t(STATEMENT_STATES[s.state])}</span>
                <strong>{yen(s.totalMinor)}</strong>
                <button type="button" className={styles.secondary} onClick={() => void openStatement(s.id)}>{t('開く')}</button>
                {opened?.id === s.id && (
                  <div className={styles.opened}>
                    <p>{statementAmounts(s)}</p>
                    {opened.lines.map((line) => (
                      <div key={line.id} className={styles.openedLine}>
                        <span>{lineName(line.label)}</span><strong>{yen(line.amountMinor)}</strong>
                        {line.receipt && <AkiraReceipt receipt={line.receipt} view="payer" />}
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {view.titleOpen && !tradeId && view.ownerScope && (
        <NoahAkiraTitle limits={limits} ownerScope={view.ownerScope} trades={view.trades ?? []} titles={view.titles ?? []} tradeId={null} />
      )}
      {view.titleOpen && view.careOpen && !tradeId && view.ownerScope && <NoahTitleCare titles={view.titles ?? []} ownerScope={view.ownerScope} />}

      <section className={styles.box}>
        <h2>{t('支払い方法と月の上限')}</h2>
        {me.method ? (<>
          <div className={styles.row}>
            <strong>{me.method.label}</strong>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'method.remove' })}>{t('外す')}</button>
          </div>
          {me.payerAgreed === false && <div data-noah-payer-terms="">
            <p>{t('同意の文が新しくなりました。同意するまで、このカードへは請求しません。')}</p>
            {payerTerms}
            <button type="button" className={styles.primary} disabled={busy || !agreed}
              onClick={() => void send({ action: 'method.agree', agreed: true, terms: limits.payerTerms })}>{t('同意する')}</button>
          </div>}
        </>) : (
          <>
            <p className={styles.muted}>{t('まだ登録していません')}</p>
            <label className={styles.field}>
              <span>{t('月の上限（円）')}</span>
              <input inputMode="numeric" value={capInput} onChange={(event) => setCapInput(event.target.value.trim())} aria-invalid={!capValid} />
            </label>
            {payerTerms}
            <button type="button" className={styles.primary} disabled={busy || !agreed || !capValid}
              onClick={() => void send({ action: 'method.start', agreed: true, terms: limits.payerTerms, capMinor: capNumber })}>{t('登録する')}</button>
          </>
        )}
      </section>

      <section className={styles.box}>
        <h2>{t('設定')}</h2>
        <label className={styles.field}>
          <span>{t('月の上限（円）')}</span>
          <input inputMode="numeric" value={settingsCap} onChange={(event) => setSettingsCap(event.target.value.trim())} />
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={me.offset} disabled={busy} onChange={(event) => void send({ action: 'settings', offset: event.target.checked })} />
          <span>{t('受け取り残高を、自分の支払いに先に使う')}</span>
        </label>
        <label className={styles.field}>
          <span>{t('払い出しの最低額（円）')}</span>
          <input inputMode="numeric" value={payoutMin} placeholder={String(minimum)} onChange={(event) => setPayoutMin(event.target.value.trim())} />
        </label>
        <button type="button" className={styles.secondary} disabled={busy || !/^\d+$/u.test(settingsCap)}
          onClick={() => void send({ action: 'settings', capMinor: Number(settingsCap), ...(/^\d+$/u.test(payoutMin) ? { payoutMinMinor: Number(payoutMin) } : {}) })}>{t('保存')}</button>
      </section>

      <section className={styles.box}>
        <h2>{t('払い出し')}</h2>
        <ul className={styles.terms}>
          <li>{t('払い出しで、Noah が取る手数料は 0 円です。')}</li>
          <li>{bank && limits.payoutBankFeeMinor === 0
            ? t('今は、振込手数料を Noah が持ちます。')
            : t('決済会社の送金の実費は、受け取る額から引きます。払い出しのあった月に {monthly}、払い出し 1 回に {each}、送る額の {rate}% です。', {
              monthly: yen(limits.payoutStripeMonthlyMinor), each: yen(limits.payoutStripePerPayoutMinor), rate: limits.payoutStripeBps / 100,
            })}</li>
          <li>{t('実費が、引いた額より少なかった時は、差を受け取り残高に戻します。')}</li>
          <li>{t('払い出すのは、受け取り残高が {min} 以上の月です。少ない月は、次の月へ繰り越します。', { min: yen(minimum) })}</li>
        </ul>
        {!me.payoutAgreed && <p className={styles.muted}>{t('この条件に同意するまで、払い出しは繰り越します。受け取り残高は、消えません。')}</p>}
        {me.payoutQuote && (
          <p className={styles.figure}>{t('今の残高 {amount} を払い出すと、実費は {cost}、届く額は {net} です。', { amount: yen(me.payoutQuote.amountMinor), cost: yen(me.payoutQuote.costMinor), net: yen(me.payoutQuote.netMinor) })}</p>
        )}
        {!view.payoutOpen && <p className={styles.muted}>{t('払い出しは、まだ始まっていません。')}</p>}
        <ul className={styles.list}>
          {(view.payouts ?? []).map((p) => (
            <li key={`${p.month}-${p.id ?? ''}`}><span>{p.month}</span><span>{t(PAYOUT_STATES[p.state] ?? '確認中')}</span><strong>{yen(p.netMinor)}</strong></li>
          ))}
        </ul>
        {me.payoutAgreed
          ? <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'payout.disagree' })}>{t('同意を取り消す')}</button>
          : <button type="button" className={styles.primary} disabled={busy} onClick={() => void send({ action: 'payout.agree', agreed: true, terms: limits.payoutTerms })}>{t('この条件で、払い出しを受け取る')}</button>}
      </section>

      <section className={styles.box}>
        <h2>{t('売上')}</h2>
        <label className={styles.field}>
          <span>{t('月')}</span>
          <input type="month" value={salesMonth} onChange={(event) => void readSales(event.target.value)} />
        </label>
        {sales && (sales.lines.length === 0 ? <p className={styles.muted}>{t('まだ売上はありません。')}</p> : sales.lines.map((line) => (
          <div key={line.id} className={styles.openedLine}><span>{lineName(line.label)}</span><AkiraReceipt receipt={line.receipt} view="creator" /></div>
        )))}
      </section>
    </main>
  );
}
