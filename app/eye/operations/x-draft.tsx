'use client';
/** 公式の X に出す、今日の下書き 1 本（作業票 403）。投稿はしない。運営の人でない時は、何も出さない。 */
import { useEffect, useState } from 'react';
import type { NoahXDraftView } from '@/lib/noah-x-agent-post';
import styles from '../eye.module.css';

export default function EyeXDraft() {
  const [state, setState] = useState<{ kind: 'hidden' | 'error' } | { kind: 'ready'; view: NoahXDraftView }>({ kind: 'hidden' });
  const [said, setSaid] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/noah/eve-revenue?view=xdraft', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (response.status === 401 || response.status === 403 || response.status === 404) return;
      if (!response.ok) throw Error('xdraft');
      const view = await response.json() as NoahXDraftView;
      if (!controller.signal.aborted) setState({ kind: 'ready', view });
    }).catch(() => { if (!controller.signal.aborted) setState({ kind: 'error' }); });
    return () => controller.abort();
  }, []);
  if (state.kind === 'hidden') return null;
  const draft = state.kind === 'ready' ? state.view.draft : null;
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setSaid('コピーしました。'); } catch { setSaid('コピーできませんでした。文を長押しして選んでください。'); }
  };
  return <section className={`${styles.linkPages} ${styles.xDraft}`} aria-labelledby="eye-x-draft">
    <h2 id="eye-x-draft">公式の X の、今日の下書き</h2>
    {state.kind === 'error' && <p role="alert">下書きを読み込めませんでした。画面を更新してください。</p>}
    {state.kind === 'ready' && !draft && <p>今日は、出せる Agent がありません。明日、次の下書きが出ます。</p>}
    {draft && <>
      <blockquote>{draft.text}</blockquote>
      {/* eslint-disable-next-line @next/next/no-img-element -- X に貼った時と同じ絵を、そのまま見せる */}
      <img src={draft.image} alt={`${draft.name} のカード`} width={1200} height={630} loading="lazy" />
      <div>
        <a href={draft.intent} target="_blank" rel="noopener noreferrer">X で開く</a>
        <button type="button" onClick={() => void copy(draft.text)}>文をコピー</button>
      </div>
      <p aria-live="polite">{said}</p>
      <p>自動では投稿しません。「X で開く」を押すと、文の入った画面が X で開きます。公式のアカウントに切り替えてから、出してください。下書きは、毎日 0 時（日本時間）に替わります。</p>
    </>}
  </section>;
}
