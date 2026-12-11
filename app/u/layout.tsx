import type { Metadata, Viewport } from 'next';
import { NoahLocaleProvider } from '@/components/noah-locale';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';

// リンクのページ（/u/<名前>）の外枠。Noah の殻（ナビ・サインイン・残りの枠の読み込み）は載せない。言語だけを Noah に合わせる。
export const metadata: Metadata = { metadataBase: new URL(NOAH_PUBLIC_ORIGIN), applicationName: 'Noah' };
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#080808' },
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <NoahLocaleProvider>{children}</NoahLocaleProvider>;
}
