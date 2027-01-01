# 最初の 1 円 — 相手に出す最後の一押しを、本人の 1 回にする

2027-01-01　作成: Claude。2027-01-02　仕上げ直し: Claude。実装する人: Codex。[穴の地図](eve-design-gaps-20270101.md)の 6 番。

**作る物。** 別々の会話や係に散らばった「稼ぐ候補」を、本人だけが見られる 1 本の台帳にまとめる。用意ができた物を、本人が押すだけの「今日の 1 回」に並べる。入ったお金は、証拠で確かめた物だけを合計し、まだの物は「確かめ中」と件数で見せる。

**もとの言葉。** 本人「まず実際に稼げるやつを一個作りたい」（引き継ぎ資料の G001）、「確実に稼げる方法じゃないと意味ない。五百円でもいいから稼ぎたい」（C180.091）。2027-01-01 18:55「足りないところを洗い出してそれぞれ設計書を全力で作ってほしい」。C180.091 の言葉は設計の目標で、UI と広告には書かない。**収入は約束しない。** 設計が約束するのは、「出す所まで Eve が運び、止まった理由を 1 つ見せる」事である。

**減らす手間。** [手間の通帳](eve-effort-ledger-20270101.md)の 6 種類のうち、「手続き」と「探す」。測る物は 2 つ。① 候補 1 件を相手に出すまでに、本人が Noah の中で押した回数（目標は 2 回以内。候補）。② 「どこまで進んだか」を見るまでに開いた画面の数（目標は 1 枚。候補）。

**証拠の段。** 段 0「設計した」。この文書で足す物は、まだコードに無い。今の状態は、main `fa2cf9b63` を 2027-01-02 に読んで確かめた。試験は動かしていない。本番の設定と DB は見ていない。

出典の「C＋数字」は、2027-01-01 の引き継ぎ資料のチャット番号と発言番号。見本の売り場・金額・日付は、全部架空である。個別の取引先と募集の番号は、この文書に書かない（復元資料の暗号化した記録にある）。数字は全部「候補」で、変えるのは本人。変える所は、`NOAH_EARN_LIMITS`（4.2）と 11.2 の表に書いた。04 の書式の 1 枚は [noah-first-yen.md](noah-first-yen.md)。実装で中身が変わった時は、その PR で 1 枚も直す。

- 本人が言う一言: 500 円でもよいので、本当に入る所まで（趣旨。C180.091）
- Goal（Eveが作る）: 目的＝小さくても、本当に入金がある道を 1 本、最後まで通す。止まる所（相手に出す所）を、本人の押すだけの 1 回にする。入った事は、証拠で確かめる / 入力＝見つけた候補、売り場の決まり、本人が 1 回決めた枠 / 期待成果＝出した証拠、受注、納品、入金の証拠 / 予算上限＝0 円（本人がお金を払う道は使わない） / 要る権限＝本人が決めた枠の中。売り場の決まりで本人の操作が要る所は、本人が押す
- Eveがつなぐもの: 最初の入金の台帳（`lib/noah-first-earning.ts`、表 `noah_first_earnings`・`noah_first_earning_receipts`）、手の表の入金（`noah_hand_payments`）、手の門と委任状（[Agent の手](noah-hands.md)）、応募の係（[Dove](noah-dove.md)）、売り場ごとの決まり（[稼ぐ売り場](noah-earn-venues.md)）、入金の照らし合わせ（`components/noah-deposit-match.tsx`）、[手間の通帳](eve-effort-ledger-20270101.md)。新しい Agent は作らない。
- AMCの工程: 1. 候補を 1 本の台帳にまとめる（合格条件: 同じ候補が 2 行に無い）。2. 出す物を用意する（文、見本、値段）。3. 止まっている理由を、決まった語で書く。4. 本人の 1 回にまとめる。5. 出して、証拠を残す。6. 返事・受注・納品・検収を追う。7. 入金を、証拠で照らす。
- Jevの合格条件: 本人の申告だけで入金と数えた数 0。同じ入金を 2 回数えた数 0。確かめ中の入金を、合計に足した数 0。売り場の決まりで本人の操作が要る所を、Eve が代わりに送った数 0。本人が決めた枠の外の候補を、聞かずに出した数 0。「稼げる」「確実」を、画面と広告に出した数 0。止まっている候補に、止まる理由の語が無い数 0。受け取れない道を、受け取れると表示した数 0。同じ候補が 2 行になっている数 0。結果が分からない応募を、本人の答えなしに出し直した数 0。
- 出力先: スマホと PC の画面（Noah の今の「初回の売上」と `/noah/activity`。新しいページは作らない）。
- Wallet: 今の決まりのまま。日常の利用は無料で、仕事の取り分は 0（2026-12-21 の決め）。
- hardware profile 依存: phone でも可（本人の 1 回は、携帯で押せる）。
- 失敗時: 止まった候補は、理由の語と次の一手を出す。入金が照らせない時は、「照らせていません」と出し、0 円とも入金済みとも書かない。
- 記録: Receipt と台帳に、出した証拠・注文・払い出し・銀行の証拠。番号は、今の作りのとおり、そのまま持たない（鍵つきの照合値だけ）。

## 0. 今の状態

1. **35 時間で、稼ぐ道を 12 本試した。全部が「相手に出す所」で止まった。** 外へ出たのは、営業の提案 1 件。受注 0、入金 0（引き継ぎ資料の 2027-01-01 16:09 の時点）。
2. **同じ目的の 3 つの会話が、互いを知らなかった。** ある会話が「出せる募集を探しています」と言っていた時、別の 2 つの会話には、締切のある候補と、出来上がった応募の文があった。どれも、相手に出されなかった。
3. **入金を確かめるコードは、もうある。** 最初の入金の台帳（`noahFirstEarningStore`）の進み具合は、`preparing` → `contracted` → `delivered` → `payout_pending` → `bank_reported` → `bank_confirmed`（と `cancelled`）。着金に数えるのは、本人とは別の担当者が照らした `payout`（売り場の払い出し）か `bank`（銀行の着金）、またはアキラ決済の払い出しの記録だけ。本人の申告（`bank_reported`）では、`bank_confirmed` にならない。設定 `NOAH_FIRST_EARNING` が `true` の時だけ開く。
4. **入金に関わる記録が、6 つに分かれている。** 最初の入金の証拠（`noah_first_earning_receipts`）、手の表の入金（`noah_hand_payments`）、Agent の買い切りの注文（`sky_commerce_orders`）、アキラ決済の払い出し（`noah_akira_payouts`）、クラウドの収益の仕事の控え（R2。`lib/eve-revenue-trade.ts` の `closed`）、端末の中だけの CSV の照合（`noah-deposit-match`。保存しない）。最初の 2 つは、別々の鍵で同じ入金を持てる。足すと 2 回数える（[Agent の手](noah-hands.md)）。
5. **手の表の入金には、今は 1 行も入らない作りである。** 売り場の公式の口（`NOAH_AFTER_DESKS`）が空で、口座の着金を読む役（`NOAH_AFTER_BANK`）が `null` だからである。つなぐ前に要る事は、[Agent の手の 6.6](noah-hands.md)にある。だから、最初の入金は、最初の入金の台帳（担当者の照合）で確かまる。合計の欄は、この 2 つがつながるまで 0 円のままになる。
6. **クラウドから、本人に聞かずに応募まで送れる売り場は 0**（`NOAH_VENUES` に `send: 'api'` の行が無い）。本人の Mac から 1 件ずつ出す形（`owner-device`）は、注意に同意した売り場だけで、今は 1 つだけである。本物の売り場へは、まだ 1 回も送っていない（[Dove](noah-dove.md)）。
7. **本人が自分で送る応募の一覧は、もうある。** 「続けて任せる」の中の「あなたが送る応募」（`components/noah-hands.tsx`）。文をコピーし、募集の頁を開き、本人が貼って送り、［送った］か［送らない］を押す。ただし、Agent ごとに分かれていて、応募の手を持つ Agent を開かないと見えない。
8. **今ある手で出せるのは、公募への応募だけである。** 応募の手（`earn.proposal.send`）は、売る型（`SKY_GIG_OFFERS`）の最低の額（いちばん小さい型で 3,000 円）より安い額では、門の `content` で止まる。数百円の作業を出す手は無い。
9. **決まっている事**: 名義は個人（2026-12-18）。受けるのは、遠隔で終わり、AI だけで終わる物（2026-12-24）。金額の約束を出さない。自動で送れない売り場では、文まで作り、本人が送る。
10. **食い違いと、確かめていない事**:
    - 「本人が触らない収入に近い順」は、自分の売り場 → 公式に Agent を認めた口 → 本人の口。稼ぐボタンの文書の既定案は、仕事を受ける → 作った物を売る。順が逆である。この文書は「だれが最後に決めるか」で並べ直した（3 章。11.2 の 2）。
    - 引き継ぎ資料の「前払い・課金・カードは外す」は、AI が置いた前提で、本人の言葉ではない。意味は 11.2 の 1 で決めた。
    - 払い出しに最低の額がある決済では、500 円を受け取れない。Noah の中のアキラ決済は、払い出しの最低額が 3,000 円である（`docs/contracts/noah-akira-v1.rules.json` の `payoutMinMinor`。2026-12-06 の決め。[お金の年表](../timeline/money.md)）。ほかの売り場の最低の額は、まだ確かめていない。
    - 法の確かめ（9 章）は、専門家の確認が済んでいない。

## 1. 考え方

1. **足りないのは、道具でも案でもない。相手に出す最後の一押しである。** 作る所は毎回終わり、出す所で毎回止まった。だから、設計の中心を「出す所」に置く。
2. **本人の返事 1 回で、何件も動く形にする。** 1 件ずつ聞くと、本人に作業が戻る。
3. **「確かさ」は、だれが最後に決めるかで決まる。** 選ぶのが相手なら、約束はできない。
4. **いちばん上の数は、本人が押した回数と、口座に入った額。** 見つけた数・作った数・出した数は、成果ではない。
5. **約束しない。** 画面にも広告にも、「稼げる」「確実」を書かない。出してよい数は、照らした入金と、本人の記録だけ（今ある決まり）。

## 2. 候補の 1 本の台帳

### 2.1 型

会話や係が見つけた候補を、全部ここに書く。**会話の中だけに置かない。** 型と純粋な関数は、新しい `lib/noah-earn-candidates.ts` に置く。

```ts
export type EarnCandidate = {
  id: string;                    // crypto.randomUUID()
  owner: string;                 // 本人の印。サーバーが入れる
  foundBy: string[];             // 見つけた係・入口。1 つ 40 字まで。同じ候補は 1 行に重ねる。10 個まで
  venue: string;                 // 売り場の印の ID（lib/noah-business.ts の NOAH_ACCOUNTS）。無ければ 'direct'。応募では ref.venue と同じ値
  ref: CandidateRef;             // 何を指す候補か。今ある id を 1 つ使う
  kind: 'task' | 'order' | 'own-product' | 'proposal' | 'grant';
  label: string;                 // 仕事の種類の名前だけ（「商品の説明文」など）。40 字まで。募集の題名・相手の名前・応募の文は入れない
  decider: 'rule' | 'buyer-already' | 'buyer-choice' | 'client-choice' | 'committee';   // だれが最後に決めるか（3 章）
  net: { min: number | null; max: number | null; currency: string; feeKnown: boolean }; // 手数料を引いた見込み
  payout: { minimum: number | null; ready: boolean };    // 払い出しの最低の額（確かめていなければ null）。受け取り先が使えるか
  deadline: number | null;       // 締切（ms）
  ai: 'allowed' | 'not-allowed' | 'unknown';             // その売り場とその依頼で、AI を使ってよいか
  ready: { text: boolean; sample: boolean; price: boolean; profile: boolean };   // 出す物の用意
  textAt: 'hands' | 'device' | null;   // 出す文のある所。hands＝応募の箱（暗号）、device＝文を作った端末の Eve の相談
  ownerSteps: OwnerStep[];       // 本人の残りの操作
  stage: EarnStage;
  stopReason: StopReason | null; // 4.4 の決まった語。本人の番と、止まった行には、必ず入る
  payWhy: string | null;         // 入金が照らせない時の、今ある理由の印（PaymentOpenWhy）
  balance: { yen: number; at: number } | null;           // 売り場の残高。本人が売り場の画面で見て入れた数
  evidence: { kind: 'sent' | 'order' | 'payout' | 'bank'; by: 'record' | 'owner' | 'reviewer'; at: number }[];
  quietUntil: number | null;     // 見送った物を、次に出してよい時刻
  resumedAt: number | null;      // 止めた道を、本人が［この道を続ける］で戻した時刻（7 章）
  revision: number;              // 書くたびに 1 進む
  createdAt: number; updatedAt: number;
};
export type OwnerStep = { what: 'identity' | 'payout' | 'profile' | 'limits' | 'send' | 'deliver' | 'decide'; why: string; minutes: number; done: boolean };
// 画面に返す形。hand は、textAt が 'hands' の候補だけ（4.3）。表には持たない
export type EarnCandidateView = EarnCandidate & { hand: { agentId: string; callId: string } | null };
export type EarnStage = 'found' | 'prepared' | 'owner-turn' | 'sent' | 'replied' | 'contracted'
  | 'delivered' | 'accepted' | 'payout-ready' | 'paid' | 'stopped';
export type CandidateRef =
  | { kind: 'posting'; venue: string; postingId: string }   // 応募と、決まった単価の作業。売り場の募集の番号
  | { kind: 'listing'; listingId: string }                  // 自分の品
  | { kind: 'proposal'; draftId: string }                   // 提案。まだ募集の無い相手への営業の文
  | { kind: 'order'; requestId: string }                    // 直接の注文
  | { kind: 'chance'; chanceId: string };                   // 助成など。機会の台帳の id
```

