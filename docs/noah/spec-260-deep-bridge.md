# spec-260 奥の入口の決まり（場所の一覧・たずね方・画面・拡張とのつなぎ）

2026-12-11 作成（Claude）。短い設計は [docs/services/noah-deep-bridge.md](../services/noah-deep-bridge.md)、考えた道筋は [仕組みの分析](deep-bridge-mechanisms-20261211.md)、作業票は [task 260](../../codex/tasks/260-noah-deep-bridge.md)。この文書は、式と数と文の正本である。作業票と食い違ったら、この文書が勝つ。**数は候補である（変えるのは本人）。**

## 0. 言葉

| 言葉 | 意味 |
| --- | --- |
| 場所 | 検索に出ない正規の資料がある所（国会会議録検索システムなど）。1 つの場所は、1 つの持ち主と 1 つの探し方を持つ |
| 届き方 | Noah がその場所にどう届くか。`direct`（その場で出す）・`extension`（拡張があれば、その場で出す）・`door`（言葉を入れた形で、検索の頁を開く）・`guide`（入口だけ案内する）の 4 つ |
| 接続口 | 1 つの場所への、決まったたずね方と読み方（URL を作る式と、返った物を読む式）。LLM を使わない |
| 探す言葉 | 本人の文から取り出した言葉。日本語の言葉と、英語の言葉を分けて持つ |
| 札 | 資料 1 件に付ける出どころの情報（場所・持ち主・変わらない番号・日付・取得日） |
| 渡し | 拡張や別の頁から、URL を使わずに文を渡す仕組み（`lib/noah-handoff.ts`） |

## 1. 場所の一覧（`lib/noah-deep-places.ts` の `NOAH_DEEP_PLACES`）

1 行が 1 つの場所。欄は `id`・`name`・`holder`（持ち主）・`kind`（種類）・`holds`（何がある所か）・`lang`（探す言葉の言語。`ja` か `en`）・`reach`（届き方）・`why`（その届き方の理由。画面にそのまま出す 1〜2 文）・`next`（その場で出すために要る事。無ければ `null`）・`door`（検索の頁の URL のひな形。`{q}` が 1 回だけ入る。無ければ `null`）・`doorChecked`（`result` ＝言葉が効いた結果の頁を確かめた / `shape` ＝URL の形だけ確かめた / `null`）・`home`（入口の URL）・`rules`（利用条件や仕様の頁の URL）・`credit`（画面に出す出典の表示。決まりが無ければ `null`）・`spacingMs`（同じ端末から続けてたずねる時に空ける時間）・`checkedAt`（確かめた日）・`maker`（作った人。今は全部「Noah（運営）」）。

| id | name | holder | kind | lang | reach | door（ひな形） | doorChecked | spacingMs |
| --- | --- | --- | --- | --- | --- | --- | --- | ---: |
| `egov-law` | e-Gov 法令検索 | デジタル庁 | law | ja | direct | — | — | 1000 |
| `kokkai` | 国会会議録検索システム | 国立国会図書館 | minutes | ja | direct | — | — | 3000 |
| `pubmed` | PubMed | 米国国立医学図書館 | paper | en | direct | `https://pubmed.ncbi.nlm.nih.gov/?term={q}` | result | 1000 |
| `crossref` | Crossref | Crossref | paper | en | direct | — | — | 1100 |
| `arxiv` | arXiv | コーネル大学 | paper | en | extension | `https://arxiv.org/search/?query={q}&searchtype=all` | result | 3000 |
| `cinii` | CiNii Research | 国立情報学研究所 | paper | ja | door | `https://cir.nii.ac.jp/all?q={q}` | shape | 0 |
| `jstage` | J-STAGE | 科学技術振興機構 | paper | ja | door | `https://www.jstage.jst.go.jp/result/global/-char/ja?globalSearchKey={q}` | result | 0 |
| `estat` | 政府統計の総合窓口（e-Stat） | 総務省統計局 | statistics | ja | door | `https://www.e-stat.go.jp/stat-search?page=1&query={q}` | result | 0 |
| `egov-data` | e-Gov データポータル | デジタル庁 | dataset | ja | door | `https://data.e-gov.go.jp/data/dataset?q={q}` | result | 0 |
| `ndl-search` | 国立国会図書館サーチ | 国立国会図書館 | library | ja | door | `https://ndlsearch.ndl.go.jp/search?cs=bib&keyword={q}` | result | 0 |
| `ndl-digital` | 国立国会図書館デジタルコレクション | 国立国会図書館 | library | ja | door | `https://dl.ndl.go.jp/search/searchResult?keyword={q}` | shape | 0 |
| `edinet` | EDINET | 金融庁 | filing | ja | guide | — | — | 0 |
| `courts` | 裁判例検索 | 最高裁判所 | court | ja | guide | — | — | 0 |
| `jplatpat` | 特許情報プラットフォーム（J-PlatPat） | 工業所有権情報・研修館 | patent | ja | guide | — | — | 0 |
| `kanpo` | 官報 | 国立印刷局 | gazette | ja | guide | — | — | 0 |
| `warp` | WARP（インターネット資料収集保存事業） | 国立国会図書館 | archive | ja | guide | — | — | 0 |

`home` と `rules`:

| id | home | rules |
| --- | --- | --- |
| `egov-law` | `https://laws.e-gov.go.jp/` | `https://laws.e-gov.go.jp/api/2/swagger-ui/` |
| `kokkai` | `https://kokkai.ndl.go.jp/` | `https://kokkai.ndl.go.jp/api.html` |
| `pubmed` | `https://pubmed.ncbi.nlm.nih.gov/` | `https://www.ncbi.nlm.nih.gov/books/NBK25497/` |
| `crossref` | `https://search.crossref.org/` | `https://www.crossref.org/documentation/retrieve-metadata/rest-api/` |
| `arxiv` | `https://arxiv.org/` | `https://info.arxiv.org/help/api/tou.html` |
| `cinii` | `https://cir.nii.ac.jp/` | `https://support.nii.ac.jp/ja/cinii/api/developer` |
| `jstage` | `https://www.jstage.jst.go.jp/` | `https://www.jstage.jst.go.jp/static/pages/WebAPI/-char/ja` |
| `estat` | `https://www.e-stat.go.jp/` | `https://www.e-stat.go.jp/api/terms-of-use` |
| `egov-data` | `https://data.e-gov.go.jp/` | `https://data.e-gov.go.jp/` |
| `ndl-search` | `https://ndlsearch.ndl.go.jp/` | `https://ndlsearch.ndl.go.jp/help/api` |
| `ndl-digital` | `https://dl.ndl.go.jp/` | `https://www.ndl.go.jp/use/digital_transmission/individuals_index` |
| `edinet` | `https://disclosure2.edinet-fsa.go.jp/` | `https://disclosure2.edinet-fsa.go.jp/` |
| `courts` | `https://www.courts.go.jp/hanrei/search1/index.html` | `https://www.courts.go.jp/hanrei/search1/index.html` |
| `jplatpat` | `https://www.j-platpat.inpit.go.jp/` | `https://www.j-platpat.inpit.go.jp/` |
| `kanpo` | `https://www.kanpo.go.jp/` | `https://www.kanpo.go.jp/` |
| `warp` | `https://warp.ndl.go.jp/` | `https://warp.ndl.go.jp/` |

`holds`・`why`・`next`（画面にそのまま出す文。この文のまま書く）:

