import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { noahIntakeDependencies } from '@/lib/noah-intake-server';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };

export default async function ReviewLayout({ children }: { children: React.ReactNode }) {
  let allowed = false;
  try {
    const deps = noahIntakeDependencies();
    const owner = await deps.authenticate(new Request('https://avoado.si/noah/review', { headers: await headers() }));
    allowed = deps.reviewers.includes(owner);
  } catch { /* Authentication/service failure never exposes operator screens. */ }
  if (!allowed) notFound();
  // 運営の画面の入口は Eye の 1 つ（W-noah-eye-3）。確かめが済んだ人にだけ、戻る所を出す。
  return <>
    <nav aria-label="運営" style={{ maxWidth: 1160, margin: 'auto', padding: '12px clamp(18px, 3vw, 36px) 0' }}>
      <Link prefetch={false} href="/eye?for=avokado" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'inherit' }}>← Eye に戻る</Link>
    </nav>
    {children}
  </>;
}
