'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { noahEsimAccessHref } from '@/lib/noah-navigation';
import { motorPollChoices, type MotorPollChoice, type MotorPollResult } from '@/lib/noah-public-activity';
import styles from './noah-public-activity.module.css';

const endpoint = '/api/noah/polls/motor';
const labels = { use: '使う', depends: '条件次第', skip: '使わない' };

async function readPollResponse(response: Response): Promise<MotorPollResult> {
  if (!response.ok) throw new Error('poll-unavailable');
  const data: Partial<MotorPollResult> | null = await response.json();
  if (!data?.counts || typeof data.signedIn !== 'boolean' ||
    (data.choice !== null && !motorPollChoices.some(choice => choice === data.choice)) ||
    !motorPollChoices.every(choice => Number.isSafeInteger(data.counts?.[choice]) && (data.counts?.[choice] ?? -1) >= 0)) {
    throw new Error('invalid-poll-response');
  }
  return data as MotorPollResult;
}

export default function NoahMotorPoll({ returnHref = '/noah#street-poll' }: { returnHref?: string }) {
  const [result, setResult] = useState<MotorPollResult>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { signal: controller.signal })
      .then(async response => {
        const data = await readPollResponse(response);
        if (!controller.signal.aborted) setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('投票結果を読み込めませんでした。');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);

  async function vote(choice: MotorPollChoice) {
    if (!result?.signedIn) {
      setNeedsSignIn(true);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ choice }),
      });
      if (response.status === 401) {
        setNeedsSignIn(true);
        return;
      }
      setResult(await readPollResponse(response));
      setNeedsSignIn(false);
    } catch {
      setError('投票を確認できませんでした。もう一度お試しください。');
    } finally {
      setSaving(false);
    }
  }

  const total = result ? motorPollChoices.reduce((sum, choice) => sum + result.counts[choice], 0) : 0;
  return <section className={styles.poll} id="street-poll" aria-labelledby="street-poll-question">
    <p className={styles.kicker}>街角アンケート</p>
    <h2 id="street-poll-question">このモーター使う？</h2>
    <p className={styles.muted}>次の試作車に採用するなら、どうする？</p>
    <fieldset className={styles.choices} aria-label="投票の選択肢">
      {motorPollChoices.map(choice => <button key={choice} type="button"
        aria-pressed={result?.choice === choice} disabled={loading || saving || !result}
        onClick={() => void vote(choice)}>
        {labels[choice]}
      </button>)}
    </fieldset>
    {needsSignIn && <Link className={styles.signIn} href={noahEsimAccessHref(returnHref)}>eSIMの利用案内</Link>}
    {error && <p role="alert" className={styles.muted}>{error}</p>}
    {error && !result && <button className={styles.retry} type="button" onClick={() => {
      setLoading(true);
      setError('');
      setAttempt(n => n + 1);
    }}>再読み込み</button>}
    <div aria-live="polite">
      {loading ? <p className={styles.muted}>投票結果を読み込み中…</p> : result && <>
        {result.choice && total > 0 && <>
          <div className={styles.voteBar} aria-hidden="true">
            {motorPollChoices.map(choice => <span key={choice} data-choice={choice}
              style={{ flexGrow: result.counts[choice] }} />)}
          </div>
          <ul className={styles.legend}>
            {motorPollChoices.map(choice => <li key={choice}>
              <span className={styles.swatch} data-choice={choice} aria-hidden="true" />
              {labels[choice]} <strong>{Math.round(result.counts[choice] / total * 100)}%</strong>
              <span className={styles.visuallyHidden}>（{result.counts[choice]}票）</span>
            </li>)}
          </ul>
        </>}
        <p className={styles.muted}>{total.toLocaleString('ja-JP')}票{result.choice ? ' · 投票済み' : ''}</p>
      </>}
    </div>
  </section>;
}