| id | holds | why | next |
| --- | --- | --- | --- |
| `egov-law` | 今の法律・政令・省令の条文 | 法令 API（Version 2）は、登録なしで使えます。 | — |
| `kokkai` | 国会の本会議と委員会の、全部の発言 | 検索用 API は、手続きなしで使えます。続けてたずねる時は、数秒空ける決まりです。発言の著作権は発言した人にあるので、短い抜粋と、元の頁へのリンクだけを出します。 | — |
| `pubmed` | 医学と生命科学の論文の目録 | 公開の口は、鍵なしで使えます。探す言葉は英語です。 | — |
| `crossref` | 全部の分野の論文と本の目録 | 公開の口は、鍵なしで使えます。1 秒に 1 回までです。探す言葉は英語です。 | — |
| `arxiv` | 物理・数学・計算機科学などの、査読の前の論文 | 公開の口は鍵なしで使えますが、ブラウザーの頁からは直接呼べません。拡張機能があれば、この場で出せます。3 秒に 1 回までの決まりです。 | — |
| `cinii` | 日本の論文・本・研究データの目録 | API は、開発者の登録と ID が要ります。会社で使う時は、先にメールで連絡する決まりです。 | 本人が、開発者の登録をする（会社で使う事を、先にメールで伝える） |
| `jstage` | 日本の学会誌の論文 | API は、会社が使う時は、有料でも無料でも、申請と承認が要ります。 | 本人が、営利利用の申請をする |
| `estat` | 国の統計の表 | API は、利用の登録とアプリケーション ID が要ります。ID は他の人に渡せない決まりなので、端末には置けません。 | 本人が、利用の登録をする。その後、サーバーを通る形の設計が要る |
| `egov-data` | 国の機関が公開しているデータの目録 | ブラウザーの頁からは直接呼べないので、検索の頁を開きます。 | — |
| `ndl-search` | 国立国会図書館と、全国の図書館・文書館の目録 | API は、会社が使う時は利用の申請が要ります。続けて使う時は、連絡も要ります。 | 本人が、API 利用申請フォームから申請する |
| `ndl-digital` | 国立国会図書館がデジタルにした本・雑誌 | 2026-12-04 に約 52 万点が送信の対象に加わり、対象は約 278 万点になりました。本文を読めるのは、本登録をした、日本に住む本人です。Noah は本文を集めません。 | —（本人が、自分の登録で読む） |
| `edinet` | 上場会社などの有価証券報告書 | 言葉を入れた形では開けない場所です。入口を開いて、会社の名前で探してください。 | — |
| `courts` | 裁判所が公開している判決 | 言葉を入れた形では開けない場所です。入口を開いて、言葉を入れてください。 | — |
| `jplatpat` | 特許・実用新案・意匠・商標の公報 | 言葉を入れた形では開けない場所です。入口を開いて、言葉を入れてください。 | — |
| `kanpo` | 国が出す公の知らせ（法律の公布など） | 言葉を入れた形では開けない場所です。入口を開いて、日付や言葉で探してください。 | — |
| `warp` | 国や自治体のサイトの、過去の姿 | 消えた頁や、書き換わる前の頁を探せる所です。入口を開いて、機関の名前や URL で探してください。 | — |

`credit` は、今は全部 `null`（その場で出す 4 つの場所に、決まった表示の文の決まりは見つからなかった。場所の名前と持ち主を、資料ごとの札に必ず出す）。申請が通って「その場で出す」に上げる時に、J-STAGE は「Powered by J-STAGE」（リンク付き）、e-Stat は公式が決めた表示、国立国会図書館サーチは「API を使っている事の明記」を入れる。

種類の並び（`NOAH_DEEP_KIND_ORDER`）と呼び名（`NOAH_DEEP_KIND_LABEL`）: law「法令」→ minutes「国会の発言」→ paper「論文」→ statistics「統計」→ dataset「国のデータ」→ library「図書館」→ filing「会社の届け出」→ court「判決」→ patent「特許」→ gazette「官報」→ archive「保存された頁」。画面は、この順に場所を並べる。同じ種類の中は、上の表の順。

深さの段（`NOAH_DEEP_LADDER`。画面にそのまま出す）:

| depth | name | note | noah |
| ---: | --- | --- | --- |
| 0 | 表 | 検索や SNS に出てくる所。あなたが持ってきた文は、ここにあります。 | `start` |
| 1 | 閉じた集まり | 招待やリンクが要る所。Noah は入りません。 | `no` |
| 2 | 検索に出ない正規の場所 | 図書館・統計・議事録・法令・論文。Noah が届くのは、ここです。 | `reach` |
| 3 | 専用のソフトが要る所 | Tor でしか開けない所。Noah は巡回しません。 | `no` |

## 2. 探す言葉（`lib/noah-deep-terms.ts`）

通信も保存も時計もしない。同じ文からは、同じ言葉が出る。

定数: `NOAH_DEEP_TEXT_MAX = 2000`（入力の字数）、`NOAH_DEEP_JA_TERMS = 3`、`NOAH_DEEP_LATIN_TERMS = 4`、`NOAH_DEEP_CHIPS = 12`（画面に出す候補の数）、`NOAH_DEEP_TERM_MAX = 40`（1 つの言葉の長さ）。

