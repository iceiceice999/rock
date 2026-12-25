'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { noahNeedApplyRecording } from '@/lib/noah-need-recording';
import { noahNeedClock, noahNeedStoreLoad, noahNeedStoreUpdate } from '@/lib/noah-need-store';
import styles from './noah-need.module.css';

type Props = {
  /** 端末の中で文字にした物。音は渡さない。 */
  text: string;
  /** 本人が自分で始めた・自分で終えた録音か。どちらかが違えば、何も出さない。 */
  startedByOwner: boolean;
  endedByOwner: boolean;
  /** 録音が終わった時刻（ミリ秒）。 */
  endedAt: number;
};

/** 録音が終わった画面に置く。本人が押した時だけ、端末の中で困りごとを読む。音と全文は残さず、外へ送らない。 */
export default function NoahNeedRecordingOffer({ text, startedByOwner, endedByOwner, endedAt }: Props) {
  const noteId = useId();
  const [open, setOpen] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ endedAt: number; message: string; failed: boolean } | null>(null);

  // 設定を開けて戻ってきた時にも、入口の今の値を読み直す。
  useEffect(() => {
    let live = true;
    const read = () => { void noahNeedStoreLoad().then(state => { if (live) setOpen(state.consent['eve-talk']); }); };
    read();
    window.addEventListener('focus', read);
    return () => { live = false; window.removeEventListener('focus', read); };
  }, []);

  if (!startedByOwner || !endedByOwner || !text.trim()) return null;
  const shown = result?.endedAt === endedAt ? result : null;

  async function readTroubles() {
    setBusy(true); setResult(null);
    const now = noahNeedClock();
    let accepted = 0;
    let stored = 0;
    const update = await noahNeedStoreUpdate(current => {
      const next = noahNeedApplyRecording(current, { text, startedByOwner, endedByOwner, readPressed: true, endedAt }, now);
      accepted = next.accepted.length;
      stored = next.stored.length;
      return next.state;
    }, now);
    if (update.saved) setOpen(update.state.consent['eve-talk']);
    setResult({
      endedAt, failed: !update.saved,
      message: !update.saved ? 'この端末に残せませんでした。もう一度押してください。'
        : stored ? `困りごとを ${stored} つ読みました。録音の音と全文は、Noah に残していません。`
          : accepted ? '健康やお金など慎重な内容だったので、残しませんでした。'
            : 'この録音からは、何も残しませんでした。',
    });
    setBusy(false);
  }

  return <div>
    <p id={noteId} className={styles.note}>ほかの人の声が入っている時は、その人がいいと言った時だけ押してください。</p>
    <div className={styles.actions}>
      <button type="button" aria-describedby={noteId} disabled={open !== true || busy || (shown !== null && !shown.failed)} onClick={() => void readTroubles()}>
        この中の困りごとを Noah に読ませる
      </button>
    </div>
    {open === false && <p className={styles.note}>
      「Eve への話」の入口が閉じています。<Link href="/noah">Noah のホーム</Link>の「おすすめの設定」にある「負の入口を選ぶ」で開けられます。
    </p>}
    {shown && (shown.failed ? <p className={styles.error} role="alert">{shown.message}</p> : <output className={styles.sent}>{shown.message}</output>)}
  </div>;
}
