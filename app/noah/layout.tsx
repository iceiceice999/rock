import { NoahLocaleProvider } from '@/components/noah-locale';
import NoahShell from '@/components/noah-shell';
import { NoahInteraction } from '@/components/noah-interaction';
import type { Metadata, Viewport } from 'next';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import NoahBrowserAccess from '@/components/noah-browser-access';
import { NoahShelfOpenProvider } from '@/components/noah-shelf-open';
import { noahShelfOpenToPublic } from '@/lib/noah-shelf-server';
import NoahStandingPump from '@/components/noah-standing-pump';
// Noah の最初の見た目は暗い色。ブラウザの上の帯も同じ色にする（明るい表示を選んだ人は noah-shell が切り替える）。
export const viewport: Viewport = { themeColor: '#080808' };
export const metadata: Metadata = { metadataBase: new URL(NOAH_PUBLIC_ORIGIN), title: 'Noah — Agentストア', description: 'Agentを見つけ、仕事を任せ、成果を受け取る。あなたとAgentの仕事をNoahひとつで。', applicationName: 'Noah', appleWebApp: { capable: true, title: 'Noah' }, icons: { icon: { url: '/brand/noah-icon-v2.png', type: 'image/png' }, apple: '/brand/noah-icon-v2.png' } };
// 最初から暗い背景にする（docs/noah/spec-250-first-look.md の 4.1）。JavaScript が動く前の、最初の HTML の時点で効くように、
// 子より先に <style> を置く（href と precedence を付けない。そのままの場所に出て、Noah の頁を離れると一緒に外れる）。
// 明るい表示を選んだ人は、すぐ後の <script> が html に data-noah-appearance="light" を付けて、白い地にする。殻（components/noah-shell.tsx）が描かれた後は、殻が同じ印を今の値に合わせる。
const NOAH_FIRST_PAINT_STYLE = 'html,body{background:#080808;color-scheme:dark}'
  + 'html[data-noah-appearance="light"],html[data-noah-appearance="light"] body{background:#ffffff;color-scheme:light}';
// 表示の選び方の保存先の鍵。components/noah-appearance.tsx の key と同じ（あちらはブラウザ側の部品なので、ここから値として import できない。試験が同じ事を確かめる）。
const NOAH_APPEARANCE_STORAGE_KEY = 'noah-detail-theme';
const NOAH_FIRST_PAINT_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(NOAH_APPEARANCE_STORAGE_KEY)})==='light')document.documentElement.dataset.noahAppearance='light'}catch(e){}`;
// 棚が誰にでも開いている時だけ、ホームの最初の列（パッケージ）を出す（task 126 の 3.2。閉じている間は、ホームが棚を読みに行かない）。
// 続けて任せる Agent を開いている間だけ進める部品（作業票 290）は、殻の外のすぐ隣に置く。殻は scripts/web-security-evidence.mjs の測定の入力なので、触らない。
export default function Layout({children}:{children:React.ReactNode}) {return <><style dangerouslySetInnerHTML={{ __html: NOAH_FIRST_PAINT_STYLE }} /><script dangerouslySetInnerHTML={{ __html: NOAH_FIRST_PAINT_SCRIPT }} /><NoahLocaleProvider><NoahInteraction><NoahBrowserAccess><NoahShelfOpenProvider open={noahShelfOpenToPublic()}><NoahShell mode="public">{children}</NoahShell><NoahStandingPump /></NoahShelfOpenProvider></NoahBrowserAccess></NoahInteraction></NoahLocaleProvider></>;}
