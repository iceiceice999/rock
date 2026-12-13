'use client';
/**
 * Agent の詳細に置く、Cabin の箱（作業票 285。設計: docs/noah/pass-cabin-ark-20261213.md の 6.2・7 章）。
 * - 入口（GET /api/noah/cabins）が 404（NOAH_CABINS が閉じている）・読めない時は、何も出さない（HTML に 1 字も足さない）。
 * - Cabin がまだ無い Agent では、作った人にだけ「Cabin を作る」を出す。ほかの人には何も出さない。
 * - 買う前の板に、必ず 3 行を出す（現金に替えられない・分け前が無い・掲載をやめると使えない）。
 * - 値段の線は、直近の取引の値段をそのまま結ぶだけ。上がった・下がったの印や、色分けは付けない。
 * - 買う時は、本人が見た値段と依頼番号を一緒に送る（値段が変わっていたら 409 で、何も変わらない）。
 */
import { useEffect, useState } from 'react';
import { useNoahLocale } from './noah-locale';
import styles from './noah-cabin-box.module.css';

type Perks = { dailyRuns: number | null; priority: boolean; heavyModel: boolean; commercial: boolean };
type Board = {
  open: true;
  series: { supply: number; priceNeurons: number; perks: Perks; state: 'open' | 'closed' } | null;
  sold: number;
  listings: { cabinId: string; serial: number; priceNeurons: number; own: boolean }[];
  trades: { priceNeurons: number; firstSale: boolean; createdAt: number }[];
  mine: { cabinId: string; serial: number; listedPrice: number | null; canListAt: number } | null;
  signedIn: boolean; isCreator: boolean; balance: number | null; now: number;
};

const requestId = () => `cabin-${crypto.randomUUID()}`;

