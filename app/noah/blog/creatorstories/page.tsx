import type { Metadata } from 'next';
import { NoahBlogIndex } from '@/components/noah-editorial';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';

export const metadata: Metadata = {
  title: '作り手の事例 — Noah Blog',
  description: '公開名、対象Agent、掲載同意、素材と結果を確認できた作り手の事例。',
  alternates: { canonical: `${NOAH_PUBLIC_ORIGIN}/noah/blog/creatorstories` },
};
export default function Page() { return <NoahBlogIndex creatorStoriesOnly/>; }
