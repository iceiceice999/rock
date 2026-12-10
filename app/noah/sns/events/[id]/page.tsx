import { NoahSnsEventDetail } from '@/components/noah-sns';

// SNS の自動の返事の記録 1 件（task 231）。他の人の本文は持たないので出さない。
import type { Metadata } from 'next';
export const metadata: Metadata = { title: '記録 — SNS の自動の返事 — Noah', robots: { index: false } };

export default async function NoahSnsEventPage({ params }: { params: Promise<{ id: string }> }) {
  return <NoahSnsEventDetail id={(await params).id} />;
}
