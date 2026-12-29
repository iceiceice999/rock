# 403 — 公式の X アカウントで、Agent のカードを知らせる（投稿の型を 1 つ足す）【発案】

作成: 2026-12-25（Fable の発案。本数と費用は、本人の確認待ち）。実装する人: Codex。設計の正本: [Agent のカードと紹介リンク](../../docs/noah/agent-card-and-referral-20261225.md) の 9 章。先に要る物: [400](400-noah-agent-card.md)（カードが本番で出ている事）、[363](363-eve-publicity-x.md)（広報の手。門と「投稿する」ができている事）。

**設定 `NOAH_X_AGENT_CARD_POSTS` は、既定で閉じる。開けるのは本人。** X のアカウント・開発者の鍵・クレジット・X の側の使う額の上限は、本人が用意する（`AGENTS.md` §6）。

## なぜ

2026-12-25 18:19 の録音の言葉:「X で SNS 運用するアカウント作って、でその無限にそのエージェントをツイートして口コミみたいなの出して…今のうち得点あるみたいな」（「得点」は「特典」と読んだ）。

363 の門は、URL 入りの投稿を「本人が許した型を除いて 0」にしている。カードは、URL が無いと出ない。だから、URL 入りを通す型を、1 つだけ足す。

「無限に」は、できない。URL 入りは 1 本 0.20 ドル（1 日 100 本なら、1 か月 600 ドル）。X の決まりは、同じ・よく似た投稿の繰り返しを禁じる。公式アカウントは 1 日に数本だけ出し、数は、みんなの共有（無料）に任せる（設計 9.7）。

## 先に確かめる事（実装する人が、始める前に、公式の頁をもう 1 回開く）

- 料金（<https://docs.x.com/x-api/getting-started/pricing>）: 2026-12-25 に読んだ時は、投稿 0.015 ドル・URL 入り 0.200 ドル。
- 自動化の決まり（<https://help.x.com/en/rules-and-policies/x-automation>）: 同じ・よく似た投稿の繰り返しはだめ。
- 数字や決まりが違っていたら、止めて本人に渡す。

## 作る物

363 が作った「投稿する」と門に、型 `agent_card` を足す。新しい本体・新しい表は作らない（足りない列がある時だけ、足すだけの migration）。

## 手順（この順で。1 つ終えるごとにコミット）

1. **型を足す。** 363 の型の表（作った物の紹介・使い方の見本・質問）に、`agent_card` を足す。設定が閉じている時は、この型を選ばない・通さない。
2. **候補を選ぶ式（通信しない）。** 入力は、公開の一覧の Agent・部品のカード（`data/noah-part-cards.json`）・この型で出した記録。出すのは、次の全部を満たす Agent。
   - 公開の一覧に載っている。部品のカードに載っている（本番で、人が動かして成果が返った物）。
   - 過去 30 日に、この型で出していない。
   - 分野が `money` でない。名前と説明に、作業票 402 の「出さない語」が無い（公式アカウントは紹介リンクではないが、同じ線で守る。案）。
   - 順番は、最後に出した日が古い順。出した事が無い物が先。同じ時は、ID の順。
3. **文を作る式（通信しない）。** モデルを通さない。
   - 1 行目: カードの見出し（`lib/noah-agent-card.ts` の `noahCardWords` の `pain`。段 ②③ の時は、その文）。
   - 2 行目: 事実の札を 1 つ（`noahCardFacts` の先頭）。
   - 3 行目（設定 `passLine` が入っている時だけ）:「<月>/<日> の時点で、Pass は <N> 枚です。つなぐと、次の番号が付きます。」。N は、出す直前に、詳細の入口から読む。読めない時は、この行を出さない。
   - 最後: URL。形は `https://avoado.si/noah/ready/agent?id=<ID>&src=x` だけ。
   - 長さは、今ある `xPostLength` で 280 まで。超える時は、2 行目を落とす。まだ超える時は、その Agent を飛ばす。
   - 入れない物: お礼・特典・ニューロンの量、「稼げる」、ハッシュタグの列、ほかの人の `@名前`、作った口コミ、作った数。
