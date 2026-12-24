# 294 — 売り場の印（道・自動にしてよい根拠・登録に要る段）と、「本人が触る回数」

- 作る人: Opus。見張る人: Sonnet。設計: Claude Fable（2026-12-14）。
- 設計の正本: [Dove と登録エージェント](../../docs/noah/dove-and-registration-20261214.md) の 3 章・7.2・7.3。先に全部読む。土台は [122 稼ぎ方の設計図](../../docs/noah/spec-122-business-blueprints.md) と、作業票 156（会社で受けてよい根拠）。
- 本人の言葉:「もう全く俺は触らんみたいな」「それに必要なものの最低限って考えたら」（2026-12-14 03:52）。「人にしかできない工程: できる限り自動で」（2026-11-22）。
- 設定: 無し（運営の画面と、道具だけ。利用者の画面は変えない）。migration: 無し。

## 1. 何を作るか（1 段落）

稼ぎ方の設計図は、工程ごとに auto・tap・human・review の印を持っている。ここに 2 つ足す。① 売り場（`NOAH_ACCOUNTS`）ごとに、「どの道が使えるか」「登録に、本人情報のどの段が要るか」「登録で、生きた顔の確認が要るか」「応募・返信・納品を自動にしてよい根拠の文」を持たせる。② 設計図ごとに、「本人が触る工程の数」を、今と、委任状と手がある時とで数え、残る工程に理由を付ける。目的は、メモの問い（触らない収入に要る最低限）に、数で答える事。

## 2. 先に読む物

1. `lib/noah-business.ts`（750 行を超える。`node scripts/map.mjs outline lib/noah-business.ts` で、`NoahAccount`・`NOAH_ACCOUNTS`・`NOAH_ACCOUNT_FACTS`・`NOAH_COMPANY_BASIS`・`step(`・`signup:`・`noahBlueprintLevels`・`noahBlueprintWithout`・`noahPlanBlueprints` の行を選んで読む）。
2. `docs/noah/spec-122-business-blueprints.md` の 4 章・4.1・12 章。`codex/tasks/156-company-money-basis.md`。`docs/sky-work-loop.md` の 7.2（ココナラの規約の表）。
3. 説明画面: `/noah/review/business` と `components/noah-blueprint-levels.tsx`。
4. 試験: `tests/noah-business*.test.mjs`（`rg -l "noah-business" tests` で探す）。

## 3. する事（この順）

### 3.1 売り場の印（型）

`NoahAccount` に、任意の `earn` を足す。

```ts
type NoahBasis = { text: string; source: string; checkedOn: string }; // text は公式の文の引用。source は URL か、リポジトリの中の文書。checkedOn は YYYY-MM-DD
type NoahAccountEarn = {
  /** 使える道。company: 会社のアカウントで受けて分ける。agent: Agent が API で受けてよい。own: 本人のアカウント（手は本人の端末で動く）。 */
  routes: readonly ('company' | 'agent' | 'own')[];
  /** 登録に要る本人情報の段と、生きた顔の確認（ライブ・ビデオ通話）が要るか。分からない時は null。 */
  signup: { level: 'contact' | 'payout' | 'document'; live: boolean | null; basis?: NoahBasis };
  /** 自動にしてよい根拠。無い鍵は「未確認」で、自動にしない。 */
  auto?: { apply?: NoahBasis; reply?: NoahBasis; deliver?: NoahBasis };
  /** 働く側の公式の API（あれば）。 */
  api?: NoahBasis;
  /** 自動を禁じる・絞る文（あれば）。 */
  forbids?: { apply?: NoahBasis; reply?: NoahBasis; deliver?: NoahBasis };
  /** 持ち主（会社）が、決まりが許すと書いていない操作を、承知の上で自動にすると決めた記録。会社の口だけに効く。text は持ち主の言葉。source は 07 の行か、それを書いた文書。 */
  accepted?: { apply?: NoahBasis; reply?: NoahBasis; deliver?: NoahBasis };
};
type NoahEarnRule = 'allowed' | 'accepted' | 'silent' | 'forbidden' | 'unknown';
/** 1 つの売り場・1 つの操作・1 本の道の、決まりの判定。同じ入力なら、いつも同じ答え。 */
function noahEarnRule(account: NoahAccount, op: 'apply' | 'reply' | 'deliver', route: 'company' | 'agent' | 'own', today: string): NoahEarnRule;
```

- `routes` に `company` を入れてよいのは、今ある `NOAH_COMPANY_BASIS` に `account:<id>` がある売り場だけ（同じ根拠を 2 か所に書かない。関数で引く）。
- 根拠の鮮度: `checkedOn` が 90 日より古い根拠は、無い物として扱う関数 `noahBasisFresh(basis, today)`（`accepted` は持ち主の決めなので、古くならない）。
- `noahEarnRule` の決まり: `earn` が無い → `unknown`。新しい `auto.<op>` がある → `allowed`。道が `company` で `accepted.<op>` がある → `accepted`（`forbids` があっても。持ち主が、その条を承知して決めた記録だから）。`forbids.<op>` がある → `forbidden`。どれも無い → `silent`。
- ココナラには、今ある決めを入れる: `forbids.reply`（禁止行為の一覧の 22。今の規約のページで文を確かめる）。`accepted.apply` と `accepted.reply`（text:「完全自動化する。やれない理由を探さないで」。source: `docs/structure/07-decisions-from-minutes.md` の 2026-11-18 の行と `docs/sky-work-loop.md` 7.3。checkedOn: 2026-11-18）。

