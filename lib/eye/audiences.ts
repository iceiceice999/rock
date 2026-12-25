/**
 * Eye の見る人ごとの言葉（扉の字・帯・最初の案内・案内の歩み・最後の案内）と、機能の印（dev）。
 * avokado: 開発者 2 人と会社の頁。日本語。作業票の道具あり。
 * salon: オンラインサロン（日本語の試してくれる人、約 100 人）。
 * guest: 鍵を受け取った招待の人。英語。見本（2026-12-13）の英語の文のまま。
 * html は、この file に書いた決まった文だけ（訪問者が打った文は入らない）。
 * {reach} は、Eye が「この人の変更がどこまで届くか」の文（lib/eye/strings.ts の reach.*。運営者・鍵を持つ人・どちらでもない人で違う）に置き換える。
 */
import type { EyeAudience } from './flag.ts';
import type { EyeLang } from './strings.ts';

export type EyeTourStep = { part?: 'howto' | 'card' | 'tabs'; act?: boolean; bar?: boolean; panel?: 'chg' | 'str' | 'spi'; next?: string; skip?: string; eye: string; h: string; html: string; mid?: boolean };
export type EyeAudienceText = {
  label: string;
  lang: EyeLang;
  dev: boolean;
  door: [string, string];
  strip: { title: string; chip: string; hint?: string };
  note: string;
  copied: string;
  welcome: EyeTourStep;
  steps: EyeTourStep[];
  closing: EyeTourStep;
};

const JA_STEPS: EyeTourStep[] = [
  { part: 'howto', eye: '1 / 5 · Noah がする事', h: '4 歩で使えます。', html: '<p>Agent を探す。つなぐ。仕事を頼む。結果を受け取る。</p><p class="fine">初めての人には、このカードが最初に出ます。</p>' },
  { part: 'card', eye: '2 / 5 · カード', h: 'カード 1 枚が、Agent 1 つです。', html: '<p>本番のサイトでは、カードを押すと Agent の詳細が開きます。何をするか、どこから来たか、つなぐボタンが出ます。</p>' },
  { part: 'tabs', eye: '3 / 5 · タブ', h: '困りごとで分けてあります。', html: '<p>お金と税、調べもの、暮らし。「困りごとから選ぶ」は、必要な事を聞いてから Agent をすすめます。</p>' },
  { part: 'card', act: true, next: '見せて', eye: '4 / 5 · 鍵を使う', h: 'このカードを押してください。', html: '<p>1 回押すと、開く代わりに、変えるためのバーが出ます。もう一度押すと、そのまま開きます。</p>' },
  { bar: true, part: 'card', eye: '4 / 5 · 鍵を使う', h: '押した所に、バーが出ます。', html: '<p>名前を変える、隠す、動かす。言葉で書いて頼む事もできます。右のファイル名は、この部分の元のコードです。</p><p>その先のページへ行く時は、いちばん上の「このページを開く」を選ぶか、同じ所をもう一度押してください。管理者ページのまま進みます。上の帯の「ページ」からも、ほかのページへ移れます。住所は /eye/… のままで、どのページでも変えられます。</p><p class="fine">「名前を変える」を試してください。打つたびに、表紙が描き直されます。</p>' },
  { panel: 'chg', eye: '5 / 5 · 全部残ります', h: '変えた物は、全部ここに残ります。', html: '<p>「変更」は、やった事の一覧と取り消しです。「構造」は、ページの作りです。「Spider」は、読むだけの見張りです。</p><p class="fine">{reach} ほかのページへ行っても、読み込み直しても残ります。</p>' },
];

/** 英語の案内（/eye）の最初の札に 1 つだけ置く、運営者のメニューへの入口（W-noah-eye-3・R-noah-eye-21）。画面の名前や数は書かない。
 * 行き先が中身を決める（運営者かは、サーバーが確かめる）。target="_top" は、Eye の本体がリンクを /eye/… へ直さず、頁を開き直すため。 */
const EYE_OPERATOR_LINK = '<p class="fine"><a href="/eye?for=avokado" target="_top" style="display:inline-flex;align-items:center;min-height:44px;color:inherit;text-decoration:underline">For operators</a></p>';
/** 同じ入口を、英語の入口の帯にもいつも出す（読み込み直して案内が出ない時も、1 回で届くように）。出す人は lib/eye/kit.ts が決める。
 * 入口の分だけ「出る」が画面の外へ押し出されないように、狭い幅では Spider の印を、中くらいの幅では札か、鍵の絵と案内のボタンをたたむ。360 px より狭い幅では、入る所が無いので出さない（最初の案内の中の入口を使う）。 */
export const EYE_OPERATOR_STRIP_LINK = '<a id="opLink" href="/eye?for=avokado" target="_top" style="display:inline-flex;align-items:center;justify-content:center;flex:0 1 auto;min-width:44px;min-height:44px;font-size:11px;line-height:1.15;text-align:center;color:inherit;text-decoration:underline">For operators</a>' +
  '<style>@media(max-width:359px){#opLink{display:none!important}}@media(min-width:360px) and (max-width:389px){.strip:has(#opLink:not([hidden])) #spMark{display:none}}@media(max-width:420px){.strip:has(#opLink:not([hidden])){gap:4px;padding-left:8px;padding-right:6px}}@media(min-width:521px) and (max-width:760px){.strip:has(#opLink:not([hidden])) .key,.strip:has(#opLink:not([hidden])) #bTour{display:none}}@media(min-width:761px) and (max-width:1100px){.strip:has(#opLink:not([hidden])) .chip{display:none}}</style>';

