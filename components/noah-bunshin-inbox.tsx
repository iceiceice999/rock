'use client';

import { useEffect, useRef, useState } from 'react';
import { bunshinFreshnessLabel, bunshinTopicLabel, bunshinWordsDate, postBunshin, useBunshin, type AskedQuestion, type GivenQuestion, type ProvisionalQuestion, type WaitingQuestion } from '@/lib/noah-bunshin-client';
import { bunshinTopics, NOAH_BUNSHIN_LIMITS, type BunshinTopic, type BunshinVerdict } from '@/lib/noah-bunshin';
import { useNoahLocale } from './noah-locale';
import styles from './noah-bunshin-settings.module.css';
import inbox from './noah-bunshin-inbox.module.css';

const verdictText = { ok: '本人の答え: 進めてよい', no: '本人の答え: だめ', conditional: '本人の答え: 条件つき' } as const;

function predicted(row: WaitingQuestion) {
  if (row.predicted.kind === 'provisional') return '分身の予想: 仮の OK';
  if (row.predicted.kind === 'decided') return row.predicted.value === 'ok'
    ? '分身の予想: 前に決めた事（進めてよい）' : '分身の予想: 前に決めた事（だめ）';
  return '分身の予想: 本人に聞く';
}

function WaitingCard({ row, pending, noteChars, onVerdict }: {
  row: WaitingQuestion; pending: boolean; noteChars: number;
  onVerdict: (row: WaitingQuestion, verdict: BunshinVerdict, note: string) => Promise<void>;
}) {
  const { t, locale } = useNoahLocale();
  const [note, setNote] = useState('');
  const choices = [['ok', '進めてよい'], ['no', 'だめ'], ['conditional', '条件つき']] as const;
  return <li className={inbox.waiting} data-bunshin-waiting={row.id}>
    <strong>{t('{label} からの質問（{topic}）: 「{text}」', { label: row.label, topic: t(bunshinTopicLabel[row.topic]), text: row.question })}</strong>
    {row.undo && <p>{t('あなたが書いた戻し方: 「{undo}」', { undo: row.undo })}</p>}
    <p>{t(predicted(row))}</p>
    {row.quotes.length ? <ul>{row.quotes.map((item, index) => <li key={index}>{t('分身が見つけた前の言葉: 「{quote}」（{date}・{freshness}）', {
      quote: item.quote, date: new Date(item.saidAt).toLocaleDateString(locale), freshness: t(bunshinFreshnessLabel[item.freshness]),
    })}</li>)}</ul> : <p>{t('分身が見つけた前の言葉: ありません。')}</p>}
    <div className={styles.fields}>
      <label>{t('一言（条件つきの時は、条件を書いてください）')}<textarea value={note} maxLength={noteChars}
        onChange={(event) => setNote(event.target.value)} /></label>
      <div className={styles.actions}>{choices.map(([value, label]) => <button key={value} type="button"
        disabled={pending || (value === 'conditional' && !note.trim())} onClick={() => void onVerdict(row, value, note.trim())}>{t(label)}</button>)}</div>
    </div>
  </li>;
}

function useSeen(ownerScope: string | undefined, unseen: string) {
  const panel = useRef<HTMLElement>(null);
  const sent = useRef(new Set<string>());
  useEffect(() => {
    if (!ownerScope || typeof IntersectionObserver === 'undefined' || !panel.current) return;
    const waiting = new Set<string>(JSON.parse(unseen) as string[]);
    const batch = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    function schedule() {
      if (!batch.size || timer !== undefined || !ownerScope) return;
      const scope = ownerScope;
      timer = setTimeout(() => {
        timer = undefined;
        const questionIds = [...batch].slice(0, NOAH_BUNSHIN_LIMITS.listRows);
        questionIds.forEach((id) => { batch.delete(id); sent.current.add(id); });
        void postBunshin(scope, { action: 'seen', questionIds }).catch(() => {
          questionIds.forEach((id) => sent.current.delete(id));
        });
        schedule();
      }, 1000);
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || entry.intersectionRatio < 0.5) continue;
        const id = entry.target.getAttribute('data-bunshin-seen');
        if (id && waiting.has(id) && !sent.current.has(id)) batch.add(id);
      }
      schedule();
    }, { threshold: 0.5 });
    for (const element of panel.current.querySelectorAll('[data-bunshin-seen]')) observer.observe(element);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [ownerScope, unseen]);
  return panel;
}

