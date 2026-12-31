'use client';
/**
 * 名義の売り場の画面（codex/tasks/222 の 2.6・2.7）。設計: docs/noah/agent-market.md の 7 章。
 * - NoahTitleBox: Agent の詳細の「掲載情報」に置く箱「この Agent の名義」。売り場が閉じている時（入口が 404）は、何も出さない。
 * - NoahTitleMarket: 売り物の一覧（/noah/market）。並べ方は 3 つ。運営のおすすめは作らない。
 * - 代金は、買い手が売り手へ、銀行振込で直接払う。Noah は代金を預からない。口座の番号を入れる所を作らない（R19・R22）。
 * - 出す数は、入口が返した今までの記録だけ。先の月の数・収益の率・値の見立ては出さない（弁護士の答え Q35・Q48 を待つ決まり）。
 * - 申し出た人がだれかは、持ち主に出さない（入口も返さない）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import NoahAkiraTitle from './noah-akira-title';
import { OWNER_SCOPE_HEADER } from '@/lib/owner-intent';
import { useNoahLocale } from './noah-locale';
import styles from './noah-akira-money.module.css';

type Check = { key: string; ok: boolean; text: string };
type Want = { id: string; priceMinor: number; createdAt: number; expired: boolean };
type MyWant = { id: string; priceMinor: number; state: 'active' | 'expired' | 'cancelled' | 'accepted' | 'declined'; tradeId: string | null } | null;
type Handover = { work: string; keys: string; weak: string; reason: string };
type Box = {
  agentRef: string; state: 'none' | 'below' | 'ready' | 'open' | 'ask' | 'trading'; mine?: boolean; checks?: Check[];
  askMinor?: number | null; depositMinor?: number | null; handover?: Handover | null; wants?: Want[]; myWant?: MyWant; tradeId?: string;
  /** 通し番号と、名義が替わった後のロックの終わりの日（日本の日付。作業票 417 の E4）。無い時は、鍵ごと無い。 */
  serial?: number; lockedUntil?: string;
  ownerScope?: string | null;
};
type Card = {
  agentRef: string; name: string | null; topic: string | null; mode: 'ask' | 'open'; askMinor: number | null; depositMinor: number | null;
  listedAt: number; months: { month: string; titleMinor: number }[]; tenureMonths: number; buyersBand: 'up_to_10' | 'up_to_100' | 'over_100';
};

const API = '/api/noah/akira';
const MONEY = '/noah/manage/cloud?view=money';
const NO_CUSTODY = '代金は、買い手が売り手へ、銀行振込で直接払います。Noah は代金を預かりません。';
const PAST_ONLY = 'ここに出ている数は、今までの記録です。これからの入金を、約束する物ではありません。';
const BANDS: Record<Card['buyersBand'], string> = { up_to_10: '買い手は 10 人まで', up_to_100: '買い手は 100 人まで', over_100: '買い手は 100 人より多い' };
const HANDOVER_LABELS: [keyof Handover, string][] = [
  ['work', '月に何をしていたか（手入れの中身と、かかった時間）'], ['keys', '外の鍵や設定のうち、買い手が入れ直す物'],
  ['weak', '分かっている弱い所'], ['reason', '売る理由（書かなくてもよい）'],
];
const amount = (text: string) => (/^\d{1,11}$/u.test(text.trim()) ? Number(text.trim()) : null);

function useYen() {
  const { t, locale } = useNoahLocale();
  return { t, yen: (value: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 }).format(value) };
}

function Bars({ months }: { months: { month: string; titleMinor: number }[] }) {
  const { t, yen } = useYen();
  const top = Math.max(1, ...months.map((month) => month.titleMinor));
  return <figure className={styles.bars} aria-label={t('直近 12 か月の、名義に入った額')}>
    {months.map((month) => <span key={month.month} title={`${month.month} ${yen(month.titleMinor)}`}
      style={{ height: `${Math.max(4, Math.round((Math.max(0, month.titleMinor) / top) * 100))}%` }} />)}
  </figure>;
}

function HandoverView({ handover }: { handover: Handover }) {
  const { t } = useYen();
  return <dl data-eye-lock="money" className={styles.receipt}>
    <p className={styles.receiptTitle}>{t('引き継ぎの紙')}</p>
    {HANDOVER_LABELS.map(([key, label]) => <div key={key} className={styles.openedLine}>
      <dt className={styles.muted}>{t(label)}</dt><dd>{handover[key] || t('書いていません')}</dd>
    </div>)}
  </dl>;
}

