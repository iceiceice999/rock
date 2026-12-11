'use client';
import { useNoahLocale } from './noah-locale';
import styles from './noah-loading.module.css';
import pins from './noah-agent-pin.module.css';

/** カードの形の枠の数（docs/noah/spec-251-first-result.md の 2.5）。 */
const CARD_SHAPES = 8;

/** Online loading uses the Noah mark. The tiger is reserved for the offline boundary. */
export default function NoahLoading({ label = '読み込み中', compact = false, variant = 'default' }: { label?: string; compact?: boolean; variant?: 'default' | 'cards' | 'connection' | 'page' }) {
  const { t, locale } = useNoahLocale();
  const status = locale === 'ja' ? label : t('読み込み中');
  if (compact) return <output aria-live="polite" className={styles.compact}>{status}</output>;
  // 一覧を待つ間は、回るロゴではなく、灰色のカードの枠を、ホームの格子と同じ並べ方で出す（A3）。カードが来た時に、上下に大きくずれないように。
  // <output> の中に置けるよう、枠は span で組む（格子の class は components/noah-agent-pin.module.css の物）。
  if (variant === 'cards') return <output aria-live="polite" className={styles.cards} data-noah-loading="cards">
    <span className={styles.srOnly}>{status}</span>
    <span className={pins.grid} data-agent-pin-grid="list" data-mobile-home-grid="" aria-hidden="true">
      {Array.from({ length: CARD_SHAPES }, (_, index) => <span key={index} className={styles.shape}>
        <span className={styles.face} />
        <span className={styles.line} />
        <span className={`${styles.line} ${styles.short}`} />
      </span>)}
    </span>
  </output>;
  return <output aria-live="polite" className={variant === 'page' ? styles.page : styles.loading}>
    <span className={styles.mark} aria-hidden="true" />
    <span className={styles.srOnly}>{status}</span>
  </output>;
}
