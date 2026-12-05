import NoahComputePoolEmbed from '@/components/noah-compute-pool-embed';
import { NoahLocaleProvider } from '@/components/noah-locale';

export const metadata = { title: '計算共有 — Noah', robots: { index: false, follow: false } };

export default function Page() {
  return <NoahLocaleProvider><NoahComputePoolEmbed /></NoahLocaleProvider>;
}
