import { env } from 'cloudflare:workers';
import NoahHome from '@/components/noah-home';
import { EsimCancellationProvider } from '@/components/use-esim-cancellation';
import { esimCancellationEnabled } from '@/lib/esim-cancellation';
import { noahShareMetadata } from '@/lib/noah-share-metadata';

export const metadata = noahShareMetadata('/noah/learn', {
  title: '学ぶ — Noah',
  description: 'Noahのガイド、特集、Community、Blog、Contestsから、Agentの見つけ方と使い方を学ぶ。',
});
// 解約の設定は、開いた時の値を読む（作った時の値で固めない）。
export const dynamic = 'force-dynamic';

export default function NoahLearnPage() {
  return <EsimCancellationProvider open={esimCancellationEnabled(env as unknown as { ESIM_CANCELLATION_ENABLED?: string })}>
    <NoahHome mode="public" section="learn" />
  </EsimCancellationProvider>;
}
