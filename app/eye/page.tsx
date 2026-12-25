import Preview from './preview/page';
import Link from 'next/link';
import { headers } from 'next/headers';
import { EYE_OPERATOR_PAGES } from '@/lib/eye/operator-pages';
import { mainPageStatus } from '@/services/sky-web/main-page-policy.mjs';
import { eyeReadinessNote } from '@/lib/eye/readiness';
import { noahEyeReadiness } from '@/lib/noah-eye-server';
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
  // 残っている物（設定・表）は、運営者にだけ出す。ほかの人には、状態があるかどうかも出さない。
  const notice = admin ? eyeReadinessNote(await noahEyeReadiness(new Request('https://avoado.si/eye', { headers: await headers() }))) : null;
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
        {notice && (
          <section className={styles.notice} aria-label="公開の状態">
            <strong>{notice.title}</strong>
            <ul>{notice.left.map(line => <li key={line}>{line}</li>)}</ul>
          </section>
        )}
        {admin && (
          <Link prefetch={false} className={styles.row} href="/eye/operations">
            <strong>運転</strong>
            <span>自動の動きの様子、管理者用のAgent、開始・停止</span>
          </Link>
        )}
        <Link
          prefetch={false}
          className={styles.row}
          href={'/eye/preview?for=' + (admin ? 'avokado' : 'salon')}
        >
          <strong>画面のプレビュー</strong>
          <span>{admin ? 'Noah のどの頁でも編集。公開すると全員に反映' : 'Noah のどの頁でも編集。鍵を持つ人が公開すると全員に反映'}</span>
        </Link>
        {admin && (
          <section aria-labelledby="eye-operator-pages">
            <h2 id="eye-operator-pages" className={styles.group}>運営の画面</h2>
            {EYE_OPERATOR_PAGES.map(page => (
              <Link prefetch={false} className={styles.row} href={page.href} key={page.href}>
                <strong>{page.ja}</strong>
                {/* 公開の道の一覧に無い頁は、本番の入口が 404 にする。開けるように見せない。 */}
                <span>{page.note}{mainPageStatus(page.href) === 200 ? '' : '（本番ではまだ開けません）'}</span>
              </Link>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