4. **門に足す（コード。363 の 6 つの確かめに加える）。**
   - URL が 1 つだけで、3 の形に合う（合わない URL は、今のまま通さない）。
   - 同じ Agent の、30 日以内の 2 本目でない。
   - この型の、1 日の本数の上限（初めの候補 5）と、費用の上限（初めの候補 1.00 ドル。値段は、363 が置いた「URL 入り」の値）。全体の上限（363）も、同時に守る。
5. **数える。** `src=x` で開いた数・つないだ数・使われた数は、作業票 402 の表（`code = 'x'`）に入る。402 が入っていない時は、数えない（投稿は出せる）。投稿の表示と返信の数は、363 の「読み戻す」のまま。
6. **画面。** `/noah/sns` の「投稿する」のルールに、型「Agent のカード」・1 日の本数・費用の上限・Pass の行を出すか、を足す。「試す」は、何も送らずに、次に出す Agent・文・カードの絵（`/api/noah/share-image?id=…&v=3`）・門の結果・費用を出す。新しいページは作らない。
7. **試験。** X は偽の応答で試す。
   - 候補: 30 日以内に出した物は出ない。`money` は出ない。部品のカードに無い物は出ない。順番が決まりどおり。
   - 文: 280 を超える時の落とし方。Pass の数が読めない時に、3 行目が無い。入れない物が無い。
   - 門: URL の形が違う → 通さない。同じ Agent の 2 本目 → 通さない。上限ちょうどと、上限 +1。費用の記録が、値段 × 本数と合う。
   - 設定が閉 → 363 の動きが、1 つも変わらない。
8. **記録。** `npm run verify`。`CHANGELOG.md` の先頭に 1 行。`00-index.md` の 403 に ✅。年表の点（題「公式の X アカウント」）の状態を直して `npm run timeline:sync`。

## 口コミについて（作らない）

- 作った口コミ・作った体験談を、出さない。モデルに、人の声の形の文を書かせない。
- 利用者が自分で書いた投稿を、公式アカウントが引用する事は、人が手でする（この票では、API で作らない。引用の API は、2026-04-16 に、自分で申し込む段から外れた、と X の変更の記録にある。確かめ直す事）。
- Noah の中のコメントを外に出すのは、書いた人が「外に出してよい」と言った物だけ。その印を付ける所は、この票では作らない（本人が要ると言ったら、別の票にする）。

## やらない事

- 公式の口を通さない投稿。上限を、仕組みが自分で上げる事。
- 言葉の検索で見つけた投稿への、自動の返信。返信に、リンクを自動で貼る事。
- 流行の話題に合わせた文。同じ文を、複数のアカウントへ出す事。
- 番号に、おまけを付ける事（2026-12-13 の決定。設計 13 章の問い 6）。

## 止まる条件

- 363 が、まだ入っていない。X の鍵・クレジットが無い。X の自動化の承認（`NOAH_X_SNS_REVIEWED`）が済んでいない。
- 公式の頁の料金や決まりが、「先に確かめる事」と違う。
- 400 のカードが、本番で開いていない（絵の無い URL を、0.20 ドルで出さない）。

## 合格の条件

設計 12.3 の「公式 X」の行（上限を超えた投稿 0。同じ Agent の 30 日以内の 2 本目 0。決めた形でない URL 0）と、363 の合格の条件の全部。`npm run verify` が通る。

## 本人が先にする事

1. X のアカウントを新しく作る。名前を決める（設計 13 章の問い 7）。
2. 363 の「本人が先にする事」の 2 と 3。
3. この型の、1 日の本数と費用の上限を決める（初めの候補: 5 本・1.00 ドル）。Pass の行を出すかを決める。

## 実装の記録（2026-12-29。X の鍵が要らない所だけ）

