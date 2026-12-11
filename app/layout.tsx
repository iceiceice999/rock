import ApplicationRuntime from '@/components/application-runtime';
import './community-os.css';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import './app.css';
import './workspace.css';
import './work/work.css';
import './os-shell.css';
export const metadata: Metadata = {
  title: 'Noah・Eve',
  description:
    'NoahでAgentを見つけ、Eveと相談し、仕事の成果を受け取る。',
  applicationName: 'Noah・Eve',
  manifest: '/manifest.webmanifest',
  authors: [{ name: 'kaiya' }],
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Noah・Eve',
  },
  icons: { icon: '/brand/noah-icon-v2.png', apple: '/brand/noah-icon-v2.png' },
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#ffffff',
  viewportFit: 'cover',
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Noah の頁は、描く前に、選んだ表示（明るい・暗い）の印を html に付ける（app/noah/layout.tsx）。その分の食い違いの警告だけを止める。
  return (
    <html lang="ja" suppressHydrationWarning>
      <body><ApplicationRuntime />{children}</body>
    </html>
  );
}