1. **整える（`noahDeepClean`）**: 文字列でなければ空。NFKC。制御文字は空白にする。続く空白は 1 つにする。前後の空白を取る。字（コードポイント）で 2,000 までに切る。
2. **URL を抜く**: `http://`・`https://` で始まる所を、空白・かぎかっこ・丸かっこ・引用符・「、」「。」の手前まで取る。末尾の句読点を落とす。`new URL` で読めない物、名前やパスワードが入った物は捨てる。`#` より後ろは落とす。3 つまで `urls` に入れ、文からは消す。
3. **宛名と記号を抜く**: `@` と英数字・下線の続き（宛名）を消す。`#`・`＃` は記号だけを消し、言葉は残す。
4. **かぎかっこの中**: 「」『』と、英語の引用符（" " と “ ”）の中の 2〜20 字（英語は 40 字まで、間の空白 1 つは可）を、`quoted: true` の候補にする。日本語の候補は、空白を含まない物だけ。
5. **日本語の語**（漢字の並びと、かなが混ざる名詞）。語に分ける関数（下の 8）が使える時と、使えない時で、やり方が違う。
   - **使える時**: 文（URL と宛名を抜いた後の全体）を語に分け、語を 3 つに分ける。
     - 漢字の語: 漢字（と「々」）だけの語。
     - かな混じりの語: 漢字で始まり、漢字が 2 字以上あり、ひらがなを含み、ほかの字を含まない、3〜10 字の語（「賃上げ」「子育て」「引き上げ」「見直し」「取り組み」「受け入れ」）。そのまま、普通の候補にする。
     - それ以外（ひらがなだけの語、漢字 1 字とかなの語「続く」「下がり」「増える」、記号など）: 候補にしない。
   - 漢字の語が、間に何も挟まずに続く所を、1 つの**漢字の並び**にする。並びの最後の語が、漢字 1 字で、「後ろに付く字」でなく、すぐ後ろの語が**送りがな**の時は、その 1 字を並びから外す（「賃金」「上」「が」「ら」「ない」→「賃金」。動詞の頭の字のため）。送りがな ＝ ひらがな 1 字の語で、下の「送りがなの始まりの字」のどれか（「続」「け」、「振」「れ」、「買」「っ」）。または、「が」の語で、その次の語が「るりっられろ」のどれか 1 字の語（「上」「が」「ら」、「下」「が」「っ」）。助詞の前の 1 字は外さない（「保険」「証」「の」→「保険証」、「東京」「都」「の」→「東京都」、「最高」「裁」「が」「判断」→「最高裁」、「保険」「証」「って」→「保険証」）。
   - **数字のすぐ後ろ**: 並びのすぐ前の語が数字（`0`〜`9` で始まり、数字と `.` `,` だけの語）の時は、並びの頭から、「数える字」だけでできた語を外す（「10」「万」「円」→ 残らない、「2024」「年度」「予算」→「予算」、「30」「代」「女性」→「女性」、「500」「円」「徴収」→「徴収」、「18」「歳」「選挙」「権」→「選挙権」）。かな混じりの語も、すぐ前の語が数字で、頭の字が数える字の時は、候補にしない（「1」「人当たり」）。数える字: 万・億・兆・千・百・十・円・年・月・日・時・分・秒・人・件・個・本・枚・回・歳・才・代・割・倍・台・点・度・間・前・後・目・位・号・条・項・名・社・校・票・週・世・紀・期・次・類・種・級・等・型・生。漢数字の後ろは、外さない（「三権分立」「一般」のように、漢数字で始まる言葉があるため）。
   - **使えない時**: 漢字（と「々」）が 2 字以上続く所を、漢字の並びにする。並びが 3 字以上で、すぐ後ろが送りがなの始まり（「るくいってたられめけきちりみびぎんわうえおげごろじぐむぶつぬず」のどれか、または「が」の後ろに「るりっられろ」のどれか）の時は、最後の 1 字を外す（「人口減少続く」→「人口減少」、「年々下がり」→「年々」）。並びのすぐ前の字が数字（`0`〜`9`）の時は、先に、並びの頭から、数える字を 1 字ずつ外す（「2024年度予算」→「予算」、「30代女性」→「女性」）。外した後に 2 字に足りない並びは、候補にしない。かな混じりの語と、部分の候補は、作らない。
   - 漢字の並びの扱い（どちらの時も同じ）:
     - 2〜10 字は、**そのまま 1 つの候補**にする（本人が書いた形のまま。「個人情報保護委員会」「合計特殊出生率」のような名前は、分けると別の物が当たるため）。
     - 5〜10 字で、語に分ける関数が使える時は、加えて、並びの中の語を**部分の候補**（`part: true`）にする。1 字の語が「後ろに付く字」なら、前の語に付ける（「投票」＋「率」→「投票率」）。2 字以上の語だけ。部分の候補は、自動では選ばない（画面の「ほかの候補」に出て、本人が押すと足される）。同じ言葉が、文の別の所に普通の候補としてある時は、普通の候補だけを残す。
     - 11 字以上は、そのままでは候補にしない。並びの中の語（後ろに付く字を付ける。2 字以上）を、普通の候補にする。語に分ける関数が使えない時は、前から 4 字ずつに切る（最後が 1 字なら、前の語に付ける）。
   - 後ろに付く字: 率・化・性・法・者・税・費・額・数・量・制・権・庁・省・局・党・案・論・学・力・病・症・薬・業・界・国・県・市・区・町・村・料・金・式・型・用・感・観・会・層・人・員・所・品・書・機・器・値。
   - 漢字の並びの端から、数えない言葉を削る事は、しない（「日本経済」は「日本経済」のまま）。
   - 2026-12-11 に Node 22（ICU 78）で確かめた分かれ方:「少子化対策」→ 少子化・対策、「年代別投票率」→ 年代・別・投票・率、「個人情報保護委員会」→ 個人・情報・保護・委員・会、「賃上げを求める」→ 賃上げ・を・求める、「人口減少続く地方」→ 人口・減少・続く・地方、「賃金上がらない」→ 賃金・上・が・ら・ない、「子育て支援金」→ 子育て・支援・金、「マイナ保険証のトラブル」→ マイ・ナ・保険・証・の・トラブル、「東京都の」→ 東京・都・の、「最高裁が判断した」→ 最高・裁・が・判断・した、「2024年度予算」→ 2024・年度・予算、「30代女性の」→ 30・代・女性・の、「給付金10万円を」→ 給付・金・10・万・円・を、「税収上振れ」→ 税収・上・振・れ（名詞は「税収上振れ」、活用する動詞は既存の分け方）。端末で分かれ方が少し違う事があるので、画面は、言葉を本人が外す・足す事ができる形にする。
   - 取れない言葉（分かっている限界）: ひらがなだけの名詞（「がん」「こども」「いじめ」）は、候補にならない。本人が「言葉を足す」で足す。
6. **カタカナの続き**（長音「ー」を含めて 2 字以上。カタカナの字が 1 つは要る）: 続けて漢字の語があり、合わせて 10 字以内なら一語にする（「マイナ保険証」「インボイス制度」）。それ以外ではカタカナの続き自体を候補にする。
7. **英語の語**（英字で始まり、英数字と、間の `-`・`+`・`.`・`'` を含んでよい。2 字以上）: 候補。大文字と小文字は、最初に出た形を残し、同じ語かどうかは小文字で比べる。数字だけの物は取らない。
8. **語に分ける関数（`noahDeepSegmenter`）**: 形は `(text: string) => string[] | null`。文の全体を受け取り、語の配列（つなげると、元の文に戻る）を返す。`Intl.Segmenter` があれば `new Intl.Segmenter('ja', { granularity: 'word' })` で分ける関数を返す。無ければ `null`。`noahDeepRead` は、`options.segment` が `undefined` の時だけ、これを使う（`null` を渡すと、使わない。試験で、端末の違いを消すため）。関数が例外を投げた・配列でない物を返した・文字列でない物や空の文字列が入っている・つなげても元の文に戻らない時は、「使えない時」のやり方にする。
9. **数えない言葉**: ひらがなだけの語は候補にしない。次の語は候補にしない（`NOAH_DEEP_STOP_JA`）: 日本・今日・明日・昨日・今年・去年・来年・最近・年々・本当・自分・人間・世界・問題・場合・必要・可能・以上・以下・時間・情報・結果・理由・意味・方法・関係・状況・全部・一部・一番・普通・簡単・大事・大変・最高・最悪・絶対・意見・記事・投稿・動画・画像・写真・拡散・話題・速報・衝撃・悲報・朗報・草・笑・政府・国民・発表・判明・指摘・懸念・議論・検討・方針・対応・影響・現在・今後・今回・事実・真実・実際・当然・結局・無理・未満・以内・以降・以前・程度・前後・ニュース・ツイート・マジ・デマ・賛成・反対・支持・擁護・批判。最後の 5 つは、立場の言葉である。立場の言葉で探すと、片方の立場の資料だけが集まるので、話題の言葉だけで探す。英語は、the・and・for・with・that・this・from・are・was・were・you・your・not・but・have・has・had・will・can・its・it's・they・them・their・what・when・where・which・who・how・why・about・into・than・then・there・here・just・more・most・some・any・all・our・out・over・also・been・being・http・https・www・com・jp・org・net・html・is・to・of・in・on・at・by・as・an・or・if・it・be・do・no・so・we・he・she・his・her・him・my・me・us・am・would・could・should・does・did・these・those・such・very・only・other・may・might・must・shall・each・both・between・after・before・under・because・while・during・without・within・against・through・up・down・off・too・own・same・few・nor・yet・via・per・according（`NOAH_DEEP_STOP_LATIN`。小文字で比べる）。ただし、全部が大文字の語（英大文字で始まり、英大文字・数字・`-` だけの、2 字以上の語。`WHO`・`IT`・`US`）は、数えない言葉に当たっても候補にする（略語のため）。
10. **候補の並び**: かぎかっこの中の物を先に（出た順）。その後は、普通の候補を、出た回数の多い順、同じなら先に出た順。最後に、部分の候補（出た順）。同じ言葉は 1 回だけ。全部で 12 個まで。
11. **選ぶ（`noahDeepPick(candidates, removed, added)`）**: 本人が足した言葉（`added`。`noahDeepTermOk` に通った物。漢字・かなを含めば日本語、そうでなければ英語）を先に、その後に、部分の候補でない候補を並び順に入れる。本人が外した言葉（`removed`）は入れない。日本語は 3 つまで、英語は 4 つまで。
12. **本人が足す言葉（`noahDeepTermOk`）**: 文字列。NFKC して前後の空白を取った後、1〜40 字。改行・制御文字・`://` を含まない。

