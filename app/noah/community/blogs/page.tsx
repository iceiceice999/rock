import type { Metadata } from 'next';
import { NoahCommunityBlogs } from '@/components/noah-editorial';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';

export const metadata: Metadata = {
  title: 'Community Blogs — Noah',
  description: 'Noahのガイド、開発記録、確認済みの作り手の事例を巡るコミュニティ用の格子一覧。',
  alternates: { canonical: `${NOAH_PUBLIC_ORIGIN}/noah/community/blogs` },
};
export default function Page() { return <NoahCommunityBlogs/>; }
