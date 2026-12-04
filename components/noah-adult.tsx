'use client';
/**
 * 成人向け・顔の差し替えの Agent の、画面の区切り。「18 歳以上です」と答えた人にだけ見せる。
 * 答えは、このブラウザにだけ保存する（サーバーへ送らない）。操作の設定で、いつでも戻せる。どの Agent が当たるかは lib/noah-adult.ts。
 */
import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { NOAH_ADULT_KEY } from '@/lib/noah-adult';
import { useNoahLocale } from './noah-locale';
import styles from './noah-entrance.module.css';
import interaction from './noah-interaction.module.css';

const listeners = new Set<() => void>();
let memory = false;
function snapshot(): boolean {
  try { return localStorage.getItem(NOAH_ADULT_KEY) === '1' || memory; } catch { return memory; }
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  const storage = (event: StorageEvent) => { if (!event.key || event.key === NOAH_ADULT_KEY) listener(); };
  window.addEventListener('storage', storage);
  return () => { listeners.delete(listener); window.removeEventListener('storage', storage); };
}
export function setNoahAdultAllowed(value: boolean) {
  memory = value;
  try { if (value) localStorage.setItem(NOAH_ADULT_KEY, '1'); else localStorage.removeItem(NOAH_ADULT_KEY); } catch { /* この画面の間だけ覚える。 */ }
  listeners.forEach(listener => listener());
}
/** サーバーで描く時と、最初の 1 回は、いつも「見せない」。 */
export function useNoahAdultAllowed(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

/** 一覧で、かくした件数と、見せるための確認を出す。 */
export function NoahAdultNotice({ count }: { count: number }) {
  const { t } = useNoahLocale();
  return <aside className={styles.adultNotice}>
    <p>{t('成人向け・顔の差し替えのAgentを{count}件かくしています。', { count })}</p>
    <button type="button" onClick={() => setNoahAdultAllowed(true)}>{t('18歳以上です。表示する')}</button>
  </aside>;
}

/** 詳細の画面の代わりに出す確認。 */
export function NoahAdultGate() {
  const { t } = useNoahLocale();
  return <main className={styles.adultGate} data-noah-adult-gate>
    <div>
      <h1>{t('このAgentは18歳以上の方向けです')}</h1>
      <p>{t('成人向けの内容、または顔の差し替えを扱うAgentです。18歳以上の方だけ表示できます。')}</p>
      <div className={styles.adultActions}>
        <button type="button" className={styles.adultAllow} onClick={() => setNoahAdultAllowed(true)}>{t('18歳以上です。表示する')}</button>
        <Link className={styles.adultBack} href="/noah">{t('ホームへ戻る')}</Link>
      </div>
      <small>{t('この選択は、このブラウザに保存します。操作の設定でいつでも変えられます。')}</small>
    </div>
  </main>;
}

export function NoahAdultSetting() {
  const { t } = useNoahLocale();
  const allowed = useNoahAdultAllowed();
  return <section className={interaction.setting}>
    <label aria-label={t('成人向けのAgentを表示')}>
      <span><strong>{t('成人向けのAgentを表示')}</strong><small>{t('18歳以上の方だけ。成人向けの内容と、顔の差し替えを扱うAgentが対象です。')}</small></span>
      <input type="checkbox" checked={allowed} onChange={event => setNoahAdultAllowed(event.target.checked)} />
    </label>
  </section>;
}