本人が使った分は、この型に持たない。[手間の通帳](eve-effort-ledger-20270101.md)は端末の中だけにあり、運営へ送らないと決めたからである。画面が、端末の中の記録から読んで足す（7 章）。

`ref` の見本（全部架空）: `{ kind: 'posting', venue: 'sample-venue', postingId: '0001' }`（売り場から来る募集の ID は `sample_0001`）、`{ kind: 'listing', listingId: 'sample-item-1' }`、`{ kind: 'proposal', draftId: 'sample-draft-1' }`。

**どの id を使うか**（コードを読んで決めた）:

| `ref` の種類 | 使う id | 理由 |
| --- | --- | --- |
| `posting` | 応募の鍵の表 `noah_hand_applications` の `venue` と `posting`。作る時は `applicationKey(destination, postingId)`（`lib/noah-hand-applications.ts`）を通す | 売り場の読み方が 2 つあっても、同じ鍵になる。`postingId` に入れるのは、返ってきた `posting`（ID の最初の `_` より後ろ）。売り場の表に無い相手では `null` が返る。その時は候補を足さず、`bad-input` を返す。`parseEarnFound` は、この関数を引数で受ける（試験では、試験用の売り場の表を読む物を渡す） |
| `listing` | Noah の中で売る Agent は、`sky_commerce_offers` の `package_key`。**ほかの売り場の品（画像、冊子など）には、今ある id が無い。** だから、下の「台帳が作る番号」を使う | `package_key` は、買い切りの注文 `sky_commerce_orders` とも同じ値なので、売れた事を引ける。`noah_akira_listings` は、Agent の名義を売り買いする板の行で、品の番号ではない。使わない |
| `proposal` | 「台帳が作る番号」 | 送信箱には入れられない（下） |
| `order` | 運営が受けた仕事は、`noah_work_orders` の `id`。**本人が直接受けた注文には、今ある表が無い。** 「台帳が作る番号」を使う | `sky_commerce_orders` は、Agent の買い切りの注文で、作業を頼まれた記録ではない。それは `listing` の側の「売れた」証拠に使う |
| `chance` | [勝手に気づく](eve-quiet-notice-20270101.md)の機会の台帳の `id` | この候補は「本人の番」までを持ち、申請の結果は追わない（2.2） |

- **台帳が作る番号**: `earnSelfId(種類, 見分ける言葉)`。`self-` と、`種類` と `見分ける言葉`（NFKC、空白を 1 つに、小文字）をつないだ物の SHA-256 の初めの 40 字。見分ける言葉は、品なら品の名前、提案なら相手の種類と出す物、注文なら本人が付けた短い名前。**言葉そのものは、台帳に残さない。** 同じ言葉からは同じ番号になるので、2 つの係が見つけても 1 行になる。
- **送信箱に、営業の提案の文は入れられない。** `createNoahOutboxService` の `create`（`lib/noah-outbox.ts`）は、本人が保存した Agent（`agentId`）と、運営が設定に書いた送り先（`deliveryTargets`）が要る。送るのは、その Agent の名前と版に、本文を付けた物で、相手は `noah-delivery/1` の受け口を持つサーバーである。知らない会社の問い合わせの口へ、文を送る道ではない。だから、提案の文は、作った端末の Eve の相談に置き（`textAt: 'device'`）、台帳には、用意ができた事だけを書く。送るのは本人である。

**同じ物を 2 回入れない鍵は、`owner` と `ref` の組である。** 同じ組の候補がもう 1 度見つかったら、行を増やさず、今の行の `foundBy` に足す。

### 2.2 今ある台帳との関係（正本を決める）

| 物 | 正本 |
| --- | --- |
| 候補（見つけた〜本人の番） | 新しい表 `noah_earn_candidates`（2.4） |
| 応募した事 | 今の `noah_hand_calls`（手の記録）と `noah_hand_applications`（鍵）。候補の行は、`ref` でそれを引く。候補の側で「出した」を作らない |
| 返信と納品 | 今の `noah_hand_after_items` |
| 入金（合計する元） | **手の表の入金（`noah_hand_payments`）に 1 つに決める。** 入るのは、手を通った受注で、払い出しと銀行の両方の記録がある、円の入金だけである。受注ごとに 1 行あり、2 件目からも入る。ほかの入金は「確かめ中」に出す（6 章） |
| 「最初の 1 件があったか」の合否 | 今の「最初の入金」の台帳（`noah_first_earning_receipts`）。数える着金は 1 人に 1 件なので、合否だけに使い、合計には足さない |
| 運営本人の取引 | 今の暗号化した置き場のまま。公開のリポジトリに、取引先と金額を書かない |
| 助成の受け取り | 記録しない。[勝手に気づく](eve-quiet-notice-20270101.md)の決めと同じ（差し出した後の結果は追わない） |

担当の AI への決まり: 稼ぐ話を始める前に、台帳を読む。見つけた候補は、台帳に書く。台帳に書けない環境の時は、[復元資料](../products/recovery/design-20270101.md)の暗号化した記録に書く。

### 2.3 並べ方

純粋な関数 `rankEarnCandidates(list, now)`。次の順で並べる。

1. 払い出しの最低の額が、手取りの見込み（`net.max`）より大きい候補は、後ろへ回し、「この道だけでは受け取れません」と出す。最低の額か見込みが `null` の時は、後ろへ回さず、「払い出しの最低の額は、まだ確かめていません」と出す。
2. 締切が近い（`null` は最後）。
3. 本人の残りの操作が少ない（`ownerSteps` の、済んでいない分の `minutes` の合計）。
4. だれが最後に決めるか（3 章の上の行が先）。
5. 手取りの見込み（`net.min`。`null` は 0 と見る。通貨が違う物どうしは比べない）。
6. 最後は `id` の順。

### 2.4 表（足すだけの migration）

migration は `<次の番号>_noah_earn_candidates.sql`。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く（`<次の番号>` は、PR を出す時の main の最後の次。今の最後は `0153`）。一緒に直す物は、今ある migration と同じ: `drizzle/meta/_journal.json` と `drizzle-main/meta/_journal.json`（`when` は、今の最後の値より大きくする）、`db/schema.ts`、`data/database-status.json`、`tests/database-status.test.mjs` と `tests/migration-union.test.mjs` の一覧（今ある行は変えない）。確かめは `npm run schema:check`・`npm run database:check`。本番の D1 へは、`AGENTS.md` §6 の「足す migration」の 4 つの条件で当てる。今ある表・列・行・索引・trigger は、変えない。

```sql
-- Noah: 稼ぐ候補の 1 本の台帳（docs/services/noah-first-yen-20270101.md の 2 章）。表と索引と trigger を足すだけ。
-- 何も入っていない DB に 2 回流しても、定義は変わらない。お金は動かさない。
-- 置かない物: 募集の題名・相手の名前・応募の文・取引の番号・口座の番号。入金の額の正本は noah_hand_payments（この表の額は見込みだけ）。
CREATE TABLE IF NOT EXISTS noah_earn_candidates (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  ref_kind TEXT NOT NULL CHECK (ref_kind IN ('posting', 'listing', 'proposal', 'order', 'chance')),
  -- 応募でない行は空の文字。NULL にすると、同じ行が 2 つ入る。
  ref_venue TEXT NOT NULL DEFAULT '' CHECK (length(ref_venue) <= 80),
  ref_id TEXT NOT NULL CHECK (length(ref_id) BETWEEN 1 AND 300),
  venue TEXT NOT NULL CHECK (length(venue) BETWEEN 1 AND 80),
  kind TEXT NOT NULL CHECK (kind IN ('task', 'order', 'own-product', 'proposal', 'grant')),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 40),
  found_by TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(found_by) AND json_type(found_by) = 'array' AND length(found_by) <= 1000),
  decider TEXT NOT NULL CHECK (decider IN ('rule', 'buyer-already', 'buyer-choice', 'client-choice', 'committee')),
  net_min INTEGER CHECK (net_min IS NULL OR net_min >= 0),
  net_max INTEGER CHECK (net_max IS NULL OR net_max >= 0),
  currency TEXT NOT NULL DEFAULT 'JPY' CHECK (length(currency) = 3),
  fee_known INTEGER NOT NULL DEFAULT 0 CHECK (fee_known IN (0, 1)),
  payout_min INTEGER CHECK (payout_min IS NULL OR payout_min >= 0),
  payout_ready INTEGER NOT NULL DEFAULT 0 CHECK (payout_ready IN (0, 1)),
  deadline_at INTEGER,
  ai TEXT NOT NULL DEFAULT 'unknown' CHECK (ai IN ('allowed', 'not-allowed', 'unknown')),
  ready TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(ready) AND json_type(ready) = 'object' AND length(ready) <= 200),
  text_at TEXT CHECK (text_at IS NULL OR text_at IN ('hands', 'device')),
  owner_steps TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(owner_steps) AND json_type(owner_steps) = 'array' AND length(owner_steps) <= 2000),
  stage TEXT NOT NULL CHECK (stage IN ('found', 'prepared', 'owner-turn', 'sent', 'replied', 'contracted', 'delivered', 'accepted', 'payout-ready', 'paid', 'stopped')),
  stop_reason TEXT CHECK (stop_reason IS NULL OR length(stop_reason) BETWEEN 1 AND 40),
  pay_why TEXT CHECK (pay_why IS NULL OR length(pay_why) BETWEEN 1 AND 40),
  balance_yen INTEGER CHECK (balance_yen IS NULL OR balance_yen >= 0),
  balance_at INTEGER,
  evidence TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(evidence) AND json_type(evidence) = 'array' AND length(evidence) <= 2000),
  quiet_until INTEGER,
  resumed_at INTEGER,
  check_at INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((ref_kind = 'posting') = (ref_venue <> '')),
  CHECK (net_min IS NULL OR net_max IS NULL OR net_min <= net_max),
  CHECK ((balance_yen IS NULL) = (balance_at IS NULL)),
  -- 止まっている行と、本人の番の行に、理由の語が無い事を許さない。
  CHECK (stage NOT IN ('owner-turn', 'stopped') OR stop_reason IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_earn_candidates_ref ON noah_earn_candidates(owner_id, ref_kind, ref_venue, ref_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_earn_candidates_owner ON noah_earn_candidates(owner_id, stage, deadline_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_earn_candidates_check ON noah_earn_candidates(check_at) WHERE stage <> 'stopped' AND stage <> 'paid';
--> statement-breakpoint
-- だれの・何を指す候補かは、後から変えさせない。
CREATE TRIGGER IF NOT EXISTS noah_earn_candidates_ref_frozen BEFORE UPDATE ON noah_earn_candidates
WHEN NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id OR NEW.ref_kind IS NOT OLD.ref_kind
  OR NEW.ref_venue IS NOT OLD.ref_venue OR NEW.ref_id IS NOT OLD.ref_id OR NEW.created_at IS NOT OLD.created_at
  OR NEW.revision <> OLD.revision + 1
BEGIN
  SELECT RAISE(ABORT, 'noah_earn_candidates identity is fixed');
END;
```

候補を足す文は 1 つだけにする（`earnStore.found`）。同時に 2 つ来ても、行は 1 つになる:

```sql
INSERT INTO noah_earn_candidates (id, owner_id, ref_kind, ref_venue, ref_id, venue, kind, label, found_by, decider,
    net_min, net_max, currency, fee_known, payout_min, payout_ready, deadline_at, ai, stage, created_at, updated_at)
  SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, json_array(?9), ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, 'found', ?19, ?19
   WHERE (SELECT count(*) FROM noah_earn_candidates WHERE owner_id = ?2 AND stage NOT IN ('stopped', 'paid')) < ?20
      OR EXISTS (SELECT 1 FROM noah_earn_candidates WHERE owner_id = ?2 AND ref_kind = ?3 AND ref_venue = ?4 AND ref_id = ?5)
ON CONFLICT (owner_id, ref_kind, ref_venue, ref_id) DO UPDATE SET
  found_by = (SELECT json_group_array(value) FROM (
    SELECT value FROM json_each(noah_earn_candidates.found_by) UNION SELECT value FROM json_each(excluded.found_by) LIMIT 10)),
  deadline_at = COALESCE(excluded.deadline_at, noah_earn_candidates.deadline_at),
  revision = noah_earn_candidates.revision + 1, updated_at = excluded.updated_at;
```

- `?20` は 500（`NOAH_EARN_LIMITS.liveRows`）。達した時は、新しい候補を足さず、`full` を返す。今ある候補への `foundBy` は足せる。
- 止まった候補がもう一度見つかった時、`deadline-passed` で、新しい締切が先にあれば `found` へ戻す。`owner-declined` は、`quiet_until` を過ぎた時だけ戻す。ほかの止まった候補は、戻さない。
- 止まってから 180 日（`NOAH_EARN_LIMITS.keepDays`）たち、`evidence` が空の行は消す。証拠のある行は消さない。

### 2.5 だれが、いつ書くか

| 入口 | 書く所（関数） | 候補 |
| --- | --- | --- |
| 手が募集を読んだ時 | `lib/noah-hands-server.ts` の組み立てで、`earn.sources.read` の役を `withEarnFound(executor, earnStore)`（`lib/noah-earn-sync.ts`）で包む。役が返した `postings` のうち、`propose` の物を `earnStore.found` に渡す。`lib/noah-hands-executors.ts` と `lib/noah-hands-runner.ts` は変えない | `posting`・`client-choice`。手取りの見込み（`net`）は、売り場の手数料の率が分かる時だけ、役が返した募集の `floorYen` から手数料を引いて入れる（`feeKnown` は真）。今の売り場の表（`NOAH_VENUES`）に、率の欄は無い。だから今は、`net.min`・`net.max` を `null`、`feeKnown` を偽にする。率を、推測で入れない |
| 応募の文ができた時 | `createProposalDispatchExecutor`（`lib/noah-hands-dispatch.ts`）が箱に入れた後。`lib/noah-hands-server.ts` で組み立てる時に、`withEarnBoxed(executor, earnStore)`（`lib/noah-earn-sync.ts`）で包む。今ある役の印（4 番の `viaBox`）は、そのまま写す | `textAt: 'hands'`。本人が送る箱なら `owner-turn`・`owner-press` |
| 運営が仕事を受けた時 | `lib/noah-work-share-api.ts` の `accept` の後 | `order`・`buyer-already` |
| Agent を売りに出した時 | `lib/sky-commerce.ts` の `saveOffer` の後（`mode` が `live` の時だけ） | `listing`・`buyer-choice` |
| 担当の AI（運営本人の候補） | `scripts/noah-earn-candidates.mjs`（新）。本人の機械の上で、本人の名義で、同じ口の `found` と `ready` を呼ぶ | どの種類でも |

**Eve の相談の画面から台帳へ書く入口は、この作業票では作らない。** 相談の文から、決める人・手取り・締切を、確かに読む仕組みが、まだ無いためである。まちがった候補が並ぶと、本人の手間が増える。最初の 1 円には、上の 5 つの入口で足りる。作る時は、Eve の返事に候補の形（`found` の本文と同じ）を足し、`components/noah-engineering-eve.tsx` から呼ぶ、別の作業票にする。だから、`textAt: 'device'` の候補は、今は、担当の AI の道具が入れた物だけである。

台帳の設定 `NOAH_EARN_CANDIDATES` が閉じている時、上のどの所も、何も書かず、D1 を読まない。書けなかった時も、元の仕事（募集を読む・応募を箱に入れる）は、そのまま進む。

## 3. だれが最後に決めるか

| `decider` | 意味 | 例 | 確かさ | 本人の 1 回 |
| --- | --- | --- | --- | --- |
| `rule` | 売り場の決まりが決める | 単価が決まっていて、出せば、検収の決まりで払われる作業 | 高い（検収に通れば） | 登録、本人確認、出す |
| `buyer-already` | 買う人が、もう決まっている | 先に払い込まれた注文。知っている人からの直接の注文 | 高い | 受ける、納める |
| `buyer-choice` | 来た人が、買うかを決める | 自分の品を並べる（道具、券、ゲーム） | 低い〜中 | 出品、売り手の表示 |
| `client-choice` | 依頼した人が、だれに頼むかを選ぶ | 公募への応募、提案 | 低い（選ばれる保証が無い） | 応募を送る |
| `committee` | 審査が決める | 助成、コンテスト | 低く、遅い | 申請 |

- 最初の 1 円は、上の 2 行（`rule` と `buyer-already`）の道から通す（11.2 の 2）。
- 下の 3 行は、並行して出してよい。ただし、最初の 1 円の道を止めない。
- 引き継ぎ資料の最後の案は「すでに買い手が募集している単発の案件への応募」（`client-choice`）だった。選ばれる保証が無く、受注の実績も 0 なので、これ 1 本にしない。
- **この列の「確かさ」は、設計の中の言葉である。画面には出さない。** 画面には「決めるのは: 検収の決まり」のように、だれが決めるかだけを出す。

## 4. 最後の一押し

### 4.1 売り場の決まりを、先に読む

今ある判定（[稼ぐ売り場](noah-earn-venues.md)。表は `lib/noah-hands.ts` の `NOAH_VENUES`、決めるのは `lib/noah-hands-rule.ts` の `noahApplySendMode`）を、そのまま使う。候補の側に、同じ判定を写さない。

| `noahApplySendMode` の答え | 出し方 | 今ある売り場 |
| --- | --- | --- |
| `api` | 本人が決めた枠の中なら、クラウドから聞かずに出す | 0 |
| `owner-device` | 本人の Mac から、1 件ずつ出す。本人が注意に同意していて、Mac がつながっている時だけ | 1 |
| `api-confirm` | 公式の口がある。本人が 1 件ずつ押す。送る部品がまだ無いので、今は下と同じ | 1 |
| `owner-manual` | Eve は文と手順まで。本人が、売り場の頁で貼って送る。決まりを読めていない売り場（`terms: unknown`）と、機械の利用を禁じる売り場（`manual-only`）は、いつもここ | ほかの全部 |
| `null`（表に無い売り場） | Eve は送らない。候補は `venue-rule-unknown` | — |

決まりが読めていない売り場では、Eve は送らない。本人が自分で送る事は、止めない。その時は「この売り場の決まりは、まだ読めていません」を 1 行付ける。

### 4.2 聞かずに出してよい枠（本人が 1 回だけ決める）

**応募の枠は、今ある委任状で持つ**（[Agent の手](noah-hands.md)、[任せ方](noah-trust.md)）。新しい仕組みは作らない。委任状が持つ欄は、手・相手（売り場）・24 時間の数・仕事の種類・1 件の金額の上限・期限・注意への同意である。本人が委任状に同意した応募は、今の決まりのまま動く。この文書は、それを狭めも広げもしない。

委任状に無い欄は、`lib/noah-earn-candidates.ts` の定数で持つ。

```ts
/** 数字は全部「候補」。変えるのは本人。ほかの所に、同じ数を書かない。 */
export const NOAH_EARN_LIMITS = Object.freeze({
  floorYen: 100,           // 手取りの下限（円）。これより小さい候補は、聞かずに出さない
  workDays: 3,             // この日数の内に終わる物だけ
  perDay: 3,               // 全部の売り場を合わせて、1 日に聞かずに出す数
  todayItems: 3,           // 「今日の 1 回」に並べる数
  replyDays: 7,            // 返事を待つ日数
  tryStop: 10,             // 1 本の道で、受注 0 のまま出したら、止める数
  ownerMinutesPerDay: 5,   // 本人の手間が、1 日にこの分を超えたら、新しい本人の番を作らない
  declinedDays: 30,        // 見送った候補を、次に出すまでの日数
  liveRows: 500, keepDays: 180,
});
```

| 枠の欄 | 既定（候補） | 持つ所 |
| --- | --- | --- |
| 売り場 | 決まりを読めた売り場だけ | 委任状の相手。`noahApplySendMode` |
| 種類 | `rule` と `buyer-already`。応募（`client-choice`）は、委任状に同意した範囲だけ | `earnCanSend` |
| 手取りの下限 | 100 円。応募は、売る型の最低の額（今ある門） | `floorYen` |
| 納期 | 3 日以内に終わる物 | `workDays` |
| 1 日の件数 | 全部の売り場を合わせて 3 件まで。今ある決まり（1 つの売り場で、最初の 7 日は 24 時間に 1 件、その後は 24 時間に 10 件。`lib/noah-hand-caps.ts`）の内側にする | `perDay`。委任状の 24 時間の数は、初めの値 10 のまま変えない |
| 使ってよい自己紹介と実績 | 本人が 1 回確かめた文だけ | 登録情報の `bio` と `skills`（`lib/noah-profile-contract.ts`）。本人が使う事に同意している時だけ |
| 受けない物 | 電話・面談・顔出し・現地・資格・体験談が要る募集 | 今ある `screenPosting`（`lib/sky-gig-desk.ts`） |
| 期限 | 本人が解除するまで（2026-12-29 の決め） | 委任状の `permanent` |

**正直に書くと、今、この枠で聞かずに出る物は 0 件である。** `rule` と `buyer-already` を相手へ出す手が、今のコードに無いからである。今日から動くのは、「今日の 1 回」（4.3）と、委任状に同意した応募だけである。`rule` の作業を出す手は、公式の口がある売り場が見つかった時に、[Agent の手](noah-hands.md)の台帳に 1 つ足す（この作業票の外）。

純粋な関数 `earnCanSend(candidate, { mode, mandate, sentToday, now })` は、`auto`（聞かずに出してよい）・`owner`（本人の番）・`no`（出さない）と、理由の語を返す。枠は、許しの上限である。枠の中でも、売り場の決まりで本人の操作が要る所は、本人が押す。

手取りの見込みが分からない候補（`net.min` が `null`）は、下限を確かめられない。`rule` と `buyer-already` では、枠の外として扱い、`auto` にしない（`owner`・`outside-limits`）。応募（`client-choice`）は、下限をここでは見ない。今ある門が、売る型の最低の額で見る。

### 4.3 今日の 1 回（見本）

用意のできた候補を、1 つの画面にまとめる。文を打たせない。

> **用意ができた応募が 3 件あります**
>
> あなたが押すのは、売り場の決まりで、本人の操作が要るためです。
>
> 1. 商品の説明文を 1 本　手取りの見込み 240〜280 円　締切 あさって　決めるのは: 検収の決まり　［文をコピーして開く］
> 2. アンケートの集計　手取りの見込み 300 円　締切 3 日後　決めるのは: 検収の決まり　［文をコピーして開く］
> 3. ロゴの案　手取りの見込み 0〜5,000 円　締切 5 日後　決めるのは: 依頼した人　［文をコピーして開く］
>
> **まだ出せない物が 1 件**: 売り場の本人確認が、まだ終わっていません（1 回・約 8 分）。　［本人確認を開く］

［文をコピーして開く］を押すと、文がコピーされ、募集の頁が新しいタブで開く。戻ると、その行はこう変わる:

> 1. 商品の説明文を 1 本　頁に貼って、送ってください。　［送った］　［送らない］

- **Noah の中で押すのは、1 件に 2 回**（開く・送った）。売り場の頁では、本人が貼って、売り場の「送る」を押す。**Noah が、売り場の頁の欄に文を入れておく事は、できない**（売り場の頁を、Noah は動かさない）。だから「文は入っています」とは書かない。打つ文字は 0。
- **手取りの見込みが分からない候補**（`net.min` と `net.max` が `null`）には、金額を出さない。「手取りの見込み {amount}」の所に、「手取りは、まだ分かりません」と出す。今は、手が読んだ募集の全部が、こうなる（売り場の手数料の率が、まだ表に無いため。2.5）。募集に書いてある額は、［文をコピーして開く］で開く頁で見える。手数料を引く前の額を、手取りのように見せない。片方だけ分かる時は、分かる方だけを「手取りの見込み {amount} から」「手取りの見込み {amount} まで」と出す。
- Mac から 1 件ずつ出す売り場（`owner-device`）は、ここに並ばない。Dove が送る。
- 並べるのは `rankEarnCandidates` の上から 3 件。残りは「ほかに {count} 件」と 1 行。見出しの {count} は、用意ができた物の全部の数である（20 件なら「20 件あります」「ほかに 17 件」）。
- 応募の箱（`textAt: 'hands'`）の文は、今ある `GET /api/noah/hands?agentId=…` の `proposals` から読む。［送った］［送らない］は、今ある `proposal.report` を呼ぶ。どちらにも `agentId` と `callId` が要る。だから、`GET` の返事の候補に、`hand: { agentId, callId }` を付ける（`EarnCandidateView`）。`syncEarnCandidates` が、同じ募集（`handTargetBase` を通した番号）の、`skipped` でない、いちばん新しい手の記録から引く。`proposal.report` が 404 を返した時（もう片付いている）は、誤りを出さず、読み直す。**同じ応募を出す道を、2 つ作らない。** 今ある「あなたが送る応募」の一覧も、そのまま残る。どちらで押しても、同じ行が 1 回だけ進む。
- `textAt: 'device'` の文は、作った端末だけにある。［文をコピーして開く］を出さず、「この文は、作った端末の Eve の相談にあります」と出す。募集の頁が分かる時（`ref` が `posting` で、売り場の表に頁がある）は、［開く］を出す。その後に［送った］［送らない］。
- **納める物を作る所は、この作業票では新しく作らない。** 手で受けた仕事は、今ある納品の手（`earn.delivery.submit`）が作り、今ある「あなたが送る」一覧に並ぶ。ほかの仕事は、本人がいつもの Eve の相談で頼む。台帳に相手の文も資料も無いので、台帳からは作れないためである。作る時は、依頼の資料を端末の中で渡す、別の作業票にする。

