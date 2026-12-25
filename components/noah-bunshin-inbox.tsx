'use client';

import { useState } from 'react';
import { bunshinFreshnessLabel, bunshinTopicLabel, useBunshin, type WaitingQuestion } from '@/lib/noah-bunshin-client';
import { bunshinTopics, type BunshinTopic, type BunshinVerdict } from '@/lib/noah-bunshin';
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

export default function NoahBunshinInbox() {
  const { t } = useNoahLocale();
  const { view, pending, error, send } = useBunshin();
  const [pairId, setPairId] = useState('');
  const [topic, setTopic] = useState<BunshinTopic>('work');
  const [question, setQuestion] = useState('');
  const [undo, setUndo] = useState('');
  const [reversible, setReversible] = useState(false);
  const [hint, setHint] = useState('');
  if (!view) return null;
  const waiting = view.me?.waiting ?? [];
  const asking = view.pairs.filter((pair) => pair.side === 'asker' && pair.state === 'active');
  if (!waiting.length && !view.asked.length && !asking.length && !hint) return null;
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

  async function answer(row: WaitingQuestion, verdict: BunshinVerdict, note: string) {
    setHint('');
    if (await send({ action: 'verdict', questionId: row.id, revision: row.revision, verdict, note }) && verdict === 'conditional') {
      setHint('条件を分身に覚えさせたい時は、操作の設定の「今の考えを渡す」に書いてください。');
    }
  }

  return <section className={styles.panel} data-noah-bunshin-inbox="" aria-labelledby="noah-bunshin-inbox-title">
    <h2 id="noah-bunshin-inbox-title">{t('分身')}</h2>
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    <div aria-live="polite">{hint && t(hint)}</div>
    {!!waiting.length && <div className={styles.section}>
      <h3>{t('あなたの番です')}</h3>
      <ul className={styles.list}>{waiting.map((row) => <WaitingCard key={row.id} row={row} pending={pending} noteChars={view.limits.noteChars} onVerdict={answer} />)}</ul>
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
        <p>{t(row.answer.reasonText)}</p>
      </div>
      {(row.ownerVerdict || row.state === 'expired') && <div className={inbox.ownerAnswer}>
        {row.ownerVerdict ? <strong>{t(verdictText[row.ownerVerdict])}</strong> : <p>{t('本人の答えがありません。直接聞いてください。')}</p>}
        {row.ownerNote && <p>{t('本人の一言: 「{note}」', { note: row.ownerNote })}</p>}
      </div>}
      {row.state === 'waiting' && <button type="button" disabled={pending} onClick={() => void send({ action: 'withdraw', questionId: row.id,
        revision: row.revision })}>{t('取り下げる')}</button>}
    </li>)}</ul>}
  </section>;
}
