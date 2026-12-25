/**
 * Eye が頁そのものに足す CSS。Eye の時だけ <style id="eye-page-css"> として head に入れ、出る時に外す。
 * 帯（高さ 44px）の分だけ頁を下げる。隠した部品を消す。押せる所に指の形を出す。
 */
import { EYE_ICON_CSS } from './ops.ts';

export const EYE_PAGE_CSS = `html[data-eye] body{padding-top:44px}
html[data-eye-stick] header[data-public-navigation]{top:44px!important}
[data-eye-gone]{display:none!important}
${EYE_ICON_CSS}
html[data-eye-on] body{cursor:default}
@media(max-width:700px){html[data-eye-bar] body{padding-bottom:62svh!important}}
html[data-eye-on] body :is(a,button,summary,li[data-agent-pin-id] *,h1,h2,h3,h4,img,p,section,article){cursor:pointer!important}`;
