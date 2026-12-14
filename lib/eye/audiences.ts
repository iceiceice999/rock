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
      html: '<p>本物のホーム画面の上で、部分を押して変えます。名前・説明・並び・表示を、その場で試せます。</p><div class="why"><b>この画面の使い方</b><p>変えた物は「変更」に残ります。「作業票としてコピー」を押すと、元のコードのファイル名つきで、Codex や Opus に渡せる形になります。</p></div><p class="fine">{reach}「変更」→「運転」から開始・停止すると、本番の収益Agentに反映されます。</p>' },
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
    note: 'Your changes stay in this browser. The live site at avoado.si does not change. To send them, copy and paste into a reply to the email this link came in.',
    copied: 'Copied. Paste it into a reply to the email this link came in.',
    welcome: { eye: 'ADMIN VIEW · SHARED WITH YOU', h: 'This is Noah.', next: 'Take the 1-minute tour', skip: 'Skip',
      html: '<p>Noah is a store for AI agents. A person picks an agent, connects it, gives it a job, and gets the result back.</p><p>I build Noah with my co-founder.</p><div class="why"><b>Why you have a key</b><p>A portfolio shows the finished front. I would rather open the back: what each part is, how it is built, and what happens when you change it. So I am sharing Noah&#8217;s admin view with you, the way I would with a teammate.</p></div><p class="fine">{reach}</p>' },
    steps: [
      { part: 'howto', eye: '1 OF 5 · WHAT NOAH DOES', h: 'Four steps. That is the product.', html: '<p>Find an agent. Connect it. Ask for a job. Receive the result.</p><p class="fine">A first-time visitor sees this card first.</p>' },
      { part: 'card', eye: '2 OF 5 · A CARD', h: 'Each card is one AI agent.', html: '<p>On the live site, pressing a card opens that agent: what it does, where it comes from, and a button to connect it.</p>' },
      { part: 'tabs', eye: '3 OF 5 · THE TABS', h: 'Sorted by the problem to solve.', html: '<p>Money and taxes, research, everyday life. &#8220;Start from a problem&#8221; asks what you need, then suggests agents.</p>' },
      { part: 'card', act: true, next: 'Show me', eye: '4 OF 5 · USE THE KEY', h: 'Now press this card.', html: '<p>In the admin view, the first press opens a bar to change the part. Press it again to open it.</p>' },
      { bar: true, part: 'card', eye: '4 OF 5 · USE THE KEY', h: 'A bar opens where you pressed.', html: '<p>Rename, hide or move the part. Or write what you want in plain words. The file name on the right is the source code behind this part.</p><p>To go to the page behind it, choose &#8220;Open this page&#8221; at the top of the bar, or press the part again. You stay in the admin view. The &#8220;Page&#8221; menu in the top strip goes to other pages. The address stays under /eye, so every page can be changed.</p><p class="fine">Try &#8220;Rename&#8221;. The cover is redrawn as you type.</p>' },
      { panel: 'chg', eye: '5 OF 5 · NOTHING IS HIDDEN', h: 'Every change is written down.', html: '<p><b>Changes</b> lists what you did and undoes it. <b>Structure</b> shows how the page is built. <b>Spider</b> is a read-only watch that counts every change.</p><p class="fine">{reach} They are kept when you go to another page or reload.</p>' },
    ],
    closing: { eye: 'THE KEY IS YOURS', h: 'Look around. Change anything.', next: 'Start exploring',
      html: '<p>Everything can be undone.</p><p class="fine">{reach}</p><p>If you would like me to see what you changed, press &#8220;Copy my changes&#8221; and reply to my email.</p>' },
  },
};
