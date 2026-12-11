import { Suspense } from 'react';
import type { Metadata } from 'next';
import NoahSns from '@/components/noah-sns';

// SNS の自動の返事（task 231。docs/services/noah-sns-extension.md）。
export const metadata: Metadata = { title: 'SNS の自動の返事 — Noah', description: '自分の SNS で何かが起きた時の反応を、ルールで決めて自動で返します。', robots: { index: false } };

export default function NoahSnsPage() {
  return <Suspense fallback={null}><NoahSns /></Suspense>;
}