function GivenList({ rows, pending, onVerdict }: {
  rows: GivenQuestion[]; pending: boolean;
  onVerdict: (row: GivenQuestion, verdict: BunshinVerdict, note: string) => Promise<void>;
}) {
  const { t } = useNoahLocale();
  return <div className={styles.section}>
    <h3>{t('分身が答えた事')}</h3>
    <ul className={styles.list}>{rows.map((row) => <li key={row.id} data-bunshin-given={row.id} data-bunshin-seen={row.id}>
      <strong>{t('{label} からの質問（{topic}）: 「{text}」', { label: row.label, topic: t(bunshinTopicLabel[row.topic]), text: row.question })}</strong>
      <p>{t(row.value === 'ok' ? '前に決めた事です: 進めてよい。' : '前に決めた事です: だめ。')}</p>
      {row.ownerVerdict ? <p>{t(verdictText[row.ownerVerdict])}</p> : <div className={styles.actions}>
        <button type="button" disabled={pending} onClick={() => void onVerdict(row, row.value, '')}>{t('合っている')}</button>
        <button type="button" disabled={pending} onClick={() => void onVerdict(row, row.value === 'ok' ? 'no' : 'ok', '')}>{t('違う')}</button>
      </div>}
    </li>)}</ul>
  </div>;
}

