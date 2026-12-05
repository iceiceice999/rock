import type { Metadata } from 'next';
import { NoahContestsHub } from '@/components/noah-editorial';
import { noahContests } from '@/lib/noah-editorial';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';

export const metadata: Metadata = {
  title: 'Contests — Noah',
  description: '主催、期間、規約、審査状態が確認できるNoahの企画一覧。',
  alternates: { canonical: `${NOAH_PUBLIC_ORIGIN}/noah/contests` },
};
export default function Page() { return <NoahContestsHub contests={noahContests()}/>; }
