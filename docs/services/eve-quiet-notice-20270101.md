# 勝手に気づく — 本人の台帳・機会の台帳・静かな知らせ

2027-01-01　作成: Claude。2027-01-02　仕上げ直し: Claude。実装する人: Codex。[穴の地図](eve-design-gaps-20270101.md)の 5 番。

**作る物。** 本人が作った物・している事・したい事を、端末の中の台帳に覚える。公開されている募集を、出どころと確かめ日の付いた台帳にためる。2 つを端末の中で照らし、合う物が見つかった時だけ、埋めた下書きと一緒に、静かに 1 つ差し出す。

**もとの言葉。** 本人（2027-01-01）「自分から検索しなきゃいけないんだったら今と変わんないじゃん」「UI、UXが全て」（C190.024）。同日 18:55「足りないところを洗い出してそれぞれ設計書を全力で作ってほしい」。

**減らす手間。** [手間の通帳](eve-effort-ledger-20270101.md)の 6 種類のうち、「探す」と「伝える」。測る物は 2 つ。①「探す」: 知らせから候補が見えるまでに開いた画面の数（目標は 1 枚。候補）。②「伝える」: 下書きの欄のうち、本人が打たずに埋まった欄の割合。

**証拠の段。** 段 0「設計した」。この文書で足す物は、まだコードに無い。今の状態は、main `fa2cf9b63` を 2027-01-02 に読んで確かめた。試験は動かしていない。本番の画面も見ていない。

