'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import type { EveChatPlan } from '@/lib/eve-chat';
import { eveActionGaps, gapBriefLimit, submitEveGap } from '@/lib/eve-action-gap';
import styles from './noah-engineering-eve.module.css';

/** 設計案に担当の候補がない工程だけを表示。開いた時点では依頼しない。 */
export function EveActionGap({ plan, owner, disabled, allowed }: { plan: EveChatPlan; owner: string; disabled: boolean; allowed: () => boolean }) {
  const gaps = eveActionGaps(plan);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [edited, setEdited] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const sending = useRef(false);
  if (!gaps[index]) return null;
  const sentence = edited ?? gaps[index].brief;
  const invalid = !sentence.trim() || sentence.length > gapBriefLimit;
  async function request() {
    if (sending.current || disabled || invalid || submitted || !allowed()) return;
    sending.current = true;
    setBusy(true);
    setNotice('');
    try {
      setNotice(await submitEveGap(sentence,owner,fetch));
      setSubmitted(true);
    } catch (error) {
      setNotice(error instanceof Error && !(error instanceof TypeError || error instanceof SyntaxError)
        ? error.message : '受け付けを確認できませんでした。依頼一覧を確認してください。');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return <div className={styles.fold} data-eve-action-gap>
    <button type="button" disabled={busy || disabled} aria-expanded={open} onClick={() => setOpen(!open)}>担当の候補がない工程をEveに作ってもらう（{gaps.length}件）</button>
    {open && <>
    {gaps.length > 1 && <label>依頼する工程
      <select value={index} disabled={disabled || busy} onChange={event => {
        setIndex(Number(event.target.value)); setEdited(undefined); setNotice(''); setSubmitted(false);
      }}>{gaps.map(({ index: step },i) => <option key={step} value={i}>{step+1}. {plan.steps[step].role}</option>)}</select>
    </label>}
    <label>本人用の担当に頼むこと
      <textarea rows={3} value={sentence} disabled={disabled || busy} onChange={event => {
        setEdited(event.target.value); setNotice(''); setSubmitted(false);
      }} />
    </label>
    <small className={styles.note}>{sentence.length} / {gapBriefLimit}文字。送信するのは上の一文と、その文から取り出す手がかりだけです。個人情報や秘密は除いてください。</small>
    <p className={styles.note}>無料枠で、文章の読み書きを試すところまで頼みます。採用と実行は別に確認します。</p>
    <div className={styles.actions}>
      <button type="button" disabled={disabled || busy || invalid || submitted} onClick={() => void request()}>{busy ? '依頼中…' : 'この一文を送って試作を頼む'}</button>
    </div>
    {notice && <output className={styles.note}>{notice}</output>}
    {notice && <Link href="/noah/saved?tab=results" prefetch={false}>保存したものから届いた成果を確認</Link>}
    </>}
  </div>;
}