### 3.2 印を入れる（**確かめ済みの引用の紙にある物だけ**）

- 入れてよいのは、`/tmp/claude-0/s/161415698063/scratchpad/wave3/verified-quotes.md` に書いてある文と、リポジトリの中にもう在る根拠だけ。紙に書いてある通りに入れる（文は 1 字も変えない）。
- **ウェブを開かない**（`WebFetch`・`WebSearch`・ブラウザを使わない。許可待ちで止まるため。規約の文を、記憶やまとめ記事で書かない）。紙に無い売り場には、`earn` を付けない。
- `docs/sky-work-loop.md` 7.2 の表は、紙の条番号（13 条 2 項 22 号・26 条 2 項・74 条 2 項）と文に合っているかを見て、違っていたら直す。
- PR 本文に、入れた根拠の一覧（売り場・鍵・出どころ）を書く。

### 3.3 触る回数（`lib/noah-business.ts` か、新しい `lib/noah-business-touch.ts`）

```ts
type NoahTouchWhy = 'rule' | 'live' | 'no-hand' | 'judgment';
// rule: 相手の決まりで本人が押す。live: 生きた顔の確認。no-hand: 手がまだ無い（作れば消える）。judgment: 本人の判断（金融の表現の確かめなど）。
function noahBlueprintTouch(b: NoahBlueprint, o: {
  level: 'none' | 'contact' | 'payout' | 'document'; // 委任状で渡してよい段
  hands: ReadonlySet<string>;                        // 今ある手（作業票 293 の名前。ここでは文字の集まりとして受ける）
  route?: 'company' | 'agent' | 'own';               // 既定は、その売り場の routes の最初
  ackSilent?: boolean;                               // 本人が「許す文が無い」注意に同意した、という仮定。既定は false
  today: string;
}): { now: number; after: number; left: { step: string; why: NoahTouchWhy; reason: string }[] };
```

- `now`: 今の印が auto ではない工程の数。
- `after`: 次の決まりで auto に変わる工程を引いた数。
  - `signup:<売り場>`: その売り場に `earn.signup` があり、`live === false` で、要る段が `o.level` 以下で、`registration.start` が `o.hands` にある時。`live === true` は `live`。`live === null`（分からない）は `no-hand` ではなく `rule` にして、理由に「登録のやり方を確かめていない」と書く。
  - 応募・出品・公開（`tap`）: `noahEarnRule(売り場, 'apply', 道, today)` が `allowed` か `accepted` で、当たる手が `o.hands` にある時。道は、`o.route`（引数に足す。既定は、その売り場の `routes` の最初）。`silent` は、`o.ackSilent`（本人が注意に同意した、という仮定。引数に足す。既定は `false`）が `true` の時だけ auto。`publishByTap` の売り場と `forbidden` は `rule`。
  - 入金を確かめる（`human`）: 読み戻しの手（`earn.payment.readback`）が `o.hands` に無い間は `no-hand`。
  - `review`: `judgment`。
- 同じ入力なら、いつも同じ答え。設計図のデータは書き換えない（読むだけ）。

### 3.4 道具と画面

- `scripts/noah-blueprint-touch.mjs`: 全部の設計図について、`now`・`after`（段が `document` で、今ある 3 つの手がある時）・残る理由の内訳を出す。最後に、合計と、「`no-hand` が多い工程の上位 10」（次に作る手の順）を出す。`--json` も。
- `/noah/review/business`（審査者だけ）: 一覧の各行に「触る工程: 今 n → 委任の後 m」。1 件の説明画面に、残る工程と理由。上に合計。新しいページは作らない。
- 実行した結果（合計の数字）を、PR 本文と、`docs/noah/dove-and-registration-20261214.md` の 7.3 の下に「2026-12-14 に数えた結果」として 5 行で足す。

### 3.5 文書

- `docs/noah/spec-122-business-blueprints.md` に、日付の節を 1 つ足す（印の意味・根拠の鮮度・触る回数の数え方）。`data/repo-areas.json`、`map:sync`・`map:check`。

## 4. 合格条件

| 見る事 | 数 |
| --- | --- |
| 引用と URL と日付の 3 つがそろわない根拠 | 0（試験で、全部の `earn` を見る） |
| `NOAH_COMPANY_BASIS` に無いのに `company` の道を持つ売り場 | 0 |
| 90 日より古い根拠で auto に数えた工程 | 0 |
| `forbids` があり、`accepted`（会社の口）が無い操作を auto に数えた工程 | 0 |
| 会社の口ではない道で、`accepted` を使って auto に数えた工程 | 0 |
| `live` が `true` か `null` の登録を auto に数えた回数 | 0 |
| 設計図のデータ（工程・印）の書き換え | 0 |
| 全部の設計図で `after <= now` | 成り立つ |
| 段を `none` にした時の `after` | `now` と同じ（登録は 1 つも auto にならない） |
| 今ある試験の期待の変更 | 0（変えた時は、行と理由を PR 本文に） |

## 5. 守る事

- 規約の文を、確かめ済みの引用の紙に無いのに書かない。これが、この作業票で一番大事な決まり。
- 利用者の画面・設計図の並び・お金の受け取り方の印（`noahMoneyRoute`）を変えない。
- 作業票 293（手）は、別の人が同時に作っている。`lib/noah-hands.ts` を import しない。手の名前は、文字として受ける。
