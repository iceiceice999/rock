import { cache } from 'react';
import { previewMetadata, profilePreview } from '@/lib/noah-social-preview';
import { notFound } from 'next/navigation';
import { NoahPublicProfile } from '@/components/noah-profile-portfolio';
import { readNoahPublicProfile } from '@/lib/noah-profile-sharing-server';

export const dynamic = 'force-dynamic';
const readProfile = cache(readNoahPublicProfile);
const robots = { index: false, follow: false };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const profile = await readProfile(slug);
  if (!profile) return { title: 'プロフィール — Noah', robots };
  const card = profilePreview(profile);
  return { ...previewMetadata('profile', slug, '/noah/u/' + slug, card.name, card.summary), robots };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const profile = await readProfile((await params).slug);
  if (!profile) notFound();
  return <NoahPublicProfile {...profile} />;
}