**どこまで進んだかを、Eve が読めない時。** 売り場の公式の口は、まだ 1 つもつながっていない。だから、返事・受注・検収・残高は、Eve には見えない。出した候補の行に、次の 1 つだけを聞く押す所を出す。聞くのは、前の段が進んだ後に 1 回だけで、急かさない。

| 今の段 | 出す問い | 押す所 |
| --- | --- | --- |
| `sent` | 返事は来ましたか？ | ［来た］［断られた］ |
| `replied` | 受ける事になりましたか？ | ［なった］［ならなかった］［電話や面談を求められた］ |
| `contracted` | 納めましたか？ | ［納めた］ |
| `delivered` | 受け取ってもらえましたか？ | ［受け取られた］［直しの依頼が来た］ |
| `accepted` | 売り場の残高はいくらですか？ | 数を 1 つ入れる |

本人の答えで進むのは、段だけである。**入金の証拠にはならない**（6 章）。

押した答えの符号と、段の動き。純粋な関数 `earnAnswer(candidate, answer, now)` が決める。今の段と合わない答えは 409・`stale`。

| 押す所 | `answer` | 次の段・理由 |
| --- | --- | --- |
| ［送った］（`textAt` が `hands` でない候補） | `sent` | `sent`・`waiting-reply`。証拠 `{ kind: 'sent', by: 'owner' }` |
| ［送らない］（同上） | `unsent` | `stopped`・`owner-declined` |
| ［来た］ | `replied` | `replied`。`no-reply` で止まった物も、ここへ戻る |
| ［断られた］［ならなかった］ | `refused` | `stopped`・`not-chosen` |
| ［なった］ | `contracted` | `contracted` |
| ［電話や面談を求められた］ | `person-needed` | `owner-turn`・`person-needed`。受けると決めたら［なった］、受けないなら［ならなかった］ |
| ［納めた］ | `delivered` | `delivered` |
| ［受け取られた］ | `accepted` | `accepted` |
| ［直しの依頼が来た］ | `redo` | `contracted` |

### 4.4 止まる理由の語（決まった語だけ）

止まっている候補と、本人の番の候補には、必ず理由の語と、次の一手と、だれの番かを付ける。語の並び `EARN_STOP_REASONS` は、この表だけが正本である。表の外の語は、書く所で断る。

| 語 | 意味 | 本人に見せる文 | 次の一手 | だれ |
| --- | --- | --- | --- | --- |
| `owner-press` | 売り場の決まりで、本人の操作が要る | 売り場の決まりで、あなたが送ります。 | 「今日の 1 回」に出す | 本人 |
| `venue-rule-unknown` | 売り場の決まりを読めていない | この売り場の決まりは、まだ読めていません。Eve は送りません。 | 決まりを読む。本人が自分で送る事はできる | Eve |
| `owner-identity` | 売り場の登録・本人確認がまだ | 売り場の本人確認が、まだ終わっていません。 | 5 章の「最初にまとめて 1 回」 | 本人 |
| `owner-profile` | 出せる名義・売り手の表示が無い | 出してよい自己紹介が、まだ決まっていません。 | 同上 | 本人 |
| `payout-not-ready` | 受け取り先が使えない（認証切れなど） | 受け取り先を、確かめ直してください。 | 同上 | 本人 |
| `payout-below-minimum` | 払い出しの最低の額に届かない | この道だけでは受け取れません（払い出しは {min} 円から）。 | ほかの道と合わせる | — |
| `not-ready` | 文・見本・値段が、まだ無い | Eve が用意しています。 | 用意する | Eve |
| `outside-limits` | 本人が決めた枠の外 | 決めた範囲の外なので、聞いています。 | 本人が送るか、見送る | 本人 |
| `venue-quota` | その売り場の 24 時間の数に達した | 今日は、この売り場にもう出しました。明日、続けます。 | 24 時間たってから出す | Eve |
| `person-limit` | 同じ募集に、もう 3 人が応募している（今ある上限） | この募集は、応募できる人数に達しました。 | 止める | — |
| `brake` | 手のブレーキが掛かっている | この売り場への送信を、止めています。 | 外れたら続ける | Eve |
| `ai-not-allowed` | その売り場・その依頼で、AI を使えない | AI を使えない依頼でした。 | 止める | — |
| `deadline-passed` | 締切を過ぎた | 締切を過ぎました。 | 止める | — |
| `closed-unsent` | 送らずに、箱の期限が切れた。同じ募集には、もう出せない（応募の鍵は 1 回だけ） | 送らないまま、期限が切れました。 | 止める | — |
| `result-unknown` | 送ったかどうか分からない | 出たかどうか、分かりません。相手の画面に出ていますか？ | 4.6 | 本人 |
| `waiting-reply` | 出した。返事を待っている | 返事を待っています（あと {days} 日）。 | 7 日で止め、枠を空ける | — |
| `no-reply` | 7 日、返事が無かった | 7 日、返事がありませんでした。 | 止める。後から返事が来たら、［来た］で戻せる | — |
| `not-chosen` | 断られた・選ばれなかった | 今回は、選ばれませんでした。 | 止める | — |
| `person-needed` | 受けた後に、人が要る条件が出た（今ある語は `person_needed`） | 電話や面談を求められました。受けるかは、あなたが決めます。 | 本人が決める | 本人 |
| `route-paused` | 同じ道で 10 件出して、受注 0 | 10 件出しましたが、まだ決まっていません。この道は、いったん止めました。 | 7 章 | 本人 |
| `owner-declined` | 本人が見送った | 見送りました。 | 30 日は出さない | — |

今ある門の印（`HandGateReason`）からは、関数 `earnReasonOf(印)` が直す: `content`・`not_read`・`unbound`・`closed`・`not_in_design` → `not-ready`、`no_mandate`・`expired`・`revoked`・`out_of_scope`・`new_destination`・`owner_confirm`・`changed`・`design_changed` → `outside-limits`、`registration_missing`・`person_only` → `owner-identity`、`rule_silent` → `owner-press`、`rule_forbidden`・`unverified` → `venue-rule-unknown`、`owner_denied`・`trust_denied` → `owner-declined`、`trust_wait` → `outside-limits`、`brake` → `brake`、`cap` → `venue-quota`（同じ募集の人数で止まった時は `person-limit`）、`already` → 前の行の段に合わせる（`unknown` なら `result-unknown`）。

### 4.5 返事が来た時

**返事への答えの下書きは、この作業票では新しく作らない。** 今ある道が 2 つあり、最初の 1 円には、それで足りるためである。① 売り場の口がつながった売り場では、今ある返信の手（`earn.reply.send`）が文を作り、今ある `noah_hand_after_items` の一覧に入る。② ほかの売り場では、本人が返事の文を Eve の相談に貼り、いつものように答えを頼む。台帳には、返事の文を置かない。台帳の候補から 1 回で下書きを出す作りは、売り場の口が 1 つつながった時に、別の作業票で作る。

- 打合せ・電話・顔出しを求められた時は、本人が［電話や面談を求められた］を押す。`person-needed` で止める。受けるかは本人が決める。
- 値段や条件が変わった事は、Noah からは見えない。受けるかは、本人が売り場の画面で決め、［なった］か［ならなかった］を押す。

### 4.6 結果が分からない応募

[続きから頼める](work-continue-20270101.md)の 4.4（出し直し）と 4.5（本人の一覧）の決まりに合わせる。元の記録は書き換えない。出し直しは、新しい行を足す。

1. 手の記録（`noah_hand_calls`）が `unknown` になったら、候補を `owner-turn`・`result-unknown` にする（下の 5 の時を除く）。Eve は、自動で出し直さない。
2. 本人に聞く所は、4 番の「結果が分からない操作」の一覧（`/noah/activity` のいちばん上。`components/noah-unsettled.tsx`）の 1 か所だけ。「今日の 1 回」には、「出たかどうか分からない応募が 1 件あります　［確かめる］」と出し、そこへ移る（4 番がまだ無い間の動きは、11.1）。**同じ問いを、2 か所で聞かない。**
3. 本人の Mac が出した応募は、Mac が答えを持っている事がある。4 番の決まりで、24 時間は「あなたの Mac がつながれば、自動で確かめます」と待つ。その間、候補は `result-unknown` のまま、本人の番には数えない。
4. 本人の答えは、4 番の表 `work_owner_confirmations` に残る。候補は、いちばん新しい答えを読む。
5. **本人に聞かずに、「出ていない」と分かる事もある。** 箱に入る前に止まった応募と、渡す前に箱が閉じた応募は、記録から分かる（4 番の 4.4 の「記録から分かる条件」）。本人の Mac が「送る前に止まった」と報告した時も、分かる。その時、`NOAH_HAND_REISSUE` が開いていれば、候補は本人の番にせず、`prepared` にする。閉じていれば、出たかどうかは聞かずに、下の 6 の文を出す。

| 答え | 候補の動き |
| --- | --- |
| ［出ている］ | `sent`。証拠に `{ kind: 'sent', by: 'owner' }` を足す（Mac が後から「送った」と報告した時は `by: 'record'`）。7 日の待ちは、元の記録の時刻から数える |
| ［出ていない。もう一度出す］。または、記録か Mac から「出ていない」と分かった | `prepared`。Agent の次の回で、ふつうの応募と同じ道（委任状・ブレーキ・数の門・任せ方）を、もう一度全部通る。新しい手の記録の `target_key` には、4 番が決めた出し直しの印（`~r1`・`~r2`）が付く。本人が送る売り場なら「今日の 1 回」にもう一度並び、本人の Mac が送る売り場なら Mac へもう一度渡る |
| ［出ていない。もう出さない］ | `stopped`・`owner-declined` |
| ［出ていない］（出し直せない時の、1 つの押す所） | `owner-turn`・`owner-press`。「売り場の画面から、あなたが送れます。」と出す |
| ［わからない］ | `result-unknown` のまま。Eve は出し直さない。締切を過ぎたら `deadline-passed` で止める |

6. 出し直した物も分からなくなったら、また本人に聞く。出し直しは、4 番の上限（`HAND_REISSUE.max`。2 回。候補）まで。超えた時と、設定 `NOAH_HAND_REISSUE` が閉じている時は、出し直さず、「売り場の画面から、あなたが送れます。」と出す（4 番の 12 章と同じ文）。
7. **応募の鍵との関係。** 応募の鍵（`noah_hand_applications`）は、同じ本人・同じ売り場・同じ番号に 1 行だけで、消せない。出し直しの行では、`applicationKey` が、印の付いた番号（`0001~r1`）を別の番号として読むので、2 行目が入る。だから、候補の側で応募の記録・鍵・入金を引く時は、**4 番の `handTargetBase`（`lib/noah-hand-reissue.ts`）で印を外した番号で比べる。** 同じ募集の応募は、出し直しを含めて 1 件と数える。段は、いちばん新しい行で決める。
8. 始めの 7 日は、1 つの売り場に 24 時間で 1 件しか出せない。結果が分からない応募も、この数に入る（今ある決まり）。だから、出し直しは次の日になる事がある。その時は `venue-quota` と出す。

## 5. 最初にまとめて 1 回

本人にしかできない準備を、ばらばらに頼まない。最初に、1 つの画面にまとめる。これが済んでいないと、どの候補も「本人の番」で止まる。

