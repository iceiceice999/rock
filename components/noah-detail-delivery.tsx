'use client';
import Link from 'next/link';
import { useNoahLocale } from './noah-locale';
import styles from './noah-detail-top.module.css';

export type NoahDeliveryInfo = {
  /** none: Noah の中では頼めない（受け取る所が無い）。 */
  destination: 'none' | 'work' | 'provider' | 'browser' | 'mac' | 'device';
  /** 返る物の例。道具の説明や紹介文を入れない。例が無い時は渡さない（「まだ分からない」と出す）。 */
  example?: string;
  /** 例ではなく、道具の定義が返すと言っている項目だけの時（見出しを「返る項目」にする）。 */
  fields?: boolean;
  connect?: boolean;
};

export default function NoahDetailDelivery({ info }: { info: NoahDeliveryInfo }) {
  const { t } = useNoahLocale();
  const { destination } = info, example = info.example?.trim();
  return <div className={styles.delivery} data-noah-delivery={destination}>
    <dl>
      <div data-eye-lock="what" data-noah-delivery-what={!example ? 'unknown' : info.fields ? 'fields' : 'example'}><dt>{t(!example ? '届くもの' : info.fields ? '返る項目' : '届くものの例')}</dt>
        <dd>{example || t('まだ分からない')}</dd></div>
      <div data-eye-lock="where" data-noah-delivery-where={destination}><dt>{t('受け取る場所')}</dt>
        <dd>{destination === 'work' ? <>
          {t('この画面とホームの')}<Link href="/noah#noah-results">{t('成果のタイムライン')}</Link>
        </> : t(destination === 'none' ? 'Noah の中では受け取れない' :
          destination === 'provider' ? '提供元の利用画面' :
          destination === 'browser' ? 'このブラウザの作業画面' :
          destination === 'mac' ? '実行したMacの中' : '実行先の画面')}</dd></div>
    </dl>
    {info.connect && destination !== 'none' && <p>{t('接続後に依頼を送ると、仕事が始まります。')}</p>}
  </div>;
}
