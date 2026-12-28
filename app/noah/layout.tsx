import { NoahLocaleProvider } from '@/components/noah-route-locale';
import NoahShell from '@/components/noah-shell';
import { NoahInteraction } from '@/components/noah-interaction';
import type { Metadata, Viewport } from 'next';
import { NOAH_PUBLIC_ORIGIN } from '@/lib/noah-public-origin';
import NoahBrowserAccess from '@/components/noah-browser-access';
import { NoahShelfOpenProvider } from '@/components/noah-shelf-open';
import { noahShelfOpenToPublic } from '@/lib/noah-shelf-server';
import { NoahEraProvider } from '@/components/noah-era';
import { noahEraFirstPaintScript } from '@/lib/noah-era';
import { noahEraPaid, noahEraSplitOpen } from '@/lib/noah-era-server';
import { EveOneTapProvider } from '@/components/eve-one-tap';
import { eveOneTapConfigFor } from '@/lib/eve-one-tap-server';
import NoahStandingPump from '@/components/noah-standing-pump';
import { headers } from 'next/headers';
import { eveHomeOpenFor } from '@/lib/eve-home-server';
import { NoahEntryGate } from '@/components/os-home-gate';
import EyeGate from '@/components/eye-gate';
import { noahEyePublishOpen } from '@/lib/noah-eye-server';
// Noah の最初の見た目は暗い色。ブラウザの上の帯も同じ色にする（明るい表示を選んだ人は noah-shell が切り替える）。
export const viewport: Viewport = { themeColor: '#080808' };
export const metadata: Metadata = { metadataBase: new URL(NOAH_PUBLIC_ORIGIN), title: 'Noah — Agentストア', description: 'Agentを見つけ、仕事を任せ、成果を受け取る。あなたとAgentの仕事をNoahひとつで。', applicationName: 'Noah', appleWebApp: { capable: true, title: 'Noah' }, icons: { icon: { url: '/brand/noah-icon-v2.png', type: 'image/png' }, apple: '/brand/noah-icon-v2.png' } };
// 最初から暗い背景にする（docs/noah/spec-250-first-look.md の 4.1）。JavaScript が動く前の、最初の HTML の時点で効くように、
// 子より先に <style> を置く（href と precedence を付けない。そのままの場所に出て、Noah の頁を離れると一緒に外れる）。
// 明るい表示を選んだ人は、すぐ後の <script> が html に data-noah-appearance="light" を付けて、白い地にする。殻（components/noah-shell.tsx）が描かれた後は、殻が同じ印を今の値に合わせる。
const NOAH_FIRST_PAINT_STYLE = 'html,body{background:#080808;color-scheme:dark}'
  + 'html[data-noah-appearance="light"],html[data-noah-appearance="light"] body{background:#ffffff;color-scheme:light}'
  // 昭和の画面（作業票 280）は、明るい表示を選んだ人でも黒い地（後ろに置いて、明るい方に勝たせる）。印は、すぐ後の era の <script> が付ける。
  + 'html[data-noah-era="showa"],html[data-noah-era="showa"] body{background:#000000;color-scheme:dark}';
// 表示の選び方の保存先の鍵。components/noah-appearance.tsx の key と同じ（あちらはブラウザ側の部品なので、ここから値として import できない。試験が同じ事を確かめる）。
const NOAH_APPEARANCE_STORAGE_KEY = 'noah-detail-theme';
const NOAH_FIRST_PAINT_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(NOAH_APPEARANCE_STORAGE_KEY)})==='light')document.documentElement.dataset.noahAppearance='light'}catch(e){}`;
// 画面の時代（作業票 280）。切り替え NOAH_ERA_SPLIT が開いている時だけ、有料（eSIM の人。作業票 279 の読み方）でない人は昭和の画面。
// 閉じている間は、有料かを読まない（全員 2027）。読めない時は、無料として扱う。
async function NoahEraRoot({ splitOpen, children }: { splitOpen: boolean; children: React.ReactNode }) {
  const eraPaid = splitOpen ? await noahEraPaid() : false;
  return <><script dangerouslySetInnerHTML={{ __html: noahEraFirstPaintScript(splitOpen && !eraPaid) }} /><NoahEraProvider splitOpen={splitOpen} paid={eraPaid}>{children}</NoahEraProvider></>;
}
// 1 回押しで作る流れ（EVE_MAKE_ONE_TAP）。人を限っている時だけ、要求の見出しから本人を読む。
async function EveOneTapRoot({ children }: { children: React.ReactNode }) {
  const request = new Request('https://avoado.si/noah', { headers: await headers() });
  const [value, eveHome] = await Promise.all([eveOneTapConfigFor(async () => request), eveHomeOpenFor(request)]);
  return <EveOneTapProvider value={value}>{eveHome ? <NoahEntryGate>{children}</NoahEntryGate> : children}</EveOneTapProvider>;
}
// 棚が誰にでも開いている時だけ、ホームの最初の列（パッケージ）を出す（task 126 の 3.2。閉じている間は、ホームが棚を読みに行かない）。
// 続けて任せる Agent を開いている間だけ進める部品（作業票 290）は、殻の外のすぐ隣に置く。殻は scripts/web-security-evidence.mjs の測定の入力なので、触らない。
// Eye の門（作業票 304）も殻の外のすぐ隣。住所だけで決め、普通の住所（/noah・/noah/…・短い住所）では、何が保存されていても Eye を出さない。
// Eye が動くのは /eye/<普通の住所>（書き換えでこの殻の中に来る）だけ。設定 NOAH_EYE_PUBLISH が開いている時だけ、印 <meta name="noah-eye-publish"> を置き、門が公開中の変更を 1 回読む（Eye の本体は読まない）。
// 印は、非同期の部分（NoahEraRoot）より前の、いちばん先に置く（後から流れて来ると、門が読む時にまだ無い事がある）。
export default function Layout({children}:{children:React.ReactNode}) {return <>{noahEyePublishOpen() ? <meta name="noah-eye-publish" content="on" /> : null}<style dangerouslySetInnerHTML={{ __html: NOAH_FIRST_PAINT_STYLE }} /><script dangerouslySetInnerHTML={{ __html: NOAH_FIRST_PAINT_SCRIPT }} /><NoahEraRoot splitOpen={noahEraSplitOpen()}><NoahLocaleProvider><NoahInteraction><NoahBrowserAccess><NoahShelfOpenProvider open={noahShelfOpenToPublic()}><EveOneTapRoot><NoahShell mode="public">{children}</NoahShell><NoahStandingPump /><EyeGate /></EveOneTapRoot></NoahShelfOpenProvider></NoahBrowserAccess></NoahInteraction></NoahLocaleProvider></NoahEraRoot></>;}