> **最初に、あなたにしかできない事が 4 つあります（合わせて約 15 分）**
>
> 1. 売り場に登録して、本人確認をする（売り場の決まりです）　約 8 分　［開く］
> 2. 受け取り先の口座を確かめる（入金を受けるためです）　約 3 分　［開く］
> 3. 出してよい自己紹介を確かめる（あなたの名前で出るからです）　約 2 分　［読む］
> 4. 聞かずに出してよい範囲を決める　約 2 分　［既定のままにする］［変える］
>
> 済んだ後は、売り場があなたの操作を求めた時だけ、知らせます。

| 番号 | 開く所 | 済んだ事を、何で見るか |
| ---: | --- | --- |
| 1 | 売り場の登録の頁（外）と、今ある登録の画面 | 今ある登録の記録（`noahProposalRegistration` が返す `attached` と、足りない項目）。売り場の本人確認の中身は、Noah からは見えないので、本人の［済んだ］で閉じる |
| 2 | 売り場の、受け取り先の設定の頁（外） | 本人の［済んだ］。口座の番号は、聞かない・預からない |
| 3 | 今ある登録情報の画面 | 紹介文（`bio`）が入っていて、仕事に使う事への今の版の同意がある（`reuseEnabled` が真で、`hasCurrentProfileConsent` が真。`lib/noah-profile-contract.ts`） |
| 4 | 今ある委任状の画面（`components/noah-hands.tsx`）。応募の手を持つ Agent が無い時は、飛ばす | 生きている委任状があるか |

- 出すのは、初めて「本人の番」ができた時に 1 回。全部済むまで、「初回の売上」の上に残る。済んだ行は消える。**最初の候補に要る分だけ**を先に出す（応募が無ければ 4 は出さない）。だから、15 分より短くなる事がある。
- 預かるのは、番号などの文字だけ。身分証や顔の画像、カードの番号、暗証番号は預からない（今ある決まり）。
- 売り手の表示（住所など）が要る売り方は、表示の出し方が決まるまで、候補にしない（9 章の「売り手の住所」）。その候補は `owner-profile` で止める。

## 6. 入った事の確かめ（3 つの印）

今ある進み具合を、そのまま使う。印を 3 つに分けて見せる。

| 印 | 今ある進み具合 | 印が付く条件 |
| --- | --- | --- |
| 1 売上が立った | `contracted`・`delivered` | 注文の証拠がある（担当者が照らした `order`、または Noah の中の払い済みの注文） |
| 2 受け取れる額になった | `payout_pending` | 売り場の残高が、払い出しの最低額以上ある。最低額を確かめていない売り場では、付けない |
| 3 払い出された | `bank_confirmed` | 払い出しの記録か、銀行の記録がある |

今のコードは、払い出しの記録だけでも、進み具合を `bank_confirmed` にする（`lib/noah-first-earning.ts` の `recordReceipt` と `recordAkira`）。だから、印 3 は「払い出しの記録か、銀行の記録」とする。売り場の残高だけでは、印 3 を付けない。

- **「最初の 1 円」は、印 3。** 合否は、最初の入金の台帳で見る。「500 円」は、手数料を引いて、口座で受け取れた額が 500 円以上、の意味にする（売り場の残高に 500 円が付いた事とは、分ける。C180.093）。
- 本人の申告だけでは数えない（今ある決まり）。会社が 1 人の時は、決済の払い出しの記録か、売り場と銀行の書き出しの照らし合わせ（端末の中だけで照らす今の道具）を、担当者が見て照らす。担当者と本人が同じ印（`ownerScope`）の時は、今のコードが断る。
- 同じ入金を 2 回数えない。合計する元は、2.2 で決めた手の表の入金だけ。
- **見せる数を 2 つに分ける。確かめていない物は、合計に足さない。**

| 見せる数 | 入る物 | 出し方 |
| --- | --- | --- |
| 入金（確かめ済み） | `noah_hand_payments` の `bank_yen` の合計。手を通った受注で、払い出しと銀行の両方の記録がある、円の入金だけ | 金額 |
| 確かめ中 | 下の 3 つの数の和 | 件数だけ。金額は合計に入れない |

**「確かめ中」の数え方**（関数 `earnChecking`。同じ物を 2 回数えないように、順に引く）:

1. 候補のうち、`evidence` に `payout` か `bank` があり、同じ売り場・同じ番号の `noah_hand_payments` の行が無い物。1 候補で 1 件。
2. 最初の入金の証拠（取り消していない `payout`・`bank`）があり、1 に数えた候補も、その人の `noah_hand_payments` の行も無い時、1 件。担当者が着金を照らす時に、候補の `id` を一緒に渡せるようにし（`recordReceipt` の後で、候補に証拠を足す）、なるべく 1 で数える。
3. Noah の中で売れた自分の品（`sky_commerce_orders` で、売り手が本人、`mode` が `live`、`status` が `paid`）の注文の数。試験の注文（`test`・`akira_test`）は数えない。ほかの売り場の品は、1 で数える。

- 記録がそろった時に、「確かめ中」から合計へ移る。同じ売り場・同じ番号の比べ方: `noah_hand_payments` の `source` と `order_key` を `applicationKey` に通し、候補の `ref` と比べる。
- 2 つの台帳をまたいで、同じ入金かを見分ける番号は、今は無い（最初の入金の台帳と手の表は、照合値の作り方が違う）。だから、合計は 1 つの表だけから出し、ほかの台帳の数を足さない。
- **全部の種類を 1 つの合計にする設計は、今回はしない。** 入金が 1 件も無い今、正本を作り直す理由が無い。最初の入金が 2 種類以上で起きた時に、もう一度考える（11.2 の 6）。

**照らせない入金を、本人の画面に出す**（今は出ない。[Agent の手の 6.6](noah-hands.md)の 2）。入金を読み戻す手が、照合済みでない理由（`PaymentOpenWhy`）を返した時、`noahOrderPaymentExecutor`（`lib/noah-hands-after-server.ts`）の後ろで、候補の `pay_why` に書く。照合が済んだら `null` に戻す。

| 印 | 本人に見せる文 |
| --- | --- |
| `payout_later`・`no_payout`・`no_deposit` | まだ入っていません。 |
| `ambiguous` | 同じ額の着金が 2 つ以上あり、どれかを決められません。 |
| `deposit_used`・`payout_used` | この着金は、別の受注に付いています。 |
| `payer_unreadable` | 振り込んだ人の名前を、確かめられません。 |
| `bank_unreadable`・`too_many`・`desk_unreadable` | 記録を読めませんでした。次の回で、もう一度読みます。 |
| `payout_currency` | 円でない払い出しです。照らしていません。 |
| `payout_old` | 払い出しの日が古く、照らしていません。 |
| `payout_zero` | 払い出しの額が 0 円でした。 |
| `no_proposal`・`no_desk`・`setup` | 照らす準備が、まだできていません。 |

見本（数は架空）:

> **最初の入金まで**
>
> 出した 3　→　返事 1　→　受けた 1　→　納めた 1　→　売り場の残高 280 円（払い出しは 1,000 円から）　→　口座 0 円
>
> あと 720 円で、払い出せます。
>
> 入金（確かめ済み）0 円　確かめ中 0 件

売り場の残高は、払い出しの証拠ではない。だから、この見本の「確かめ中」は 0 件である。残高は、本人が入れた数である。「○月○日に、あなたが入れた数」と、日付を付ける。最低の額を確かめていない売り場では、「払い出しの最低の額は、まだ確かめていません」と出し、「あと ○円」を出さない。確かめた最低の額は、`lib/noah-earn-candidates.ts` の定数 `NOAH_EARN_PAYOUTS: Readonly<Record<string, { yen: number; checkedOn: string; sourceUrl: string }>>`（鍵は売り場の印）に 1 行ずつ足す。初めの 1 行は `akira` だけである。額 3,000 円は写さず、今ある `lib/noah-akira-config.ts` の規則の `payoutMinMinor` から読む。`checkedOn` は `2026-12-06`、`sourceUrl` は、リポジトリの中の `docs/contracts/noah-akira-v1.rules.json` の場所を書く。表に無い売り場は `null`（確かめていない）。

## 7. 続ける・見直す・やめる

| 出来事 | する事 | 数を変える所 |
| --- | --- | --- |
| 1 本の道（同じ売り場・同じ `decider`）で、10 件出して受注 0 | その道の、まだ出していない候補を `route-paused` にする。見直しは「値段か文を変えてから、続けられます。」と 1 行だけ出す（文を作り直す事はしない）。［この道を続ける］で、止めた候補を前の段へ戻し、その道の全部の候補の `resumedAt` に今の時刻を書く。数えるのは、その時刻より後に出した分だけなので、次の 10 件まで動く | `tryStop` |
| 本人の手間が、1 日 5 分を超えた | その日は、新しい本人の番を並べない。もう並んでいる物は消さない。「続きは明日にします」と 1 行 | `ownerMinutesPerDay` |
| 返事待ちが 7 日 | `no-reply` で止めて、枠を空ける | `replyDays` |
| 印 3 が付いた | その候補を `paid` にする。ほかの動きは足さない | — |

**この作業票では作らない物。**

- **枠を広げる案（候補が 0 件の日が続いた時）。** 最初の 1 円に要らない。「候補が 0 件の日」の記録も、どの売り場を足せるかの材料も、まだ無い。作る時は、台帳が 30 日動いた後に、その記録を見て、別の作業票にする。
- **通った道を Agent にする事。** 最初の入金が 1 件も無い今、どの道を形にするかを決められない。作る時は、印 3 が付いた道を、[保存した手順](eve-saved-steps-20270101.md)に残し、今ある Agent の作り方（まず Eve で作る）で、別の作業票にする。

本人の手間は、端末の中の `eve-effort-v1` の `events`（[手間の通帳](eve-effort-ledger-20270101.md)の 2.3）から、関数 `ownerSecondsToday(events, now)` が足す。`chosen` は入れない。記録が無い端末（1 番がまだの時、別の端末）では `null` で、この決まりは働かない。**サーバーへは送らない。**

やめる条件は、台帳に書く。担当の手元のファイルだけに置かない。

## 8. Noah の Agent 案／Eve の si 案（[04 の比較](../structure/04-eve-noa-amc-sky.md#eve-placement)）

成果: 本人の押す 1 回で候補が相手に出て、入金が証拠で確かめられる。確認日 2027-01-02。

| | Noah の Agent 案 | Eve の si 案 |
| --- | --- | --- |
| 形 | 応募の係（Dove）と手が、候補を出し、追う | Eve が相談の中で、候補を探し、文を作る |
| 利点 | 門・委任状・入金の台帳が、もうある | 本人の言葉と作品から、出す文を作れる |
| 弱点 | 候補を 1 本にまとめる所と、本人の 1 回にまとめる所が無い。数百円の作業を出す手が無い | 外へ出す門を持たない。相談が分かれると、候補が散る |
| 再利用 | 手、Dove、売り場の表、委任状、手の表の入金、最初の入金の台帳 | 相談、抜き出し、本人が確かめた自己紹介の文 |
| 権限とデータ | 委任状の範囲。サーバーに、候補（種類の名前・番号・見込み）、応募の鍵、入金の証拠を持つ | 相談の言葉と、本人が選んだ資料だけ。送る権限は持たない |
| 費用と時間 | 本人の払いは 0 円。台帳を読む時に、モデルを呼ばない | 本人の払いは 0 円。文を作る時は、モデルの計算がかかる。時間は測っていない |
| 検証方法 | 10 章の Y1〜Y44 を、架空の候補で確かめる | 架空の相談から、候補と出す文ができるかを見る |
| 根拠と確認日 | Agent の手・Dove・稼ぐ売り場の設計書と、main `fa2cf9b63` のコード。2027-01-02 | 0 章の、35 時間の記録。2027-01-01 |

結論: **分担**。台帳・出す・追う・入金は Noah（今ある手と Dove に足す）。見つける・用意するは Eve の si。ただし、Eve の相談から台帳へ書く入口は、この作業票では作らない（2.5）。受け渡しは、候補の番号。失敗時は、止まる理由の語を付けて台帳に残す。片方だけにしないのは、Noah だけでは本人の言葉から文を作れず、Eve だけでは外へ出す門が無いためである。実装の管理先は、台帳と門が Noah、見つける所と文が Eve である。

## 9. 法と表示（専門家と本人が決める事）

この文書は、次を決めない。[質問の表](../noah/legal-questions.md)に足して、専門家に聞く。番号は、足す時の、最後の次の番号から付ける（今の最後は Q68。ほかの設計書が先に足していたら、その次から）。新しい章「最初の 1 円」（章の番号も、足す時の最後の次）に、今ある 4 つの欄（始めたい事・分からない事・分かっている事実・答えで変わる事）で書く。問い合わせを送るのは本人である。

