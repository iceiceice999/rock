import type { Metadata } from 'next';
import { NoahBlogIndex } from '@/components/noah-editorial';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';

export const metadata: Metadata = {
  title: 'Blog — Noah',
  description: 'Agentを見つけ、条件を読み、最初の結果へ進むためのNoah公式記事。',
  alternates: { canonical: `${NOAH_PUBLIC_ORIGIN}/noah/blog` },
};
export default function Page() { return <NoahBlogIndex/>; }
