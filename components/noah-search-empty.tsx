'use client';
import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import styles from './noah-pins.module.css';

/**
 * 一覧が 0 件の時の画面（docs/noah/spec-250-first-look.md の 3.1）。
 * query は入れた言葉（絞り込みだけで 0 件の時は空）。onClear は「検索条件をクリア」を押した時。
 * 形（名前と引数）は、呼ぶ側（components/noah-pin-home.tsx）との約束。変えない。
 */
export default function NoahSearchEmpty({ query, onClear }: { query: string; onClear?: () => void }) {
  const { t } = useNoahLocale();
  void query;
  return <div className={styles.status}>
    <p>{t('この条件のAgentはまだありません。')}</p>
    <p>{t('別の言葉で探すか、すぐ使えるAgentを見てください。')}</p>
    {onClear && <button type="button" className={styles.recovery} onClick={onClear}>{t('検索条件をクリア')}</button>}
    <Link className={styles.recovery} href="/noah?collectionSource=noah">{t('すぐ使えるAgentを見る')}</Link>
  </div>;
}