返す形: `noahDeepRead(raw, options) → { text, urls, candidates: { text, script: 'ja' | 'latin', quoted, part, count, at }[], terms: { ja: string[], latin: string[] } }`。`terms` は、`removed` も `added` も無い時の `noahDeepPick` の答え。

## 3. 届き方を決める（`noahDeepPlan(terms, { extension })`）

場所ごとに 1 行を、1 章の種類の並びで返す。`{ place, action, doorUrl }`。

- 送る言葉（`noahDeepQuery(place, terms)`）: 場所の `lang` が `ja` なら、日本語の言葉に続けて、英語の言葉を足す。合わせて 3 つまで（同じ言葉は 1 回）。日本語の文の中の英字は、「AI」「WHO」「ChatGPT」のように、名前や略語である事が多いためである（2026-12-11 に確かめた: 国会会議録は、半角の「AI 規制」でも全角の「ＡＩ 規制」でも、同じ 1,441 件を返す）。`en` なら、英語の言葉だけ（4 つまで）。英語の場所には、日本語の言葉を送らない。`q` は、送る言葉を空白でつないだ物。
- `direct`: 送る言葉があれば `ask`。無ければ `needs-terms`（日本語の場所は「探す言葉が要ります」、英語の場所は「英語の言葉が要ります」）。
- `extension`: 拡張があり、言葉があれば `ask-extension`。拡張が無く、言葉があれば `door`。言葉が無ければ `needs-terms`。
- `door`: `q` があれば `door`（`doorUrl` は、ひな形の `{q}` を `encodeURIComponent(q)` に置き換えた物）。無ければ `needs-terms`。
- `guide`: いつも `guide`（`doorUrl` は `null`。画面は `home` を開く）。

`noahDeepDoorUrl(place, terms)` は、`https:` で始まり、ひな形に `{q}` がちょうど 1 回ある時だけ URL を返す。

### 3.1 本人が足す場所（2026-12-25、R-noah-deep-07・R-noah-deep-03）

- `noahDeepOwnPlace({ name, url })`: 名前（1〜40 字）と、`{q}` が 1 回だけ入った検索の頁の URL（500 字まで。候補）を受ける。https だけ。端末の中・家の中のネットワークを指す番地、名前とパスワードが入った URL、`.onion`、`{q}` が host に入る形は断り、理由を 1 文で返す。
- 届き方は「検索の頁を開く」だけ。本人が押した時だけ、新しいタブで開く。たずね役（5 章）には渡さないので、送る相手の決まりは変わらない。
- 置き場は、この端末の `localStorage`（鍵 `noah-deep-own-places-v1`。`lib/noah-deep-own.ts`）。名前と URL の形だけを置く。20 個まで（候補）。探した言葉は置かない。置き場が使えない端末では、画面を開いている間だけ覚える。
- 「検索の頁を開く」形は、言葉を相手の場所の URL に入れて開く。相手の場所と、本人のブラウザの履歴には残るので、開くボタンの近くに「探した言葉は、相手の場所と、このブラウザの履歴には残ります。Noah には残りません」と出す。一覧の場所（`door`）と、たずねるのに失敗した後のリンクにも、同じ文を出す。
- 名前が指す先（DNS）が家の中かどうかは、頁からは確かめられない。開くのは本人の操作だけなので、Noah からの通信にはならない。

## 4. 接続口（`lib/noah-deep-connectors.ts`）

通信はしない（URL を作る式と、返った文を読む式だけ）。通信は 5 章のたずね役が行う。`NOAH_DEEP_PER_PLACE = 5`（1 つの場所から出す数）。

資料 1 件の形（`NoahDeepRecord`）: `place`（場所の id）・`kind`・`title`（160 字まで）・`by`（発言した人・書いた人。80 字まで。無ければ `null`）・`where`（会議・掲載誌・法令の番号。120 字まで。無ければ `null`）・`date`（`YYYY-MM-DD`・`YYYY-MM`・`YYYY` のどれか。無ければ `null`）・`excerpt`（140 字まで。無ければ `null`）・`url`（元の頁。`https:` で、その場所の `linkHosts` にある host だけ）・`ref`（変わらない番号。120 字まで）。

共通の式:

- `noahDeepPlain(value, max)`: 文字列でなければ空。`<` から `>` までを消す。`&amp;`・`&lt;`・`&gt;`・`&quot;`・`&#39;`・`&apos;` を字に戻す（戻すのは 1 回だけ。戻した後の `<` `>` は、そのまま字として残る。画面は文字としてだけ出すので、タグにはならない）。制御文字と改行を空白にし、続く空白を 1 つにし、前後を取り、字で `max` までに切る。
- `noahDeepExcerpt(text, terms, max = 140)`: `noahDeepPlain` した文の中で、言葉のどれかが最初に出る所を探す。その 50 字前から `max` 字を取り、前を切った時は頭に「…」、後ろを切った時は末尾に「…」を付ける（「…」も `max` の内）。言葉が 1 つも無ければ、頭から取る。
- `noahDeepLinkOk(url, hosts)`: `new URL` で読め、`https:`、host が `hosts` にあり、名前とパスワードが無い。
- 失敗の型: `NoahDeepStatusError`（2xx でない。`status` を持つ）、`NoahDeepShapeError`（JSON や XML として読めない・要る欄が無い）。1 件だけ形が違う時は、その 1 件を飛ばす。全体の形が違う時だけ `NoahDeepShapeError`。

### 4.1 `kokkai`（hosts: `kokkai.ndl.go.jp`、linkHosts: `kokkai.ndl.go.jp`）

- たずねる URL: `https://kokkai.ndl.go.jp/api/speech?any=<言葉を半角の空白でつないで encodeURIComponent>&maximumRecords=5&recordPacking=json`。空白でつなぐと、全部を含む発言だけが返る（2026-12-11 に確かめた: 「少子化」21,859 件 →「少子化 出生率」2,137 件）。
- 返る形（2026-12-11 の実際の応答。見本は `tests/fixtures/noah-deep/kokkai-speech.json`）: `{ numberOfRecords, numberOfReturn, startRecord, nextRecordPosition, speechRecord: [{ speechID, issueID, session, nameOfHouse, nameOfMeeting, issue, date, speechOrder, speaker, speakerGroup, speakerPosition, speech, speechURL, meetingURL, … }] }`。0 件の時は `speechRecord` が無い（`kokkai-empty.json`）。
- 読み方: `numberOfRecords` が数でなければ `NoahDeepShapeError`。`speechRecord` が無ければ 0 件。`speaker` が「会議録情報」の物は飛ばす（会議の頭の記録で、発言ではない）。
  - `title` = `nameOfHouse` ＋ 空白 ＋ `nameOfMeeting` ＋ 空白 ＋ `issue`
  - `by` = `speaker`。`speakerPosition` があれば「（役職）」、無くて `speakerGroup` があれば「（会派）」を後ろに付ける
  - `where` = `session` が数なら「第 N 回国会」
  - `date` = `date`（`YYYY-MM-DD` の形の時だけ）
  - `excerpt` = `speech` の頭の「○…　」（発言者の印。最初の全角の空白まで）を取ってから、`noahDeepExcerpt`
  - `url` = `speechURL`、`ref` = `speechID`
