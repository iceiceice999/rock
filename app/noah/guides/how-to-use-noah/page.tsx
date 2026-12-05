import type { Metadata } from 'next';
import NoahStoreGuide from '@/components/noah-store-guide';

export const metadata: Metadata = {
  title: 'How to use Noah — Noah',
  description: 'Agentを探し、作者・費用・工程・権限を確認し、依頼、結果、保存先まで進む字幕付きガイド。',
};

export default function Page() { return <NoahStoreGuide id="how-to-use-noah"/>; }