export const EYE_AUDIENCE_TEXT: Record<EyeAudience, EyeAudienceText> = {
  avokado: {
    label: 'avokado',
    lang: 'ja',
    dev: true,
    door: ['MASTER KEY', '押して入る'],
    strip: { title: '管理者ページ', chip: 'avokado' },
    note: '変えた物は、このブラウザの中だけに残ります。本番のサイト avoado.si は変わりません。「作業票としてコピー」を押すと、Codex や Opus に渡せる形になります。',
    copied: 'コピーしました。',
    welcome: { eye: '管理者ページ · avokado', h: 'Noah を、ここで直します。', next: '案内を見る', skip: '飛ばして始める',
      html: '<p>本物のホーム画面の上で、部分を押して変えます。名前・説明・並び・表示を、その場で試せます。</p><div class="why"><b>この画面の使い方</b><p>変えた物は「変更」に残ります。「作業票としてコピー」を押すと、元のコードのファイル名つきで、Codex や Opus に渡せる形になります。</p></div><p class="fine">{reach}</p>' },
    steps: JA_STEPS,
    closing: { eye: '準備ができました', h: '変えた物を、作業票にします。', next: '始める',
      html: '<p>「作業票としてコピー」を押して、Codex か Opus に渡してください。</p>' },
  },
  salon: {
    label: 'オンさろ',
    lang: 'ja',
    dev: false,
    door: ['MASTER KEY', '押して入る'],
    strip: { title: '管理者ページ', chip: '共有中' },
    note: '変えた物は、このブラウザの中だけに残ります。本番のサイト avoado.si は変わりません。送る時は、コピーして、サロンの投稿のコメントに貼ってください。',
    copied: 'コピーしました。サロンの投稿のコメントに貼ってください。',
    welcome: { eye: '管理者ページ · 共有中', h: 'Noah へようこそ。', next: '1 分の案内を見る', skip: '飛ばす',
      html: '<p>Noah は、AI Agent のストアです。Agent を選び、つなぎ、仕事を頼み、結果を受け取ります。会員登録は要りません。</p><div class="why"><b>なぜ鍵を渡すのか</b><p>迷う所や使いづらい所を、一緒に直したいからです。ここでは、どの部分も押して変えられます。変えた物を送ってもらえると、Noah を直す手がかりになります。</p></div><p class="fine">{reach}</p>' },
    steps: JA_STEPS,
    closing: { eye: '鍵は、あなたの物です', h: '見て回って、何でも変えてください。', next: '始める',
      html: '<p>全部取り消せます。</p><p class="fine">{reach}</p><p>変えた物を見せてもらえる時は、「変えた物をコピー」を押して、サロンの投稿のコメントに貼ってください。</p>' },
  },
  guest: {
    label: 'Guest',
    lang: 'en',
    dev: false,
    door: ['MASTER KEY', 'CLICK TO ENTER'],
    strip: { title: 'Admin view', chip: 'Shared with you', hint: 'Press a part to change it. Press it again to open it.' },
    note: 'To share edits from this browser, copy the list and paste it into your reply.',
    copied: 'Copied. Paste it into a reply to the email this link came in.',
    welcome: { eye: 'ADMIN VIEW · SHARED WITH YOU', h: 'This is Noah.', next: 'Take the 1-minute tour', skip: 'Skip',
      html: '<p>My co-founder and I are building a store for AI agents. Tell Noah what you need, find an agent, and give it a job.</p><div class="why"><b>Try your key</b><p>Pick a card. Choose “Rename” and give the agent a new name. Reload the page and you’ll still see your edit.</p></div><p class="fine">{reach}</p>' + EYE_OPERATOR_LINK },
    steps: [
      { part: 'howto', eye: '1 OF 5 · THE IDEA', h: 'Start with a problem.', html: '<p>“I need a place to stay in Kyoto next weekend.” That’s enough to start. You don’t need to know which agent to ask.</p>' },
      { part: 'card', eye: '2 OF 5 · A CARD', h: 'Each card is an agent.', html: '<p>Open a card to see what the agent does, who provides it, and where your request will go.</p>' },
      { part: 'tabs', eye: '3 OF 5 · FIND AN AGENT', h: 'Use your own words.', html: '<p>Choose a category or describe the task in your own words. Noah suggests agents that fit.</p>' },
      { part: 'card', act: true, next: 'Show me', eye: '4 OF 5 · USE THE KEY', h: 'Now press this card.', html: '<p>In the admin view, the first press opens a bar to change the part. Press it again to open it.</p>' },
      { bar: true, part: 'card', eye: '4 OF 5 · USE THE KEY', h: 'You can edit this card.', html: '<p>Choose <b>Rename</b> to change the name, or <b>Open this page</b> to edit the details inside. The file name tells you where to find this part in the source code.</p>' },
      { panel: 'chg', eye: '5 OF 5 · YOUR CHANGES', h: 'You can undo your edits.', html: '<p>Open <b>Changes</b> to review your edits or undo the last one. Open <b>Structure</b> to see how the page is built.</p><p class="fine">{reach}</p>' },
    ],
    closing: { eye: 'THE KEY IS YOURS', h: 'What would you change first?', next: 'Start exploring',
      html: '<p>Pick a card and try <b>Rename</b>. You can undo it in <b>Changes</b>.</p><p class="fine">{reach}</p>' },
  },
};