/** 直近の取引の値段を、古い順に結ぶ線（色は文字色。印は付けない）。 */
function PriceLine({ trades, label }: { trades: Board['trades']; label: string }) {
  const points = [...trades].reverse();
  if (points.length < 2) return null;
  const width = 300, height = 64;
  const max = Math.max(...points.map((p) => p.priceNeurons)), min = Math.min(...points.map((p) => p.priceNeurons));
  const span = Math.max(1, max - min);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${((i / (points.length - 1)) * width).toFixed(1)},${(height - 4 - ((p.priceNeurons - min) / span) * (height - 8)).toFixed(1)}`).join(' ');
  return <figure className={styles.line}>
    <figcaption>{label}</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  </figure>;
}

export default function NoahCabinBox({ familyKey }: { familyKey: string }) {
  const { t, locale } = useNoahLocale();
  const [board, setBoard] = useState<Board | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listPrice, setListPrice] = useState('');
  const [form, setForm] = useState({ supply: '500', price: '1000', dailyRuns: '', priority: true, heavyModel: false, commercial: false });
  const n = (value: number) => new Intl.NumberFormat(locale).format(value);
  const endpoint = `/api/noah/cabins?familyKey=${encodeURIComponent(familyKey)}`;

  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => (response.ok ? await response.json() as Board : null))
      .then((body) => { if (live) setBoard(body && body.open === true ? body : null); })
      .catch(() => { if (live) setBoard(null); });
    return () => { live = false; };
  }, [endpoint, version]);

  async function send(body: Record<string, unknown>) {
    setBusy(true); setError(null);
    try {
      const response = await fetch('/api/noah/cabins', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ familyKey, ...body }),
      });
      if (!response.ok) {
        const reply = await response.json().catch(() => null) as { error?: string } | null;
        setError(reply?.error && !/^[a-z_]+$/u.test(reply.error) ? reply.error : t('Cabin を読めませんでした。'));
      }
    } catch { setError(t('Cabin を読めませんでした。')); }
    setVersion((v) => v + 1);
    setBusy(false);
  }

  if (!board) return null;
  const series = board.series;
  if (!series) {
    if (!board.isCreator) return null;
    const supply = Number(form.supply), price = Number(form.price), daily = form.dailyRuns.trim() === '' ? null : Number(form.dailyRuns);
    return <section className={styles.box} aria-label="Cabin">
      <h3>{t('Cabin を作る')}</h3>
      <p>{t('Cabin は、この Agent を広い範囲で使える席です。数に限りがあります。')}</p>
      <label className={styles.field}><span>{t('席の数（100〜10,000。後から増やせません）')}</span>
        <input inputMode="numeric" value={form.supply} onChange={(e) => setForm({ ...form, supply: e.target.value })} /></label>
      <label className={styles.field}><span>{t('最初の値段（ニューロン）')}</span>
        <input inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
      <label className={styles.field}><span>{t('1 日の回数（空なら今のまま）')}</span>
        <input inputMode="numeric" value={form.dailyRuns} onChange={(e) => setForm({ ...form, dailyRuns: e.target.value })} /></label>
      <label className={styles.check}><input type="checkbox" checked={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.checked })} />{t('混んでいる時に、先に通ります')}</label>
      <label className={styles.check}><input type="checkbox" checked={form.heavyModel} onChange={(e) => setForm({ ...form, heavyModel: e.target.checked })} />{t('重いモデルで動きます')}</label>
      <label className={styles.check}><input type="checkbox" checked={form.commercial} onChange={(e) => setForm({ ...form, commercial: e.target.checked })} />{t('仕事（お金をもらう用）に使えます')}</label>
      <p className={styles.muted}>{t('席が売れるたびに、作った人へ 10%、遺伝子の作者へ 5% が行きます。会社は取りません。')}</p>
      <ul className={styles.notes}>
        <li>{t('現金には替えられません。')}</li>
        <li>{t('Agent の売上の分け前は付きません。')}</li>
        <li>{t('Agent が掲載をやめると、席は使えなくなります。ニューロンは戻りません。')}</li>
      </ul>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <button type="button" className={styles.primary} disabled={busy} onClick={() => void send({
        action: 'series.create', supply, priceNeurons: price,
        perks: { dailyRuns: daily, priority: form.priority, heavyModel: form.heavyModel, commercial: form.commercial },
      })}>{t('Cabin を作る')}</button>
    </section>;
  }

  const closed = series.state === 'closed';
  const firstLeft = !closed && board.sold < series.supply;
  const cheapest = board.listings[0] ?? null;
  const perks = series.perks;
  const mine = board.mine;
  const canBuy = board.signedIn && !mine && !closed;
  const date = (at: number) => new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'short', day: 'numeric' }).format(at);

  return <section className={styles.box} aria-label="Cabin" data-noah-cabin>
    <h3>{t('Cabin {sold} / {supply} 室', { sold: n(board.sold), supply: n(series.supply) })}</h3>
    <p>{t('Cabin は、この Agent を広い範囲で使える席です。数に限りがあります。')}</p>
    {closed && <p className={styles.muted}>{t('この Agent の Cabin は、閉じています。')}</p>}
    {!closed && <dl className={styles.figures}>
      {cheapest && <div><dt>{t('いちばん安い席 {price} ニューロン', { price: n(cheapest.priceNeurons) })}</dt></div>}
      {firstLeft && <div><dt>{t('最初の席 {price} ニューロン', { price: n(series.priceNeurons) })}</dt></div>}
    </dl>}
    <div className={styles.perks}>
      <h4>{t('席で広がる範囲')}</h4>
      <ul>
        {perks.dailyRuns !== null && <li>{t('1 日 {count} 回まで', { count: n(perks.dailyRuns) })}</li>}
        {perks.priority && <li>{t('混んでいる時に、先に通ります')}</li>}
        {perks.heavyModel && <li>{t('重いモデルで動きます')}</li>}
        {perks.commercial && <li>{t('仕事（お金をもらう用）に使えます')}</li>}
      </ul>
    </div>
    <PriceLine trades={board.trades} label={t('直近の取引の値段')} />
    {mine && <div className={styles.mine}>
      <p className={styles.figure}>{t('あなたの席 No.{serial}', { serial: n(mine.serial) })}</p>
      {mine.listedPrice !== null ? <>
        <p>{t('{price} ニューロンで売りに出しています', { price: n(mine.listedPrice) })}</p>
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'unlist', cabinId: mine.cabinId })}>{t('売りに出すのをやめる')}</button>
      </> : closed ? null : board.now < mine.canListAt ? <p className={styles.muted}>{t('{date} から売りに出せます', { date: date(mine.canListAt) })}</p> : <div className={styles.row}>
        <label className={styles.field}><span>{t('値段（ニューロン）')}</span>
          <input inputMode="numeric" value={listPrice} onChange={(e) => setListPrice(e.target.value)} /></label>
        <button type="button" className={styles.primary} disabled={busy || !/^[1-9]\d{0,9}$/u.test(listPrice)}
          onClick={() => void send({ action: 'list', cabinId: mine.cabinId, priceNeurons: Number(listPrice) })}>{t('売りに出す')}</button>
      </div>}
    </div>}
    {!closed && <>
      <ul className={styles.notes}>
        <li>{t('現金には替えられません。')}</li>
        <li>{t('Agent の売上の分け前は付きません。')}</li>
        <li>{t('Agent が掲載をやめると、席は使えなくなります。ニューロンは戻りません。')}</li>
        <li>{t('払えるのは、今あるニューロンだけです。')}</li>
      </ul>
      {board.balance !== null && <p className={styles.muted}>{t('あなたのニューロン {count}', { count: n(board.balance) })}</p>}
      {firstLeft && canBuy && <button type="button" className={styles.primary} disabled={busy}
        onClick={() => void send({ action: 'buy.first', priceNeurons: series.priceNeurons, requestId: requestId() })}>
        {t('{price} ニューロンで買う', { price: n(series.priceNeurons) })}</button>}
      {board.listings.length > 0 && <ul className={styles.list}>
        {board.listings.slice(0, 5).map((row) => <li key={row.cabinId}>
          <span>{t('No.{serial} ・ {price} ニューロン', { serial: n(row.serial), price: n(row.priceNeurons) })}</span>
          {row.own ? <span className={styles.muted}>{t('この席は、あなたが売りに出しています')}</span>
            : canBuy && <button type="button" className={styles.secondary} disabled={busy}
              onClick={() => void send({ action: 'buy', cabinId: row.cabinId, priceNeurons: row.priceNeurons, requestId: requestId() })}>
              {t('{price} ニューロンで買う', { price: n(row.priceNeurons) })}</button>}
        </li>)}
      </ul>}
      {board.isCreator && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void send({ action: 'series.close' })}>{t('Cabin を閉じる')}</button>}
    </>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </section>;
}
