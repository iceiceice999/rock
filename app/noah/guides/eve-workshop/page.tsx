import type { Metadata } from 'next';
import NoahStoreGuide from '@/components/noah-store-guide';

export const metadata: Metadata = {
  title: 'Eve Workshop — Noah',
  description: '願いからAgentの設計下書きを作り、人が編集・取消・作成を選ぶまでのNoahガイド。',
};

export default function Page() { return <NoahStoreGuide id="eve-workshop"/>; }
