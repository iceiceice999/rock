import type { Metadata } from 'next';
import NoahStoreGuide from '@/components/noah-store-guide';

export const metadata: Metadata = {
  title: 'AgentのGIF動画を作る — Noah',
  description: '自分のAgentと版を選び、動く表紙を生成、再試行、プレビューして明示的に採用するNoahガイド。',
};

export default function Page() { return <NoahStoreGuide id="agent-gif"/>; }