/**
 * Agent の詳細の箱「この Agent の名義」（設計書の 7.2）。
 * lazy（既定）の時は、箱の場所が画面に近づいた時に初めて入口を読む。詳細を開くたびに、お金の入口を呼ばないため。
 * 売り場が閉じている間（入口が 404）は、何も描かない（場所の印の空の要素だけ）。
 */
export function NoahTitleBox({ agentRef, lazy = true, inlineTrade = false }: { agentRef: string; lazy?: boolean; inlineTrade?: boolean }) {
  const { t, yen } = useYen();
  const anchor = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(!lazy);
  const [activeTrade, setActiveTrade] = useState<string | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState<'ask' | 'open'>('ask');
  const [price, setPrice] = useState('');
  const [deposit, setDeposit] = useState('0');
  const [want, setWant] = useState('');
  const [acceptDeposit, setAcceptDeposit] = useState('0');
  const [handover, setHandover] = useState<Handover>({ work: '', keys: '', weak: '', reason: '' });

  const load = useCallback(() => {
    let live = true;
    fetch(`${API}?marketBox=${encodeURIComponent(agentRef)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!live) return;
        setBox(response.ok ? (await response.json()) as Box : null);
      })
      .catch(() => { if (live) setBox(null); });
    return () => { live = false; };
  }, [agentRef]);
  useEffect(() => {
    const node = anchor.current;
    if (seen || !node || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setSeen(true); observer.disconnect(); }
    }, { rootMargin: '600px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [seen]);
  useEffect(() => (seen ? load() : undefined), [seen, load]);

  async function send(body: Record<string, unknown>) {
    if (!box?.ownerScope) { setNotice(t('サインインしてください。')); return null; }
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(API, {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: box.ownerScope },
        body: JSON.stringify(body),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string; box?: Box; trade?: { id: string } | null; checks?: Check[] };
      if (!response.ok) {
        setNotice(result.error ? t(result.error) : t('うまくいきませんでした。'));
        return null;
      }
      if (result.box) setBox({ ...result.box, ownerScope: box.ownerScope });
      return result;
    } catch {
      setNotice(t('うまくいきませんでした。'));
      return null;
    } finally {
      setBusy(false);
    }
  }

  function openTrade(id: string) {
    if (inlineTrade) setActiveTrade(id);
    else window.location.assign(`${MONEY}&trade=${encodeURIComponent(id)}`);
  }

  async function buy() {
    const result = await send({ action: 'title.buy', agentRef });
    if (result?.trade) openTrade(result.trade.id);
  }
  async function list() {
    const ask = amount(price), dep = amount(deposit);
    if (mode === 'ask' && (ask === null || dep === null)) { setNotice(t('値段と手付を、円の数字で入れてください。')); return; }
    await send(mode === 'ask'
      ? { action: 'title.list', agentRef, mode, askMinor: ask, depositMinor: dep, handover }
      : { action: 'title.list', agentRef, mode, handover });
  }
  async function offerWant() {
    const value = amount(want);
    if (value === null) { setNotice(t('値段を、円の数字で入れてください。')); return; }
    await send({ action: 'title.want', agentRef, priceMinor: value });
  }
  async function accept(id: string) {
    const dep = amount(acceptDeposit);
    if (dep === null) { setNotice(t('手付を、円の数字で入れてください。')); return; }
    const result = await send({ action: 'title.want.accept', want: id, depositMinor: dep });
    if (result?.trade) openTrade(result.trade.id);
  }

  /** 数の入る条件の文は、型の文に数を入れて訳す（入口の文は日本語のため）。 */
  function checkText(check: Check) {
    const [need, have] = (check.text.match(/\d+/gu) ?? []).map(Number);
    if (check.key === 'months' && need !== undefined && have !== undefined) return t('記録が、あと {need} か月要ります（今 {have} か月）。', { need, have });
    if (check.key === 'buyers' && need !== undefined && have !== undefined) return t('買い手が、あと {need} 人要ります（今 {have} 人）。', { need, have });
    return t(check.text);
  }

  if (!box || (box.state === 'none' && !box.myWant && !box.serial && !box.lockedUntil)) return <div ref={anchor} data-noah-title-anchor="" />;
  const signedIn = !!box.ownerScope;
  const tradeLink = (id: string) => inlineTrade
    ? <button type="button" className={styles.secondary} onClick={() => openTrade(id)}>{t('売り買いの画面を開く')}</button>
    : <Link className={styles.secondary} href={`${MONEY}&trade=${encodeURIComponent(id)}`}>{t('売り買いの画面を開く')}</Link>;
  return <section data-eye-lock="money" className={styles.box} aria-label={t('この Agent の名義')} data-noah-title-box={box.state}>
    <h2>{t('この Agent の名義')}</h2>
    {box.serial && <p className={styles.muted}>{t('通し番号')}: No. {box.serial}</p>}
    {box.lockedUntil && <p>{t('持ち主が替わったので、{day} まで、値段の変更と公開の取りやめはできません。', { day: box.lockedUntil })}</p>}
    {activeTrade && box.ownerScope && <div>
      <button type="button" className={styles.secondary} onClick={() => setActiveTrade(null)}>{t('閉じる')}</button>
      <NoahAkiraTitle key={activeTrade} ownerScope={box.ownerScope} tradeId={activeTrade} embedded />
    </div>}
    {box.state === 'below' && <>
      <p>{t('売りに出せる条件に、まだ届いていません。')}</p>
      <ul className={styles.list}>{(box.checks ?? []).filter((check) => !check.ok).map((check) => <li key={check.key}>{checkText(check)}</li>)}</ul>
      <p className={styles.muted}>{t('届いている条件')}: {(box.checks ?? []).filter((check) => check.ok).length} / {(box.checks ?? []).length}</p>
    </>}
    {box.state === 'ready' && <>
      <p>{t('売りに出せます。')}</p>
      <label className={styles.field}><span>{t('売り方')}</span>
        <select value={mode} onChange={(event) => setMode(event.target.value === 'open' ? 'open' : 'ask')}>
          <option value="ask">{t('値段を付けて売りに出す')}</option><option value="open">{t('買いたい人からの申し出を受ける')}</option>
        </select>
      </label>
      {mode === 'ask' && <div className={styles.row}>
        <label className={styles.field}><span>{t('値段（円）')}</span><input inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
        <label className={styles.field}><span>{t('手付（円）')}</span><input inputMode="numeric" value={deposit} onChange={(event) => setDeposit(event.target.value)} /></label>
      </div>}
      {HANDOVER_LABELS.map(([key, label]) => <label key={key} className={styles.field}><span>{t(label)}</span>
        <textarea maxLength={400} rows={3} value={handover[key]} onChange={(event) => setHandover({ ...handover, [key]: event.target.value })} />
      </label>)}
      <button type="button" className={styles.primary} disabled={busy} onClick={() => void list()}>{t('売りに出す')}</button>
    </>}
    {box.state === 'ask' && <>
      <p className={styles.figure}>{t('言い値')}: {yen(box.askMinor ?? 0)} · {t('手付')}: {yen(box.depositMinor ?? 0)}</p>
      {box.handover && <HandoverView handover={box.handover} />}
      {!box.mine && signedIn && <button type="button" className={styles.primary} disabled={busy} onClick={() => void buy()}>{t('買いたい')}</button>}
      {!box.mine && !signedIn && <p className={styles.muted}>{t('買う時は、サインインしてください。')}</p>}
    </>}
    {box.state === 'open' && <>
      <p>{t('この Agent の持ち主は、買いたい人からの申し出を受けています。')}</p>
      {box.handover && <HandoverView handover={box.handover} />}
      {!box.mine && signedIn && box.myWant?.state !== 'active' && <div className={styles.row}>
        <label className={styles.field}><span>{t('値段（円）')}</span><input inputMode="numeric" value={want} onChange={(event) => setWant(event.target.value)} /></label>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => void offerWant()}>{t('買いたいと伝える')}</button>
      </div>}
    </>}
    {box.state === 'trading' && <>
      <p>{t('売り買いが進んでいます。')}</p>
      {box.tradeId && tradeLink(box.tradeId)}
    </>}
    {box.myWant && <div className={styles.statement}>
      <p>{t('あなたの申し出')}: {yen(box.myWant.priceMinor)} · {t({ active: '持ち主の答えを待っています', expired: '期限が過ぎました', cancelled: '取り下げました', accepted: '持ち主が受けました', declined: '持ち主が断りました' }[box.myWant.state])}</p>
      {box.myWant.state === 'active' && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'title.want.cancel', want: box.myWant!.id })}>{t('取り下げる')}</button>}
      {box.myWant.tradeId && box.state === 'trading' && box.myWant.tradeId !== box.tradeId && tradeLink(box.myWant.tradeId)}
    </div>}
    {box.mine && (box.state === 'ask' || box.state === 'open') && <>
      {(box.wants ?? []).length > 0 && <>
        <h3>{t('届いた申し出')}</h3>
        <label className={styles.field}><span>{t('受ける時の手付（円）')}</span><input inputMode="numeric" value={acceptDeposit} onChange={(event) => setAcceptDeposit(event.target.value)} /></label>
        <ul className={styles.list}>{(box.wants ?? []).map((item) => <li key={item.id}>
          <span>{yen(item.priceMinor)}</span>
          <span className={styles.muted}>{new Date(item.createdAt).toLocaleDateString()}</span>
          {item.expired ? <span className={styles.state}>{t('期限が過ぎました')}</span> : <>
            <button type="button" className={styles.primary} disabled={busy} onClick={() => void accept(item.id)}>{t('受ける')}</button>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'title.want.decline', want: item.id })}>{t('断る')}</button>
          </>}
        </li>)}</ul>
      </>}
      <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'title.unlist', agentRef })}>{t('売り出しをやめる')}</button>
    </>}
    {(box.state === 'ask' || box.state === 'open' || box.state === 'ready') && <>
      <p className={styles.muted}>{t(NO_CUSTODY)}</p>
      <p className={styles.muted}>{t('Noah の画面に、口座の番号を入れないでください。')}</p>
    </>}
    {notice && <p role="alert" className={styles.alert}>{notice}</p>}
  </section>;
}

/** 売り物の一覧（/noah/market。設計書の 7.3）。 */
export default function NoahTitleMarket() {
  const { t, yen } = useYen();
  const [sort, setSort] = useState<'new' | 'tenure' | 'price'>('new');
  const [cards, setCards] = useState<Card[] | null>(null);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`${API}?market=${sort}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!live) return;
        if (!response.ok) { setClosed(true); return; }
        setCards(((await response.json()) as { listings: Card[] }).listings);
      })
      .catch(() => { if (live) setClosed(true); });
    return () => { live = false; };
  }, [sort]);
  return <main data-eye-lock="money" className={styles.page} data-noah-title-market>
    <header className={styles.hero}>
      <h1>{t('名義の売り場')}</h1>
      <p className={styles.muted}>{t(NO_CUSTODY)}</p>
      <p className={styles.muted}>{t(PAST_ONLY)}</p>
    </header>
    {closed && <p className={styles.box}>{t('売り場は、まだ開いていません。')}</p>}
    {!closed && <fieldset className={`${styles.row} ${styles.sortSet}`}>
      <legend className={styles.muted}>{t('並べ方')}</legend>
      {(['new', 'tenure', 'price'] as const).map((key) => <button key={key} type="button" aria-pressed={sort === key}
        className={sort === key ? styles.primary : styles.secondary} onClick={() => setSort(key)}>
        {t({ new: '新しい順', tenure: '続いた月数の長い順', price: '言い値の安い順' }[key])}
      </button>)}
    </fieldset>}
    {!closed && cards && !cards.length && <p className={styles.box}>{t('今、売りに出ている名義はありません。')}</p>}
    {!closed && cards?.map((card) => <article key={card.agentRef} className={styles.box}>
      <h2><Link href={`/noah/ready/agent?id=${encodeURIComponent(card.agentRef)}`}>{card.name ?? card.agentRef}</Link></h2>
      {card.topic && <p className={styles.muted}>{card.topic}</p>}
      <p className={styles.figure}>{card.mode === 'ask' ? `${t('言い値')}: ${yen(card.askMinor ?? 0)}` : t('申し出を受けています')}</p>
      <Bars months={card.months} />
      <p className={styles.muted}>{t('直近 12 か月の、名義に入った額')}</p>
      <p>{t('続いた月数')}: {card.tenureMonths} · {t(BANDS[card.buyersBand])}</p>
    </article>)}
  </main>;
}
