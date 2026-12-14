import Link from 'next/link';
import styles from './eye.module.css';
export const metadata = {
  title: 'Eye | 管理者ページ',
  robots: { index: false, follow: false },
};
export default function Eye() {
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <nav>
          <strong>avokado</strong>
          <Link prefetch={false} href="/noah">
            Noah に戻る ↗
          </Link>
        </nav>
        <h1>Eye</h1>
        <p>管理者ページ</p>
        <Link prefetch={false} className={styles.row} href="/eye/operations">
          <strong>収益Agentの運転</strong>
          <span>開始・停止、次回予定、試作の確認</span>
        </Link>
        <Link
          prefetch={false}
          className={styles.row}
          href="/eye/preview?for=avokado"
        >
          <strong>画面のプレビュー</strong>
          <span>Noahのホームをこのブラウザだけで編集</span>
        </Link>
      </div>
    </main>
  );
}