- 並びは、相手が返した順（新しい順）のまま。

### 4.2 `egov-law`（hosts: `laws.e-gov.go.jp`、linkHosts: `laws.e-gov.go.jp`）

- たずねる URL: `https://laws.e-gov.go.jp/api/2/keyword?keyword=<言葉を空白でつないで encodeURIComponent>&limit=5`。空白でつなぐと、全部を含む条文だけが返る（「少子化」113 件 →「少子化 対策」34 件）。
- 返る形（見本 `egov-keyword.json`）: `{ total_count, sentence_count, next_offset, items: [{ law_info: { law_id, law_num, promulgation_date, … }, revision_info: { law_revision_id, law_title, amendment_enforcement_date, … }, sentences: [{ position, text }] }] }`。`text` には、当たった言葉を囲む `<span>` が入る。
- **0 件の時は、HTTP 404 で `{"code":"404001","message":"取得結果が０件です。"}` が返る**（見本 `egov-empty.json`）。これは 0 件として扱う。ほかの 404 は `NoahDeepStatusError`。
- 読み方: `items` が配列でなければ `NoahDeepShapeError`。
  - `title` = `revision_info.law_title`、`by` = `null`、`where` = `law_info.law_num`
  - `date` = `revision_info.amendment_enforcement_date`、無ければ `law_info.promulgation_date`
  - `excerpt` = `sentences[0].text` を `noahDeepPlain`（140 字まで）
  - `url` = `https://laws.e-gov.go.jp/law/<law_id>`（`law_id` は、英大文字と数字が 10〜20 字の時だけ）、`ref` = `revision_info.law_revision_id`

### 4.3 `pubmed`（hosts: `eutils.ncbi.nlm.nih.gov`、linkHosts: `pubmed.ncbi.nlm.nih.gov`）

2 回たずねる（番号を探す → 番号の中身を読む）。

- 1 回目: `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=5&sort=relevance&term=<英語の言葉を空白でつないで encodeURIComponent>`。返る形（見本 `pubmed-esearch.json`）: `{ esearchresult: { count, idlist: ["38484753", …] } }`。`esearchresult` が無ければ `NoahDeepShapeError`。番号は数字 1〜10 桁の物だけ、5 つまで。0 個なら 0 件（2 回目はたずねない）。
- 2 回目: `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=<番号をコンマでつなぐ>`。返る形（見本 `pubmed-esummary.json`）: `{ result: { uids: […], "<番号>": { uid, pubdate, source, fulljournalname, authors: [{ name }], title } } }`。
- 読み方: 1 回目の番号の順に。
  - `title` = `title`、`by` = `authors[0].name`（2 人以上なら後ろに「 ほか」）、`where` = `fulljournalname`、無ければ `source`
  - `date` = `noahDeepPubmedDate(pubdate)`:「2024 May 18」→ `2024-05-18`、「2024 May」→ `2024-05`、「2024」→ `2024`、「2024 Spring」「2024 Jan-Feb」のように月が読めない時 → `2024`、年が読めない時 → `null`
  - `excerpt` = `null`、`url` = `https://pubmed.ncbi.nlm.nih.gov/<番号>/`、`ref` = `PMID:<番号>`

### 4.4 `crossref`（hosts: `api.crossref.org`、linkHosts: `doi.org`）

- たずねる URL: `https://api.crossref.org/works?rows=5&select=DOI,title,author,issued,container-title,type,URL,publisher&query.bibliographic=<英語の言葉を空白でつないで encodeURIComponent>`。
- 返る形（見本 `crossref-works.json`）: `{ status: "ok", message: { items: [{ DOI, title: [..], author: [{ given, family }], issued: { "date-parts": [[2008, 1, 1]] }, "container-title": [..], publisher }] } }`。`issued` が `[[null]]` の物がある。
- 読み方: `message.items` が配列でなければ `NoahDeepShapeError`。`DOI` が `10.` ＋ 数字 4〜9 桁 ＋ `/` ＋ 空白・引用符・山かっこを含まない字、の形の物だけ。
  - `title` = `title[0]`、`by` = `author[0]` の `family` と `given`（空白でつなぐ。2 人以上なら「 ほか」）、`where` = `container-title[0]`、無ければ `publisher`
  - `date` = `date-parts[0]` を、数である所まで読む（`[2008,1,1]` → `2008-01-01`、`[2008]` → `2008`、`[null]` → `null`）
  - `excerpt` = `null`、`url` = `https://doi.org/` ＋ DOI（`/` で分け、各部分を `encodeURIComponent`）、`ref` = `doi:<DOI>`

### 4.5 `arxiv`（hosts: `export.arxiv.org`、linkHosts: `arxiv.org`。拡張がたずねる）

- たずねる URL: `https://export.arxiv.org/api/query?start=0&max_results=5&search_query=<式を encodeURIComponent>`。式は、言葉ごとに `all:言葉`（空白を含む言葉は `all:"…"`）を作り、` AND ` でつなぐ。言葉からは `"` と `:` を消す。
- 返る形（Atom の XML。見本 `arxiv-query.xml`）: `<feed>` の中に `<entry>` が並ぶ。`<id>http://arxiv.org/abs/2201.05272v1</id>`・`<title>`・`<summary>`・`<published>2022-01-14T01:40:23Z</published>`・`<author><name>…</name></author>`。
- 読み方: `<feed` が無ければ `NoahDeepShapeError`。XML の読み取りは、正規表現で `<entry>` ごとに切って読む（拡張の裏側では、ブラウザーの XML の読み取り機が使えないため）。`<id>` が `http(s)://arxiv.org/abs/<番号>` の形の物だけ。
  - `title` = `<title>`、`by` = 最初の `<name>`（2 人以上なら「 ほか」）、`where` = `null`、`date` = `<published>` の頭 10 字
  - `excerpt` = `<summary>` を `noahDeepPlain`（140 字まで）、`url` = `https://arxiv.org/abs/<番号>`、`ref` = `arXiv:<番号>`

### 4.6 保存された写し（Wayback Machine。hosts: `archive.org`）

本人が貼った文に URL があり、本人が「保存された写しを探す」を押した時だけ、たずねる（押すと、その URL が Internet Archive に送られる。押す前に、その事を画面に書く）。

- たずねる URL: `https://archive.org/wayback/available?url=<その URL を encodeURIComponent>`。
- 返る形（見本 `wayback-available.json`）: `{ archived_snapshots: { closest: { available: true, status: "200", url: "http://web.archive.org/web/20261202215952/https://www.stat.go.jp/", timestamp: "20261202215952" } } }`。写しが無い時は `archived_snapshots` が空。
- 読み方: `available` が `true`、`status` が `"200"`、`url` が `http(s)://web.archive.org/web/<14 桁>/…` の時だけ、`{ url: https にした物, date: 14 桁の頭 8 桁を YYYY-MM-DD にした物 }`。それ以外は `null`。
- 「今の姿を保存する」は、`https://web.archive.org/save/<その URL>` を新しいタブで開くだけ（Noah は送らない。本人が、開いた頁で決める）。

## 5. たずね役（`lib/noah-deep-run.ts`）

`noahDeepRunner({ fetch, now, sleep })` が、`ask(placeId, terms)` と `wayback(pageUrl)` を持つ物を返す。時計と待ちは、呼ぶ側が渡す（試験で偽物に替える）。

