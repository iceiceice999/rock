import NoahLayout from '../noah/layout';
import NoahHome from '../noah/page';
import type { NoahPageParams } from '@/lib/noah-page-routes';
import Link from 'next/link';
import { headers } from 'next/headers';
import { eyeEntryMenu } from '@/lib/eye/operator-pages';
import { mainPageStatus } from '@/services/sky-web/main-page-policy.mjs';
import { eyeReadinessNote } from '@/lib/eye/readiness';
import { noahEyeOperator, noahEyeReadiness } from '@/lib/noah-eye-server';
import styles from './eye.module.css';
export const metadata = {
  title: 'Eye | Noah',
  robots: { index: false, follow: false },
};
export default async function Eye({
  searchParams,
}: {
  searchParams: Promise<NoahPageParams>;
}) {
  const params = await searchParams;
  const audience = params.for;
  const admin = audience === 'avokado';
  if (params.preview === '1' || (!admin && audience !== 'salon')) {
    return <NoahLayout><NoahHome searchParams={searchParams} /></NoahLayout>;
  }
  // ?for= は画面の選び方で、権限ではない。運営者かどうかは、描く前にサーバーで確かめる（W-noah-eye-14）。
  // 運営者でない人には、運営の画面の名前も、残っている物（設定・表）があるかどうかも出さない。
  const request = new Request('https://avoado.si/eye', { headers: await headers() });
  const operator = admin && (await noahEyeOperator(request));
  const menu = eyeEntryMenu({ operator });
  const notice = operator ? eyeReadinessNote(await noahEyeReadiness(request)) : null;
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
        <p>{admin ? menu.title : 'オンさろ'}</p>
        {notice && (
          <section className={styles.notice} aria-label="公開の状態">
            <strong>{notice.title}</strong>
            <ul>{notice.left.map(line => <li key={line}>{line}</li>)}</ul>
          </section>
        )}
        {menu.operations && (
          <Link prefetch={false} className={styles.row} href={menu.operations.href}>
            <strong>{menu.operations.ja}</strong>
            <span>{menu.operations.note}</span>
          </Link>
        )}
        <Link
          prefetch={false}
          className={styles.row}
          href={'/eye?preview=1&for=' + (admin ? 'avokado' : 'salon')}
        >
          <strong>画面のプレビュー</strong>
          <span>{menu.edit}</span>
        </Link>
        {menu.pages.length > 0 && (
          <section aria-labelledby="eye-operator-pages">
            <h2 id="eye-operator-pages" className={styles.group}>運営の画面</h2>
            {menu.pages.map(page => (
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
