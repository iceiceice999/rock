'use client';
import { useMemo, useState } from 'react';
import { eveSourcedDraft, eveSourcedText } from '@/lib/eve-sourced-draft';
import { useNoahLocale } from './noah-locale';
import styles from './noah-engineering-eve.module.css';

/**
 * Eve や Agent が作った文（R-noah-deep-08）。初めは、渡した資料の出どころを後ろに付けた形で見せる。
 * 本人は、1 件ずつ外してから出せる。ここから外へは送らない。写すか、端末の共有の画面を開くだけ。
 */
export default function EveSourcedDraftView({ answer, handed }: { answer: string; handed: string }) {
  const { t } = useNoahLocale();
  const draft = useMemo(() => eveSourcedDraft(answer, handed), [answer, handed]);
  const [off, setOff] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const text = eveSourcedText(draft, off);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  async function copy() {
    try { await navigator.clipboard.writeText(text); setNotice('写しました'); }
    catch { setNotice('写せませんでした。上の文を選んで写してください。'); }
  }
  async function share() {
    setNotice('');
    try { await navigator.share({ text }); } catch (reason) {
      if (!(reason instanceof Error && reason.name === 'AbortError')) setNotice('共有の画面を開けませんでした。「写す」を使ってください。');
    }
  }
  return <div data-eve-sourced="">
    <pre>{text}</pre>
    {draft.sources.length === 0 && <p className={styles.note}>{t('出どころ: 無し（この行は、あなたにだけ見えます）')}</p>}
    {draft.sources.length > 0 && <>
      <p className={styles.note}>{t('渡した資料の出どころを、文の後ろに付けています。外してから出せます。')}</p>
      <div className={styles.actions}>{draft.sources.map((source) => {
        const on = !off.includes(source.url);
        return <button key={`${source.place} ${source.url}`} type="button" aria-pressed={on} onClick={() => {
          setNotice('');
          setOff((current) => on ? [...current, source.url] : current.filter((url) => url !== source.url));
        }}>{t(on ? '出どころを外す: {title}' : '出どころを付ける: {title}', { title: source.title || source.url })}</button>;
      })}</div>
    </>}
    {draft.removed > 0 && <>
      <p className={styles.note}>{t('渡した資料に無い URL を {count} 件、文から外しました。', { count: draft.removed })}</p>
      <details className={styles.fold}><summary>{t('Agent が返したままの文')}</summary><pre>{answer}</pre></details>
    </>}
    <div className={styles.actions}>
      <button type="button" onClick={() => void copy()}>{t('写す')}</button>
      {canShare && <button type="button" onClick={() => void share()}>{t('共有する')}</button>}
    </div>
    {notice && <output className={styles.note}>{t(notice)}</output>}
  </div>;
}