定数: `NOAH_DEEP_TIMEOUT_MS = 8000`、`NOAH_DEEP_BODY_MAX = 512 * 1024`、`NOAH_DEEP_CACHE_MS = 600_000`、`NOAH_DEEP_CACHE_MAX = 30`。

決まり:

1. **送る相手**: 接続口の `hosts` にある host で、`https:` で、名前とパスワードが無い URL だけ。それ以外は送らず、`blocked` で失敗にする。
2. **送り方**: `GET`。`redirect: 'error'`（転送を追わない）、`credentials: 'omit'`、`referrerPolicy: 'no-referrer'`、`mode: 'cors'`。付けるヘッダーは `Accept` だけ（ほかを付けると、ブラウザーが先に確かめの通信をして、相手の負担が増える）。
3. **間隔**: 同じ場所への次の通信は、前の通信が**終わってから**、その場所の `spacingMs` を空ける。同じ場所への通信は、同時に 1 本だけ（前が終わるまで待つ）。違う場所どうしは、同時に進めてよい。
4. **打ち切り**: 1 回の通信は 8 秒まで。過ぎたら止めて `timeout`。
5. **大きさ**: 返った中身は 512 KiB まで読む。超えたら読むのをやめて `shape`。
6. **結果**: `{ place, state: 'found', records, used, narrowed }`・`{ place, state: 'empty', used, narrowed }`・`{ place, state: 'failed', reason }`。`used` は、実際にたずねた言葉（配列）。`narrowed` は、下の 9 の「言葉を減らして、たずね直した」時だけ `true`。`reason` は `timeout`・`network`（通信できない・転送された・ブラウザーが止めた）・`status`（2xx でない）・`shape`（読めない・大きすぎる）・`blocked`（決まった相手でない）。`records` は、`noahDeepRecordProblems` が 0 件の物だけ、5 件まで。
7. **覚えておく時間**: 同じ場所・同じ言葉の `found` と `empty` は、10 分だけ、その画面の記憶に置く（30 件まで。古い物から捨てる）。失敗は置かない。保存先（localStorage など）には置かない。
8. `noahDeepResultProblems(value)`: 拡張から返った結果を、頁の側で確かめ直す式。形が違う・場所の id が違う・資料の `url` がその場所の `linkHosts` に無い、などを文の一覧で返す。
9. **言葉を一つずつ減らしてたずね直す**: 0 件の時に、末尾の言葉を一つ外してたずねる。見つかった時点か、1 語でたずねた時点で止める。各通信の間隔は場所の決まりを保つ。法令は、全部の言葉を含む条文だけが当たるので、文から取った 3 つの言葉では 0 件になりやすい（2026-12-11 に確かめた。「少子化対策 財源 消費税」は国会会議録 616 件・法令 0 件）。最後まで 0 件なら `empty`。接続口の `run(words, get)` には、その回に実際に使う言葉の配列を渡す。

## 6. 引用の文（`lib/noah-deep-cite.ts`）

- 場所の名前と持ち主が同じ時は、札と引用の文で名前を一度だけ書く。例は「出どころ: Crossref」。

- `noahDeepDay(now, timeZone?)`: `YYYY-MM-DD`。`timeZone` を渡さなければ、端末の時刻帯。
- `noahDeepTag(record, place, day)`（1 行の札）: `出どころ: <場所の名前>（<持ち主>）｜<ref>｜<date、無ければ「日付なし」>｜取得 <day>`
- `noahDeepCitation(record, place, day)`（写す文。空の行は作らない）:

```text
「<excerpt>」                       ← 抜粋がある時だけ
<title>／<by>／<where>／<date>      ← 無い欄は、区切りごと省く
出どころ: <場所の名前>（<持ち主>） <url>
番号: <ref>｜取得日: <day>
```

### 6.1 自分の文を書く（2026-12-25、R-noah-deep-05）

- `noahDeepDraft(own, records, day)`: 本人の文（1 字も変えない）・空の行・資料ごとに 1 行 `出どころ: 題／場所の名前（持ち主） URL（取得 取得日）`。本人の文が空なら、出どころの行だけ。同じ資料は 1 回。題の改行は空白にする。
- `day` が空なら「（取得 …）」を書かない。場所の一覧に無い資料は、`place` をそのまま場所の名前にする（6.2 で使う）。
- `noahDeepSpread(records, asked)`: 選んだ資料を種類ごとに数える。1 種類だけの時は、その種類と、まだたずねていない種類の場所を 2 つ返す。判定はしない。止めもしない。
- 書く欄は、いつも出す。資料が 0 件でも、文を写せる・共有できる。押せないのは、写す物が 1 字も無い時だけ。文の中身や、出どころが無い事を理由に止めない。発信の前に門を置かない。
- 出し方は「写す」と「共有する」（端末の共有の画面。無い端末では出さない）だけ。Noah のサーバーへ送らない。SNS の投稿の口を自動で開かない。

### 6.2 Eve や Agent が作った文（2026-12-25、R-noah-deep-08）

- 式は `lib/eve-sourced-draft.ts`、画面は `components/eve-sourced-draft.tsx`。文の形は `noahDeepDraft` を使う。
- 使う所は 2 つ。Eve の相談の試運転（`EveTrial`）で返った文と、相談の返答のうち設計案の無い物（「この文を外へ出す」を開いた時）。
- **資料**は、本人が渡した文（試す入力・相談の本人の言葉）の中に、元の頁の URL がある物だけ。Agent は外の頁を開かないので、取得日は書かない。渡した資料を Agent が本当に使ったかは、機械では分からない。だから、渡した資料を全部付けた形を初めに見せ、本人が 1 件ずつ外せるようにする（仮の決め）。
- 渡していない URL を Agent が書いた時は、出す文から外し、外した数を本人にだけ見せる。返ったままの文は、畳んだ所で読める（仮の決め。無い出どころを作らないため）。
- 資料が 0 件の時は、「出どころ: 無し」を本人にだけ見せる。写す文・共有する文には入れない。止めない。
- 出し方は「写す」と「共有する」だけ。外へ送る前の確かめは、今の決まりのまま変えない。

## 7. 渡し（`lib/noah-handoff.ts`）と、拡張とのつなぎ

**言葉は URL に載せない**（今の決まり: [components/noah-pain-entrance.tsx](../../components/noah-pain-entrance.tsx) の「URL には段と言語だけを載せ、困りごとの文は載せない」）。

- 種類は `deep`（奥の入口へ。2,000 字まで）と `pain`（困りごとの入口へ。1,000 字まで）。行き先は `/noah/deep` と `/noah/pain`。
- 中身は `{ kind, text, at }`。`at` から 120 秒を過ぎた物・先の時刻の物・種類が違う物・文が空の物は、渡さない。読んだら、すぐ消す（1 回だけ）。
- 同じサイトの中（`/noah/pain` → `/noah/deep`）: `sessionStorage` の `noah-handoff-v1` に置いて、頁を移る。
- 拡張から: 拡張の一時の置き場（`chrome.storage.session` の `noah-handoff-v1`）に置き、`https://avoado.si/noah/deep`（または `/noah/pain`）を新しいタブで開く。その頁に入った橋（`deep-bridge.js`）が、拡張の裏側に聞いて 1 回だけ受け取り、頁へ知らせる。
- 頁と橋の間の知らせ（`window.postMessage`。同じ窓・同じ origin の物だけ受ける。形は `noahBridgeMessage` で確かめる）:

