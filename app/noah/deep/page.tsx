import NoahDeepBridge from '@/components/noah-deep-bridge';
import { noahShareMetadata } from '@/lib/noah-share-metadata';

// 奥の入口（task 260）。検索に出ない正規の場所から、元の資料を探す。たずねるのは本人の端末で、言葉は URL にもサーバーにも載せない。
export const metadata = noahShareMetadata('/noah/deep', {
  title: '検索に出ない所から探す — Noah',
  description: '国会の発言・法令・論文など、検索に出てこない正規の場所から、元の資料を探します。たずねるのはあなたの端末で、Noah は判定しません。',
});

export default function DeepPage() {
  return <NoahDeepBridge />;
}
