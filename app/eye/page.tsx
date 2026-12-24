import Preview from './preview/page';
import Link from 'next/link';
import styles from './eye.module.css';
export const metadata = {
  title: 'Eye | Noah',
  robots: { index: false, follow: false },
};
export default async function Eye({
  searchParams,
}: {
  searchParams: Promise<{ for?: string }>;
}) {
  const audience = (await searchParams).for;
  const admin = audience === 'avokado';
  if (!admin && audience !== 'salon') return <Preview searchParams={searchParams} />;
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
        <p>{admin ? '管理者ページ' : 'オンさろ'}</p>
        {admin && (
          <Link prefetch={false} className={styles.row} href="/eye/operations">
            <strong>収益Agentの運転</strong>
            <span>開始・停止、次回予定、試作の確認</span>
          </Link>
        )}
        <Link
          prefetch={false}
          className={styles.row}
          href={'/eye/preview?for=' + (admin ? 'avokado' : 'salon')}
        >
          <strong>画面のプレビュー</strong>
          <span>Noahのホームをこのブラウザだけで編集</span>
        </Link>
      </div>
    </main>
  );
}
