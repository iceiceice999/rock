'use client';

import { useState } from 'react';
import { useNoahLocale } from './noah-locale';
import {
  BENEFIT_EMPTY_ANSWERS, BENEFIT_QUESTIONS, benefitAge, benefitMemo, benefitQuestionText, countBenefitReceipts, findBenefits,
  parseBenefitReceipts, recordBenefitReceipt,
  type BenefitAnswers, type BenefitCatalog, type BenefitItem, type BenefitReceipt as Received,
} from '@/lib/noah-benefit-finder';
import styles from './noah-benefit-finder.module.css';

const answersStorage = 'noah.benefit.answers.v1';
const receivedStorage = 'noah.benefit.received.v1';
const todayInJapan = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

function readLocal(key: string): unknown {
  try { return JSON.parse(window.localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
function forgetLocal() {
  for (const key of [answersStorage, receivedStorage]) {
    try { window.localStorage.removeItem(key); } catch { /* Open page still works without storage. */ }
  }
}
/** 本人が「残す」を選んだ時だけ呼ぶ。片方でも書けなければ両方を消し、残っていない事を画面に出せるようにする。 */
function keepLocal(answers: BenefitAnswers, received: Received[]): boolean {
  try {
    window.localStorage.setItem(answersStorage, JSON.stringify(answers));
    window.localStorage.setItem(receivedStorage, JSON.stringify(received));
    return true;
  } catch { forgetLocal(); return false; }
}
function readAnswers(today: string): BenefitAnswers {
  const saved = readLocal(answersStorage) as Partial<BenefitAnswers> | null;
  const answers = { ...BENEFIT_EMPTY_ANSWERS };
  if (!saved || typeof saved !== 'object') return answers;
  if (saved.born && benefitAge(saved.born, today) !== null) answers.born = saved.born;
  if (typeof saved.city === 'string') answers.city = saved.city.slice(0, 80) || null;
  for (const question of BENEFIT_QUESTIONS) {
    if ('options' in question && typeof saved[question.key] === 'string'
      && Object.hasOwn(question.options, saved[question.key]!)) Object.assign(answers, { [question.key]: saved[question.key] });
  }
  for (const key of ['taxExempt', 'careCertified', 'highMedicalCost', 'pensionerDied5y'] as const) {
    if (typeof saved[key] === 'boolean') answers[key] = saved[key];
  }
  return answers;
}

export default function NoahBenefitFinder({ catalog }: { catalog: BenefitCatalog }) {
  const { t, locale } = useNoahLocale();
  const [step, setStep] = useState(-1);
  const [today, setToday] = useState('');
  const [answers, setAnswers] = useState<BenefitAnswers>(() => ({ ...BENEFIT_EMPTY_ANSWERS }));
  const [received, setReceived] = useState<Received[]>([]);
  const [recording, setRecording] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  // 通帳や通知で確かめたかは、本人が答えるまで決めない。答えるまで記録に入れられない。
  const [confirmed, setConfirmed] = useState<boolean | null>(null);
  // 数字として読めない字は、欄の値が空になる。空（件数だけ）と取り違えないように、別に覚える。
  const [amountUnreadable, setAmountUnreadable] = useState(false);
  // 施設の共用の端末でも使うので、既定は残さない。
  const [keep, setKeep] = useState(false);
  const [keepFailed, setKeepFailed] = useState(false);
  const total = BENEFIT_QUESTIONS.length;
  const question = BENEFIT_QUESTIONS[step];
  const number = new Intl.NumberFormat(locale);
  const catalogById = new Map(catalog.items.map(item => [item.id, item]));
  const matches = step >= total ? findBenefits(answers, catalog, today) : [];
  const candidates = matches.filter(item => item.status !== 'no');

  function change<K extends keyof BenefitAnswers>(key: K, value: BenefitAnswers[K]) {
    setAnswers(current => ({ ...current, [key]: value }));
  }
  function store(nextAnswers: BenefitAnswers, nextReceived: Received[]) {
    const kept = keepLocal(nextAnswers, nextReceived);
    setKeep(kept);
    setKeepFailed(!kept);
  }
  function toggleKeep() {
    if (!keep) return store(answers, received);
    forgetLocal();
    setKeep(false);
    setKeepFailed(false);
  }
  function advance() {
    const next = { ...answers, city: answers.city?.trim() || null };
    if (benefitAge(next.born, today) === null) next.born = null;
    setAnswers(next);
    if (keep) store(next, received);
    setStep(step + 1);
  }
  function clear() {
    forgetLocal();
    setKeep(false);
    setKeepFailed(false);
    setAnswers({ ...BENEFIT_EMPTY_ANSWERS });
    setReceived([]);
    setRecording(null);
    setAmount('');
    setConfirmed(null);
    setAmountUnreadable(false);
    setStep(-1);
  }
  const amountYen = confirmed && amount.trim() ? Number(amount) : null;
  const amountValid = !(confirmed && amountUnreadable) && (amountYen === null || (Number.isSafeInteger(amountYen) && amountYen >= 1));
  function saveReceived(item: BenefitItem) {
    if (confirmed === null || !amountValid) return;
    const items = recordBenefitReceipt(received, { id: item.id, date: todayInJapan(), confirmed, amount: amountYen });
    setReceived(items);
    if (keep) store(answers, items);
    setRecording(null);
  }
  const receiptCount = countBenefitReceipts(received);

  return <main className={styles.page} data-noah-benefit-finder>
    {step !== total + 1 && <h1>{t('給付の申請もれを探す')}</h1>}
    {step < 0 && <section className={styles.panel}>
      <p>{t('9 つの問いに答えて、窓口で相談する制度を探せます。')}</p>
      <p>{t('答えはこの端末の中だけで使います。運営には送りません。')}</p>
      <p>{t('この頁を閉じると、答えは残りません。残したい時は、答えた後に選べます。')}</p>
      <p>{t('申請するのはあなたです。この頁は、当てはまるかもしれない制度を並べるだけです。')}</p>
      <button type="button" className={styles.primary} onClick={() => {
        const date = todayInJapan();
        setToday(date);
        setAnswers(readAnswers(date));
        setReceived(parseBenefitReceipts(readLocal(receivedStorage), catalog));
        setKeep(readLocal(answersStorage) !== null || readLocal(receivedStorage) !== null);
        setStep(0);
      }}>{t('はじめる')}</button>
    </section>}
    {question && <section className={styles.panel} key={question.key} data-benefit-question={question.key}>
      <p className={styles.progress}>{step + 1} / {total}</p>
      <h2>{t(question.text)}</h2>
      {question.key === 'born' && <div className={styles.date}>
        <label>{t('西暦の年')}<input type="number" inputMode="numeric" autoComplete="off" value={answers.born?.year || ''} onChange={event => change('born', { year: Number(event.target.value), month: answers.born?.month ?? 0 })} /></label>
        <label>{t('月')}<input type="number" inputMode="numeric" autoComplete="off" min="1" max="12" value={answers.born?.month || ''} onChange={event => change('born', { year: answers.born?.year ?? 0, month: Number(event.target.value) })} /></label>
      </div>}
      {question.key === 'city' && <label>{t('市区町村')}<input type="text" autoComplete="off" maxLength={80} value={answers.city ?? ''} onChange={event => change('city', event.target.value || null)} /></label>}
      <div className={styles.options}>
        {'options' in question && Object.entries(question.options).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={answers[question.key] === value} onClick={() => change(question.key, value as NonNullable<BenefitAnswers[typeof question.key]>)} data-benefit-option={value}>{t(label)}</button>
        ))}
        {question.key !== 'born' && question.key !== 'city' && !('options' in question) && [true, false].map(value => (
          <button key={String(value)} type="button" aria-pressed={answers[question.key] === value} onClick={() => change(question.key, value)}>{t(value ? 'はい' : 'いいえ')}</button>
        ))}
        <button type="button" aria-pressed={answers[question.key] === null} onClick={() => change(question.key, null)}>{t('わからない')}</button>
      </div>
      <div className={styles.actions}>
        <button type="button" onClick={() => setStep(step - 1)}>{t('もどる')}</button>
        <button type="button" className={styles.primary} onClick={advance}>{t('つぎへ')}</button>
      </div>
    </section>}
    {step === total && <section className={styles.panel} data-benefit-results>
      <h2>{t('相談の候補')}</h2>
      {!candidates.length && <p>{t('今の答えでは、候補が見つかりませんでした。『わからない』を減らすと、見つかる事があります。')}</p>}
      {candidates.map(match => {
        const item = catalogById.get(match.id)!;
        return <article className={styles.card} key={item.id} data-benefit-match={match.status}>
          <h3>{t(item.name)}</h3>
          <p>{match.status === 'likely'
            ? t('当てはまるかもしれません。{office}で確かめてください', { office: t(item.office) })
            : match.unknown.length
              ? t('{questions}の答えが分かると、判断できます。{office}で聞けます', { questions: match.unknown.map(field => t(benefitQuestionText(field))).join('、'), office: t(item.office) })
              : t('窓口で詳しい条件を確認してください。{office}で聞けます', { office: t(item.office) })}</p>
          {!!match.met.length && <p>{t('当てはまった問い')}　{match.met.map(field => t(benefitQuestionText(field))).join('、')}</p>}
          <p>{t('申請する所')}　{t(item.office)}</p>
          {!!item.bring.length && <p>{t('持って行く物')}　{item.bring.map(value => t(value)).join('、')}</p>}
          {item.deadlineNote && <p>{t(item.deadlineNote)}</p>}
          {item.amountNote && <p>{t(item.amountNote)}</p>}
          {match.stale && <p>{t('情報が古い可能性があります。公式ページで確かめてください')}</p>}
          <div className={styles.actions}>
            <a href={item.sourceUrl} rel="noreferrer" target="_blank">{t('公式ページ')}</a>
            <button type="button" onClick={() => { setRecording(item.id); setAmount(''); setAmountUnreadable(false); setConfirmed(null); }}>{t('受け取った')}</button>
          </div>
          {recording === item.id && <div className={styles.options} data-benefit-receipt>
            <p>{t('通帳や通知で、入金を確かめましたか')}</p>
            <button type="button" aria-pressed={confirmed === true} onClick={() => setConfirmed(true)}>{t('確かめた')}</button>
            <button type="button" aria-pressed={confirmed === false} onClick={() => setConfirmed(false)}>{t('まだ確かめていない')}</button>
            {confirmed === true && <label>{t('金額（円）。話したくない時は、空のままにします。件数だけを残します')}<input type="number" inputMode="numeric" autoComplete="off" min="1" step="1" value={amount} onChange={event => { setAmount(event.target.value); setAmountUnreadable(event.target.validity?.badInput === true); }} /></label>}
            {confirmed === true && !amountValid && <p role="alert">{t('金額は、1 円以上の数字で入れるか、空のままにしてください。')}</p>}
            {confirmed === false && <p>{t('確かめていない物は、入金の数に入れません。確かめた後で、もう一度押してください。')}</p>}
            <button type="button" className={styles.primary} disabled={confirmed === null || !amountValid} onClick={() => saveReceived(item)}>{t('本人の記録に入れる')}</button>
            <button type="button" onClick={() => setRecording(null)}>{t('取り消す')}</button>
          </div>}
        </article>;
      })}
      {!!received.length && <section className={styles.card} aria-label={t('本人の記録')}>
        <h3>{t('本人の記録')}</h3>
        <p data-benefit-confirmed-count={receiptCount.confirmed}>{t('通帳や通知で確かめた入金　{count} 件', { count: receiptCount.confirmed })}</p>
        <ul>{received.map(record => <li key={record.id} data-benefit-receipt-confirmed={record.confirmed}>{t(catalogById.get(record.id)!.name)}　{record.date}　{record.confirmed
          ? t('確かめた') + (record.amount !== null ? `　${number.format(record.amount)} 円` : '')
          : t('まだ確かめていない（入金の数に入れていません）')}</li>)}</ul>
      </section>}
      <div className={styles.actions}>
        <button type="button" onClick={() => setStep(total - 1)}>{t('もどる')}</button>
        <button type="button" className={styles.primary} onClick={() => setStep(total + 1)}>{t('窓口に持って行くメモ')}</button>
      </div>
      <button type="button" aria-pressed={keep} onClick={toggleKeep}>{t('この端末に答えと記録を残す')}</button>
      <output>{t(keepFailed ? 'この端末には残せませんでした。この頁を閉じると消えます。'
        : keep ? 'この端末に残しています。もう一度押すと、残した物を消します。'
          : '残していません。この頁を閉じると消えます。ほかの人も使う端末では、残さないでください。')}</output>
      <button type="button" onClick={clear}>{t('答えを消す')}</button>
    </section>}
    {step === total + 1 && <section className={styles.panel} data-benefit-memo>
      {benefitMemo(answers, matches, catalog, today, t).map((line, index) => index === 0 ? <h1 key={index}>{line}</h1> : <p key={index}>{line || '\u00a0'}</p>)}
      <div className={styles.actions}>
        <button type="button" onClick={() => setStep(total)}>{t('もどる')}</button>
        <button type="button" className={styles.primary} onClick={() => window.print()}>{t('印刷する')}</button>
        <button type="button" onClick={clear}>{t('答えを消す')}</button>
      </div>
    </section>}
  </main>;
}
