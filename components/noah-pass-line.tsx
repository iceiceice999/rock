'use client';
import { useState } from 'react';
import type { NoahPass } from '@/lib/noah-pass';
import { useNoahLocale } from './noah-locale';
import styles from './noah-pass-line.module.css';

/**
 * Agent の詳細に出す、Pass の 1 行（task 279）。
 * - つなげた事がある人: 「Pass No.17 ・ この Agent の Pass は 1,204 枚」
 * - つなげた事が無い人（本人が分からない時も）: 「この Agent の Pass は 1,204 枚。つなげると、あなたの番号が付きます」
 * - だれもつなげていない時: 「つなげると、Pass No.1 です」
 * 番号と枚数だけを出す。ほかの人の名前は出さない。Pass には値段も、売り買いも、譲る操作も無い。
 * connected: つないだ直後の接続の返事に添えて返る Pass。切った後も、番号は残るので、最後に見た番号を持っておく。
 */
export default function NoahPassLine({ pass, connected = null }: { pass: NoahPass | null | undefined; connected?: NoahPass | null }) {
  const { t, locale } = useNoahLocale();
  const [kept, setKept] = useState<NoahPass | null>(null);
  // 最後に見た番号を持つ（描き直しの中で直す書き方。React の「前の描画の情報を持つ」の決まり）。
  if (connected && connected !== kept) setKept(connected);
  const shown = connected ?? kept ?? pass ?? null;
  if (!shown) return null;
  const count = new Intl.NumberFormat(locale).format(shown.holders);
  const text = shown.number !== null
    ? t('Pass No.{number} ・ この Agent の Pass は {count} 枚', { number: new Intl.NumberFormat(locale).format(shown.number), count })
    : shown.holders === 0 ? t('つなげると、Pass No.1 です')
    : t('この Agent の Pass は {count} 枚。つなげると、あなたの番号が付きます', { count });
  return <p className={styles.line} data-noah-pass-line>{text}</p>;
}
