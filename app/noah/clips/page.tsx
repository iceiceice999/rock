import NoahClipMenu from '@/components/noah-clip-menu';
import { noahShareMetadata } from '@/lib/noah-share-metadata';

export const metadata = noahShareMetadata('/noah/clips', {
  title: '今日の分 — Noah',
  description: '保存した動画を棚に分け、今日やる分に組んで、公式の再生の枠で続けて流します。記録はこの端末にだけ保存します。',
});

export default function NoahClipsPage() {
  return <NoahClipMenu />;
}