| 短い名前 | 質問 | 聞く人 | 答えが出るまで |
| --- | --- | --- | --- |
| 無料の後の有料 | 無料の体験の後に、お金が要る形が、稼げる事を誘いにした販売に当たらないか。当たるなら、書面と、やめられる期間が要るか | 弁護士 | 稼ぐ候補の画面から、お金の要る契約へ移す道を作らない |
| 候補を並べる形 | 候補を並べて本人に出させる形が、仕事の紹介や人の派遣に当たらないか。当たらないための形 | 弁護士 | 依頼した人からお金を受け取らない。取り分は 0 のまま |
| 稼いだ人への案内 | 稼いだ本人への、税・副業の決まり・社会保険の案内を、どこまで書けばよいか | 税理士・社会保険労務士 | 「税や副業の決まりは、勤め先と税務署で確かめてください」だけを出す |
| 売り手の住所 | 自分の品を売る時の売り手の表示で、住所を出さない方法はあるか。表示そのものは [Q28](../noah/legal-questions.md#q28-特定商取引法の表示と申込みの最後の画面弁護士) にある | 弁護士 | 表示が要る売り方は、候補を `owner-profile` で止める |
| 売り場ごとの決まり（質問の表には足さない） | 売り場ごとの、AI の利用と、代わりの操作の決まり | 売り場の規約を読む。担当の仕事 | 読めるまで `venue-rule-unknown` |

## 10. この設計の受入（架空の候補で確かめる）

試験の時計は `2027-01-20T10:00:00+09:00`。本人の印は `owner-a`・`owner-b`。売り場は、試験用の表 `sample-venue`（`owner-manual`）・`sample-device`（`owner-device`）・`sample-unknown`（`terms: unknown`）。

| 番号 | 場面 | 期待する結果 | 試験のファイル |
| --- | --- | --- | --- |
| Y1 | 2 つの係が、同じ本人のために、同じ売り場の同じ募集（募集の ID が `sample_0001`。`ref` は `posting`、`postingId` は `0001`）を、同時に見つける | 台帳は 1 行。`foundBy` が 2 つ。`revision` は 2 | `tests/noah-earn-candidates-store.test.mjs` |
| Y2 | 締切があさって・手取り 300 円の候補と、締切が 10 日後・手取り 5,000 円の候補 | あさっての方が先 | `tests/noah-earn-candidates.test.mjs` |
| Y3 | 払い出しの最低が 3,000 円、手取りの見込みが 500 円 | 後ろへ回り、「この道だけでは受け取れません（払い出しは 3,000 円から）。」 | 同上 |
| Y4 | 売り場の決まりが `unknown` | `earnCanSend` は `owner`・`venue-rule-unknown`。Eve が送った数 0。本人が自分で送る事はできる | 同上 |
| Y5 | 本人の操作が要る売り場で、枠の中の候補。別の時に、手取りの見込みが `null` の候補 | 「今日の 1 回」に出る。理由は `owner-press`。Eve は送らない。見込みが `null` の行には、金額が無く、「手取りは、まだ分かりません」が出る | `tests/noah-earn-today.test.mjs` |
| Y6 | 枠の外の候補（手取りの見込みが 80 円）。別の時に、見込みが `null` の `rule` の候補と、見込みが `null` の応募（`client-choice`） | 80 円の候補と、`null` の `rule` の候補は、`auto` にならない。`outside-limits`。`null` の応募は、この下限では止まらない | `tests/noah-earn-candidates.test.mjs` |
| Y7 | 本人が、3 件で［文をコピーして開く］と［送った］を押す | 出した証拠が 3 つ（`by: 'owner'`）。Noah の中で押した数は 6。打った文字は 0。Noah から売り場への通信は 0 | `tests/noah-earn-today.test.mjs` |
| Y8 | 売り場の本人確認が、まだ終わっていない | `owner-identity`。「まだ出せない物」に 1 行 | 同上 |
| Y9 | 出して 8 日、返事が無い | `stopped`・`no-reply`。6 日目までは `sent`・`waiting-reply` で「あと 1 日」 | `tests/noah-earn-sync.test.mjs` |
| Y10 | 返事が来た候補で［電話や面談を求められた］を押す | `owner-turn`・`person-needed`。合わせ直しても、段は変わらない。手を呼んだ数 0 | 同上 |
| Y11 | 本人が「入金があった」と言うだけ（売り場の残高 500 円を入れる・`reportBank`） | 印 3 は付かない。合計 0 円。確かめ中 0 件 | `tests/noah-earn-money.test.mjs` |
| Y12 | 払い出しの記録か、銀行の記録がある（担当者が照らした `payout`） | 印 3 が付く | 同上 |
| Y13 | 同じ入金が、手の表と最初の入金の台帳の両方にある（500 円） | 合計は 500 円。1,000 円ではない。確かめ中 0 件 | 同上 |
| Y14 | 売り場の残高が 500 円、払い出しの最低額が 3,000 円。払い出しの記録も、銀行の記録も無い | 印 2 も印 3 も付かない。「あと 2,500 円で、払い出せます」。「最初の 1 円」ではない | 同上 |
| Y15 | 足した文（`lib/noah-i18n-first-earning.ts` の新しいキーの、6 つの言葉全部）と、画面の文を全部調べる | 「稼げる」「確実」「必ず」「保証」と、ほかの言葉の同じ意味の語が 0 | `tests/noah-earn-today.test.mjs` |
| Y16 | 止まっている候補を全部調べる。理由の語の無い `stopped` を書く。表に無い語を書く | 理由の語が無い行 0。1 つ目は表の CHECK が、2 つ目は書く所が断る | `tests/noah-earn-candidates-store.test.mjs` |
| Y17 | 同じ売り場・同じ `decider` で、10 件出して受注 0 | まだ出していない候補が `route-paused`。別の売り場の候補は止まらない。［この道を続ける］の後は、前の段へ戻り、次の 9 件では止まらず、10 件で、また止まる | `tests/noah-earn-sync.test.mjs` |
| Y18 | 本人の手間が、その日 5 分を超える（端末の記録で 301 秒） | 新しい本人の番を並べない。「続きは明日にします」。300 秒では並べる。記録が無い時も並べる | `tests/noah-earn-today.test.mjs` |
| Y19 | 払い出しの記録だけがある入金 | 印 3 が付く。「確かめ中」に 1 件と出る。合計は増えない | `tests/noah-earn-money.test.mjs` |
| Y20 | 自分の品の売上が 1 件ある（`sky_commerce_orders` の `live`・`paid`） | 「確かめ中」に 1 件と出る。合計は増えない。同じ注文が `akira_test` なら 0 件 | 同上 |
| Y21 | Y19 の入金（手を通った受注）に、銀行の記録がそろう | 合計に 1 回だけ足される。「確かめ中」から 1 件減る。`pay_why` が空になる | 同上 |
| Y22 | 同じ品（`listingId` が `sample-item-1`）と、同じ下書き（`draftId` が `sample-draft-1`）が、2 回ずつ見つかる | 台帳は、品が 1 行、提案が 1 行。別の本人の同じ `ref` は、別の行 | `tests/noah-earn-candidates-store.test.mjs` |
| Y23 | 台帳が作る番号。「絵本の 表紙」と「絵本の　表紙」（全角の空白） | 同じ番号。元の言葉は、表のどの列にも無い | `tests/noah-earn-candidates.test.mjs` |
| Y24 | 応募が `unknown` になる。本人はまだ答えていない | `owner-turn`・`result-unknown`。新しい手の記録 0。「今日の 1 回」に［確かめる］が 1 つ（4 番の一覧が無い間は、件数の 1 行だけ）。問いそのものは出ない | `tests/noah-earn-sync.test.mjs` |
| Y25 | Y24 で［出ていない。もう一度出す］ | `prepared`。応募の鍵に `0001` と `0001~r1` の 2 行があっても、候補は 1 行で、応募は 1 件と数える | 同上 |
| Y26 | Y24 で［出ている］ | `sent`。7 日の待ちは、元の記録の時刻から数える | 同上 |
| Y27 | 出し直しが 2 回とも `unknown` で、3 回目に［出ていない］ | 出し直さない。`owner-turn`・`owner-press`。「売り場の画面から、あなたが送れます。」 | 同上 |
| Y28 | migration を、何も入っていない DB に 2 回流す。`ref_id` を書き換える | 定義は変わらない。書き換えは断られる | `tests/noah-earn-candidates-store.test.mjs` |
| Y29 | `NOAH_EARN_CANDIDATES` が閉 | 口は 404。D1 を読まない・書かない。「初回の売上」と手の動きは、前と同じ | `tests/noah-earn-candidates-api.test.mjs`・今ある `tests/noah-first-earning*.test.mjs`・`tests/noah-hands*.test.mjs` |
| Y30 | 本人 A が、本人 B の候補の `id` で操作する。古い `revision` で操作する | 404・409。どちらも、何も変わらない | `tests/noah-earn-candidates-api.test.mjs` |
| Y31 | 入金の照合が `ambiguous` で返る | `pay_why` が `ambiguous`。「同じ額の着金が 2 つ以上あり、どれかを決められません。」が本人の画面に出る。合計は増えない | `tests/noah-earn-money.test.mjs` |
| Y32 | 「あなたが送る応募」で［送った］を押した後、「今日の 1 回」でも［送った］を押す | 手の記録は 1 回だけ進む。候補は `sent`。誤りの文は出ず、読み直す | `tests/noah-earn-today.test.mjs` |
| Y33 | 送信箱（`noah-outbox`）に、保存した Agent の無い営業の文を入れようとする | 今のとおり 404 で断られる。候補の側は、送信箱を呼ばない | 今ある `tests/noah-outbox.test.mjs` と、`tests/noah-earn-candidates-api.test.mjs` |
| Y34 | 「初回の売上」を 390 px と 1280 px で開く。候補 0 件・3 件・20 件 | 横のはみ出し 0、44 px より小さい押す所 0。20 件の時も、並ぶのは 3 件と「ほかに 17 件」。見出しは「20 件あります」 | ブラウザでの確かめ |
| Y35 | 応募の箱にある候補を `GET` で読む。同じ募集に、元の行と `~r1` の行がある | `hand` は `~r1` の行の `agentId` と `callId`。`textAt` が `device` の候補は `null` | `tests/noah-earn-sync.test.mjs` |
| Y36 | 応募が `unknown` で、箱に行が無い。別の候補は、渡す前に箱が閉じた（`taken_at` が空で `device_id` がある） | 出し直しの設定が開なら、どちらも `prepared` で、本人の番に並ばない。閉なら、`owner-turn`・`owner-press`。どちらでも「分からない応募」の数 0 | 同上 |
| Y37 | Mac が「送る前に止まった」と報告した・採点で止まった・登録が外れて閉じた（どれも手の記録は `failed`） | 3 つとも `stopped`・`closed-unsent` | 同上 |
| Y38 | Y24 で［出ていない。もう出さない］ | `stopped`・`owner-declined`。30 日は並ばない | 同上 |
| Y39 | 売り場の表に無い相手の募集を `found` で送る。`foundBy` に 41 字の名前を入れて送る | どちらも 400・`bad-input`。行は 0 | `tests/noah-earn-candidates-api.test.mjs` |
| Y40 | 売り場の残高 280 円を入れただけの候補 | 「確かめ中」0 件。合計 0 円 | `tests/noah-earn-money.test.mjs` |
| Y41 | 4.3 の答えの表の全部の行。`sent` の段に `accepted` を送る | 表のとおり。合わない答えは 409・`stale` で、何も変わらない。`no-reply` で止まった候補は［来た］で `replied` に戻る | `tests/noah-earn-candidates.test.mjs`・`tests/noah-earn-candidates-api.test.mjs` |
| Y42 | 順 1 だけが入った形（入金・合わせる役・最初の 1 回の部品が無い）で `GET` する | 200。`money` は `null`、`firstTime` は空、`unsettled` は 0、`hand` は全部 `null`。候補は、台帳の段のまま並ぶ | `tests/noah-earn-candidates-api.test.mjs` |
| Y43 | 4 番の部品が無い形で、応募が `unknown`。箱から渡した物と、箱に行が無い物 | 渡した物は `owner-turn`・`result-unknown`。「出たかどうか分からない応募が 1 件あります」だけが出て、［確かめる］も「あなたが送れます」も出ない。箱に無い物は `owner-turn`・`owner-press` | `tests/noah-earn-sync.test.mjs` |
| Y44 | 手の設定が開で、`earn.sources.read` が、出してよい募集 2 つと見送る募集 1 つを返す。応募が本人の箱に入る。別に、台帳の書き込みが投げる | 候補は 2 行。箱に入った物は `owner-turn`・`owner-press`・`textAt: 'hands'`。書き込みが投げても、手の返す物は 1 字も変わらない | `tests/noah-earn-sync.test.mjs` |

## 11. 作る順と、決めた事

### 11.1 作る順

[作業票 476](../../codex/tasks/476-noah-first-yen.md)。どの順も、PR の前に `npm run typecheck`・`npm run lint:product`・`npm run noah:design:check`・`npm run map:check` を通し、最後に `npm run verify` を通す。下の試験は `node --experimental-strip-types --test <ファイル>` で動かす。設定 `NOAH_EARN_CANDIDATES` は閉じたまま入れる。

| 順 | する事 | 変えるファイル | 通す試験 | 終わりの条件 |
| ---: | --- | --- | --- | --- |
| 1 | 候補の台帳と、並べ方・止まる理由の語・答えの段（2 章・4.2・4.3 の答えの表・4.4）。口は、12.1 の「順ごとの `GET`」の順 1 の形 | 新: `lib/noah-earn-candidates.ts`（`NOAH_EARN_LIMITS`・`NOAH_EARN_PAYOUTS` も）・`lib/noah-earn-candidates-store.ts`・`lib/noah-earn-candidates-api.ts`・`lib/noah-earn-candidates-server.ts`・`app/api/noah/earn-candidates/route.ts`・migration `<次の番号>_noah_earn_candidates.sql`（2 か所）と一緒に直す物・`scripts/noah-earn-candidates.mjs`。変: `.env.example`・`data/repo-areas.json`（`npm run map:sync`） | Y1〜Y4・Y6・Y16・Y22・Y23・Y28〜Y30・Y33・Y39・Y41・Y42 | 閉じた設定で、今ある試験が全部通る |
| 2 | 入金を「確かめ済み」と「確かめ中」に分け、照らせない入金を出す（6 章） | 新: `lib/noah-earn-money.ts`。変: `lib/noah-earn-candidates-server.ts`（`money` をつなぐ）・`lib/noah-hands-after-store.ts`（`paymentTotal(ownerId)` を足す）・`lib/noah-hands-after-server.ts`（`pay_why` を書く後ろの 1 つ）・`lib/noah-first-earning-api.ts`（`receipt` の本文に、省ける `candidateId`） | Y11〜Y14・Y19〜Y21・Y31・Y40 | 合計が `noah_hand_payments` だけから出る |
| 3 | 手とつなぐ（2.5）。段を合わせる・待つ・止める・見直す（4.5・7 章・12.2 の表のうち、4 番の部品を使わない所） | 新: `lib/noah-earn-sync.ts`。変: `lib/noah-earn-candidates-server.ts`（`GET` の前に合わせる）・`lib/noah-hands-server.ts`（2 つの役を包む）・`lib/noah-work-share-api.ts`・`lib/sky-commerce.ts`（`saveOffer` の後）・`app/api/noah/automation/tick/route.ts` | Y9・Y10・Y17・Y36（設定が閉の側）・Y37・Y43・Y44 | 4 番を待たない。4 番の部品が無い間の動きは、下の表 |
| 4 | 「最初にまとめて 1 回」・「今日の 1 回」・「最初の入金まで」の画面（5 章・4.3・6 章） | 新: `components/noah-earn-today.tsx`・`components/noah-earn-today.module.css`。変: `components/noah-first-earning.tsx`（いちばん上に置く）・`components/noah-work-page.tsx`（1 行とリンク）・`lib/noah-earn-candidates-server.ts`（`firstTime` をつなぐ）・`lib/noah-i18n-first-earning.ts` | Y5・Y7・Y8・Y15・Y18・Y32・Y34 | 3 の後（［文をコピーして開く］に、順 3 の `hand` が要る）。390 px と 1280 px で見本と見比べた |
| 5 | 結果が分からない応募を、4 番とつなぐ（4.6） | 変: `lib/noah-earn-candidates-server.ts`（4 番の 3 つの部品を渡す）・`components/noah-earn-today.tsx`（［確かめる］） | Y24〜Y27・Y35・Y36（設定が開の側）・Y38 | 3 と 4 の後。4 番の作る順の、順 4 と順 5 が main に入った後 |
| 6 | 9 章の 4 つを、質問の表に足す | `docs/noah/legal-questions.md` | リンクの検査 | 4 つの問いが、質問の表にある |
| 7 | 運営本人の今の候補を、台帳へ移す | 変えるファイルは無い。`scripts/noah-earn-candidates.mjs` を本人の機械で動かす | — | 4 の後で、設定を本人に開けた後。締切のある物から、本人の 1 回に並ぶ。中身は、公開のリポジトリに書かない |

先に要る物: 順 1〜4 は、ほかの設計書を待たない。Y18 は[手間の通帳](eve-effort-ledger-20270101.md)の `eve-effort-v1` の形を、架空の記録で使う（実際の記録が無い間は、働かないだけ）。

**順 5 の試験が、4 番（[続きから頼める](work-continue-20270101.md)）のどの順を待つか。**

| 4 番の物 | 4 番の順 | 待つ試験 | 無い間の動き（順 3・4） |
| --- | ---: | --- | --- |
| 答えの表 `work_owner_confirmations`（`latestConfirmations`）と、本人の一覧 | 4 | Y24・Y26 | 答えは「無い」と読む。箱から渡した `unknown` は `result-unknown`。件数の 1 行だけを出し、［確かめる］を出さない。「あなたが送れます」とも言わない（もう出ているかもしれないため） |
| 印を外す関数 `handTargetBase`、上限 `HAND_REISSUE`、設定 `NOAH_HAND_REISSUE` | 5 | Y25・Y27・Y35・Y36（開の側）・Y38 | 印の付いた行は、まだ 1 つも無いので、番号をそのまま使う。設定は閉と読む。箱に行が無い `unknown` と、渡す前に箱が閉じた `unknown`（`taken_at` が空で、`device_id` がある）は、`owner-press`（記録から、出ていないと分かるため。箱の表は今もある。Y36 の閉の側） |

`syncEarnCandidates` は、この 3 つを引数 `reissue: { base(targetKey): string; answers(owner, callIds): Promise<Map<string, { answer: string; again: boolean; used: boolean }>>; open(owner): Promise<boolean>; max: number } | null` で受ける。順 3 では、いつも `null` を渡す。順 5 が、4 番の関数を渡す。4 番が無い間に、4 番のファイルを読み込む行を書かない。

実際に応募を送る事、売り場に登録する事、本番の決済の鍵を使う事は、本人の明示の許しが要る（`AGENTS.md` §6）。この作業票は、そこまでを含まない。本番の D1 へ migration を当てる事は、§6 の 4 つの条件で、その都度の許可なしに行える。

### 11.2 決めた事

2027-01-02、本人の一任（「全部任せるから完璧な設計書にして」）で、Claude が決めた。本人は、いつでも変えられる。

| 番号 | 問い | 決め | 理由 | 変えたい時に変える所 |
| ---: | --- | --- | --- | --- |
| 1 | 「前払い・課金・カードは外す」の意味（AI が置いた前提で、本人の言葉ではない） | 本人がお金を払う道は外す。客が先に払ってくれる道は、外さない | 客の先払いは、いちばん確かめやすい入金である | 3 章の表。外した道は、台帳に入れない |
| 2 | 最初に通す道の順 | 決まりが決める作業 → 買う人が決まっている注文 → 自分の品 → 応募 | 相手に選ばれなくても終わる道を先にする | `EARN_DECIDER_ORDER`（`lib/noah-earn-candidates.ts`） |
| 3 | 聞かずに出してよい枠 | 4.2 の表のとおり。応募は、今ある委任状に同意した範囲だけ | 新しい許しの仕組みを増やさない | `NOAH_EARN_LIMITS` と、委任状 |
| 4 | 「500 円」は、口座で受け取れた額でよいか | よい | 売り場の残高は、まだ使えないお金である | 6 章 |
| 5 | 本人が押す事を、どこまでよしとするか | まとめて 1 回。売り場の決まりで 1 件ずつの確認が要る時は、その回数を先に見せる | 売り場の決まりは守る。回数を隠さない | `todayItems`、4.3 の文 |
| 6 | 入金の合計の正本 | `noah_hand_payments` だけ。ほかは「確かめ中」に件数だけ出す。全部を 1 つの合計にする設計は、今回はしない | 入金が 1 件も無い今、正本を作り直す理由が無い。2 種類以上で起きた時に、もう一度考える | `lib/noah-earn-money.ts` |
| 7 | `listing` に使う id | Noah の中で売る Agent は `sky_commerce_offers.package_key`。ほかは、台帳が作る番号 | 売れた注文と同じ値で引ける。名義の売り買いの板の番号とは別の物 | 2.1 の表 |
| 8 | `order` に使う id | 運営が受けた仕事は `noah_work_orders.id`。本人が直接受けた注文は、台帳が作る番号 | Agent の買い切りの注文は、頼まれた作業ではない | 同上 |
| 9 | 提案の文を、送信箱に入れられるか | 入れられない。文は作った端末の相談に置き、本人が送る | 送信箱は、保存した Agent と、運営が決めた受け口が要る | 2.1 |
| 10 | 募集の題名や相手の名前を、台帳に置くか | 置かない。仕事の種類の名前だけ | 今ある応募の表と同じ決まり。漏れた時の害を小さくする | `label` |
| 11 | 本人が使った分を、サーバーに置くか | 置かない。端末の中の記録から、画面が足す | 手間の通帳は、外へ送らないと決めた | `ownerSecondsToday` |
| 12 | 結果が分からない応募を、どこで聞くか | 4 番の一覧の 1 か所だけ | 同じ問いを 2 か所で聞かない | 4.6 |
| 13 | 売り場で進んだ段を、どう知るか | 口がつながるまで、押すだけの問いを 1 つずつ。押さなくても、7 日で止まる | 打たせない。読めない物を、読めたと言わない | 4.3 の表 |
| 14 | 記録か Mac から「出ていない」と分かる応募を、本人に聞くか | 聞かない。用意ができた候補へ戻す | 決められる事は聞かない（4 番の決めの 7 と同じ） | 12.2 の表 |
| 15 | Eve の相談の画面から、候補を台帳へ入れるか | この作業票では入れない | 決める人・手取り・締切を、確かに読む仕組みが、まだ無い | 2.5 |
| 16 | 返事の下書き・納める物・枠を広げる案・道を Agent にする事を、作るか | この作業票では作らない | 今ある道で足りるか、材料がまだ無い。最初の 1 円を先に通す | 4.3・4.5・7 章 |
| 17 | 止めた道を、本人が続けた後、いつまた止めるか | 続けた時刻より後に 10 件出して、受注が 0 の時 | 押したすぐ後に、また止まらない | `tryStop`・`resumedAt` |

### 11.3 本人にしかできない事

| 何を | なぜ本人か | 何分 |
| --- | --- | --- |
| 売り場の登録と本人確認、受け取り先の確かめ、出してよい自己紹介の確かめ、聞かずに出してよい範囲（まとめて 1 回。5 章） | 売り場と決済の決まり。本人の名前で出るため | 約 15 分（4 つを合わせて） |

## 12. 口・関数・文・設定

### 12.1 口

`/api/noah/earn-candidates`。本人確認は `requestUser`（端末の鍵と eSIM の身元は使えない。「初回の売上」と同じ）。守りは今ある「初回の売上」の口と同じ（同じ所からの操作、`OWNER_SCOPE_HEADER`、JSON、4 KB まで）。

| 操作 | 本文 | 返す物・決まり |
| --- | --- | --- |
| `GET` | — | `{ open, ownerScope, today: EarnCandidateView[], blocked: EarnCandidateView[], moving: EarnCandidateView[], more: number, progress: EarnProgress, firstTime: OwnerStep[], money: EarnMoney \| null, unsettled: number }`。読む前に、その本人の候補を `syncEarnCandidates` で合わせる（順 3 から） |
| `found` | `ref`・`kind`・`label`・`decider`・`net`・`deadline`・`ai`・`foundBy`。`listing`・`proposal`・`order` で今ある id が無い時は、`ref` の代わりに `selfKey`（見分ける言葉） | 2.4 の文。500 件なら 409・`full` |
| `ready` | `id`・`revision`・`ready`・`textAt: 'device'` | 用意ができた印。全部そろえば `prepared` |
| `step` | `id`・`revision`・`what` | 本人の番を 1 つ閉じる |
| `report` | `id`・`revision`・`answer`（4.3 の押す所と、`sent`・`unsent`） | 段を進める。`textAt: 'hands'` の `sent`・`unsent` は 409・`use-hands`（今ある `proposal.report` を呼ぶ） |
| `balance` | `id`・`revision`・`yen`（0〜10 億の整数） | 売り場の残高。証拠にはしない |
| `decline`・`resume` | `id`・`revision` | 見送る（30 日）。止めた道を続ける |

**順ごとの `GET`。** 形は、初めから同じである。まだ無い部分は、空で返す。`createEarnCandidatesApi(deps)` は、`sync?`・`money?`・`firstTime?` を、あっても無くてもよい部品として受ける。画面は、空の所を出さない。

| 欄 | 順 1 | いつ、本当の値になるか |
| --- | --- | --- |
| `today`・`blocked`・`moving`・`more`・`progress` | 台帳の行を、`earnToday` と `earnProgress` で分けた物。段は、台帳のまま | 順 3 で、手の記録に合わせた段になる |
| 候補の `hand` | 全部 `null` | 順 3 |
| `money` | `null` | 順 2 |
| `firstTime` | 空の並び | 順 4 |
| `unsettled` | 0 | 順 3（`result-unknown` の候補の数） |

設定が閉の時は、どれも 404。誤りの返し方:

| 符号 | 番号 | 本人に見せる文 | 次の一手 |
| --- | ---: | --- | --- |
| `UNAUTHORIZED` | 401 | サインインしてください。（今の文） | サインイン |
| `closed` | 404 | 出さない | 画面に何も足さない |
| `not-found` | 404 | この候補は見つかりません。 | 読み直す |
| `stale` | 409 | 別の画面で変わりました。読み直します。 | 自動で読み直す |
| `full` | 409 | 候補がいっぱいです。見送る物を選んでください。 | 一覧を開く |
| `use-hands` | 409 | 出さない | 画面が `proposal.report` を呼び直す |
| `bad-input` | 400 | 入力を確かめてください。 | 直す欄を出す |
| `setup` | 503 | 候補の台帳を準備しています。 | 表がまだ無い時。ほかの画面は、そのまま動く |

### 12.2 関数

| ファイル | 関数 | 引数 → 返す物 |
| --- | --- | --- |
| `lib/noah-earn-candidates.ts`（純粋） | `parseEarnFound(value)` | 外から来た値 → 候補の形。違えば投げる |
| | `earnSelfId(kind, words)` | 種類・見分ける言葉 → `self-…` |
| | `rankEarnCandidates(list, now)` | 2.3 |
| | `earnPayable(candidate)` | `'ok'`・`'below-minimum'`・`'unknown'` |
| | `earnCanSend(candidate, context)` | 4.2。`{ way: 'auto' \| 'owner' \| 'no', reason }` |
| | `earnReasonOf(gateReason)` | 4.4 の終わりの対応 |
| | `earnAnswer(candidate, answer, now)` | 4.3 の答えの表 → 次の候補。合わない時は `null` |
| | `earnProgress(list)` | `EarnProgress`＝`{ sent, replied, contracted, delivered }`。その段まで進んだ事のある候補の数（`sent` は、証拠 `sent` のある物） |
| | `earnToday(list, { now, ownerSeconds })` | 「今日の 1 回」に並べる物・まだ出せない物・残りの数 |
| | `ownerSecondsToday(events, now)` | 端末の記録 → 今日の秒。無ければ `null` |
| `lib/noah-earn-candidates-store.ts` | `createEarnStore({ db })` | `found`・`list`・`get`・`update(owner, id, revision, change)`・`due(now, limit)`・`payWhy(owner, ref, why)`・`addEvidence`・`sweep(now)` |
| `lib/noah-earn-candidates-server.ts` | `earnFirstTime(owner, candidates)` | 5 章の表の、済んでいない物の並び（`OwnerStep[]`）。候補に要る物だけ |
| `lib/noah-earn-sync.ts` | `withEarnFound(executor, store)`・`withEarnBoxed(executor, store)` | 2.5。役の返す物を、そのまま返す。台帳の書き込みが投げても、投げない |
| | `syncEarnCandidates({ db, owner, now, reissue })` | 手の記録・応募の鍵・返信と納品・本人の答え・入金を読み、段と理由を合わせる。今ある表には書かない。返す物は `EarnCandidateView[]` |
| | `noahEarnTick(now)` | 毎分の合図から。`check_at` が来た候補を 50 件まで合わせる。次に見るのは 1 時間後 |
| `lib/noah-earn-money.ts` | `earnMoney({ db, owner, ownerScope })` | `{ confirmedYen, confirmedCount, checking, marks: { sold, payable, paid }, unmatched: { why, count }[] }` |

`syncEarnCandidates` が段を決める順（下の物が勝つ。段は、前へしか進めない。戻すのは、本人の操作と、4 番の答え（`work_owner_confirmations`）が付いた時と、応募の記録が `failed` になった時だけ）。同じ募集に手の記録が 2 つ以上ある時は、いちばん新しい行で見る:

| 読む物 | 段と理由 |
| --- | --- |
| 手の記録が `claimed` で、箱が本人の行（`device_id` が空） | `owner-turn`・`owner-press` |
| 手の記録が `claimed` で、箱が Mac の行・案を比べている途中 | `prepared` |
| 手の記録が `sent` | `sent`・`waiting-reply`。証拠 `sent` |
| 手の記録が `failed`。本人が「送らない」 | `stopped`・`owner-declined` |
| 手の記録が `failed`。箱の期限切れ | `stopped`・`closed-unsent` |
| 手の記録が `failed`。上の 2 つのほか全部（Mac が送る前に止まった、採点で止まった、登録が外れた） | `stopped`・`closed-unsent`。文は「送る前に止まりました。応募は出ていません。」 |
| 手の記録が `unknown`。外へ渡していないと記録から分かる（4 番の 4.4）。設定 `NOAH_HAND_REISSUE` が開 | `prepared` |
| 手の記録が `unknown`。答えが無い・「わからない」 | `owner-turn`・`result-unknown` |
| 手の記録が `unknown`。いちばん新しい答えが `appeared` | `sent`・`waiting-reply`。時刻は、元の記録の時刻。証拠 `sent` |
| 手の記録が `unknown`。いちばん新しい答えが `absent` で、`again` が 1、まだ使っていない | `prepared` |
| 手の記録が `unknown`。いちばん新しい答えが `absent` で、`again` が 0。出し直せる時 | `stopped`・`owner-declined` |
| 手の記録が `unknown`。いちばん新しい答えが `absent` か、外へ渡していないと記録から分かる。その上で、出し直しが 2 回済み、または設定 `NOAH_HAND_REISSUE` が閉 | `owner-turn`・`owner-press`。「売り場の画面から、あなたが送れます。」 |
| 返信の記録（`noah_hand_after_items` の `reply`）がある | `replied` |
| 納品の記録（`delivery`）が `sent` | `delivered` |
| 残高が、確かめた最低の額以上 | `payout-ready` |
| `noah_hand_payments` の行、または証拠の `payout`・`bank` | `paid` |
| 締切が過ぎ、まだ `sent` より前 | `stopped`・`deadline-passed` |

### 12.3 画面の文

置き場所は 2 つだけ。新しいページは作らない（[画面構成の正本](../structure/04-eve-noa-amc-sky.md#frontend-page-composition)）。

1. 「初回の売上」（`/noah/first-earning` と、`/noah/manage/cloud?view=sales`。どちらも `components/noah-first-earning.tsx`）のいちばん上に、「最初にまとめて 1 回」→「今日の 1 回」→「最初の入金まで」の順。今ある進み具合・届ける注文・入金の照合は、その下に残す。
2. `/noah/activity`（`components/noah-work-page.tsx`）に 1 行:「用意ができた応募が 3 件あります　［開く］」。0 件の時と、設定が閉の時は、何も足さない。4 番の「結果が分からない操作」の一覧より下に置く。

文は `lib/noah-i18n-first-earning.ts` に、日本語をキーにして足す（今の形は、英語・中国語・韓国語・スペイン語・アラビア語の 5 つの並び）。**足すキーには、6 つの言葉を全部そろえる**（Y15）。

| 場所 | 文 |
| --- | --- |
| 今日の 1 回 | 用意ができた応募が {count} 件あります／あなたが押すのは、売り場の決まりで、本人の操作が要るためです。／手取りの見込み {amount}／手取りの見込み {amount} から／手取りの見込み {amount} まで／手取りは、まだ分かりません／締切 {date}／決めるのは: {who}／文をコピーして開く／頁に貼って、送ってください。／送った／送らない／見送る／まだ出せない物が {count} 件／ほかに {count} 件／続きは明日にします／値段か文を変えてから、続けられます。／この道を続ける／この文は、作った端末の Eve の相談にあります |
| 決める人 | 検収の決まり／もう決まっている買い手／来た人／依頼した人／審査 |
| 進み具合 | 出した／返事／受けた／納めた／売り場の残高／口座／返事は来ましたか？／来た／断られた／受ける事になりましたか？／なった／ならなかった／電話や面談を求められた／納めましたか？／納めた／受け取ってもらえましたか？／受け取られた／直しの依頼が来た／売り場の残高はいくらですか？ |
| 最初にまとめて 1 回 | 最初に、あなたにしかできない事が {count} つあります（合わせて約 {minutes} 分）／開く／読む／既定のままにする／変える／済んだ／済んだ後は、売り場があなたの操作を求めた時だけ、知らせます。 |
| 入金 | 最初の入金まで／入金（確かめ済み）{amount}／確かめ中 {count} 件／あと {amount} で、払い出せます。／払い出しの最低の額は、まだ確かめていません／{date} に、あなたが入れた数 |
| 分からない応募 | 出たかどうか分からない応募が {count} 件あります／確かめる／売り場の画面から、あなたが送れます。／送る前に止まりました。応募は出ていません。 |
| 理由と、照らせない入金 | 4.4 と 6 章の表の「本人に見せる文」の全部 |

押す所は 44 px 以上。余白・字・角・色は `DESIGN.md` の段だけ。数を大きく見せる飾り、赤、点滅を使わない。「見込み」は、金額のすぐ前に必ず付ける。

### 12.4 設定と、境界

| 設定 | 既定 | だれが開けるか | 開けた時に変わる事 |
| --- | --- | --- | --- |
| `NOAH_EARN_CANDIDATES` | 閉 | 本人。書き方は `readNoahSetting` と同じ（`on`・`operator`・`owner-v1:…`）。初めは `operator` か、本人だけの印で開ける | 台帳に書き、画面の 2 つの所に出る。応募を送る力は、増えない。手（`NOAH_HANDS`・`NOAH_DOVE`）と「初回の売上」（`NOAH_FIRST_EARNING`）の設定は、別のまま |

| 場面 | 動き |
| --- | --- |
| 候補が 0 件 | 「今日の 1 回」を出さない。「初回の売上」は今のまま |
| 手の設定が閉じている | 応募の候補は `not-ready` で止まる。自分の品・提案・直接の注文は、本人が送る形で動く |
| 同じ候補を、2 つの画面で押す | `revision` が合う方だけが進む。もう 1 つは 409 で読み直す |
| 表がまだ無い（migration の前） | 口は 503。手と「初回の売上」は、前と同じに動く |
| 通信が切れた | 押した事は、送れるまで「送っています」のまま。送れなければ、元へ戻して「もう一度」を出す。段を勝手に進めない |
| 通貨が円でない候補 | 見込みは出す。合計と「あと ○円」には入れない |

## 13. 守る事・やらない事・戻し方・ほかの設計書との関係

やらない事:

- 入金を約束する文を、どこにも書かない。
- 本人の申告だけで、入金に数えない。
- 売り場の決まりで本人の操作が要る所を、Eve が代わりに押さない。
- 売り場の頁の欄に、Noah が文を入れない。
- 取引先の名前と金額を、公開のリポジトリに書かない。
- 本人がお金を払う道を、最初の 1 円の道にしない。
- 結果が分からない応募を、「出ていない」と分かる答え（本人・本人の Mac・記録のどれか。4 番の `work_owner_confirmations`）なしに、出し直さない。

戻し方: 設定を閉じれば、画面も動きも前に戻る。台帳の行は残る（次に開けた時に続きから）。**戻せない物**: 相手にもう出した応募。足した表は、消すには本人の許可が要る（`AGENTS.md` §6）。

| 相手の設計書 | 使う物・渡す物 |
| --- | --- |
| [1 番 手間の通帳](eve-effort-ledger-20270101.md) | 端末の中の `eve-effort-v1` の `events` を読む。「本人の 1 回」の形を使う。証拠の段 8「入金があった」は、印 3 で言う |
| [3 番 保存した手順](eve-saved-steps-20270101.md) | 印 3 が付いた道を、手順として残す |
| [4 番 続きから頼める](work-continue-20270101.md) | 結果が分からない応募の一覧・本人の答え・出し直し・印を外す関数 `handTargetBase`。こちらからは、候補の段を合わせるだけ |
| [5 番 勝手に気づく](eve-quiet-notice-20270101.md) | 助成の候補の番号 `Chance.id`。結果は追わない。この台帳からは、差し出しの知らせを出さない |
| [9 番 失っても戻せる](../products/recovery/design-20270101.md) | 運営本人の候補で、台帳に書けない物の置き場 |
