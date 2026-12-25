'use client';
/**
 * 続けて任せている Agent の一覧と、答えを待っている質問（作業票 290・仕様書 8.2）。実行中の画面の、予定実行の隣に置く。
 * 開いていない時・読み込み中・続けて任せている Agent も知らせも無い時は、HTML に何も足さない。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import { noteStandingFlag } from './noah-standing-pump';
import { postStanding, readStanding, standingAround, standingAskOpen, StandingMessageItem, standingStateLabel, standingThreads, type StandingMessage, type StandingView } from './noah-standing';
import styles from './noah-standing.module.css';

export default function NoahStandingInbox() {
  const { t, locale } = useNoahLocale();
  const [view, setView] = useState<StandingView | null>(null), [error, setError] = useState(''), [pending, setPending] = useState(false);
  const generation = useRef(0);
  const read = useCallback(async () => {
    const n = ++generation.current;
    try {
      const value = await readStanding('/api/noah/standing');
      if (n !== generation.current) return;
      setView(value);
      if (value) noteStandingFlag(value, true);
    } catch { /* 読めない時は、開いているか分からないので、何も出さない。 */ }
  }, []);
  useEffect(() => {
    const version = generation.current;
    const id = setTimeout(() => void read(), 0);
    return () => { clearTimeout(id); generation.current = version + 1; };
  }, [read]);

  if (!view || (!view.agents.length && !view.messages.length)) return null;
  async function answer(message: StandingMessage, value: string) {
    if (!view || pending) return false;
    setPending(true); setError('');
    try {
      await postStanding(view.ownerScope, { action: 'answer', messageId: message.id, revision: message.revision, answer: value });
      await read();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : '続けて任せる設定を保存できません。');
      void read();
      return false;
    } finally { setPending(false); }
  }
  const asks = view.messages.filter(standingAskOpen);
  const threads = standingThreads(view.messages).slice(0, 5);
  const nameOf = (agentId: string) => view.agents.find(agent => agent.agentId === agentId)?.name || t('自分用Agent');
  return <section className={styles.panel} aria-labelledby="noah-standing-inbox-title" data-noah-standing-inbox="">
    <h2 id="noah-standing-inbox-title">{t('続けて任せている Agent')}</h2>
    {error && <p role="alert" className={styles.error}>{t(error)}</p>}
    {!!asks.length && <div className={styles.messages} aria-live="polite">
      <h3>{t('あなたの番です')}</h3>
      {asks.map(message => <div key={message.id}>
        <strong>{nameOf(message.agentId)}</strong>
        <StandingMessageItem message={message} answerChars={view.limits.answerChars} busy={pending} closedRuns={view.closedRuns} onAnswer={answer} />
      </div>)}
    </div>}
    {!!view.agents.length && <ul className={styles.rows}>
      {view.agents.map(agent => <li key={agent.agentId}>
        <Link className={styles.row} href={'/noah/engineering?personal=' + encodeURIComponent(agent.agentId)}>
          <strong>{agent.name || t('自分用Agent')}</strong>
          <span>{t(standingStateLabel(agent))}</span>
          {agent.state === 'on' && agent.schedule?.state === 'active' && <span>{t('次は {time} ごろ', { time: standingAround(agent.schedule.dueAt, locale) })}</span>}
          {agent.quietAt !== undefined && <span data-standing-quiet="">{t('{time} に確かめました。新しい事はありませんでした。', { time: new Date(agent.quietAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) })}</span>}
          {agent.unread > 0 && <span>{t('未読 {n} 件', { n: agent.unread.toLocaleString(locale) })}</span>}
        </Link>
      </li>)}
    </ul>}
    {!!threads.length && <div className={styles.messages}>
      <h3>{t('知らせ')}</h3>
      {threads.map(([head, ...rest]) => <div key={head.id} data-standing-thread={head.id}>
        <small className={styles.note}>{nameOf(head.agentId)}</small>
        <StandingMessageItem message={head} answerChars={view.limits.answerChars} busy={pending} onAnswer={answer} />
        {!!rest.length && <fieldset className={styles.follows} aria-label={t('この話の続き')}>
          {rest.map(message => <StandingMessageItem key={message.id} message={message} answerChars={view.limits.answerChars} busy={pending} onAnswer={answer} />)}
        </fieldset>}
      </div>)}
    </div>}
  </section>;
}
