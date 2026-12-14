import Link from 'next/link';
import styles from './eye.module.css';
export const metadata = {
  title: 'Eye | 管理者ページ',
  robots: { index: false, follow: false },
};
export default async function Eye({
  searchParams,
}: {
  searchParams: Promise<{ for?: string }>;
}) {
  const audience = (await searchParams).for;
  const admin = audience === 'avokado';
  const guest = !admin && audience !== 'salon';
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <nav>
          <strong>avokado</strong>
          <Link prefetch={false} href="/noah">
            {guest ? 'Back to Noah ↗' : 'Noah に戻る ↗'}
          </Link>
        </nav>
        <h1>Eye</h1>
        <p>{guest ? 'Guest guide' : admin ? '管理者ページ' : 'オンさろ'}</p>
        {admin && (
          <Link prefetch={false} className={styles.row} href="/eye/operations">
            <strong>収益Agentの運転</strong>
            <span>開始・停止、次回予定、試作の確認</span>
          </Link>
        )}
        <Link
          prefetch={false}
          className={styles.row}
          href={
            '/eye/preview?for=' +
            (guest ? 'guest' : admin ? 'avokado' : 'salon')
          }
        >
          <strong>{guest ? 'Take the Noah tour' : '画面のプレビュー'}</strong>
          <span>
            {guest
              ? 'Preview edits in this browser only'
              : 'Noahのホームをこのブラウザだけで編集'}
          </span>
        </Link>
        {guest && (
          <Link prefetch={false} className={styles.row} href="/eye?for=avokado">
            <strong>運営者メニュー</strong>
            <span>収益Agentの運転・管理</span>
          </Link>
        )}
      </div>
    </main>
  );
}