function ProvisionalCard({ row, pending, noteChars, onVerdict }: {
  row: ProvisionalQuestion; pending: boolean; noteChars: number;
  onVerdict: (row: ProvisionalQuestion, verdict: BunshinVerdict, note: string) => Promise<void>;
}) {
  const { t, locale } = useNoahLocale();
  const [note, setNote] = useState('');
  const [now, setNow] = useState(Date.now);
  const afterDeadline = row.revokeUntil <= now || row.state === 'settled' || row.state === 'unseen';
  useEffect(() => {
    if (afterDeadline || row.state === 'revoked') return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [afterDeadline, row.state]);
  const time = new Date(row.revokeUntil).toLocaleString(locale);
  return <li data-bunshin-provisional={row.id} data-bunshin-seen={row.id}>
    <strong>{t('{label} からの質問（{topic}）: 「{text}」', { label: row.label, topic: t(bunshinTopicLabel[row.topic]), text: row.question })}</strong>
    {row.state === 'revoked' ? <>
      <p>{t('仮の OK が取り消されました。')}</p>
      {row.undoState === 'undone' && <p>{t('{label} は、元に戻しました。', { label: row.label })}</p>}
      {row.undoState === 'cannot' && <p>{t('{label} は、元に戻せませんでした。理由: 「{note}」', { label: row.label, note: row.undoNote ?? '' })}</p>}
    </> : <>
      {row.state === 'confirmed' && <p>{t('本人が OK と言いました。')}</p>}
      {afterDeadline ? <p>{t('時間の後の取り消し')}</p> : row.state !== 'confirmed' && <>
          <p>{t('分身が仮の OK を出しました。{time} までに取り消せます。', { time })}</p>
          <p>{t('あと {time}', { time: new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute' }).format(Math.ceil((row.revokeUntil - now) / 60_000)) })}</p>
        </>}
      <div className={styles.fields}>
        <label>{t('一言（任意）')}<textarea maxLength={noteChars} value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <div className={styles.actions}>
          {row.state !== 'confirmed' && <button type="button" disabled={pending} onClick={() => void onVerdict(row, 'ok', note.trim())}>{t('本人として OK')}</button>}
          <button type="button" disabled={pending} onClick={() => void onVerdict(row, 'no', note.trim())}>{t('取り消す')}</button>
        </div>
      </div>
    </>}
  </li>;
}

function UndoControls({ row, pending, noteChars, onUndo }: {
  row: AskedQuestion; pending: boolean; noteChars: number;
  onUndo: (row: AskedQuestion, result: 'undone' | 'cannot', note: string) => Promise<void>;
}) {
  const { t } = useNoahLocale();
  const [note, setNote] = useState('');
  return <div className={inbox.ownerAnswer}>
    {row.ownerNote && <p>{t('本人の一言: 「{note}」', { note: row.ownerNote })}</p>}
    {row.undo && <p>{t('あなたが書いた戻し方: 「{undo}」', { undo: row.undo })}</p>}
    {row.undoState === 'needed' && <div className={styles.fields}>
      <label>{t('戻せない理由')}<textarea maxLength={noteChars} value={note} onChange={(event) => setNote(event.target.value)} /></label>
      <div className={styles.actions}>
        <button type="button" disabled={pending} onClick={() => void onUndo(row, 'undone', '')}>{t('戻しました')}</button>
        <button type="button" disabled={pending || !note.trim()} onClick={() => void onUndo(row, 'cannot', note.trim())}>{t('戻せませんでした')}</button>
      </div>
    </div>}
    {row.undoState === 'undone' && <p>{t('戻しました')}</p>}
    {row.undoState === 'cannot' && <p>{t('戻せませんでした')} ・ {row.undoNote}</p>}
  </div>;
}

export default function NoahBunshinInbox() {
  const { t, locale } = useNoahLocale();
  const { view, pending, error, send } = useBunshin();
  const [pairId, setPairId] = useState('');
  const [topic, setTopic] = useState<BunshinTopic>('work');
  const [question, setQuestion] = useState('');
  const [undo, setUndo] = useState('');
  const [reversible, setReversible] = useState(false);
  const [hint, setHint] = useState('');
  const given = view?.me?.given ?? [];
  const provisionals = view?.me?.provisionals ?? [];
  const unseen = JSON.stringify([...given, ...provisionals].filter((row) => row.seenAt === null).map((row) => row.id));
  const panel = useSeen(view?.ownerScope, unseen);
  if (!view) return null;
  const waiting = view.me?.waiting ?? [];
  const open = provisionals.filter((row) => row.state !== 'confirmed' && row.state !== 'revoked');
  const reviewed = provisionals.filter((row) => row.state === 'confirmed' || row.state === 'revoked');
  const asking = view.pairs.filter((pair) => pair.side === 'asker' && pair.state === 'active');
  if (!waiting.length && !given.length && !provisionals.length && !view.asked.length && !asking.length && !hint) return null;
  const selectedPair = asking.find((pair) => pair.id === pairId) ?? asking[0];
  const history = [...view.asked].sort((a, b) => b.createdAt - a.createdAt);

  async function ask(id: string) {
    setHint('');
    const reply = await send({ action: 'ask', pairId: id, topic, question: question.trim(), undo: undo.trim() || null, reversible });
    if (!reply) return;
    if (reply.asked && !Array.isArray(reply.asked) && reply.asked.repeated) setHint('同じ事を前に聞いています。前の返事を出しています。');
    setQuestion('');
    setUndo('');
    setReversible(false);
  }

  async function answer(row: WaitingQuestion | GivenQuestion | ProvisionalQuestion, verdict: BunshinVerdict, note: string) {
    setHint('');
    if (await send({ action: 'verdict', questionId: row.id, revision: row.revision, verdict, note }) && verdict === 'conditional') {
      setHint('条件を分身に覚えさせたい時は、操作の設定の「今の考えを渡す」に書いてください。');
    }
  }

  async function recordUndo(row: AskedQuestion, result: 'undone' | 'cannot', note: string) {
    await send({ action: 'undo', questionId: row.id, revision: row.revision, result, note });
  }

  return <section ref={panel} className={styles.panel} data-noah-bunshin-inbox="" aria-labelledby="noah-bunshin-inbox-title">
    <h2 id="noah-bunshin-inbox-title">{t('分身')}</h2>
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    <div aria-live="polite">{hint && t(hint)}</div>
    {!!(open.length || waiting.length) && <div className={styles.section}>
      <h3>{t('あなたの番です')}</h3>
      <ul className={styles.list}>
        {open.map((row) => <ProvisionalCard key={row.id} row={row} pending={pending} noteChars={view.limits.noteChars} onVerdict={answer} />)}
        {waiting.map((row) => <WaitingCard key={row.id} row={row} pending={pending} noteChars={view.limits.noteChars} onVerdict={answer} />)}
      </ul>
    </div>}
    {!!given.length && <GivenList rows={given} pending={pending} onVerdict={answer} />}
    {!!reviewed.length && <div className={styles.section}>
      <h3>{t('分身が答えた事')}</h3>
      <ul className={styles.list}>{reviewed.map((row) => <ProvisionalCard key={row.id} row={row} pending={pending} noteChars={view.limits.noteChars} onVerdict={answer} />)}</ul>
    </div>}
    {selectedPair && <div className={styles.section}>
      <h3>{t('分身に聞く')}</h3>
      <div className={styles.fields}>
        <label>{t('だれの分身に聞きますか')}<select value={selectedPair.id} onChange={(event) => setPairId(event.target.value)}>
          {asking.map((pair) => <option key={pair.id} value={pair.id}>{pair.label}</option>)}
        </select></label>
        <label>{t('何の話ですか')}<select value={topic} onChange={(event) => setTopic(event.target.value as BunshinTopic)}>
          {bunshinTopics.map((value) => <option key={value} value={value}>{t(bunshinTopicLabel[value])}</option>)}
        </select></label>
        <label>{t('進めてよいか聞きたい事を、1 つだけ書いてください')}<textarea value={question} maxLength={view.limits.questionChars}
          onChange={(event) => setQuestion(event.target.value)} /></label>
        <label>{t('取り消された時の戻し方（例: 枝を消す）')}<textarea value={undo} maxLength={view.limits.undoChars}
          onChange={(event) => setUndo(event.target.value)} /></label>
        <label className={styles.check}><input type="checkbox" checked={reversible} onChange={(event) => setReversible(event.target.checked)} />
          {t('取り消されたら、元に戻せます')}</label>
        <p>{t('本人は、あなたの質問と分身の返事を全部見られます。')}</p>
        <button type="button" disabled={pending || !question.trim()} onClick={() => void ask(selectedPair.id)}>{t('聞く')}</button>
      </div>
    </div>}
    {!!history.length && <ul className={styles.list} aria-live="polite">{history.map((row) => <li key={row.id} data-bunshin-asked={row.id}>
      <strong>{row.label} ・ {t(bunshinTopicLabel[row.topic])}</strong><p>{row.question}</p>
      <div className={inbox.standIn}>
        <p>{t('これは本人ではなく、分身の返事です。')}</p>
        {row.state === 'confirmed' && row.answer.kind === 'provisional'
          ? <strong className={inbox.approval} data-bunshin-approved="">{t(row.answer.reasonText)}</strong>
          : <p>{t(row.answer.reasonText, { label: row.label, time: row.revokeUntil ? new Date(row.revokeUntil).toLocaleString(locale) : '' })}</p>}
        {row.state === 'provisional' && <p>{t('取り消されたら、あなたが書いた戻し方で元に戻してください。仮の OK の上に、外に出す事・お金・契約を重ねないでください。')}</p>}
        {!!row.answer.quotes?.length && <ul>{row.answer.quotes.map((item, index) => <li key={index}>{t('根拠: 「{quote}」（{label} の言葉・{date}）。新しさ: {freshness}。', {
          quote: item.quote, label: row.label, date: new Date(item.saidAt).toLocaleDateString(locale), freshness: t(bunshinFreshnessLabel[item.freshness]),
        })}</li>)}</ul>}
        {row.answer.wordsUntil != null && <p>{t('{date} までの言葉で答えています。', { date: bunshinWordsDate(row.answer.wordsUntil, locale) })}</p>}
        {row.answer.expired ? <p>{t('この返事の期限が過ぎました。')}</p> : row.answer.validUntil && <p>{t('この返事は {time} まで使えます。', {
          time: new Date(row.answer.validUntil).toLocaleString(locale),
        })}</p>}
      </div>
      {row.state === 'confirmed' && row.ownerNote && <p>{t('本人の一言: 「{note}」', { note: row.ownerNote })}</p>}
      {row.state === 'revoked' && <UndoControls row={row} pending={pending} noteChars={view.limits.noteChars} onUndo={recordUndo} />}
      {row.answer.kind !== 'provisional' && (row.ownerVerdict || row.state === 'expired') && <div className={inbox.ownerAnswer}>
        {row.ownerVerdict ? <strong>{t(verdictText[row.ownerVerdict])}</strong> : <p>{t('本人の答えがありません。直接聞いてください。')}</p>}
        {row.ownerNote && <p>{t('本人の一言: 「{note}」', { note: row.ownerNote })}</p>}
      </div>}
      {row.state === 'waiting' && <button type="button" disabled={pending} onClick={() => void send({ action: 'withdraw', questionId: row.id,
        revision: row.revision })}>{t('取り下げる')}</button>}
    </li>)}</ul>}
  </section>;
}
