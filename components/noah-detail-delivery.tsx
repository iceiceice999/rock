'use client';
import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import styles from './noah-detail-top.module.css';

export type NoahDeliveryInfo = {
  destination: 'work' | 'provider' | 'browser' | 'mac' | 'device';
  example?: string;
  connect?: boolean;
};

export default function NoahDetailDelivery({ info }: { info: NoahDeliveryInfo }) {
  const { t } = useNoahLocale();
  const { destination, example } = info;
  return <div className={styles.delivery} data-noah-delivery={destination}>
    <dl>
      <div><dt>{t('届くものの例')}</dt>
        <dd>{example?.trim() || t('選んだ操作の返答です。形式は未確認です。')}</dd></div>
      <div><dt>{t('受け取る場所')}</dt>
        <dd>{destination === 'work' ? <>
          {t('この画面とホームの')}<Link href="/noah#noah-results">{t('成果のタイムライン')}</Link>
        </> : t(destination === 'provider' ? '提供元の利用画面' :
          destination === 'browser' ? 'このブラウザの作業画面' :
          destination === 'mac' ? '実行したMacの中' : '実行先の画面')}</dd></div>
    </dl>
    {info.connect && <p>{t('接続後に依頼を送ると、仕事が始まります。')}</p>}
  </div>;
}