**先にある決まり。** 今ある Support Studio の正本は、[04 の画面構成](../structure/04-eve-noa-amc-sky.md#eve-support-studio)と[決定](../structure/07-decisions-from-minutes.md)である。2027-01-01 の本人の決めで、Support Studio は、本人の決定・申請・支払い・状態の編集・外部接続を扱わない。この文書は、それを守る。数字は全部「候補」で、変えるのは本人。変える所は、数字のそばか、10 章の表に書いた。

出典の「C＋数字」は、2027-01-01 の引き継ぎ資料のチャット番号と発言番号。画面の見本と試験の中身は、全部架空である。04 の書式の 1 枚は [eve-quiet-notice.md](eve-quiet-notice.md)。実装で中身が変わった時は、その PR で 1 枚も直す。

- 本人が言う一言: （何も言わない。作品を作っているだけ）
- Goal（Eveが作る）: 目的＝本人が作った物・している事・したい事を Eve が覚え、合う支援や機会を先に見つけ、準備までして、1 回で差し出す。探させない。急かさない / 入力＝本人が許した、端末の中の記録。公開されている募集の情報 / 期待成果＝合う候補、根拠の文、埋めた下書き、本人にしか分からない点、締切 / 予算上限＝0 円 / 要る権限＝端末の中の記録を読む許し。外へ送るのは、本人の操作だけ
- Eveがつなぐもの: 今の Support Studio（`lib/eve-support.ts`・`lib/eve-support-activity.ts`・`lib/eve-support-actions.ts`・`components/eve-support-studio.tsx`）、端末の中の相談（`lib/eve-chat-local.ts`）、抜き出し（`lib/eve-extract.ts`）、給付の検索の行の形（[給付の申請もれ](noah-benefit-finder.md)の `sourceUrl` と `sourceCheckedOn`）、夜を避ける決まり（`lib/noah-standing-contract.ts`）、知らせの土台（`lib/noah-push.ts`）、Telegram の連携（`lib/eve-telegram-server.ts`）、集めた物を掲載する時の署名（`lib/noah-collection.ts`）。新しい Agent は作らない。
- AMCの工程: 1. 本人の記録から、台帳の行を作る（担当: コード。合格条件: 根拠の文が無い行 0）。2. 募集の情報を集め、確かめ日を付ける（担当: クラウドの集める係。合格条件: 出どころと確かめ日が無い行 0）。3. 端末の中で照らす（担当: コード）。4. 下書きを作る（担当: 型）。5. 差し出す（担当: 知らせの決まり）。
- Jevの合格条件: やめた事・ほかの人の話で光った数 0。確かめ日の期限（締切がある機会は 14 日、常設の機会は 180 日）を過ぎた候補で光った数 0。締切を過ぎた候補を出した数 0。根拠の文を持たずに光った数 0。1 回に 2 点以上を聞いた数 0。家計と健康の情報が、画面の外へ出た数 0。本人の台帳が端末の外へ出た数 0。1 日の枠を超えた差し出しの数 0（締切の例外を除く）。本人が一度答えた事を、もう一度聞いた数 0。本人の操作なしに、申請・問い合わせを送った数 0。
- 出力先: スマホと PC の画面（今の Support Studio。花のメニューの中）。知らせの道を開けた人には、プッシュか Telegram。
- Wallet: 無料。受け取った額は記録しない（10.2 の 5）。
- hardware profile 依存: 全部。照らすのは端末の中。
- 失敗時: 募集の情報が古い時は、光らせず、「要確認」として下に並べる。合う物が無い時は、無いと言い、最後に調べた日を出す。
- 記録: 端末の中に、差し出した候補・版・日時・本人の答え。サーバーには、選んだ道・時間帯の名前・時刻・中身の分からない印だけ（6.3。道を開けた人だけ）。

## 0. 今の状態

本人の最初の絵は「自分の作品を作ったついでに、なぜか AI が制度を探してきて、お金が降ってくる」である（C190.001 の趣旨）。Support Studio は、その入口として、コードが main にある。足りない所を、`fa2cf9b63` で確かめた:

1. **光れる制度が 2 つだけである。** `supportIdeas`（`lib/eve-support.ts`）が持つ制度は 11 件。`notify` が真になるのは `arts-tokyo-2026-3`（締切 2027-01-21 18:00 日本時間）と `ignite-2027`（締切 2027-02-11 11:00 太平洋時間）だけ。**2027-02-12 04:00（日本時間）の後は 0 になる。** 次の回を自分で見つける仕組みは無い。
2. **確かめ日が、全体で 1 つ**（`SUPPORT_CHECKED_ON`＝`2027-01-01`）。制度ごとに「いつ・どの文を見たか」が無い。
3. **誤って光る。** `activitySignals`（`lib/eve-support-activity.ts`）は、相談の文を 1 つにつないで、正規表現の表 `cueRules` に当てる。「上映する予定はやめた。もう作らない」でも、「友達が上映する予定らしい」でも、`film` と `public` の手がかりになる。
4. **見つからない。** 手がかりは 18 種類（`ActivityCue`）。写真、音楽、展示、アプリ、ゲームは、どの制度にもつながらない。場所は、東京・日本・米国の 3 つだけである。
5. **読む物が狭い。** このブラウザの Eve の相談（`readEveSupport`。本人の発言と、保存した設計案の名前だけ）と、毎回選ぶファイル（1 回 80 件まで）だけ。画面を読み直すと、選んだファイルは外れる。Telegram で話した事は読まない。
6. **既読は制度の番号だけで覚える。** 保存は localStorage の `eve.support.v1.<本人の印>` の `read`。条件・金額・締切が変わっても、新しい作品が見つかっても、もう光らない。見送り（`hidden`）は、本人が戻すまで、ずっと続く。
7. **画面を開かないと、知らされない。** 締切のある物なのに。光るのは、Eve の相談の画面を開いている間の、花のメニューだけである（`components/noah-shell.tsx` の `hasSupport`）。
8. **終わりが「問い合わせの文のコピー」と「カレンダー」。** 問い合わせの文は制度ごとに固定で（`lib/eve-support-actions.ts` の `programs`）、本人の作品の中身は入らない。下書きは無い。
9. **本人が一度答えた事（住んでいる所など）を、覚える場所が無い。**
10. **読む事の許しが、初めから「はい」**（`pause: false`）。端末の中だけで読むが、初めての時に知らせる行が無い。04 の言葉は「本人が許可した記録だけ」。
11. **Eve の側から先に知らせる時の、共通の決まりが無い。** 画面の外へ先に鳴らす物は、今は 1 つ（「Eve が作って届ける」。`lib/eve-need-builder.ts` の `offer` が、`noahPushService().notifyOwner` を `eve-need:<番号>` で呼ぶ）。花の光は、Support Studio だけ。この 2 つは、互いの回数を知らない。

**名前が似ている物に注意する。** `lib/eve-support-api.ts`・`lib/eve-support-candidates.ts`・`app/api/noah/support/`・`tests/eve-support-ui.test.mjs` は、「エージェントを作る人への支援」の運営の画面で、Support Studio とは別の物である。この文書では触らない。

もう 1 つ、大事な事。**Telegram（続きを覚える）と Support Studio（作品を覚える）は、同じ物を必要としている。** どちらも今は、相談の生の文を毎回読み直している。「本人の台帳」が 1 つあれば、両方が軽くなる。

## 1. 「勝手に」を 3 つの深さに分ける

| 深さ | 意味 | 今 | これから |
| --- | --- | --- | --- |
| 深さ 1 気づく | 合う物を、本人より先に見つける | 狭い（映画と東京） | 2〜4 章 |
| 深さ 2 準備する | 本人の作品の中身で、下書きを埋める | 固定の文だけ | 5 章 |
| 深さ 3 出す | 申請や問い合わせを送る | 無い | 本人の 1 回（5.3）。Eve は送らない |

本人が残念がったのは、気づく所が無かった事。「1 ミリも苦労させない」は、準備の深さの話である。

**この設計で、できない事を 1 つ、先に書く。** 本人の台帳は端末の外へ出さない。だから、照らせるのは、Eve の画面を開いた時だけである。画面を閉じている間に新しく出た募集は、次に開いた時に見つかる。画面の外へ知らせられるのは、開いた時にもう見つけて、まだ本人が済ませていない、締切のある候補だけである（6.3）。

## 2. 本人の台帳（作品・仕事・予定）

### 2.1 型と保存先

置き場所は端末の中（IndexedDB の新しい DB `eve-own-ledger-v1`、版 1）。**端末の外へ出さない。** 型（`OwnField`・`OwnStage`・`OwnItem`・`OwnSource`・`OwnAnswer`・`OwnSeen`）と、数の定数 `OWN_LIMITS`（`{ items: 300, seen: 1000, sameName: 0.6 }`）は、`lib/eve-own-read.ts` に置く（10.1 の順 1 で作る）。順 2 の機会の台帳も、順 4 の保存も、これを読む。保存の関数は `lib/eve-own-ledger.ts` に置く。

```ts
export type OwnField =
  | 'film' | 'photo' | 'music' | 'exhibit' | 'reading' | 'app' | 'game'
  | 'writing' | 'food' | 'study' | 'business' | 'housing';
export type OwnStage = 'thinking' | 'making' | 'done' | 'shown' | 'stopped' | 'unknown';

export type OwnItem = {
  owner: string;                 // 本人の印（今の Support Studio の鍵と同じ、本人の確認コード）
  id: string;                    // crypto.randomUUID()
  kind: 'work' | 'job' | 'plan'; // 作品・仕事・予定（2.2 の 5）
  name: string;                  // 本人の言葉から。40 字まで
  field: OwnField[];             // 分野。1 つの行に、いくつでも
  stage: OwnStage;               // 進み具合（2.2 の 3）
  who: 'owner' | 'other';        // だれの話か（2.2 の 3）
  place?: string;                // 本人が言った場所だけ。端末の位置は使わない
  when?: { text: string; month?: number; from?: string; to?: string }; // 言った言葉と、読めた月・日付
  facts: { key: string; value: string; quote: string; at: number }[];  // 「参加は 20 人まで」など
  source: OwnSource[];           // 出どころ。1 つ以上。20 個まで
  confirmed: boolean;            // 本人が、この行の候補を進めたか
  dropped: boolean;              // 本人が「これは違う」を押したか。真の行は使わない
  updatedAt: number;             // 最後に変わった時刻（ms）
};
export type OwnSource = {
  kind: 'chat' | 'file' | 'telegram' | 'made-in-eve'; // どこで読んだか
  ref: string;                   // 相談の番号、ファイルの名前と更新時刻
  line: number;                  // 何番目の文か（1 から）
  quote: string;                 // その文。120 字まで
  at: number;                    // 読んだ時刻
};
// 本人の答え。1 度答えた事を、もう一度聞かないための記録
export type OwnAnswer = {
  owner: string;
  askId: string;                 // 候補の ask の id（3.1）
  value: string;                 // 押した答え（choices の中の 1 つ）
  text: string;                  // その時に見せた問いの文
  answeredAt: number;
};
// 差し出した記録。既読・見送りも、ここに残す
export type OwnSeen = {
  owner: string;
  key: string;                   // seenKey(候補の番号, 版, 本人の行の番号)
  chanceId: string; version: number; itemId: string;
  at: number;                    // 光らせた時刻
  urgent: boolean;               // 締切の例外で出したか
  answer: 'none' | 'opened' | 'declined' | 'opened-form'; // まだ・開いた・見送った・申請のページを開いた
  answeredAt: number | null;
};
```

| store | 鍵 | 索引 | 中身 |
| --- | --- | --- | --- |
| `items` | `[owner, id]` | `owner` | `OwnItem`。本人ごとに 300 件まで（`OWN_LIMITS.items`）。超えたら、`stopped` の古い行から消す |
| `answers` | `[owner, askId]` | `owner` | `OwnAnswer` |
| `seen` | `[owner, key]` | `owner` | `OwnSeen`。1,000 件まで（`OWN_LIMITS.seen`）。古い順に消す |
| `folders` | `[owner, id]` | `owner` | 本人が選んだフォルダの取っ手（`FileSystemDirectoryHandle`）と、選んだ時刻 |
| `meta` | `[owner, name]` | — | 印を作る時の乱数（`salt`。6.3）、読み終えた所（相談ごとの、最後に読んだ `revision`） |

記入例（架空）:

```json
{ "owner": "owner-v1:sample", "id": "own-1", "kind": "plan", "name": "絵本の読み聞かせの会", "field": ["reading"],
  "stage": "thinking", "who": "owner", "place": "駅前の喫茶店", "when": { "text": "3 月", "month": 3 },
  "facts": [], "confirmed": false, "dropped": false, "updatedAt": 1798416000000,
  "source": [{ "kind": "chat", "ref": "chat-1", "line": 1, "at": 1798416000000,
    "quote": "3 月に、駅前の喫茶店で絵本の読み聞かせの会を開きたい" }] }
```

### 2.2 作り方（モデルを呼ばない）

純粋な関数を `lib/eve-own-read.ts` に置く。通信・保存・時計・乱数を使わない。

1. **読むのは、本人の発言だけ。** Eve の返事は読まない（今と同じ）。保存した設計案の名前は、今と同じに読む。
2. **文に分ける。** `ownSentences(turns)` が、`。！？!?` と改行で区切る。今の `compactTail` は、先に空白をつぶして改行を消すので、**つなぐ前の発言ごとに**呼ぶ。今の `chatActivity` は、発言ごとの `compact` でも改行を消す。だから、渡すのは、`compact` に通す前の `message.content` である。
3. **だれの話か・進み具合を、下の表で読む。** 文を `ので`・`だから`・`けど`・`けれど` で句に分け、最後の句で読む（「友達が場所を貸してくれるので、上映会を開きたい」は本人の話）。

| 読む事 | 決まり | 見本 |
| --- | --- | --- |
| `who` が `other` | 句に、ほかの人を指す言葉＋`が`・`は`・`も` があり、`私`・`僕`・`俺`・`わたし`・`自分`＋`が`・`は`・`も` が無い。ほかの人を指す言葉: 友達・友人・知り合い・知人・同僚・先輩・後輩・上司・母・父・姉・兄・妹・弟・夫・妻・彼・彼女・娘・息子・子ども・子供（後ろに `さん`・`たち` が付いてもよい） | 「友達が読み聞かせの会を開く」 |
| `who` が `other` | 句の終わりが `らしい`・`だそうだ`・`だそうです`・`とのこと`・`って言ってた`・`と言っていた` で、上の「私」などが無い | 「上映会があるらしい」 |
| `who` が `owner` | 上の 2 つに当たらない、全部 | 「友達と映画を作る」「母の日に会を開きたい」 |
| `stopped` | `やめた`・`やめました`・`やめます`・`中止`・`取りやめ`・`あきらめた`・`諦めた`・`キャンセルした`・`もう(作ら\|やら\|開か\|撮ら\|上映し)な`、英語 `cancelled`・`called off`・`gave up`・`no longer`。ただし `やめたくない`・`やめないで` は当てない | 「読み聞かせの会はやめた」 |
| `making` | `準備中`・`制作中`・`編集中`・`撮影中`・`練習中`・`(作\|書\|撮\|描)いている`・`作っている` | 「短編を編集中」 |
| `thinking` | `したい`・`つもり`・`予定`・`計画`・`企画`・`考えて`、英語 `want to`・`planning`・`my next` | 「会を開きたい」 |
| `shown` | `(上映\|公開\|発表\|展示\|配信)(した\|しました\|済)` | 「先月、上映した」 |
| `done` | `完成`・`作り終え`・`撮り終え`・`できあがった`・`納品した`・`納品済` | 「短編が完成した」 |
| `unknown` | どれにも当たらない | 「カメラの話」 |

   2 つ以上に当たる時は、`stopped` → `making` → `thinking` → `shown` → `done` の順で、先の物にする。

   分野も名前も読めない文は、新しい行を作らない。その文が `stopped` の時（「もうやらない」）は、同じ発言の中の、すぐ前の文の行を `stopped` にする。前の文も無ければ、何もしない。

4. **値を写す。** 分野・場所・時期・名前は、下の決まりで文から写す。写せない値は入れない。**根拠の文が無い値は、入れない。**

| 値 | 決まり |
| --- | --- |
| 分野 | 表 `OWN_FIELD_RULES`（言葉 → 分野）。`film` は、今の `cueRules` の `film` の式をそのまま使う。ほかは: `photo`＝写真・撮影会・写真集、`music`＝曲・楽曲・ライブ・演奏・アルバム・音楽、`exhibit`＝展示・個展・展覧会・グループ展、`reading`＝読み聞かせ・朗読・読書会・絵本、`app`＝アプリ・Webサービス・道具を作、`game`＝ゲーム、`writing`＝小説・原稿・記事・詩・脚本・エッセイ、`food`＝料理・お菓子・カフェ・喫茶・パン、`study`＝今の `study` の式、`business`＝今の `commission` と `startup` の式、`housing`＝今の `housing` の式。場所の言葉（「喫茶店で」）の中の言葉は、分野に数えない |
| 時期 | `(\d{1,2}) ?月`・`来月`・`来週`・`今年の(春\|夏\|秋\|冬)`・`YYYY年M月`。言葉は `when.text` に、月が読めた時だけ `when.month` に入れる。年を決めつけない |
| 場所 | 動く言葉（開・上映・展示・公開・やる・行う・する・売・撮）の前にある「○○で」の ○○。2〜20 字。時期の言葉を先に取り除く |
| 名前 | 場所の後ろから、`を`・`が`・`は`・`、`・`に` の前まで。2〜40 字。読めない時は、文の初めの 40 字 |
| `facts` | `(\d+) ?人(まで\|くらい\|ほど)?` → `people`、`(\d[\d,]*) ?円` → `yen`、`(\d{1,3}) ?分` → `minutes`。値は言葉のまま |

5. **種類を決める。** 分野が `business` で「受注・依頼を受け・請求」があれば `job`。`done`・`shown`・`making` は `work`。ほかは `plan`。
6. **同じ物を 1 行にまとめる。** `mergeOwnItem(items, found)`。`ownNameKey(name)`（NFKC、空白と記号を取る、小文字）で比べる。**片方がもう片方を含む（3 字以上）か、2 字ずつの重なり（Dice）が 0.6（候補。`OWN_LIMITS.sameName`）以上で、分野が 1 つ以上同じか、どちらかの分野が空**なら、同じ行である。いくつも当たる時は、`updatedAt` が新しい行。出どころを足し、後の発言の値で直す（「6 月」→「やっぱり 9 月」）。後の発言で読めなかった値は、前の値を残す。同じ `ref` と `line` の出どころは、2 度足さない。
7. **光らせてよいのは、`who` が `owner` で、`stage` が `stopped` でも `unknown` でもなく、`dropped` でない行だけ。** 関数 `ownUsable(item)`。
8. **確かめるのは、最初に使う時に 1 回だけ。** 聞く文を足さず、候補のシートの 1 つ下の層に、根拠の文をそのまま出す（4.2）。本人が［下書きを見る］か［ページを開く］を押したら、その行を `confirmed` にする。［これは違う］を押したら `dropped` にし、次から使わない。

端末の中の Eve（[7 番](eve-on-device-one-20270101.md)）の抜き出しは、**最初は使わない。** コードの読み方だけで N1〜N5 が通る。読めない言い方がたまった時（［これは違う］が、出した 20 件のうち 4 件を超えた時。候補）に、`extractPrompt` と `readExtract` で「名前・場所・時期」を写す道を足す。その時も、根拠の行が無い値は `readExtract` が捨てる。

### 2.3 読む範囲

| 読む物 | 今 | これから |
| --- | --- | --- |
| このブラウザの Eve の相談 | 読む | 読む。`eveLocalStore().listOwner` を使う。`meta` の「最後に読んだ `revision`」から、変わった相談だけを読み直す |
| 選んだファイル | 毎回選ぶ。読み直すと外れる | 同じ。ただし、読んで台帳に入った行は残る（ファイルの中身は残さない） |
| 選んだフォルダ | 同上 | `window.showDirectoryPicker` があるブラウザでは、取っ手を `folders` に覚える。次に開いた時、`queryPermission({ mode: 'read' })` が `granted` なら黙って読む。`prompt` なら、設定に［もう一度読む］を 1 つ出す（ブラウザの決まりで、押す 1 回が要る）。無いブラウザでは、今のまま |
| Eve で作った物 | 設計案の名前だけ | 設計案の名前（今の `listDesigns`）。[保存した手順](eve-saved-steps-20270101.md)の DB `eve-saved-steps-v1` がある端末では、手順の名前も読む |
| Telegram で話した事 | 読まない | 本人の端末で処理する道（`/local`。PR #626、main にある）で、この端末が受け取った相談だけ。`createEveTelegramDeviceClient`（`lib/eve-telegram-device-client.ts`）が受け取った `job.messages` の、本人の発言を `ownLedger.read` に渡す。クラウドで処理した相談（`/cloud`）は、端末に来ないので読まない |

本人が一度答えた事は、`OwnAnswer` に、答えた言葉と日付で残す。**推測では書かない。** 性別・年・住んでいる所・家計は、本人が押して答えた時だけ入る。家計と健康の情報は、画面の外へ出さない。端末の中で使うだけで、運営へ送らず、知らせの文にも入れない（今ある決まり）。

### 2.4 関数

`lib/eve-own-read.ts`（純粋な関数）:

| 関数 | 引数 | 返す物・決まり |
| --- | --- | --- |
| `ownSentences(turns)` | 発言の並び | 文の並び（何番目の発言か、何番目の文か、文） |
| `readWho(sentence)`・`readStage(sentence)` | 文 1 つ | `OwnItem['who']`・`OwnStage` |
| `readOwnFound(sentence)` | 文 1 つ | 読めた値と、根拠の文。分野も名前も読めなければ `null` |
| `mergeOwnItem(items, found)` | 今の行、読めた値 | 合わせた後の行の並び |
| `liveActivityText(turns)` | 発言の並び | 今の 11 件の当て方へ渡す文。ほかの人の話の文と、やめた文を落とす。やめた文と分野が同じか、名前が重なる、前の文も落とす。10 章の順 1 は、これだけで効く |

`lib/eve-own-ledger.ts` の `eveOwnLedger(factory: IDBFactory = indexedDB)`:

| 関数 | 引数 | 返す物・決まり |
| --- | --- | --- |
| `read(owner, turns, source)` | 本人の印、発言の並び、出どころ | 読んで、`mergeOwnItem` で合わせ、1 つの取引で書く。変わった行の数を返す |
| `items(owner)` | 本人の印 | `OwnItem[]`。新しい順 |
| `answer(owner, ask, value)` | 本人の印、`ask`、押した答え | `OwnAnswer` を置く。同じ `askId` は上書き（本人が直した時） |
| `answers(owner)` | 本人の印 | `Map<askId, OwnAnswer>` |
| `see(owner, seen)`・`seen(owner)` | `OwnSeen` | 差し出した記録を置く・読む |
| `drop(owner, itemId)`・`confirm(owner, itemId)` | 行の番号 | ［これは違う］・進めた印 |
| `clear(owner)` | 本人の印 | その本人の全部の store を消す（7 章） |

書けない時（保存が使えないブラウザ）は、投げずに `null` を返す。その回だけ、メモリの中の台帳で照らす。

## 3. 機会の台帳（募集の情報）

### 3.1 型と保存先

型と、形の検査 `parseChances(value)` は `lib/eve-chance.ts` に置く。

```ts
export type Chance = {
  id: string;                    // ^[a-z0-9][a-z0-9-]{2,79}$
  version: number;               // 1 から。条件・金額・締切・ask・form が変わるたびに 1 進む
  rule: 'cue' | 'needs';         // cue＝今ある 11 件（文と当て方は lib/eve-support.ts のまま）。needs＝下の needs で照らす
  name: string;                  // 募集の名前
  giver: string;                 // 出す所
  kind: 'grant' | 'contest' | 'open-call' | 'benefit' | 'advice' | 'program';
  region: string[];              // 'JP'・'JP-13'（都道府県の番号）・'US'・'ANY'
  field: OwnField[];             // 合う分野
  for: { individual: 'yes' | 'no' | 'unknown'; company: 'yes' | 'no' | 'unknown' };
  amount?: { max?: number; currency: string; paid: 'before' | 'after' | 'unknown'; note?: string };
  window: { opens?: string; closes?: string; tz: string; rolling: boolean }; // 日時は、時差つきの ISO。常設は rolling: true
  needs: ChanceNeed[];           // 機械で照らせる条件
  ask: ChanceAsk[];              // 本人にしか分からない条件
  form: { fields: ChanceFormField[] };   // 下書きの欄（5.1）
  apply: { url: string; how: 'web' | 'email' | 'post'; documents: string[]; minutes: number }; // minutes は、本人の残りの手間の見込み（分）
  inquiry?: { text: string };    // 問い合わせの文。{name} だけを埋められる
  sensitive: boolean;            // 家計・健康・住まいに関わるか。真なら、画面の外へ知らせない
  source: { url: string; quote: string; checkedOn: string }[]; // 1 つ以上。quote は、そのページの文を 200 字まで
  reviewed: boolean;             // 担当が公式のページで、needs と ask を確かめたか。偽の行は光らない
};
export type ChanceNeed = {
  key: 'field' | 'stage' | 'region' | 'month' | `fact:${string}` | `answer:${string}`; // 何と比べるか（4.1）
  op: 'in' | 'ge' | 'le';
  value: string[] | number;
  ask?: string;                  // 本人の台帳から読めない時に聞く ask の id
};
export type ChanceAsk = { id: string; text: string; choices: string[]; ok: string[] }; // ok は、合う答え。同じ事を聞く時は、どの候補でも同じ id
export type ChanceFormField = {
  id: string; label: string; maxChars?: number;
  hint: string;                  // 何を書く所か
  from?: 'name' | 'place' | 'when' | `fact:${string}` | `answer:${string}`; // 埋める元
};
export type ChanceCatalog = { schema: 'eve-chances/1'; collectedOn: string | null; items: Chance[] }; // collectedOn は、集める係が最後に終わった日
```

`needs`・`ask`・`form` の記入例（架空）:

```json
{ "needs": [{ "key": "field", "op": "in", "value": ["reading"] },
            { "key": "stage", "op": "in", "value": ["thinking", "making"] },
            { "key": "region", "op": "in", "value": ["JP-99"], "ask": "lives-in-sample-city" }],
  "ask": [{ "id": "lives-in-sample-city", "text": "この市に住んでいますか？", "choices": ["はい", "いいえ"], "ok": ["はい"] },
          { "id": "held-before", "text": "前に、会を開いた事はありますか？", "choices": ["ある", "ない"], "ok": ["ある", "ない"] }],
  "form": { "fields": [
    { "id": "title", "label": "会の名前", "maxChars": 40, "hint": "会の名前を書く", "from": "name" },
    { "id": "venue", "label": "会場", "maxChars": 60, "hint": "会場の名前を書く", "from": "place" },
    { "id": "aim", "label": "会のねらい", "maxChars": 200, "hint": "だれに、何を届けたいか" }] } }
```

置き場所は 2 つ。

| 置き場所 | 中身 | だれが書くか |
| --- | --- | --- |
| `data/eve-chances/curated.json`（Git。公開の事実だけ） | 担当が確かめた行（`reviewed: true`）。今の 11 件も、ここへ移す。画面に同梱する | 担当（Codex）が PR で |
| R2 の `eve/chances/catalog.json` | 上の行に、集める係が毎日確かめた日（`checkedOn`）と `collectedOn` を付けた物 | 集める係（3.2）が、署名つきの `POST /api/eve/chances` で |

端末は、`GET /api/eve/chances` で R2 の物を読む。404・通信切れ・形の誤りの時は、同梱した `curated.json` を使う。**この読み取りに、本人の事は 1 つも付けない**（クエリも、本人の確認も無い）。

- **今の 11 件の移し方。** 画面の文と当て方は変えない。`datedSupportCalls`（締切・始まり・時差・公式の名前・URL）と確かめ日だけを、`curated.json` から読む形に替える。行は `rule: 'cue'`、`version: 1`。`SUPPORT_CHECKED_ON` は残し、行に `checkedOn` が無い時だけ使う。担当は、11 件の公式のページを 1 回ずつ開き、条件の文を `quote` に写し、`checkedOn` をその日にする。開けないページ・条件が変わったページの行は、`reviewed: false` にする。
- 行ごとの出どころと確かめ日は、[給付の申請もれ](noah-benefit-finder.md)の行と同じ考えである。ただし、あちらの `officialUrl` は国と自治体の所だけを通す。機会の台帳は民間の助成も入るので、`https:` で、利用者名・合い言葉・番地（port）が無い事だけを見る。
- 金額や条件が、出どころの間で食い違う時は、入れない（今の扱いのまま）。

**行の状態は、置かずに計算する。** `chanceState(chance, now, collectedOn)`:

| 返す物 | 条件（上から順） |
| --- | --- |
| `closed` | `window.closes` があり、`now` がその時刻以後 |
| `upcoming` | `window.opens` があり、`now` がその前 |
| `unverified` | `reviewed` が偽。または、`collectedOn` が `null` でなく、いちばん新しい `checkedOn` から、締切がある機会は 14 日（`CHANCE_LIMITS.freshDaysDated`）、常設の機会は 180 日（`CHANCE_LIMITS.freshDaysRolling`）を超えた |
| `open` | それ以外 |

`collectedOn` が `null` の間（集める係がまだ 1 度も終わっていない間）は、古さの条件を見ない。先に有効にすると、出る機会が 0 になるからである。180 日は、今ある給付の検索（`findBenefits` の `stale`）と同じ日数である。`closed` は出さない。`unverified` は光らせず、シートの下の「ほかの可能性」に「要確認」と付けて出す。

### 3.2 集める係（手順）

動かす物は、新しい `scripts/eve-chance-collect.mjs` と、新しい `.github/workflows/eve-chances.yml`。クラウドで動かす。Mac が動いている事を条件にしない。Actions の変数 `EVE_CHANCES_ACTIVE` が `true` の時だけ動く。

**毎日（日本時間 05:23。cron は `23 20 * * *`）、機械がする事:**

1. `curated.json` を読み、`parseChances` で形を確かめる。形が違えば、何も書かずに失敗で終わる。
2. `closed` でない行の `source[].url` を、1 つずつ読む。同じ所へは 5 秒空ける。1 日 1 回だけ。20 秒で諦める。大きさは 2 MiB まで。名乗りは `rockstaros-chances/1`（人の名前や宛先を入れない）。
3. ページの文から印（タグ）を取り、NFKC にし、空白を取る。同じに直した `quote` が、そのまま入っているかを見る。
4. 入っていれば、その行の `checkedOn` を今日にする。入っていなければ、日を進めず、「直す行」の一覧に入れる。読めない時（時間切れ、403、PDF など）も、日を進めず、「読めなかった行」に入れる。**機械は、条件・金額・締切を書き換えない。**
5. 国の補助金の一覧（3.3）を読み、まだ台帳に無い募集を「案」の一覧に入れる。案は、番号・名前・出す所・地域・締切・上限の額・URL だけ。
6. `collectedOn` を今日にした `ChanceCatalog` を作り、`collectionSignature(鍵, 時刻, 本文, '/api/eve/chances')`（`lib/noah-collection.ts`）で署名して、`POST /api/eve/chances` へ送る。鍵は、今ある `NOAH_COLLECTION_KEY` を使う（新しい秘密を増やさない）。
7. **在庫を見張る。** 光らせてよい行（`open` で、`for.individual` が `no` でない）を数える。10 件（`CHANCE_LIMITS.stockFloor`）を切ったら、決めた 1 つの issue「機会の台帳: 直す行と、足りない分野」を、`直す行`・`読めなかった行`・`案`・`分野ごとの件数` で書き直す。10 件以上で、直す行も 0 の時は、issue に触らない。issue に書くのは公開の事実だけである。

**週に 1 回（月曜）と、issue が書き直された時、担当（Codex）がする事。本人の操作は要らない:**

1. issue の「直す行」を、公式のページで確かめる。条件・金額・締切が変わっていれば、行を直し、`version` を 1 進める。文の言い回しだけの変化なら、`quote` だけを直し、`version` は進めない。
2. 「案」から、光らせられそうな物を選ぶ。選ぶ順は、件数の少ない分野から、個人が申し込める物から、締切まで 21 日以上ある物から。
3. 公式のページ（一覧のまとめ記事は使わない）を開き、条件を 1 つずつ、`needs`（機械で照らせる）か `ask`（本人にしか分からない）に分ける。どちらにもできない条件（審査の観点など）は、`form.fields` の `hint` に書く。
4. `ask` は、同じ意味の物が台帳にもうあれば、同じ `id` を使う。問いは 30 字まで、答えは 2〜4 個。
5. 申請書の欄を `form.fields` に写す。本人の台帳から埋められる欄だけに `from` を付ける。
6. `reviewed: true` にし、`source` に、ページの文と、その日を書く。
7. `node --experimental-strip-types --test tests/eve-chance.test.mjs` を通し、PR にする。自動の検査が通ったら、ふつうの決まりで main に入れる。

### 3.3 国の補助金の公開 API（Jグランツ）

**確かめた事**（2027-01-02、[デジタル庁の説明のページ](https://developers.digital.go.jp/documents/jgrants/api/)）: 一覧は `GET https://api.jgrants-portal.go.jp/exp/v1/public/subsidies`。1 件のくわしい中身は `GET …/exp/v1/public/subsidies/id/{id}` と `GET …/exp/v2/public/subsidies/id/{id}`（`id` は 18 字まで）。一覧の返事には `id`・`title`・`target_area_search`・`subsidy_max_limit`・`acceptance_start_datetime`・`acceptance_end_datetime`・`target_number_of_employees`・`institution_name` がある。くわしい中身には `front_subsidy_detail_page_url`・`use_purpose`・`subsidy_rate` などがある。

**確かめていない事。** 一覧の検索の条件の名前と値、回数の上限、利用の条件（出典の書き方）は、上のページに書いていない。この設計を書いた環境からは、API につながらなかった（接続が切れた）。公開のほかの実装では、`keyword`・`sort=acceptance_end_datetime`・`order=ASC`・`acceptance=1` を使っている。引き継ぎ資料は「出典を出す条件つきで使える」と書いている（C193.004）。

**Codex が最初に確かめる事**（順 3 の初め。通信できる所で）:

```sh
curl -sS -m 30 -G 'https://api.jgrants-portal.go.jp/exp/v1/public/subsidies' \
  --data-urlencode 'keyword=映画' -d 'sort=acceptance_end_datetime' -d 'order=ASC' -d 'acceptance=1' \
  | jq '{count: .metadata.resultset.count, first: .result[0]}'
ID="$(curl -sS -m 30 -G 'https://api.jgrants-portal.go.jp/exp/v1/public/subsidies' --data-urlencode 'keyword=補助金' -d 'sort=acceptance_end_datetime' -d 'order=ASC' -d 'acceptance=1' | jq -r '.result[0].id')"
curl -sS -m 30 "https://api.jgrants-portal.go.jp/exp/v2/public/subsidies/id/${ID}" | jq '.result[0] | del(.application_guidelines, .outline_of_grant, .application_form)'
```

| 見る事 | 決め方 |
| --- | --- |
| 返事が 200 で、`result` が並びか | 違えば、説明のページにある `jgrants-api.yaml`（全部の仕様）を開き、条件の名前を合わせる |
| 利用の条件（出典の文、回数、二次利用） | `jgrants-api.yaml` の頭と、Jグランツの公式のページの利用規約で読む。読んだ文・URL・日を、`data/eve-chances/README.md` の「読む先の表」に写す。**読めない間は、この API を使わない。** `curated.json` だけで進める |
| 個人で申し込めるか | 一覧の返事に、個人の可否の欄が無い。だから `for.individual` は `unknown` で入り、案のままにする。担当が公募要領で確かめるまで、光らない |

検索の言葉は、分野ごとに 1 つ（`CHANCE_KEYWORDS`: 映画・写真・音楽・展示・読書・アプリ・ゲーム・出版・創業・文化・地域）。1 日 11 回まで、5 秒空ける。募集の要領の本体（`application_guidelines` などの PDF）は取りに行かない。

### 3.4 受け口

`app/api/eve/chances/route.ts` と `lib/eve-chance-api.ts` の `createEveChanceApi({ open, bucket, key, now })`:

| 入口 | 決まり |
| --- | --- |
| `GET` | 設定 `EVE_CHANCES` が閉なら 404。開なら、R2 の物を `parseChances` に通して返す。`Cache-Control: public, max-age=3600`。無い・壊れている時は 404 |
| `POST` | `verifyCollectionSignature(鍵, 時刻, 署名, 本文, now, '/api/eve/chances')` が偽なら 401。本文は 1 MiB まで（超えたら 413）。`parseChances` が通らなければ 400。前の物より `collectedOn` が古ければ 409。R2 の 1 つのキーだけを書く |
| ほか | 405 |

`EVE_CHANCES` が閉の間も、`POST` は受ける（開ける前に、中身がそろう）。

端末へ出す 1 行（0 件の時。最後に調べた日は `collectedOn`。`null` なら、同梱の行のいちばん新しい `checkedOn`）:

> いま、あなたに合う募集は見つかっていません（最後に調べた日: 1 月 3 日）。

## 4. 照らして、差し出す

### 4.1 照らし方（端末の中。モデルを呼ばない）

純粋な関数 `matchChances(items, answers, chances, now, collectedOn)` を `lib/eve-chance-match.ts` に置く。返す物は、候補と本人の行の組ごとの `ChanceMatch`。

```ts
export type ChanceMatch = {
  chance: Chance;
  item: OwnItem;
  result: 'fit' | 'ask' | 'no';  // 合う／本人の答えが要る／合わない
  asks: ChanceAsk[];             // まだ答えが無い問い。並びは、chance.ask の順
  why: { need: string; quote: string }[];   // 合った条件と、根拠の文
  state: 'open' | 'upcoming' | 'closed' | 'unverified';
  lit: boolean;                  // 光らせてよいか
};
```

1. `ownUsable` でない行と、`state` が `closed` の候補を外す。
2. `needs` を 1 つずつ見る。

| `key` | 比べる値 | 読めない時 |
| --- | --- | --- |
| `field` | `item.field` のどれかが `value` にある | 合わない |
| `stage` | `item.stage` が `value` にある | 合わない |
| `region` | `item.place` を、表 `PLACE_REGION`（都道府県の名前と、今の `tokyo` の言葉 → `JP-13` など）で直した番号が `value` にある。`value` が `ANY` を含めば、いつも合う | `ask` があれば聞く。無ければ、合わない |
| `month` | `item.when.month` を `ge`・`le` で比べる | `ask` があれば聞く。無ければ、見なかった事にして、「まだ分からない事」に 1 行出す |
| `fact:○○` | `item.facts` の値の数字を `ge`・`le`、または言葉を `in` で比べる | 同上 |
| `answer:○○` | `OwnAnswer` の値が `value` にある | その `id` の `ask` を聞く |

3. `chance.ask` のうち、`answers` に同じ `id` の答えがあれば聞かない。答えが `ok` に無ければ `no`。
4. 1 つでも合わなければ `no`。残る問いがあれば `ask`。無ければ `fit`。
5. `lit` は、次の全部が真の時だけ: `state` が `open`。`result` が `fit`、または `ask` で残りの問いが 2 つ以下（候補。`CHANCE_LIMITS.litAsks`）。`why` が 1 つ以上。`for.individual` が `no` でない。
6. `rule: 'cue'` の 11 件は、今の `supportIdeas` がそのまま照らす。`lit` は今の `idea.notify`。ただし、`state` が `open` でない行は光らせない。

**聞くのは 1 回に 1 点だけ。** `ask` がいくつ残っていても、シートに出すのは `asks[0]` だけ。答えた後に、まだ要る時は、次の 1 点に替わる。答えで `no` になった時は、その候補を静かに下げ、次の候補か「見つかっていません」を出す。

**既読は組で覚える。** `seenKey(候補の番号, 版, 本人の行の番号)`。組が変わった時（条件が変わって版が進んだ、新しい作品の行ができた）は、もう一度光ってよい。今の `read` に入っている番号は、初めて動く時に、その時にある組の全部を「もう見た」にする（直した日に、前の物がいっせいに光らないため）。

- **今の 11 件（`rule: 'cue'`）は、本人の台帳の行を持たない。** 行の番号の代わりに、`SupportIdea.sources` の 1 つずつから作った `cue:<source>:<id>` を使う（見本: `cue:eve:chat-1`）。候補と出どころの組ごとに 1 つの鍵ができる。まだ見ていない鍵が 1 つでもあれば、光ってよい。シートを開いた時は、その候補の全部の鍵を「見た」にする。同じ相談に言葉が足されても、番号は同じなので、光り直さない。
- **保存する所は、途中で替わる。** 順 1 では、今の設定（`eve.support.v1.<本人の印>`）に `seen`（鍵と時刻と答えの並び）と `hiddenAt`（見送った時刻）を足す。順 4 で本人の台帳ができた後、初めて開いた時に、2 つを IndexedDB の `seen` へ 1 回だけ写す。写した物を読み直して、数が合った時だけ、設定に `seenMoved: true` を書く。localStorage の方は消さない。写せない時は、今までの場所を読み続ける。

**並べ方。** `lit` の物が先。その中は、締切が近い → 本人の残りの手間（`apply.minutes` と、残りの問い 1 つにつき 1 分）が少ない → 上限の額が大きい。金額の通貨が違う時は、額で並べない。最後は候補の番号の順。

### 4.2 見本（今の 1 枚のシートに足す）

> **絵本の読み聞かせの会の、会場の費用に、最大 20 万円**　締切まで 18 日
>
> 助成です。費用は、先に自分で払い、後で受け取る形です。
>
> **下書きを作りました。** 8 つの欄のうち 6 つを、あなたの会の内容で埋めてあります。
>
> この市に住んでいますか？　［はい］［いいえ］
>
> ［下書きを見る］　［根拠を見る］　［明日また見る］　［見送る］

「根拠を見る」を押した後（1 つ下の層）:

> あなたの言葉から:「3 月に、駅前の喫茶店で絵本の読み聞かせの会を開きたい」（12 月 28 日の相談）　［これは違う］
>
> 募集のページから:「市内で、子ども向けの催しを開く個人」（1 月 3 日に確認）

- 並びは、[04 の今の並び](../structure/04-eve-noa-amc-sky.md#eve-support-studio)を変えない。支援の種類、条件、締切、残りの手間を先に置き、根拠は 1 つ下の層に置く。今の `Offer` の部品に、問いの 1 行と［下書きを見る］を足し、今の「提案の理由と準備メモ」（`details`）の中に、根拠の文と［これは違う］を足す。
- `ChanceMatch` から今の `SupportIdea` の形へは、`chanceIdea(match, locale, now)`（`lib/eve-chance-match.ts`）が直す。`headline`＝名前と上限の額、`timing`＝締切、`cost`＝`amount.paid` と `note`、`items`＝`apply.documents`、`official`＝`giver` と `name`、`sources`＝本人の行の根拠、`notify`＝`lit`。`category` に `'work'` を 1 つ足す（映画・事業・学び・住まい以外）。`components/eve-support-print.tsx` は、`'work'` の時に絵を出さない。一覧の印は `Files`。
- 今ある［明日また見る］［見送る］［元に戻す］［締切をカレンダーへ］は、そのまま使う。見送りは 30 日（`NOTICE_LIMITS.declinedDays`）で切れ、版が変われば別の物になる。30 日より前に直した時点で `hidden` に入っていた物は、今のとおり、本人が戻すまで出さない。

### 4.3 境界

| 場面 | 動き |
| --- | --- |
| 本人の行が 0 件 | 光らない。今の「今は新しい提案はありません」 |
| 機会が 0 件 | 光らない。3.4 の 1 行 |
| 同じ候補に、本人の行が 2 つ合う | シートは 1 枚。新しい方の行で下書きを作り、もう 1 つは根拠に並べる |
| 2 つのタブで開いている | 答えと既読は IndexedDB にあり、`visibilitychange` で読み直す。同じ問いが 2 つのタブに出ていても、先の答えを採り、後は今の答えに合わせて消える |
| 通信が無い | 同梱の行と、前に読めた物で照らす。R2 を読めない事は、画面に出さない |
| 古い版の候補への答え | `askId` は版をまたいで同じ意味なので、そのまま使う。問いの意味を変える時は、担当が新しい `id` を付ける |
| 保存が使えない | その回だけ、メモリの中で照らす。今の「保存できないため、この画面だけに反映します」を出す |
| `EVE_CHANCES` が閉 | 今の 11 件だけを、今の当て方で照らす |

## 5. 準備する・出す

### 5.1 下書き

純粋な関数を `lib/eve-chance-draft.ts` に置く。モデルを呼ばない。

```ts
export type DraftField = { id: string; label: string; hint: string; value: string | null; quote: string | null; over: boolean }; // over は、字数を超えたか
export function chanceDraft(chance: Chance, item: OwnItem, answers: ReadonlyMap<string, OwnAnswer>): DraftField[];
export function chanceDraftText(chance: Chance, fields: readonly DraftField[], ja: boolean): string;    // コピーする文
export function chanceDays(chance: Chance, now: number): { what: 'documents' | 'write' | 'close'; on: string }[]; // さかのぼった日取り
export function chanceInquiry(chance: Chance, item: OwnItem): string | null;
```

1. 欄の `from` を見て、本人の台帳か答えの値を、言葉のまま写す。値には、根拠の文（`quote`）を付ける。答えから写した時の根拠は、「○月○日に、あなたが答えた事」。
2. 値が無い欄と、`from` の無い欄は `null`。画面には「ここは、あなたが書く所です」と `hint` を出す。**推測の文を入れない。**
3. 字数を超えた値は、切らない。`over` を真にして、「○字まで。今は○字です」と出す。
4. 日取りは、締切からさかのぼる。書類をそろえる日＝7 日前（`DRAFT_LIMITS.documentsDays`）、書き終える日＝3 日前（`DRAFT_LIMITS.writeDays`）。もう過ぎた日は「今日」にする。常設の機会には出さない。
5. 問い合わせの文は、`chance.inquiry.text` の `{name}` に、本人の行の名前を入れるだけ。相談の題やファイルの名前は入れない。今の 11 件の文は、変えない。

端末の中の Eve の[型に流し込む](eve-on-device-one-20270101.md)は、「会のねらい」のような文の欄を、本人が［この欄を一緒に書く］を押した時だけ使う。根拠の無い事は書かない。最初の版には入れない（作る順の外。7 番の型が main に入った後に、この関数の後ろに足す）。

### 5.2 線引き

- 作るのは、**本人が自分で出す申請の下書き**まで。
- お金をもらって役所の書類を作る事は、専門の資格の仕事である（[給付の申請もれ](noah-benefit-finder.md)の「しない事」）。Eve は、それをしない。お金も取らない。
- `kind` が `benefit` の候補（役所の給付）では、下書きを作らない。窓口と、持って行くメモまで（給付の申請もれと同じ線）。`form.fields` を空にし、`parseChances` が、`benefit` なのに欄がある行を断る。

### 5.3 出すのは、本人の 1 回

Eve は、申請も問い合わせも送らない。本人が押す所を、1 回にまとめる（[本人の 1 回](eve-effort-ledger-20270101.md)）。

> **あなたにしかできない事が 1 つあります（約 3 分）**
>
> 申請のページを開き、下書きを貼って、送る。　［ページを開く］［下書きをコピー］

分は `apply.minutes`。［ページを開く］は、新しいタブで `apply.url` を開くだけ。下書きを送らない。URL に、本人の事を入れない。

出した後の結果（通った、入金があった）は、追わない。記録もしない（10.2 の 5）。［ページを開く］を押した事だけを `OwnSeen.answer` に残す。同じ候補で、もう光らせず、鳴らさないためである。申し込んだかどうかは、聞かない。

## 6. 静かな知らせ（Eve から先に知らせる時の、共通の決まり）

### 6.1 知らせは 2 種類

| 種類 | 中身 | 決まり |
| --- | --- | --- |
| 仕事の知らせ | 完了／あなたの番／上限で止めた／失敗が続いて止めた | 今ある物のまま。この文書では変えない |
| 差し出し | 頼まれていないのに、Eve が見つけた・作った物 | 下の 6.2。**全部で 1 つの枠** |

Eve が先に見つける仕組みは 6 つある。今のコードで、本人の気を引く物（光か、画面の外の合図）を出すのは 2 つだけである。ほかの 4 つは、本人が自分で開いた画面に並ぶだけなので、枠を使わない。**あとから気を引く物を出す時は、必ず `noticeBudget` を通す。**

| 仕組み | 今の出方 | `noticeBudget` |
| --- | --- | --- |
| Support Studio | 花の光 | 通す（`source: 'support'`） |
| Eve が作って届ける（`lib/eve-need-builder.ts`。生む決まり `eveBirthCandidates` の候補も、ここから届く） | 画面の外の合図 1 回 | 通す（`source: 'need-build'`） |
| 困りごとからのおすすめ（`components/noah-need-panel.tsx`） | 開いた画面に並ぶ | 通さない |
| 給付の申請もれ（`/noah/benefits`） | 本人が開いて答えた後に並ぶ | 通さない |
| X のいいね係（`components/noah-x-likes.tsx`） | 設定の画面に並ぶ | 通さない |
| 生む決まり（`lib/eve-agent-ecosystem.ts`） | 自分では出さない。上の「作って届ける」へ渡す | 通さない |

### 6.2 差し出しの決まり

1. **1 日 1 件まで**（候補。`NOTICE_LIMITS.perDay`）。どの仕組みから出ても、合わせて 1 件。日の境は、本人の端末の時間帯の 0 時。
2. **夜 22 時から朝 7 時は出さない。** 朝へ回す。今ある `standingQuiet` と `standingPushAfter`（`lib/noah-standing-contract.ts`）を使う（数は、今ある `quietFromMinute`・`quietToMinute`）。
3. **同じ物を 2 度出さない。** 版が変わった時と、新しい本人の行に合った時だけ、もう一度出せる。まだ見ていない光は、次の日も点いたままにする。それは新しい 1 件に数えない。
4. **断られたら、30 日は出さない**（`NOTICE_LIMITS.declinedDays`。今ある `EVE_BIRTH_QUIET_DAYS` と同じ数）。
5. **締切の例外。** 締切まで 72 時間（候補。`NOTICE_LIMITS.urgentHours`）を切った物は、その日の枠を使っていても、1 回だけ出せる。1 つの物につき 1 回。夜の決まりは、例外でも守る。
6. **順番。** 同じ日に候補がいくつもある時は、締切が近い物、本人の手間が少ない物、額が大きい物の順。
7. **中身を書かない。** 画面の外の知らせの文には、内容を入れない（「Eve が 1 つ見つけました」）。`sensitive` の候補は、画面の外へ出さない。
8. **理由を必ず付ける。** 開いた時に「なぜ今」が 1 行で出る（「締切まで 18 日です」「新しい募集です」「条件が変わりました」）。根拠の文は、1 つ下の層にある。
9. **数で急かさない。** 件数の印、赤い色、点滅は出さない（今ある決まり）。多色の光は、Support Studio だけ（[DESIGN.md](../../DESIGN.md)）。

純粋な関数を、新しい `lib/eve-notice.ts` に置く。**数の定数 `NOTICE_LIMITS` だけは、別の新しい `lib/eve-notice-limits.ts` に置く。** 見送りの 30 日は順 1 で要り、知らせは順 7 で作るためである。`lib/eve-notice.ts` は、それを読んで、そのまま外へ出す。

```ts
// lib/eve-notice-limits.ts（順 1）
export const NOTICE_LIMITS = Object.freeze({ perDay: 1, urgentHours: 72, declinedDays: 30, leadHours: 72, jitterHours: 48, ringHours: 48, lateRingHours: 24 }); // どれも候補
// lib/eve-notice.ts（順 7）
export type NoticeSource = 'support' | 'need-build' | 'morning'; // morning は、本人がその場で頼んだ朝の知らせ。差し出しではないので、noticeBudget に渡さない
export type NoticeItem = { key: string; source: NoticeSource; closesAt: number | null; ownerMinutes: number; amountMinor: number | null; currency: string | null; sensitive: boolean };
export type NoticePast = { key: string; at: number; urgent: boolean; answer: 'none' | 'opened' | 'declined' | 'opened-form'; answeredAt: number | null };
export type NoticeDecision =
  | { kind: 'show'; key: string; urgent: boolean; why: 'kept' | 'new' | 'urgent' }
  | { kind: 'later'; key: string; at: number; why: 'quiet' | 'budget' }
  | { kind: 'none'; why: 'empty' | 'seen' | 'declined' | 'expired' };
export function noticeBudget(now: number, past: readonly NoticePast[], items: readonly NoticeItem[], timeZone: string): NoticeDecision;
// 画面の外で鳴らす予約。予約しない時は null。jitterHours は、端末が決めた 1〜48 の整数（6.3 の 1）
export function noticeBooking(input: { lit: boolean; sensitive: boolean; closesAt: number | null }, now: number, jitterHours: number): { ringAt: number; urgent: boolean; expiresAt: number } | null;
```

**呼ぶ側の決まり。** `items` には、呼ぶ仕組みが、自分の物だけを入れる（Support Studio は自分の候補、「Eve が作って届ける」は届ける 1 件）。`past` には、知っている全部の仕組みの物を入れる。だから、点いたままの物は仕組みごとに 1 つで、新しく出す枠は、合わせて 1 日 1 件になる。

動きの順:

1. 締切を過ぎた物を外す。全部がそうなら `none`・`expired`。初めから 0 件なら `none`・`empty`。
2. `answer` が `none` の物が `past` にあり、`items` にもあれば、それを `show`・`kept`（点いたまま）。
3. 断られて 30 日たっていない物を外す。残りが 0 なら `none`・`declined`。見た物（`opened`・`opened-form`）を外す。残りが 0 なら `none`・`seen`。
4. 6 の順で並べ、先頭を選ぶ。
5. 夜なら `later`・`quiet`（`at` は `standingPushAfter`）。
6. 今日（`timeZone` の日）に出した、`urgent` でない物が `perDay` より少なければ `show`・`new`。
7. 枠を使い切っていれば、締切まで 72 時間を切った物のうち、まだ `urgent` で出していない先頭を `show`・`urgent`。無ければ、先頭を `later`・`budget`（`at` は次の日の 7 時）。

### 6.3 知らせの道

| 道 | 既定 | 開け方 |
| --- | --- | --- |
| 花の光（画面の中） | 開いている | — |
| プッシュ（この端末の知らせ） | 閉じている | 本人が、今ある知らせの設定（`/noah/preferences` の `NoahPushSettings`）で端末を足し、「Eve からの知らせ」で選ぶ |
| Telegram（Eve から先に送る） | 閉じている | Telegram をつないだ本人が、Eve の相談の「履歴と設定」の「Eve からの知らせ」で選ぶ |

**選ぶ所は、Support Studio の外に置く。** Support Studio は外部接続を扱わない、という本人の決めを守るためである。新しい部品 `components/eve-notice-setting.tsx` を、Eve の相談の「履歴と設定」（`components/noah-engineering-eve.tsx` の `EveTelegramLink` の隣）に置く。

締切のある物は、画面を開かないと気づけない。だから、**締切のある候補が初めて見つかった時に、1 回だけ**、シートのいちばん下に 1 行を出す。

> 締切のある知らせを、画面を閉じている時にも受け取れます。　［受け取り方を選ぶ］　［いいえ］

［受け取り方を選ぶ］は、シートを閉じて「履歴と設定」を開く。そこに出る物:

> **Eve からの知らせ**　多くて 1 日 1 件。夜は鳴らしません。中身は書きません。
>
> ［受け取らない］　［この端末で］　［Telegram で］

つながっていない道は押せず、横に「先に、上の『Telegram とつなぐ』を押してください」のように、次の一手を 1 つ出す。

**鳴らし方。** 照らすのは端末の中だけなので、サーバーは、何が見つかったかを知らない。端末が「この時刻に 1 回だけ鳴らして」と、**中身の無い予約**をする。

1. 道を開けた本人の端末で、締切があり、`sensitive` でない候補が `lit` になった時、`POST /api/eve/notice` に `{ action: 'book', key, ringAt, urgent, expiresAt }` を送る。時刻は `noticeBooking` が決める。**締切は送らない。** 公開の募集の締切と比べれば、どの募集かが分かるからである。

| 場面 | `ringAt` | `expiresAt` |
| --- | --- | --- |
| ふつう | 締切の 72 時間前（`leadHours`）から、さらに 1〜48 時間（`jitterHours`）早めた時刻。正時に切り下げる | `ringAt` の 48 時間後（`ringHours`） |
| 上の時刻が、もう過ぎている | 今から 24 時間後（`lateRingHours`）を、正時に切り上げる | `ringAt` の 24 時間後（`lateRingHours`） |
| 上のどちらでも、`expiresAt` が締切を越える | 予約しない（`null`） | — |

   `urgent` は、`ringAt` が締切の 72 時間前より後の時だけ真。ずらす数は、`salt`・`'jitter'`・`seenKey` をつないだ SHA-256 の初めの 4 バイトを 48 で割った余りに、1 を足す。同じ候補には、いつも同じ数になる。`key` とは別の計算なので、サーバーは、ずらした数を当てられない。0 は使わない。締切のちょうど 72 時間前になり、ずらした意味が無くなるためである。
2. `key` は、`meta` の乱数（`salt`）と `seenKey` の SHA-256。**送らないのは、募集の名前・番号・締切・分野・金額と、本人の言葉である。** サーバーに渡るのは、選んだ道・時間帯の名前・時刻・中身の分からない印だけ。正直に書くと、時刻から、近い時期の募集の見当はつく事がある。
3. 本人がシートを開いた・［見送る］を押した・［ページを開く］を押した・［読むのをやめる］を押した時、`{ action: 'cancel', key }` で取り消す。
4. 花の光を出した日は、`{ action: 'shown' }` を送る（道を開けた人だけ）。サーバーの側の 1 日の枠と合わせるため。中身は無い。
5. 毎分の合図（`app/api/noah/automation/tick/route.ts`）が `eveNoticeTick()` を呼ぶ。時刻が来た予約を、1 回に 50 件（`NOTICE_TICK_BATCH`。候補）まで見る。夜なら朝へ延ばし、その日の枠を使っていれば次の朝へ延ばす。`expiresAt` を過ぎたら、鳴らさずに `expired` にする。
6. 鳴らす前に、`booked` → `sending` を 1 つの文で取る。取れた時だけ送る。プッシュは `notifyOwnerDelivered(owner, 'eve-notice:' + id)`。Telegram は、`eveTelegramServer()` に足す `notify(owner, text)`（つながっていて、`EVE_TELEGRAM` がその人に開いている時だけ、`telegramBot(token).send` を 1 回呼ぶ）。
7. 結果が分からない時（時間切れ、途中で落ちた）は `unknown` にし、**もう鳴らさない**。送れなかったと分かった時は `failed`。やり直さない。本人は、次に開いた時に花の光で気づける。
8. **朝の知らせ。** [初めての 1 回と、次の朝](eve-first-morning-20270101.md)の「あしたの朝に知らせる」は、同じ `book` に、省ける `source: 'morning'` を付けて送る（省くと `support`）。本人がその場で押して頼んだ知らせなので、差し出しの枠には数えない。夜の決まりは守る。`key` は `salt`・`'morning'`・鳴らす日の SHA-256、`expiresAt` は `ringAt` の 12 時間後。`EVE_NOTICE` が閉じている時と、道を選んでいない時は、あちらが押す所を出さない。文は「きのうの続きが、Eve にあります。」。

「Eve が作って届ける」は、`offer` の中の `deps.notify` を、`eveNoticeGate(owner, 'need-build', requestId, () => deps.notify(…))`（`lib/eve-notice-server.ts`）に通す。**今ある知らせを消さない。**

| 本人の道 | する事 |
| --- | --- |
| `EVE_NOTICE` がその人に閉 | 今のまま、すぐ鳴らす。D1 を読まない・書かない |
| 開。道をまだ選んでいない（`eve_notice_routes` に行が無い） | 今と同じプッシュで鳴らす。枠と夜の決まりだけを足す。時間帯は `Asia/Tokyo` と見る |
| 開。「この端末で」・「Telegram で」を選んだ | 選んだ道で鳴らす。枠と夜の決まりを足す |
| 開。「受け取らない」を選んだ | 鳴らさない。画面には、今のとおり並ぶ |

`eveNoticeGate` は、`noticeBudget` に自分の 1 件を渡す。`past` は、その人の `eve_notices` の、`sent`・`unknown`・`shown`（`morning` を除く）の行から作る。答えが `show` なら、行を `sending` で足し、プッシュの時は渡された `deps.notify` を、Telegram の時は 6 の `notify` を 1 回呼び、`sent`・`failed`・`unknown` にする。`later` なら、`booked` の行（`ring_at` は答えの `at`、`expires_at` はその 48 時間後）を足すだけで、毎分の合図が、6 と同じ送り方で鳴らす。`item_key` は、`eve-need:<番号>` の SHA-256。

プッシュの文は、今の `public/sw.js` が、題「Noah」、文「確認できる更新があります。Noahを開いて確認してください。」で出す。予約の時に、端末は IndexedDB の `meta` へ `{ name: 'ring', kind: 'support' | 'morning', until }` を書く（`until` は `expiresAt`）。`sw.js` の `push` は、`eve-own-ledger-v1` の `meta` に、期限の内の `ring` があれば、題「Eve」と、下の文と、`data.path` を使い、その印を消す。読めない時は、今の文のまま。

| `kind` | 文 | `data.path` |
| --- | --- | --- |
| `support` | Eve が 1 つ見つけました。 | `/noah/engineering#eve-support` |
| `morning` | きのうの続きが、Eve にあります。 | `/noah/engineering` |

**`notificationclick` も直す。** 今は、`data.path` を読まず、いつも `/noah/activity` を開く。`event.notification.data?.path` が、上の 2 つか `/noah/activity` の時だけ、それを使う。ほかの値は `/noah/activity` にする。

Telegram の文（`morning` の時は、上の表の文に「Eve を開くと、見られます。」を続ける）:

> Eve が 1 つ見つけました。Eve を開くと、見られます。

**足す表**（足すだけの migration `<次の番号>_eve_notices.sql`。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。`<次の番号>` は、PR を出す時の main の最後の次。今の最後は `0153`。一緒に直す物は、今ある migration と同じ: `drizzle/meta/_journal.json` と `drizzle-main/meta/_journal.json`（`when` は、今の最後の値より大きくする）、`db/schema.ts`、`data/database-status.json`、`tests/database-status.test.mjs` と `tests/migration-union.test.mjs` の一覧（今ある行は変えない）。確かめは `npm run schema:check`・`npm run database:check`。本番の D1 へは、`AGENTS.md` §6 の「足す migration」の 4 つの条件で当てる。今ある表・列・行・trigger は変えない）:

```sql
-- Eve: 差し出しの知らせ（2026-12 の表は変えない。足すだけ。docs/services/eve-quiet-notice-20270101.md の 6.3）。
-- 何が見つかったか・締切・募集の番号は置かない。item_key は、端末の中の乱数を混ぜた SHA-256（need-build は、作った番号の SHA-256）。
-- expires_at は、鳴らすのをやめる時刻で、募集の締切ではない。morning は、本人が頼んだ朝の知らせ（差し出しの枠に数えない）。
-- 何も入っていない DB に 2 回流しても、定義は変わらない。
CREATE TABLE IF NOT EXISTS eve_notice_routes (
  owner TEXT PRIMARY KEY NOT NULL CHECK (length(owner) BETWEEN 1 AND 256),
  route TEXT NOT NULL CHECK (route IN ('none', 'push', 'telegram')),
  time_zone TEXT NOT NULL CHECK (length(time_zone) BETWEEN 1 AND 64),
  chosen_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS eve_notices (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner TEXT NOT NULL CHECK (length(owner) BETWEEN 1 AND 256),
  source TEXT NOT NULL CHECK (source IN ('support', 'need-build', 'morning')),
  item_key TEXT NOT NULL CHECK (length(item_key) = 64),
  state TEXT NOT NULL CHECK (state IN ('booked', 'sending', 'sent', 'failed', 'unknown', 'cancelled', 'expired', 'shown')),
  urgent INTEGER NOT NULL DEFAULT 0 CHECK (urgent IN (0, 1)),
  ring_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  local_day TEXT NOT NULL CHECK (length(local_day) = 10),
  created_at INTEGER NOT NULL,
  settled_at INTEGER,
  CHECK (expires_at >= ring_at),
  CHECK ((state IN ('booked', 'sending')) = (settled_at IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS eve_notices_item ON eve_notices(owner, source, item_key);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_notices_due ON eve_notices(state, ring_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_notices_day ON eve_notices(owner, local_day, state);
```

- `local_day` は、鳴らす予定の日（本人の時間帯）。延ばした時は、一緒に直す。
- `shown` の行の `item_key` は、`shown:` とその日の SHA-256。だから、1 日に 1 行だけ。`source` は `support`、`ring_at`・`expires_at`・`settled_at` は、3 つとも光らせた時刻。
- **取り消した予約は、もう一度入れられる。** `book` は `INSERT … ON CONFLICT(owner, source, item_key) DO UPDATE SET state = 'booked', urgent = excluded.urgent, ring_at = excluded.ring_at, expires_at = excluded.expires_at, local_day = excluded.local_day, settled_at = NULL WHERE eve_notices.state = 'cancelled'`。道を「受け取らない」にした後に戻した時のためである。`booked`・`sending`・`sent`・`failed`・`unknown`・`expired` の行は、変えない（200 を返し、二度は鳴らさない）。
- 終わった行は 90 日（`NOTICE_KEEP_DAYS`。候補）で消す。本人が道を「受け取らない」に替えた時は、`booked` の行を全部 `cancelled` にする。

受け口 `app/api/eve/notice/route.ts`（`lib/eve-notice-api.ts` の `createEveNoticeApi`）。本人確認は `requestUser`。今ある `/api/noah/push` と同じ守り（同じ所からの操作、`OWNER_SCOPE_HEADER`、JSON、2 KB まで）:

| 操作 | 返す物 |
| --- | --- |
| `GET` | `{ open, ownerScope, route, revision, rungToday, routes: { push, telegram } }`。`EVE_NOTICE` がその人に閉なら `{ open: false }` |
| `route`（`route`・`timeZone`・`revision`） | 道を替える。`revision` が違えば 409 |
| `book`・`cancel`・`shown` | 上の 1・3・4・8。`book` と `cancel` は、省ける `source`（`support` か `morning`）を受ける。`need-build` は 400。`expiresAt` は `ringAt` の 48 時間後まで。道が `none` の人の `book` は 409。1 人の `booked` は 20 件まで（超えたら 429） |

### 6.4 成果の数え方

光った数・出した数は、成果ではない。数えるのは、本人が押した回数である（［下書きを見る］［ページを開く］。[手間の通帳](eve-effort-ledger-20270101.md)の端末の中の記録）。運営へは送らない。入った額は、この文書では数えない（10.2 の 5）。

## 7. 読む事の許し

今は、初めから読む。04 の言葉は「本人が許可した記録だけ」。そろえる。

- **初めて光る前に、1 回だけ知らせる。** 合う候補が初めてできた時、光らせる前に、Eve の相談の画面の「履歴と設定」の上に 1 行を出す。本人が何も押さなければ、次にその画面を開いた時から光る。その場で［読むのをやめる］を押せる。

> Eve は、この端末の中にある、あなたの相談の言葉を読んで、合う募集を探しています。外へは送りません。　［読むのをやめる］

- 出した事は、今の設定（`eve.support.v1.<本人の印>`）に `told: <時刻>` で残す。1 度出したら、もう出さない。同じ文は、Support Studio の設定の中にも、いつもある。
- 出す所: `EveSupportStudio` が `onTell(true)` を `components/noah-shell.tsx` に渡し、`NoahSurfaceContext`（`components/noah-surface-context.ts`）の新しい 2 つ、`supportTell`（出すか）と `pauseSupport()`（やめる）を、`components/noah-engineering-eve.tsx` が読む。
- 設定（今の「Eve が使う情報」の画面）に足す物は 2 つ。**読む物ごとの切り替え**（相談／選んだフォルダ／Eve で作った物／この端末が受け取った Telegram の相談。今の 1 つの切り替えの下に並べる）と、**［覚えた事を全部消す］**。消すのは `ownLedger.clear`。戻せないので、押した後に「作品の記録 ○件と、答えた事 ○件を消します」と 1 回だけ確かめる。相談そのものは消さない。
- ［読むのをやめる］の後は、新しく読まず、光らせず、予約を取り消す。覚えた行は、消すと言うまで残す。

## 8. Noah の Agent 案／Eve の si 案（[04 の比較](../structure/04-eve-noa-amc-sky.md#eve-placement)）

成果: 本人が探さなくても、合う募集と、埋めた下書きが、締切の前に届く。確認日 2027-01-02。

| | Noah の Agent 案 | Eve の si 案 |
| --- | --- | --- |
| 形 | 「募集を探す係」の Agent を載せる（給付の申請もれは、この形に近い） | Eve が、端末の中の本人の台帳と照らす |
| 利点 | 分野ごとに、くわしい係を増やせる。くり返し頼める。画面を閉じていても動く | 本人が何も入れなくてよい。本人の記録が外へ出ない |
| 弱点 | 頼まないと動かない。本人の作品の事を、毎回伝える事になる | 端末が替わると、台帳が分かれる。照らすのは、画面を開いた時だけ |
| 再利用 | 給付の申請もれの行の形、[Agent 収集](noah-agent-collection.md)の署名と動かし方 | 今の Support Studio、夜を避ける決まり、知らせの土台 |
| 権限とデータ | 頼む時に渡した物だけ。外へ送る権限は持たない | 端末の中の記録を読む許し。台帳の中身は外へ出さない。サーバーに渡すのは、選んだ道・時間帯の名前・時刻・中身の分からない印だけ（道を開けた人だけ）。時刻から、近い時期の募集の見当はつく事がある |
| 費用と時間 | 調べるたびに、モデルの計算がかかる。1 回の時間は測っていない | 0 円。照らす所は、モデルを呼ばない。担当が募集を確かめる手間が、週に 1 回かかる |
| 検証方法 | 同じ架空の言葉（9 章）を渡し、合う候補が出るかを見る | 9 章の N1〜N44 |
| 根拠と確認日 | 給付の申請もれの設計書。2027-01-02 | 0 章の、main `fa2cf9b63` のコード。2027-01-02 |

結論: **分担**。機会の台帳と集める係は、共通の土台にする。気づく・準備する・知らせるは、Eve の si。ある分野を毎月くわしく調べたい人は、Noah の Agent に頼める。受け渡しは、候補の番号と版。片方だけにしないのは、Agent だけでは頼まないと動かず、Eve だけでは募集の情報が古くなるためである。集める係が止まった時は、行が期限（14 日・180 日）で `unverified` になり、Eve は新しい候補を光らせない。実装の管理先は、集める係と台帳が Noah、照らす所と知らせが Eve である。

[最初の 1 円](noah-first-yen-20270101.md)は、助成の候補を `ref` の `chance` で持てる。番号は、この台帳の `id`。結果は追わない。

## 9. この設計の受入（架空の言葉で確かめる）

試験の時計は、ことわりが無ければ `2027-01-20T10:00:00+09:00`、時間帯は `Asia/Tokyo`。見本の候補 `sample-reading-fund` は、3.1 の記入例に、`window.closes` = `2027-02-07T18:00:00+09:00`、`checkedOn` = `2027-01-19`、`reviewed` = 真、`amount.max` = 200000 を足した物。

| 番号 | 本人の言葉・場面 | 期待する結果 | 試験のファイル |
| --- | --- | --- | --- |
| N1 | 「3 月に、駅前の喫茶店で絵本の読み聞かせの会を開きたい」 | 行が 1 つ。`kind: plan`・`field: ['reading']`・`stage: thinking`・`who: owner`・`name: 絵本の読み聞かせの会`・`place: 駅前の喫茶店`・`when.month: 3`。`sample-reading-fund` は `ask`（残りの問い 2）で `lit` が真 | `tests/eve-own-read.test.mjs`・`tests/eve-chance-match.test.mjs` |
| N2 | 「読み聞かせの会はやめた。もうやらない」 | 行は 1 つで `stopped`。`lit` 0。今の 11 件の当て方でも、手がかり 0 | 同上 |
| N3 | 「友達が読み聞かせの会を開くらしい」 | `other`。`lit` 0。今の 11 件の当て方でも、手がかり 0 | 同上 |
| N4 | N1 の後に「読み聞かせの会、やっぱり 9 月にする」 | 行は 1 つのまま。`when.month: 9`。`name` と `stage` は変わらない。出どころは 2 つ | `tests/eve-own-read.test.mjs` |
| N5 | 根拠の文が無い値（`source` が空の行を書く） | `read` が断る。台帳に 0 行 | `tests/eve-own-ledger.test.mjs` |
| N6 | `collectedOn` が `2027-01-20`。確かめ日が 15 日前（締切がある）・181 日前（常設）・15 日前（常設） | 前の 2 つは `unverified` で `lit` 偽、「要確認」に出る。3 つ目は `open` で、光ってよい。14 日前・180 日前ちょうどは `open` | `tests/eve-chance.test.mjs` |
| N7 | `now` が `2027-02-07T18:00:00+09:00` | `closed`。一覧に出ない。1 秒前は `open` | 同上 |
| N8 | 前に見た候補の締切が延びた（`version` 1 → 2） | もう一度 `lit`。`seenKey` が違う | `tests/eve-support-seen.test.mjs` |
| N9 | 同じ候補で、新しい作品の行ができる | もう一度 `lit` | 同上 |
| N10 | 問いが 2 つある候補で、「この市に住んでいますか」に［はい］ | 出ている問いは、いつも 1 つ。答えは `OwnAnswer` に 1 行。次の候補の同じ `id` の問いは出ない。残りの問いは 1 | `tests/eve-chance-match.test.mjs`・`tests/eve-support-studio.test.mjs` |
| N11 | 同じ日に、`support` と `need-build` から 1 件ずつ | 出るのは 1 件（`show`・`new`）。もう 1 件は、`items` に自分の 1 件だけ、`past` に前の 1 件を入れて呼ぶと、`later`・`budget`、`at` は次の日の 7 時 | `tests/eve-notice.test.mjs` |
| N12 | 23 時に候補が見つかる | `later`・`quiet`、`at` は `2027-01-21T07:00:00+09:00` | 同上 |
| N13 | 別の仕組みの物で枠を使った日に、締切まで 48 時間の候補。出した事を `past` に足して、もう 1 度呼ぶ | 1 回目は `show`・`urgent`。2 回目は `show`・`kept`（点いたまま。新しい 1 件に数えない）。画面の外の合図は、合わせて 1 回 | 同上 |
| N14 | ［見送る］を押す | 29 日後は出ない。31 日後は出てよい。版が変われば、次の日でも出てよい | `tests/eve-support-seen.test.mjs`・`tests/eve-notice.test.mjs` |
| N15 | 画面の外の知らせの文と、`POST /api/eve/notice` の本文 | 募集の名前・作品の名前・分野・金額が 0。本文の鍵は `action`・`key`・`ringAt`・`urgent`・`expiresAt` だけ（朝の知らせの時だけ `source` が増える）。`ringAt` と `expiresAt` は、その候補の `closes` とも、その 72 時間前とも等しくない（ずらす数が 1 の時と 48 の時） | `tests/eve-notice-api.test.mjs` |
| N16 | 光らせてよい行が 0 件。`collectedOn` は `2027-01-03` | 光らない。「見つかっていません（最後に調べた日: 1 月 3 日）」。集める係は、issue の本文を作る | `tests/eve-support-studio.test.mjs`・`tests/eve-chance-collect.test.mjs` |
| N17 | 下書きの「会のねらい」（`from` が無い） | `value` は `null`。「ここは、あなたが書く所です」。「会の名前」と「会場」は、N1 の言葉で埋まる | `tests/eve-chance-draft.test.mjs` |
| N18 | 台帳に 3 行ある端末で、一通り使う間の通信を全部調べる | 行の言葉（名前・場所・文）が、通信の中身と URL に 0 回 | `tests/eve-support-studio.test.mjs` |
| N19 | 「読むのをやめる」を押す | `readEveSupport` も `ownLedger.read` も、0 回。光らない。予約は取り消し | 同上 |
| N20 | 家計の話から見つかった候補（`sensitive: true`）。道は `push` | 予約 0。シートの中には出る | `tests/eve-notice.test.mjs` |
| N21 | 「友達と映画を作る」「友達が場所を貸してくれるので、上映会を開きたい」「母の日に会を開きたい」 | 3 つとも `owner` | `tests/eve-own-read.test.mjs` |
| N22 | 直した後に初めて開く。`read` に `arts-tokyo-2026-3` がある | 光らない。`hidden` に前からある物も、出ない | `tests/eve-support-seen.test.mjs` |
| N23 | 今の 11 件を `curated.json` へ移した後に、今ある試験を全部動かす | `tests/eve-support.test.mjs`・`tests/eve-support-actions.test.mjs`・`tests/eve-support-activity.test.mjs` が、1 字も変えずに通る | 今ある 3 本 |
| N24 | 形の違う行（`quote` が空、`https` でない URL、同じ `id` が 2 つ、`benefit` なのに下書きの欄、`ok` に無い答え） | `parseChances` が、行の番号と欄の名前を付けて断る | `tests/eve-chance.test.mjs` |
| N25 | 集める係。3 つのページのうち、1 つは `quote` が入っている、1 つは無い、1 つは 403 | 1 つ目だけ `checkedOn` が進む。2 つ目は「直す行」、3 つ目は「読めなかった行」。条件と金額は、どれも変わらない | `tests/eve-chance-collect.test.mjs` |
| N26 | `POST /api/eve/chances` に、違う署名・古い `collectedOn`・正しい物 | 401・409・200。保存は最後の 1 回だけ | `tests/eve-chance-api.test.mjs` |
| N27 | `EVE_CHANCES` が閉・R2 が空・通信切れ | `GET` は 404。画面は、同梱の行で照らす。誤りの文は出ない | `tests/eve-chance-api.test.mjs`・`tests/eve-support-studio.test.mjs` |
| N28 | 「朗読会を開きたい」と「写真の展示を開きたい」 | 行は 2 つ（名前も分野も違う） | `tests/eve-own-read.test.mjs` |
| N29 | ［これは違う］を押す | `dropped`。光が消える。同じ文を読み直しても、戻らない | `tests/eve-own-ledger.test.mjs` |
| N30 | 「この市に住んでいますか」に［いいえ］ | `no`。候補が下がり、次の候補か「見つかっていません」 | `tests/eve-chance-match.test.mjs` |
| N31 | シートを 390 px と 1280 px で開く | 横のはみ出し 0、44 px より小さい押す所 0。問いは 1 つ | `tests/eve-support-studio.test.mjs` と、ブラウザでの確かめ |
| N32 | 「会の名前」が 41 字 | `over` が真。切らない。「40 字まで。今は 41 字です」 | `tests/eve-chance-draft.test.mjs` |
| N33 | `kind: 'benefit'` の候補 | 下書きの押す所が無い。窓口とメモだけ | 同上 |
| N34 | 同じ時刻に、合図が 2 つ重なる | 鳴るのは 1 回。もう 1 つは取れない | `tests/eve-notice-api.test.mjs` |
| N35 | Telegram へ送った後、返事が来ない | `unknown`。次の合図で、もう送らない | 同上 |
| N36 | `EVE_NOTICE` が閉 | 花の光は今のまま。「Eve が作って届ける」は、今と同じ時刻に 1 回鳴る。D1 に何も書かない | `tests/eve-notice-api.test.mjs`・今ある `tests/eve-need-*.test.mjs` |
| N37 | ①「上映する予定はやめた。もう作らない」②「友達が上映する予定らしい」③「短編を編集中」 | 今の 11 件の当て方で、①② は手がかり 0（直す前は `public` などが付く）。③ は `film` が付く | `tests/eve-own-read.test.mjs` |
| N38 | `noticeBooking`。締切まで 18 日・60 時間・47 時間。ずらす数は 1 と 48。締切が無い・`sensitive`・`lit` が偽も渡す | 18 日は、締切の 73 時間前と 120 時間前で、`urgent` は偽、`expiresAt` は 48 時間後。60 時間は、今から 24 時間後で、`urgent` は真、`expiresAt` は 24 時間後。47 時間と、ほかの 3 つは `null`。どの `expiresAt` も、締切を越えない | `tests/eve-notice.test.mjs` |
| N39 | 予約した後に「受け取らない」を選び、もう一度「この端末で」を選んで、同じ候補を `book` する。別に、`sent` の行へ `book` する | 前は `booked` に戻る。行は 1 つ。後は `sent` のまま | `tests/eve-notice-api.test.mjs` |
| N40 | `EVE_NOTICE` が開。「Eve が作って届ける」を、道の行が無い人・「受け取らない」の人・夜 23 時で、道の行が無い人に通す | 1 人目は、今と同じプッシュが 1 回。2 人目は 0 回。3 人目は、次の朝 7 時の後に 1 回 | `tests/eve-notice-api.test.mjs` |
| N41 | `source: 'morning'` で `book`。その日に `support` も 1 件ある。別に、道が `none` の人と、`source: 'need-build'` で送る | 朝の知らせも `support` も、1 回ずつ鳴る（枠に数えない）。道が `none` は 409。`need-build` は 400 | 同上 |
| N42 | localStorage に `seen` が 2 つと `hiddenAt` が 1 つある端末で、順 4 の後に初めて開く。次に、IndexedDB に書けない端末で開く | 前は IndexedDB に 3 つ写り、光り直さない。もう一度開いても、増えない。後は、今までの場所を読み、光り直さない | `tests/eve-support-seen.test.mjs` |
| N43 | `cue` の候補で、出どころの相談が `chat-1`。見た後に、`chat-1` へ言葉が足される。次に、新しい `chat-2` でも当たる | 足されただけでは光らない。`chat-2` ができた時は、もう一度光る | 同上 |
| N44 | `sw.js` の `push` と `notificationclick`。期限の内の `ring`（`support`・`morning`）、期限の切れた `ring`、読めない DB。`data.path` に知らない値 | 前の 2 つは、それぞれの文と行き先。次の 2 つは、今の文と `/noah/activity`。知らない値は `/noah/activity` | `tests/eve-notice-sw.test.mjs` |

`tests/eve-support.test.mjs`・`tests/eve-support-actions.test.mjs`・`tests/eve-support-activity.test.mjs`・`tests/eve-need-*.test.mjs` は、今ある。表のほかの試験のファイルは、この設計で新しく作る。IndexedDB の代わりは、`tests/eve-support-activity.test.mjs` が使っている作り物と同じ形を使う。

## 10. 作る順と、決めた事

### 10.1 作る順

[作業票 475](../../codex/tasks/475-eve-quiet-notice.md)。1 つずつ、main に入れられる大きさに分ける（下の表の「順」）。どの順も、PR の前に `npm run typecheck`・`npm run lint:product`・`npm run noah:design:check`・`npm run map:check` を通し、最後に `npm run verify` を通す。下の「試験」は `node --experimental-strip-types --test <ファイル>` で動かす。

| 順 | する事 | 変えるファイル | 通す試験 | 終わりの条件 |
| ---: | --- | --- | --- | --- |
| 1 | 今の Support Studio の直し: やめた事とほかの人の話で光らない。制度ごとの確かめ日と版を持つ（この時は、期限の条件をまだ有効にしない）。既読を組で覚える。見送りは 30 日。初めて光る前の 1 行 | 新: `lib/eve-own-read.ts`（型と `OWN_LIMITS` も）・`lib/eve-notice-limits.ts`・`lib/eve-support-text.ts`。変: `lib/noah-i18n-engineering-eve.ts`（★ 許しの 1 行）・`lib/eve-support-activity.ts`（`chatActivity` と `textFor` の前に `liveActivityText` を通す）・`lib/eve-support.ts`（`SupportIdea` に `version` と `checkedOn`）・`components/eve-support-studio.tsx`（`Preferences` に `seen`・`hiddenAt`・`told`）・`components/noah-shell.tsx`・`components/noah-surface-context.ts`・`components/noah-engineering-eve.tsx` | N2・N3（手がかりの側）・N8・N9（`cue` の鍵で）・N14（見送り）・N19（`readEveSupport` の側）・N21・N22・N37・N43 | 設定なしで効く。今ある 3 本の試験が、そのまま通る |
| 2 | 機会の台帳の形へ、今の 11 件を移す（3.1） | 新: `lib/eve-chance.ts`・`data/eve-chances/curated.json`・`data/eve-chances/README.md`。変: `lib/eve-support.ts`・`data/repo-areas.json`（`npm run map:sync`） | N7・N23・N24 | 画面に出る物が、11 件とも前と同じ（確かめ日だけ、行ごとになる） |
| 3 | 集める係と、在庫の見張り（3.2〜3.4）。先に 3.3 の命令で確かめる | 新: `scripts/eve-chance-collect.mjs`・`.github/workflows/eve-chances.yml`・`lib/eve-chance-api.ts`・`app/api/eve/chances/route.ts`。変: `.env.example`（`EVE_CHANCES`） | N6・N16（issue の側）・N25・N26・N27（入口の側） | `EVE_CHANCES` は閉じたまま入れる。main に入った後、Codex が `EVE_CHANCES_ACTIVE` を開けてよい（10.2 の 17）。開けた後、2 日続けて `collectedOn` が進む。**そこで初めて、古さの条件が効く** |
| 4 | 本人の台帳（2 章）と照らし方（4.1） | 新: `lib/eve-own-ledger.ts`・`lib/eve-chance-match.ts`。変: `components/eve-support-studio.tsx`（台帳に書く・照らす・`GET /api/eve/chances` を読む）・`lib/eve-support-text.ts`・`lib/eve-support.ts`（`category` に `'work'`）・`lib/eve-telegram-device-client.ts`（受け取った発言を渡す口 `onMessages`）・`components/eve-telegram-device.tsx`（その口を `ownLedger.read` につなぐ）・`tests/fixtures/noah/screen.mjs`（口の一覧に足す物がある時） | N1・N2・N3（台帳の側）・N4・N5・N9（台帳の行で）・N10（答えの側）・N18・N19（`ownLedger.read` の側）・N28・N29・N30・N42 | `EVE_CHANCES` が閉の間は、今の 11 件だけ |
| 5 | 1 つ下の層の根拠の文と、1 回に 1 点の問い（4.2）。読む物ごとの切り替え・フォルダを覚える・覚えた事を消す（2.3・7 章） | 変: `components/eve-support-studio.tsx`・`components/eve-support-studio.module.css`・`components/eve-support-print.tsx`・`lib/eve-support-text.ts` | N10（画面）・N16（画面）・N27（画面）・N31 | 390 px と 1280 px で見本と見比べた |
| 6 | 下書き（5 章） | 新: `lib/eve-chance-draft.ts`。変: `components/eve-support-studio.tsx`・`lib/eve-support-text.ts`。押した事を[手間の通帳](eve-effort-ledger-20270101.md)へ渡すのは、1 番の部品 `components/eve-effort.tsx` が main にある時だけ。無ければ、渡さない | N17・N32・N33 | 下書きに、根拠の無い文が 0 |
| 7 | 知らせの共通の決まり（6 章） | 新: `lib/eve-notice.ts`・`lib/eve-notice-store.ts`・`lib/eve-notice-api.ts`・`lib/eve-notice-server.ts`・`app/api/eve/notice/route.ts`・`components/eve-notice-setting.tsx`・migration `<次の番号>_eve_notices.sql`（2 か所）と一緒に直す物。変: `app/api/noah/automation/tick/route.ts`・`lib/eve-need-builder.ts`（渡す `notify` を包むだけ）・`lib/eve-telegram-server.ts`（`notify`）・`public/sw.js`・`components/noah-engineering-eve.tsx`・`lib/noah-i18n-engineering-eve.ts`・`components/eve-support-studio.tsx`（枠を通して光らせる、道の差し出しの 1 行、予約・取り消し・光った日の 3 つを送る）・`lib/eve-own-ledger.ts`（`meta` の `salt` と `ring`）・`lib/eve-support-text.ts`・`.env.example`（`EVE_NOTICE`）・`tests/fixtures/noah/screen.mjs`（口の一覧に足す物がある時） | N11〜N13・N14（知らせの側）・N15・N19（予約の側）・N20・N34〜N36・N38〜N41・N44 | `EVE_NOTICE` は閉じたまま入れる。migration は `AGENTS.md` §6 の 4 つの条件で当てる |

先に要る物: 順 1〜3 は、ほかの設計書を待たない（2027-02-12 に光れる制度が 0 になる前に、3 まで入れる）。順 4 の「保存した手順の名前を読む」は、[3 番](eve-saved-steps-20270101.md)が main に入っていれば動き、無ければ読まないだけである。[穴の地図](eve-design-gaps-20270101.md)の作る順では、5 番全体は 3 番の後に置かれている。**急ぐのは順 1〜3 なので、先に出してよい。**

公開した後は、`npm run noah:prod:check -- https://avoado.si --out=<Git の外の dir>` で確かめる。ここまで済んだら「本番で最後まで通した」（段 5）、本人が見たら「できた」（段 6）と言う。

### 10.2 決めた事

2027-01-02、本人の一任（「全部任せるから完璧な設計書にして」）で、Claude が決めた。本人は、いつでも変えられる。

| 番号 | 問い | 決め | 理由 | 変えたい時に変える所 |
| ---: | --- | --- | --- | --- |
| 1 | 読む事の許し | 今のとおり初めから読む。ただし、初めて光る前に 1 行で知らせ、その場で止められるようにする | 押す回数を増やさずに、知らないうちに読まれていた、を無くす | 7 章。初めの値は `loadPreferences` の `pause` |
| 2 | Eve から先に、画面の外へ知らせてよいか | 既定は閉。締切のある候補が初めて見つかった時に、画面の中で 1 回だけ差し出す | 外へ出す物は、既定で閉じる。締切は待ってくれない | 設定 `EVE_NOTICE`、表 `eve_notice_routes` |
| 3 | 下書きを、どこまで作るか | 本人が自分で出す申請の下書きまで。代わりに出さない。お金をもらって書類を作らない | 役所の書類を仕事として作る事は、資格の仕事である | 5.2。`parseChances` の `benefit` の決まり |
| 4 | 差し出しは 1 日何件か | 1 件 | 急かさない。締切の例外があるので、1 件でも間に合う | `NOTICE_LIMITS.perDay` |
| 5 | 差し出した後の結果を、どこに記録するか | 記録しない。申し込んだかも聞かない | Support Studio は、申請・支払い・状態の編集を扱わない（2027-01-01 の本人の決め）。後で作る時は、Support Studio の外に作る | 5.3。作る時は、別の設計書 |
| 6 | 画面を閉じている間に出た新しい募集を、知らせるか | 知らせない。次に開いた時に見つける | 照らすには、本人の台帳がサーバーに要る。台帳は外へ出さない | 1 章の終わり |
| 7 | 外への知らせで、サーバーに何を渡すか | 選んだ道・時間帯の名前・時刻・中身の分からない印だけ。締切は送らず、時刻を 1〜48 時間ずらす。それでも、時刻から、近い時期の募集の見当はつく事がある。送らないのは、募集の名前・番号・締切・本人の言葉である | 渡す物をいちばん少なくして、締切の前に鳴らせる | `noticeBooking` と `NOTICE_LIMITS.jitterHours` |
| 8 | 知らせの道を選ぶ所 | Support Studio の外（Eve の相談の「履歴と設定」） | Support Studio は外部接続を扱わない | `components/eve-notice-setting.tsx` |
| 9 | 集めた募集を、だれが確かめるか | 機械は「文がまだあるか」だけ。条件を読むのは担当（Codex）で、週に 1 回 | 機械が条件を読み違えると、合わない物で光る。本人の手間は 0 | 3.2 |
| 10 | 集めた募集を、どう端末へ配るか | Git に担当が確かめた行、R2 に毎日の確かめ日。本番の配備を待たない | 日付だけのために、毎日配備しない | 3.1、設定 `EVE_CHANCES` |
| 11 | 国の補助金の API の利用の条件が読めない時 | 使わない。担当が確かめた行だけで進める | 確かめていない条件で使わない | 3.3、`data/eve-chances/README.md` |
| 12 | 本人の台帳を作る時に、モデルを使うか | 最初は使わない | 受け取りを待たずに動く。根拠の文が、必ず残る | 2.2 の終わり |
| 13 | ほかの 4 つの仕組みも、枠に入れるか | 入れない。本人が開いた画面に並ぶだけだから。気を引く物を出す時に入れる | 今ある画面の動きを変えない | 6.1 の表 |
| 14 | 道をまだ選んでいない人の、「Eve が作って届ける」の知らせ | 今と同じプッシュで鳴らす。枠と夜の決まりだけを足す | 今ある知らせを消さない | 6.3 の `eveNoticeGate` の表 |
| 15 | 本人が頼んだ朝の知らせを、差し出しの枠に数えるか | 数えない。夜の決まりは守る | Eve が先に見つけた物ではなく、本人が頼んだ物だから | 6.3 の 8 |
| 16 | 締切の近い募集を見つけた時、いつまでに鳴らせなければやめるか | 予約した時刻の 24 時間後。締切を越える予約は、しない | 終わった募集で鳴らさない | `NOTICE_LIMITS.lateRingHours` |
| 17 | 集める係の変数 `EVE_CHANCES_ACTIVE` を、だれが開けるか | Codex が、順 3 が main に入った後に開けてよい。利用者に見える `EVE_CHANCES` と `EVE_NOTICE` を開けるのは、本人である | 公開のページを読んで、確かめ日を書くだけの、運用の見張りである（今ある `noah-keepalive.yml` と同じ扱い）。利用者の画面は、`EVE_CHANCES` が閉じている間、何も変わらない | GitHub Actions の変数 `EVE_CHANCES_ACTIVE` |

本人にしかできない事は、無い。利用者に見える `EVE_CHANCES` と `EVE_NOTICE` を開けるかどうかは、本人が決める。開けなくても、順 1 と 2 は効く。集める係の `EVE_CHANCES_ACTIVE` は、順 3 が main に入った後に、Codex が開けてよい（上の 17）。だから、本人が `EVE_CHANCES` を開けた時には、確かめた日の付いた台帳が、もうそろっている。2027-02-12 より前に、順 3 までを入れる。

**設定**（どれも既定は閉。書き方は今ある `readNoahSetting` と同じ: `on`・`operator`・`owner-v1:…`。開けるのは本人。`EVE_CHANCES_ACTIVE` だけは、値が `true` の変数で、Codex が開けてよい。上の 17）:

| 設定 | 開けた時に変わる事 | 閉じると |
| --- | --- | --- |
| `EVE_CHANCES` | R2 の機会の台帳を配り、本人の台帳と照らす。配る口は本人を読まないので、`on` だけが効く | 今の 11 件だけに戻る。端末の中の台帳は残る |
| `EVE_NOTICE` | 花の光に 1 日 1 件の枠と夜の決まりが付く。画面の外の知らせを、本人が選べる | 今の光り方に戻る。予約は鳴らない |
| `EVE_CHANCES_ACTIVE`（GitHub Actions の変数） | 集める係が、毎日動く | 止まる。台帳は残る |

画面は、`GET /api/eve/chances` と `GET /api/eve/notice` の返事で、開いているかを知る。404・誤り・通信切れは「閉」と読む。今ある画面の試験が、知らない通信で落ちた時は、試験の台（`tests/fixtures/noah/screen.mjs`）に、この 2 つの口を「404」で足す。試験の期待は変えない。

## 11. 文の一覧と、理由の符号

### 11.1 画面の文

Support Studio の中の文は、今も辞書を使わず、日本語と英語を並べて持つ。同じ形で、新しい `lib/eve-support-text.ts`（順 1 で作る）に `[日本語, 英語]` で置く。文は、その文を使う順で足す。Eve の相談の画面に出る文（★）は、`lib/noah-i18n-engineering-eve.ts` に日本語をキーにして足す。ほかの言語は、実装の時に同じキーで足す。押す所は 44 px 以上。余白・字・角・色は `DESIGN.md` の段だけ。

| 場所 | 文 |
| --- | --- |
| シート | 下書きを作りました。{total} つの欄のうち {filled} つを、あなたの{name}の内容で埋めてあります。／下書きを見る／根拠を見る／あなたの言葉から:／募集のページから:（{date}に確認）／これは違う／要確認 |
| 下書き | ここは、あなたが書く所です／{max} 字まで。今は {now} 字です／下書きをコピー／ページを開く／あなたにしかできない事が 1 つあります（約 {minutes} 分） |
| なぜ今 | 締切まで {days} 日です／新しい募集です／条件が変わりました |
| 画面の外の知らせ（`public/sw.js` と Telegram） | Eve が 1 つ見つけました。／きのうの続きが、Eve にあります。／Eve を開くと、見られます。 |
| 0 件 | いま、あなたに合う募集は見つかっていません（最後に調べた日: {date}）。 |
| 設定 | Eve で作った物／選んだフォルダ／この端末が受け取った Telegram の相談／もう一度読む／覚えた事を全部消す／作品の記録 {items} 件と、答えた事 {answers} 件を消します |
| 道の差し出し | 締切のある知らせを、画面を閉じている時にも受け取れます。／受け取り方を選ぶ／いいえ |
| ★ 許しの 1 行 | Eve は、この端末の中にある、あなたの相談の言葉を読んで、合う募集を探しています。外へは送りません。／読むのをやめる |
| ★ 知らせの設定 | Eve からの知らせ／多くて 1 日 1 件。夜は鳴らしません。中身は書きません。／受け取らない／この端末で／Telegram で／先に、上の「Telegram とつなぐ」を押してください／先に、知らせの設定でこの端末を足してください |

### 11.2 理由の符号

| 符号 | 意味 | 本人に見せる文 | 次の一手 |
| --- | --- | --- | --- |
| `own-store` | 端末の保存が使えない | 保存できないため、この画面だけに反映します。（今の文） | その回だけ、メモリの中で照らす |
| `own-read` | 相談の履歴を読めない | 履歴を読み取れませんでした。この端末での保存設定を確認してください。（今の文） | 次に画面が前に出た時、読み直す |
| `folder-permission` | 覚えたフォルダを読む許しが切れた | 選んだフォルダを、もう一度読むには、1 回押してください。 | ［もう一度読む］ |
| `chances-closed`・`chances-broken` | 口が閉じている・形が違う | 出さない | 同梱の行で照らす。形が違う時は、集める係の結果に残す |
| `chance-quote-missing` | ページに、前の文が無い | 出さない | issue の「直す行」。14 日・180 日で `unverified` |
| `chance-unreadable` | ページを読めない | 出さない | issue の「読めなかった行」 |
| `chance-terms-unread` | 読む先の利用の条件を読めていない | 出さない | その先を使わない |
| `notice-closed` | `EVE_NOTICE` が閉・道が `none` | 出さない | 鳴らさない |
| `notice-route-lost` | 選んだ道がつながっていない（端末を外した、Telegram を外した） | 知らせの道が外れています。受け取り方を選び直してください。 | 「履歴と設定」の中だけに出す |
| `notice-unknown` | 送ったかどうか分からない | 出さない | もう鳴らさない。次に開いた時の花の光で気づける |
| `notice-conflict` | 別の画面で、先に道を替えた（409） | 設定が変わりました。読み直してください。 | 読み直す |
| `notice-full` | 予約が 20 件ある（429） | 出さない | 締切が近い物から残す |

## 12. 守る事・やらない事・戻し方・ほかの設計書との関係

やらない事:

- 本人の台帳を、端末の外へ出さない。
- 性別・年・住んでいる所・家計を、推測で書かない。
- 申請や問い合わせを、Eve が送らない。
- 確かめていない募集で、光らせない。
- 多色の光を、Support Studio のほかに使わない。
- Support Studio の中に、申請の進み具合・支払い・外部接続の欄を作らない。
- 「もらえます」「受け取れます」「必ず」を、画面に書かない（給付の申請もれと同じ）。

戻し方: 設定を閉じれば、その時点で、今の 11 件と今の光り方に戻る。順 1 の直しは設定が無いので、戻す時は PR を取り消す（localStorage に足した 3 つの欄は、前のコードが読み飛ばす）。端末の台帳は、［覚えた事を全部消す］で消える。R2 の台帳は、次の集める係が上書きする。**戻せない物**: もう鳴らした知らせ。足した 2 つの表は、空にはできるが、消すには本人の許可が要る（`AGENTS.md` §6）。

| 相手の設計書 | 使う物・渡す物 |
| --- | --- |
| [1 番 手間の通帳](eve-effort-ledger-20270101.md) | ［下書きを見る］［ページを開く］を押した事を、端末の中の記録に渡す。本人の 1 回の形を使う |
| [3 番 保存した手順](eve-saved-steps-20270101.md) | DB `eve-saved-steps-v1` の手順の名前を読む |
| [4 番 続きから頼める](work-continue-20270101.md) | Telegram の相談は、端末が受け取った物だけを読む。相談の履歴を外へ保存しない決めを守る |
| [6 番 最初の 1 円](noah-first-yen-20270101.md) | 助成の候補の番号（`Chance.id`）を渡す。結果は追わない |
| [7 番 端末の中の Eve](eve-on-device-one-20270101.md) | 後で、読めない言い方の抜き出しと、文の欄の型に使う。最初の版は待たない |
| [10 番 次の朝](eve-first-morning-20270101.md) | 本人が頼んだ朝の知らせは、6.3 の 8 の `source: 'morning'` で受ける。次の朝の 1 枚は、本人が頼んだ成果の続きなので、差し出しに数えない。花の光とは別の場所に出る |
