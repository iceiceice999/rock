import { notFound } from 'next/navigation';
import NoahCommunity from '@/components/noah-community';
const roomId =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu;
export const metadata = {
  title: 'Room — Noah Community',
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!roomId.test(slug)) notFound();
  return <NoahCommunity view="room" roomId={slug} />;
}