| 向き | 中身 |
| --- | --- |
| 頁 → 橋 | `{ noah: 'bridge/1', type: 'ready', kind }`（聞く用意ができた） |
| 橋 → 頁 | `{ noah: 'bridge/1', type: 'extension', version }`（拡張がある） |
| 橋 → 頁 | `{ noah: 'bridge/1', type: 'handoff', kind, text }`（渡された文） |
| 頁 → 橋 | `{ noah: 'bridge/1', type: 'ask', id, place, terms: { ja, latin } }`（拡張にたずねてもらう） |
| 橋 → 頁 | `{ noah: 'bridge/1', type: 'answer', id, result }`（5 章の結果の形） |

- **橋は、頁より後に動き始める事がある**（橋は、頁の読み込みが落ち着いてから入るため）。橋は、入った時に 1 回 `extension` を送る。頁は、`extension` を初めて受けた時に、もう 1 回だけ `ready` を送る（何回も送らない。やり取りが止まらなくなるため）。渡しは、拡張の側で読んだら消すので、同じ文が 2 回届く事は無い。
- 拡張の裏側は、頁から URL を受け取らない。受け取るのは場所の id と言葉だけで、URL は 4 章の式が作る。たずねてよい場所は、届き方が `extension` の場所だけ。送り主が、`https://avoado.si` の `/noah/deep` の、一番上の画面の橋である事を確かめる（path は、`/noah/deep` そのものか、`/noah/deep/` で始まる物。`/noah/deeper` のような似た path は通さない。`noahHandoffKindOfPath`）。
- 渡しの文は、`noahDeepClean` で整える（NFKC）。そのため、全角の括弧や英数字は、半角になって届く（「これ不便」の文は `<頁の題>(<host>)で: <一言>` の形で届く）。
- 頁は、拡張から返った結果を `noahDeepResultProblems` で確かめ直してから出す。

拡張の入口:

1. **右クリック「Nöah で奥を見る」**（文を選んだ時だけ出る）: 選んだ文（2,000 字まで）を渡して、`/noah/deep` を開く。
2. **ポップアップ「奥を見る」**: 開いている頁で選んだ文を渡す。選んでいなければ、頁の題を渡す。
3. **ポップアップ「これ不便」**: 本人が書いた一言（200 字まで。空なら押せない）を、`<頁の題（80 字まで）>（<host>）で: <一言>` の形にして、`/noah/pain` へ渡す。常に聞く・常に画面を読む形は作らない。

## 8. 確かめた事と出典（2026-12-11）

「実際の応答」は、この日に 1 回ずつたずねて確かめた事である（身元の情報は付けていない）。

| 事 | 確かめ方 | 出典 |
| --- | --- | --- |
| 国会会議録の検索用 API は、手続きなしで使える。機械でたずねる時は、同時に何本も送らず、数秒空ける。発言の著作権は発言者にある | 公式の頁 | <https://kokkai.ndl.go.jp/api.html> |
| 国会会議録の API は、ブラウザーの頁から直接呼べる（`access-control-allow-origin: *`）。0 件の時は `speechRecord` が無い | 実際の応答 | 同上 |
| 法令 API（Version 2）は 2025-03-14 に公開。`/api/2/keyword` は鍵なしで応え、ブラウザーの頁から直接呼べる。0 件は 404 と `404001` | 公開の知らせと、実際の応答 | <https://laws.e-gov.go.jp/api/2/swagger-ui/> |
| PubMed の公開の口は鍵なしで応え、ブラウザーの頁から直接呼べる。「1 秒に 3 回まで」は以前から知っている内容で、今日は公式の頁を開けなかった（確かめの画面が出た） | 実際の応答 | <https://www.ncbi.nlm.nih.gov/books/NBK25497/> |
| Crossref の公開の口は鍵なしで応え、ブラウザーの頁から直接呼べる。応答のヘッダーは「1 秒に 1 回・同時に 1 本」 | 実際の応答 | <https://www.crossref.org/documentation/retrieve-metadata/rest-api/> |
| arXiv の API は、3 秒に 1 回・同時に 1 本まで。目録は自由に使える。応答に、他のサイトからの読み取りを許す印が無い | 公式の頁と、実際の応答 | <https://info.arxiv.org/help/api/tou.html> |
| 国立国会図書館サーチの API は、営利の会社は利用の申請が要る。続けて使う時は連絡が要る。API を使っている事を書く | 公式の頁 | <https://ndlsearch.ndl.go.jp/help/api>、申請は <https://form2.ndl.go.jp/form/pub/ndl07/api> |
| 2026-12-04 に、国立国会図書館デジタルコレクションの約 52 万点が、館内だけの公開から送信の対象に切り替わり、対象は約 278 万点になった | 公式の知らせ | <https://current.ndl.go.jp/car/288162> |
| 個人向けの送信を使えるのは、本登録をした、日本に住む人。閲覧と、印刷用の PDF（1 回 100 コマまで。利用者の ID の透かしが入る） | 公式の頁 | <https://www.ndl.go.jp/use/digital_transmission/individuals_index> |
| e-Stat の API は、利用の登録とアプリケーション ID が要る。ID は他の人に譲れない・貸せない | 公式の頁 | <https://www.e-stat.go.jp/api/terms-of-use> |
| CiNii の API は、開発者の登録と ID が要る。商用のサイトで使う時は、申請の前にメールで連絡する | 公式の頁 | <https://support.nii.ac.jp/ja/cinii/api/developer> |
| J-STAGE の WebAPI は、営利の利用は、有料でも無料でも、申請と承認が要る。24 時間を超えて機械が読める形で置かない。表示は「Powered by J-STAGE」 | 公式の頁 | <https://www.jstage.jst.go.jp/static/pages/WebAPI/-char/ja> |
| EDINET の API は、鍵が無いと 401 を返す | 実際の応答 | <https://disclosure2.edinet-fsa.go.jp/> |
| 検索の頁の URL（`doorChecked: result` の 6 つ）は、言葉が入った結果の頁が返る | 実際の応答 | 1 章の表 |
| Wayback Machine の「保存された写しがあるか」の口は、鍵なしで、ブラウザーの頁から直接呼べる | 実際の応答 | <https://archive.org/wayback/available> |
| 国会会議録は、半角の「AI 規制」でも、全角の「ＡＩ 規制」でも、同じ 1,441 件を返す | 実際の応答 | <https://kokkai.ndl.go.jp/api.html> |
| Crossref は、本物のブラウザーの頁から、5 章の送り方（`Accept` だけ・`credentials: 'omit'`・`redirect: 'error'`・`referrerPolicy: 'no-referrer'`）で読める（200） | 実際のブラウザー | 4.4 |
| 本番用に組み立てた物（`npm run build` → 手元の本番用サーバー）の `/noah/deep` で、「少子化対策の財源として、消費税を上げるべきだ」から、国会会議録 5 件・法令 2 件が並ぶ。外への通信は、その 2 か所への 3 回だけ。頁の URL と `localStorage` に、言葉は無い。頁の Content-Security-Policy は、通信の相手を絞っていない | 実際のブラウザー | [引き継ぎ書](deep-bridge-handover-20261211.md) 3.3 |

確かめていない事: 国立国会図書館デジタルコレクションと CiNii Research の検索の頁は、URL の形だけを確かめた（中身はブラウザーで動く頁なので、ここからは読めなかった）。EDINET の入口は、ここからは 403 が返った（機械からの読み取りを断っている。人のブラウザーで開くかは、確かめていない）。入口だけ案内する 5 つの場所は、入口の URL が開く事だけを確かめた（EDINET を除く）。拡張は、本物の Chromium に入れて、作り物の頁と偽の応答で確かめた（`scripts/test-noah-deep-extension.mjs`。10 項目）。本物の Chrome での右クリックの一周と、拡張から arXiv への本物の通信は、確かめていない（橋は `https://avoado.si` の頁でだけ動くため。公開の後に確かめる）。

