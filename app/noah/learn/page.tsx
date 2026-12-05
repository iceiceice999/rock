import NoahHome from '@/components/noah-home';
import { noahShareMetadata } from '@/lib/noah-share-metadata';

export const metadata = noahShareMetadata('/noah/learn', {
  title: '学ぶ — Noah',
  description: 'Noahのガイド、特集、Community、Blog、Contestsから、Agentの見つけ方と使い方を学ぶ。',
});

export default function NoahLearnPage() {
  return <NoahHome mode="public" section="learn" />;
}
