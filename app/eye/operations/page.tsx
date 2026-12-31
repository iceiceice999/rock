import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { noahEyeOperator } from '@/lib/noah-eye-server';
import EyeOperations from './panel';
import EyeLinkPages from './link-pages';
import AmcLedger from './amc-ledger';
import EyeXDraft from './x-draft';
import EyeReferralStop from './referral-stop';
import styles from '../eye.module.css';
// 題は 404 の時にも読まれうるので、運営の画面の名前を書かない。
export const metadata = {
  title: 'Eye | Noah',
  robots: { index: false, follow: false },
};
export default async function Operations() {
  // 運営者でない人と、確かめに失敗した時は 404（W-noah-eye-14）。描く前に確かめる。
  if (!(await noahEyeOperator(new Request('https://avoado.si/eye/operations', { headers: await headers() })))) notFound();
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <nav>
          <Link prefetch={false} href="/eye?for=avokado">
            ← Eye
          </Link>
          <Link prefetch={false} href="/noah">
            Noah に戻る ↗
          </Link>
        </nav>
        <h1>運転</h1>
        <AmcLedger />
        <div className={styles.operations}>
          <EyeOperations />
        </div>
        <EyeLinkPages />
        <EyeXDraft />
        <EyeReferralStop />
      </div>
    </main>
  );
}