## 9. 画面（`/noah/deep`。`components/noah-deep-bridge.tsx`）

文は、下の表のまま使う（`NoahText` と `t()` を通す。ほかの 5 つの言語は `lib/noah-i18n-deep.ts`。2026-12-25）。相手から来た文（題・抜粋・名前）は、文字としてだけ出す。HTML として入れない。

上から順に置く物:

1. 戻る（「Noahに戻る」。`/noah` へ）と、題。
2. 説明と、文を入れる欄。「貼り付ける」と「奥を見る」。
3. 探す言葉（選んだ言葉・ほかの候補・言葉を足す）。
4. 結果（その場で出す場所を、種類の順に。場所ごとに、今の様子 → 資料）。
5. その場所で探す（入口を開く場所）。
6. 入口だけ案内する場所。
7. 保存された写し（文に URL がある時だけ）。
8. どこまで届くか（深さの段）。
9. 探したい場所が無い時（Eve）。
10. この入口がする事・しない事。

| 所 | 文 |
| --- | --- |
| 題 | 検索に出ない所から探す |
| 説明 | 気になった投稿や文を貼ると、その話の元になる資料を、検索に出てこない正規の場所から探します。Noah は、正しいか誤りかを決めません。出どころを並べるだけです。 |
| 欄の名前 | 気になった文 |
| 欄の下 | X の投稿、記事の一部、気になる言葉など（2,000 文字まで） |
| 欄の中の例 | 例：少子化対策の財源として、消費税を上げるべきだ |
| ボタン | 貼り付ける ／ 奥を見る |
| ボタンの下 | たずねるのは、あなたの端末です。言葉は、Noah のサーバーへ送りません。保存もしません。 |
| 言葉の見出し | 探す言葉 |
| 言葉の説明 | 押すと外せます。足す事もできます。日本語の場所には、日本語の言葉と英字の言葉を、合わせて 3 つまで使います。英語の場所には、英字の言葉だけを使います。 |
| 候補の見出し | ほかの候補 |
| 足す欄 | 言葉を足す ／ 足す ／ 「がん」「こども」など、ひらがなだけの言葉はここで足せます。 |
| 言葉が無い時 | 探す言葉が、まだありません。文を入れるか、言葉を足してください。 |
| 結果の見出し | 見つかった資料 |
| 場所の今の様子 | たずねています… ／ {count} 件 ／ 見つかりませんでした。言葉を減らすか、短い言葉に替えると、見つかる事があります。 |
| 探した言葉（場所の名前の下） | 探した言葉: {terms} ／ 全部の言葉では見つからなかったので、「{term}」だけで探しました。 |
| 言葉が要る（日本語の場所） | 探す言葉が要ります。 |
| 言葉が要る（英語の場所） | 英語の言葉が要ります。「言葉を足す」に、英語で入れてください。 |
| 失敗（timeout） | 返事が遅いので、止めました。少し待ってから、もう一度押してください。 |
| 失敗（network） | つながりませんでした。通信を確かめてから、もう一度押してください。 |
| 失敗（status） | 相手が、今は応えられないと返しました。少し待ってから、もう一度押してください。 |
| 失敗（shape・blocked） | 返った物の形が変わっていて、読めませんでした。その場所の頁で探してください。 |
| 失敗の後のリンク | その場所で探す |
| まとめ（1 件以上） | 検索に出ない所から、{count} 件見つかりました。 |
| まとめ（0 件） | その場で出せる場所からは、見つかりませんでした。下の入口から、その場所で探せます。 |
| 資料の操作 | 引用として写す ／ 写しました ／ 写せませんでした。下の文を選んで写してください。 |
| 場所の下の小さい字 | 作った人: {maker}・確かめた日 {date} |
| 入口の見出し | その場所で探す |
| 入口の説明 | 次の場所は、決まりがあって、この場で結果を出せません。言葉を入れた形で、その場所の検索の頁を開きます。 |
| 入口のボタン | {name}で探す |
| 開くボタンの近く（一覧の場所・自分の場所） | 探した言葉は、相手の場所と、このブラウザの履歴には残ります。Noah には残りません |
| 入口の札 | 手続きが要ります（`next` がある場所）／ 拡張機能が要ります（届き方が `extension` で、拡張が無い時） |
| 案内の見出し | 入口だけ案内する場所 |
| 案内のボタン | 入口を開く ／ 言葉を写す |
| 写しの見出し | この頁の、保存された写し |
| 写しの説明 | 押すと、この URL が Internet Archive（保存された頁の図書館）に送られます。 |
| 写しのボタン | 保存された写しを探す |
| 写しの結果 | {date} の写しがあります。 ／ 写しを開く ／ 保存された写しは、見つかりませんでした。 ／ 今の姿を保存する |
| 段の見出し | どこまで届くか |
| Eve の見出し | 探したい場所が、ここに無い時 |
| Eve の説明 | Eve に、その場所への接続口を作ってもらえます。 |
| Eve のボタン | 頼む文を写して、Eve を開く |
| Eve に写す文 | 「（場所の名前）」から「（探したい物）」を探す接続口がほしい。 |
| 自分の場所 | 自分の場所を足す ／ 場所の名前 ／ 検索の頁の URL ／ 場所を足す ／ {name}で探す ／ 消す |
| 資料を選ぶ | この資料を使う ／ 選んだ資料から外す |
| 書く節（いつも。結果の下） | 自分の文を書く ／ あなたの文 ／ 付ける出どころ ／ 出どころを付けるかどうかは、あなたが選びます。付けなくても、出せます。 ／ 写す ／ 共有する |
| 1 種類だけの時 | {kind}だけです。{first}や{second}にも当たれます。（押すと、その場所の枠へ移る） |
| する事・しない事の見出し | この入口がする事・しない事 |
| する事 | 言葉を、場所ごとの探し方に直して、たずねます。資料に、出どころの札（場所・番号・日付）を付けます。 |
| しない事 | 正しいか誤りかを決めません。反応の数で並べ替えません。言葉を残しません。会員だけが読める資料を、集めて公開しません。専用のソフトが要る所（.onion）を巡回しません。 |
| 拡張の案内 | PC では、拡張機能（Nöah）を入れると、文を選んで右クリックするだけで、ここへ送れます。 |

動き:

- 文を打つと、0.3 秒後に、探す言葉を作り直す。文が変わったら、本人が外した言葉は忘れ、本人が足した言葉は残す。
- 「奥を見る」は、言葉が 1 つも無い時は押せない。押した後、全部の場所が終わるまで押せない。Ctrl（⌘）＋ Enter でも押せる。
- 場所ごとの様子は、届いた順に変わる（全部を待たない）。全部が終わったら、まとめの文を出す。
- 資料の題は、元の頁へのリンク（新しいタブ。`rel="noopener noreferrer"`）。
- 「貼り付ける」は、本人が押した時だけ、端末の写しの置き場（クリップボード）を読む。読めない端末では、ボタンを出さない。
- 押す所は、縦横 44 px 以上。390 px と 1280 px で、はみ出さない。動きを減らす設定の時は、動きを止める。
- 頁を開いた時に、渡し（7 章）があれば、文を欄に入れる（自動では探さない。本人が「奥を見る」を押す）。

「困りごとから選ぶ」（`/noah/pain`）に足す物: 道を出した後の所に「検索に出ない所から探す」を置く。押すと、困りごとの文を渡しに置いて、`/noah/deep` へ移る。拡張の「これ不便」から渡された文は、欄に入れる（自動では道を出さない）。
