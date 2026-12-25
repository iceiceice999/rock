'use client';

import Link from 'next/link';
import type { NoahNeedEarnOffer } from '@/lib/noah-need-earn';
import { NOAH_WISH_EVE_KEY } from '@/lib/noah-wish-store';
import { noahSearchEveHref, noahSearchHandOver } from './noah-search-empty';
import { useNoahLocale } from './noah-locale';
import styles from './noah-need.module.css';

/**
 * 「稼ぎたいの一言」の入口（W-eve-need-resolution-7）。道の一覧のすぐ上に、1 つだけ出す。
 * 押すと、Eve の相談欄に一言が入る。送るのは、本人が Eve の画面で押した時だけ。送ると、今ある「稼ぎたい」の答え（eve-earn-plan.tsx）が会話に出る。
 */
export default function NoahNeedEarnEntry({ earn }: { earn: NoahNeedEarnOffer | null | undefined }) {
  const { locale } = useNoahLocale();
  if (!earn) return null;
  return <div className={styles.card} data-noah-need-earn="">
    <h3>「{earn.phrase}」と、Eve に頼めます</h3>
    <p className={styles.reason}>{earn.reason}</p>
    <div className={styles.actions}>
      <Link className={styles.try} href={noahSearchEveHref(locale)} onClick={() => noahSearchHandOver(NOAH_WISH_EVE_KEY, earn.phrase)}>Eve の画面で頼む</Link>
    </div>
  </div>;
}
