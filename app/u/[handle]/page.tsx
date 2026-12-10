import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { NoahLinkPage } from '@/components/noah-link-page';
import { readNoahLinkPage } from '@/lib/noah-profile-sharing-server';

// リンクのページ（SNS のプロフィールに貼る 1 枚）。設計: docs/services/noah-link-page.md。ログインなしで開く。
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ handle: string }> };

async function read(params: Props['params']) {
  let handle: string;
  try { handle = decodeURIComponent((await params).handle); } catch { return null; }
  return { requested: handle, page: await readNoahLinkPage(handle) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await read(params);
  const page = found?.page;
  if (!page) return { title: 'Noah', robots: { index: false, follow: false } };
  const title = `${page.displayName.trim() || page.handle} — Noah`;
  const description = page.bio || undefined;
  return {
    title, description,
    alternates: { canonical: `/u/${page.handle}` },
    openGraph: { title, description, type: 'profile', url: `/u/${page.handle}`, siteName: 'Noah' },
    twitter: { card: 'summary', title, description },
    // 初めは検索に出さない。本人が「検索に出す」をオンにした時だけ出す。
    robots: page.indexable ? { index: true, follow: false } : { index: false, follow: false },
  };
}

export default async function Page({ params }: Props) {
  const found = await read(params);
  if (!found?.page) notFound();
  // 大文字や前後の空白で開かれた時は、小文字の住所へ移す（同じページの住所を 1 つにする）。
  if (found.requested !== found.page.handle) permanentRedirect(`/u/${found.page.handle}`);
  return <NoahLinkPage {...found.page} />;
}
