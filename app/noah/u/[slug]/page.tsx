import { notFound } from 'next/navigation';
import { NoahPublicProfile } from '@/components/noah-profile-portfolio';
import { readNoahPublicProfile } from '@/lib/noah-profile-sharing-server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'プロフィール — Noah', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const profile = await readNoahPublicProfile((await params).slug);
  if (!profile) notFound();
  return <NoahPublicProfile {...profile} />;
}
