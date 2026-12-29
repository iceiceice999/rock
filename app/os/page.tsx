import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { eveHomeOpenFor } from '@/lib/eve-home-server';
import OsHomeEntry from '@/components/os-home-entry';

export const metadata: Metadata = {
  title: 'RockstarOS — ニュースとsmisのタイムライン',
  description: '取得したニュースの元記事リンクをsmisのタイムラインと一緒に表示します。',
};

export default async function OsHomePage() {
  const eveHome = await eveHomeOpenFor(new Request('https://avoado.si/os', { headers: await headers() }));
  return <OsHomeEntry eveHome={eveHome} />;
}