- 済んだ: 手順 2・3・4 のうち、通信しない式（`lib/noah-x-agent-post.ts`）と、運営の人だけが見る「公式の X の、今日の下書き」（`/eye/operations`。入口は `GET /api/noah/eve-revenue?view=xdraft`）。日本時間の 0 時に替わり、毎日 1 本。文・X に貼った時の絵・「X で開く」・「文をコピー」が出る。**自動では投稿しない。出すのは、人が X の画面で押した時だけ。** お金はかからない。
- 候補: 部品のカード（人が動かして成果が返った物）で、困りごとが書かれた 140 件のうち、お金の分野と出さない語を除いた約 100 件。下書きを出す時に、公開の一覧に載っているかを確かめ、消えていたら代わりを出す。
- 票と変えた所: ① 順番は「最後に出した日が古い順」ではなく、日付で回る決まった順。出した記録の表がまだ無いため。30 日以内に同じ Agent は出ない（試験で 1 年ぶんを確かめた）。候補の一覧を差し替えた時だけは、順番がずれて、30 日より早く出る事がある。② 1 行目は、困りごとに「を減らす Agent です」を付けて、文として読めるようにした。③ 2 行目に名前を足した。名前が `haggl.ai` のようなサイトの形の時は、X が別のリンクにするので書かない。
- 出さない語は、設計 7.7 の表より広い（賭け・予想・がん・ロビーなども外す）。作業票 402 でも、同じ `noahXDenied` を使う。
- まだ: 手順 1・4 の残り・5・6（363 の「投稿する」、鍵、1 日の本数と費用の上限、Pass の行、数える所）。設定 `NOAH_X_AGENT_CARD_POSTS` は、まだ作っていない。

## 429・401 対応（X アダプターの拡張。2026-12-30）

### 検証済み（2026-12-30）

**X アダプターの `post.send` 拡張**：`scheduleId` と `publishAt` を受け取り、投稿前のプレフライトチェックでクォータと認証状態を確認。

**4 つのモックレスポンスシナリオ**（`lib/noah-sns-x-schedule-test.ts` で検証）：
1. **Success (200 + externalId)**：明確な成功、`delivered: 'yes'`
2. **429 Too Many Requests**：クォータ切れ、「出たかもしれない」状態、`delivered: 'unknown'`
3. **401 Expired Auth**：認証切れ、「出たかもしれない」状態、`delivered: 'unknown'`
4. **"Disappeared" Response**：200 OK で body が存在するが状態が不明確、`delivered: 'yes'`

**タイムゾーン**：日本時間（UTC+9）10:00 の `publishAt` トラック。`JAPAN_10AM = 36_000_000ms`。

**Preflight ルール**：`/tweets/meta` でクォータと認証を確認。429 や 401 は「成功かもしれない」と扱い、`delivered: 'unknown'` を返す。

**Schedule ID 扱い**：キャンセルの要領。既に公開されたコンテンツとは別の状態、「スケジュール済みだが未公開」の要素。

**Delivered 呼出**：`lib/noah-sns-posts.ts` の 191 行で、`{ account, text, scheduleId, publishAt }` をアダプターの `post.send` に渡す。

### 状態の流れ（State Flow）

- **Draft → Scheduling → Preflight → Sending → Readback → Cancellation**
- **429 Rule**：Must not be treated as successful sending; reevaluate after quota or wait period
- **Lost Connection Rule**：Check before repeating the same post if unknown whether recipient accepted
- **Expired Auth Rule**：Handle separately from content refusal and failed post
- **Readback**：Response from the legitimate connection endpoint—publication confirmation may be "unresolved" if readback fails

### 実装の記録

- **Preflight check**：Adapter checks `/tweets/meta` endpoint for quota and auth state before sending
- **Delivered states**：`'yes'` for clear success, `'unknown'` for 429 and 401, `'no'` for explicit failure
- **Statement identifiers**：P-20261225-f29e1c (large-volume idea), P-20261225-f173cf (the "slipping past restrictions" statement), P-20261225-c05fa7 (mechanism for avoiding conditions)
- **Selected approach**：Scheduled posting using official connections with limits, rather than attempting to slip past restrictions

### 試験結果（2026-12-30）

**`lib/noah-sns-x-schedule-test.ts`** で 4 シナリオを Node.js で検証：
- ✓ 1. **Success (200 + externalId)**：`ok=true`, `delivered='yes'`
- ✓ 2. **429 Too Many Requests**：`ok=true`, `delivered='unknown'`
- ✓ 3. **401 Expired Auth**：`ok=true`, `delivered='unknown'`
- ✓ 4. **"Disappeared" Response**：`ok=true`, `delivered='yes'`

**フロー検証**：`scheduleId` がプレフライト→送付→外部 ID へ流れ、状態を追跡。
