import { NoahLocaleProvider } from '@/components/noah-locale';
import { NoahPageFrame } from '@/components/noah-compute-pool-embed';
import NoahShell from '@/components/noah-shell';
import { NoahInteraction } from '@/components/noah-interaction';
import type { Metadata, Viewport } from 'next';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import NoahBrowserAccess from '@/components/noah-browser-access';
import { NoahShelfOpenProvider } from '@/components/noah-shelf-open';
import { noahShelfOpenToPublic } from '@/lib/noah-shelf-server';
// Noah の最初の見た目は暗い色。ブラウザの上の帯も同じ色にする（明るい表示を選んだ人は noah-shell が切り替える）。
export const viewport: Viewport = { themeColor: '#080808' };
export const metadata: Metadata = { metadataBase: new URL(NOAH_PUBLIC_ORIGIN), title: 'Noah — Agentストア', description: 'Agentを見つけ、仕事を任せ、成果を受け取る。あなたとAgentの仕事をNoahひとつで。', applicationName: 'Noah', appleWebApp: { capable: true, title: 'Noah' }, icons: { icon: { url: '/brand/noah-icon-v2.png', type: 'image/png' }, apple: '/brand/noah-icon-v2.png' } };
// 棚が誰にでも開いている時だけ、ホームの最初の列（パッケージ）を出す（task 126 の 3.2。閉じている間は、ホームが棚を読みに行かない）。
export default function Layout({ children }: { children: React.ReactNode }) {
  const standard = <NoahInteraction>
    <NoahBrowserAccess>
      <NoahShelfOpenProvider open={noahShelfOpenToPublic()}>
        <NoahShell mode="public">{children}</NoahShell>
      </NoahShelfOpenProvider>
    </NoahBrowserAccess>
  </NoahInteraction>;
  return <NoahLocaleProvider><NoahPageFrame standard={standard}>{children}</NoahPageFrame></NoahLocaleProvider>;
}
