import { NoahLocaleProvider } from '@/components/noah-locale';
import { NoahPageFrame } from '@/components/noah-compute-pool-embed';
import type { Metadata, Viewport } from 'next';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
// Noah の最初の見た目は暗い色。ブラウザの上の帯も同じ色にする（明るい表示を選んだ人は noah-shell が切り替える）。
export const viewport: Viewport = { themeColor: '#080808' };
export const metadata: Metadata = { metadataBase: new URL(NOAH_PUBLIC_ORIGIN), title: 'Noah — Agentストア', description: 'Agentを見つけ、仕事を任せ、成果を受け取る。あなたとAgentの仕事をNoahひとつで。', applicationName: 'Noah', appleWebApp: { capable: true, title: 'Noah' }, icons: { icon: { url: '/brand/noah-icon-v2.png', type: 'image/png' }, apple: '/brand/noah-icon-v2.png' } };
export default function Layout({children}:{children:React.ReactNode}) {return <NoahLocaleProvider><NoahPageFrame>{children}</NoahPageFrame></NoahLocaleProvider>;}
