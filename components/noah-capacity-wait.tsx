'use client';
import { useNoahLocale } from './noah-locale';
import styles from './noah-ready.module.css';

export default function NoahCapacityWait({ until, onCancel }: { until: number; onCancel: () => void }) {
  const { locale, t } = useNoahLocale();
  const time = new Date(until).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  return <div className={styles.actions}>
    <output className={styles.notice}>{t('混雑しています。この画面で {time} に再試行します。', { time })}</output>
    <button type="button" className={styles.secondary} onClick={onCancel}>{t('待つのをやめる')}</button>
  </div>;
}
