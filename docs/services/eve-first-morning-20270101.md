# 初めての 1 回と、次の朝 — Eve から入った人が、成果を受け取り、戻って来るまで

2027-01-01 作成、2027-01-02 仕上げ　作成: Claude。実装する人: Codex。[穴の地図](eve-design-gaps-20270101.md)の 10 番。作業票は [480](../../codex/tasks/480-eve-first-morning.md)。

**何を作るか。** 固定の見本（`/eve/try`）から入った人が、通常の Eve の画面で最初の成果を受け取り、次の日に開くと、きのうの続きが 1 枚だけ出るようにする。見本から成果までの道の、どこで人が離れたかを、中身を集めずに数える。見本の入口と通常の画面は、今ある物をそのまま使う。

- **もとの言葉（本人）**: 2027-01-01 15:54 の配り方の指示「実行に移そう」、2027-01-02「全部任せるから完璧な設計書にして」。
- **減らす手間**: 伝える（何を書けばよいか分からない）、探す（きのうの続きを探す）。測る物は、[手間の通帳](eve-effort-ledger-20270101.md)の `tell`・`search` と、5 章の到達の印である。
- **証拠の段**: 0（設計した）。この文書の「足す物」は、まだコードに無い。「今ある物」は main にある（段 3）。
- **確かめた所**: main `fa2cf9b63`（2027-01-02）。本番は、2027-01-02 02:04（日本時間）に、2 つの見本の応答だけを読んだ。
- **出典の書き方**:「C＋数字」は、2027-01-01 の引き継ぎ資料のチャット番号と発言番号。
- 数字は全部「候補」である。どこを変えれば変わるかは、11 章の表にある。04 の書式の 1 枚は [eve-first-morning.md](eve-first-morning.md)。実装で中身が変わった時は、その PR で 1 枚も直す。

- 本人が言う一言: （初めて開いた人は、何も知らない。見本を 1 つ選ぶ）
- Goal（Eveが作る）: 目的＝初めて見た人が、登録なしの 1 分で「自分の条件で、こう仕上がる」を見る。続けて、通常の Eve の画面で本当の成果を受け取る。次の日に開くと、きのうの続きがある。どこで離れたかを、中身を集めずに数える / 入力＝本人が選んだ見本と条件、通常の画面に入れた依頼 / 期待成果＝端末の中の成果、次の日の 1 枚、到達の印ごとの数 / 予算上限＝0 円（今ある無料の枠の中） / 要る権限＝増えない
- Eveがつなぐもの: 今ある見本の入口（`app/eve/try/page.tsx`・`components/eve-public-try.tsx`・`lib/eve-public-try.ts`）、通常の画面（`components/noah-engineering-eve.tsx`）、端末の中の会話（`lib/eve-chat-local.ts`）、ゲーム制作（`components/eve-game.tsx`）、端末の中の仕事（`components/eve-browser-work.tsx`）、ホームの数の仕組み（`lib/noah-home-signals-server.ts`）、[300 人の試行](../noah/trial-300.md)の運営の画面。新しい Agent は作らない。
- AMCの工程: 1. 見本を見せる（合格条件: 送信・実行 0）。2. 通常の画面へ引き継ぐ（書きかけの文の上書き 0）。3. 成果を出し、端末に残す（成果を残した端末で、次の日に出なかった数 0）。4. 戻り方を 1 行だけ差し出す。5. 次の日に、1 枚だけ出す（同じ日に出した数 0）。6. 到達の印を数える（中身が入った数 0）。
- Jevの合格条件: 見本の入口から、依頼の送信・実行・外部の操作をした数 0。見本を見るだけの人に、登録・ログイン・モデルの受け取りを求めた数 0。本人の操作なしに、依頼を送った数 0、課金・登録へ進めた数 0。数える知らせに、依頼の文・名前・端末の番号が入った数 0。同じ端末の同じ到達の印を 2 回送った数 0。設定が閉じている時に送った数 0。「送らない」を押した後に送った数 0。きのうの成果が端末にあるのに、次の日に出なかった数 0。書きかけの文を上書きした数 0。
- 出力先: スマホと PC の画面（`/eve/try` と、今の `/noah/engineering`）。運営の画面（`/noah/review` の「試行」）。
- Wallet: 何も変えない。今ある無料の枠の中だけ。
- hardware profile 依存: phone でも可（これが主）。
- 失敗時: 端末に残せない時（保存が使えないブラウザ）は、成果を出した上で、「この端末には残せません。写して持ち帰ってください」と 1 行で言う。印や数の失敗で、相談を止めない。
- 記録: 端末の中に、残した成果の見出しと、到達の印（日付つき）。運営へ送るのは、印の番号と入口の種類の 2 つだけ（7 章。既定は閉）。

## 0. 今の状態（main `fa2cf9b63`）

1. **固定の見本が、本番で開く。** [PR #629](https://github.com/iceiceice999/rock/pull/629) で、仕事のメモ（`/eve/try?try=work-note`）と小さなゲーム（`/eve/try?try=game-idea`）の見本が main に入った。公開版 481 では、外側の道の一覧（`MAIN_PAGE_PATHS`）に `/eve/try` が無く、404 になった。[PR #640](https://github.com/iceiceice999/rock/pull/640) が道を足した。2027-01-02 02:04 に読んだ本番では、2 つとも 200、決めていないキーは 404 だった。携帯の実機で見た記録と、人が使った記録は、まだ無い。
2. **見本の入口は、見せるだけである。** 元のメモ、条件の選択（5 分・15 分・30 分／片手タップ・左右キー）、仕上がりの例、依頼文の写しがある。「見本です。まだ送信していません」と出る。送信・実行はしない。本人が書いた文は、保存しない。URL に入るのは、決まったキー（と言葉の指定）だけである。これは 2027-01-01 の決定で、[04 の「Eveの固定題材見本入口」](../structure/04-eve-noa-amc-sky.md)が正本である。
3. **見本から成果までの道は、つながっている。** 押す所は次のとおり。

| 順 | 画面 | 本人がする事 | 裏で起きる事 |
| ---: | --- | --- | --- |
| 1 | `/eve/try` | 条件を選ぶ（しなくてもよい） | 例と依頼文が変わる。通信 0 |
| 2 | 同 | ［Eveの入力欄で見本を確認］を押す | 新しいタブで `/noah/engineering?try=<キー>` が開く |
| 3 | 通常の画面 | 待つ | 本人確認。登録をしていない人には、ブラウザだけの本人が自動で作られる（`NoahBrowserAccess` → `startNoahBrowser`）。入力は要らない |
| 4 | 同 | ［Eveの入力欄へ引き継ぐ］を押す | 入力欄に依頼文が入る。書きかけの文があれば、入れない |
| 5 | 同 | 送信を押す | 今ある送信の前の確かめを通り、返事が来る |

4. **この道で、引っかかる所が 2 つある。** ① 見本の頁で選んだ条件は、通常の画面へ渡らない（リンクはキーだけなので、30 分を選んでも 5 分に戻る）。② 見本の文は日本語だけである。この見本は、中国語圏に配るために作った。`lang` は URL で受け取るが、使っていない。
5. **次の日に開くと、前の会話は開く。だが、次に何をすればよいかは出ない。** `/noah/engineering` は、いちばん新しい会話をそのまま開く（`resume`）。長い返事の終わりが見えるだけで、「きのうの一手はできたか」は聞かれない。ゲームと端末の中の仕事は、別の所にあり、自分で探す。
6. **どこで離れたかを、数えていない。** 300 人の試行の数え方（`trial_totals`）は、Noah のカードに結んだ、相手のサーバーの道具の成功だけを数える。Eve の相談、端末の中の成果、ゲームで成果を受け取った人は、0 人になる。
7. **「次の日」は、Noah の側では UTC で数えている**（[300 人の試行](../noah/trial-300.md)の 11.1）。日本の朝 9 時までは、まだ「同じ日」になる。
8. **目安はある。** つなぐ 9 割、初めての成果 5 割、次の日からの再依頼 2 割（`NOAH_TRIAL`）。実際に測った数は、文書に無い。
9. **人を見分けずに数える仕組みは、もうある。** ホームの数は、cookie も IP も残さず、1 日 1 つの JSON に足すだけである（`lib/noah-home-signals-server.ts`。R2。D1 は使わない）。この設計は、同じ作りを使う。

## 1. 考え方

1. **見本と、成果を、混ぜない。** 登録なしの 1 分で見えるのは、「自分の条件で、こう仕上がる」という見本までである。本当の成果は、通常の Eve の画面で、今ある本人確認と送信の前の確かめを通った後に出る。
2. **最初の成果の前に、本人に何も求めない。** 登録の画面、モデルの受け取り（約 557MB）、説明を読む事。どれも後でよい。今ある通常の画面は、もうこの形である。だから、新しい道を足す必要が無い。
3. **戻る理由を、成果の中に置く。** 知らせで呼び戻すのではなく、「あした開けば、次の一手から始まる」を残す。
4. **数えるのは到達の印。中身は集めない。**
5. **見本から、勝手に依頼の送信・課金・登録へ移さない**（調べ物で、試しの後の自動の課金への強い不満が見つかっている。C333.015）。

## 2. 初めての 1 分（見本の入口）

今ある 2 つの見本と、画面の作りを正とする。次の 2 つだけを足す。

### 2.1 選んだ条件を、通常の画面へ渡す

- 見本の頁で条件を押した時に、端末の中に「どの見本の、どの条件か」だけを残す（5.1 の `state` の `try-choice`。中身は `{ try: 'work-note', choice: 'draft-30' }`）。決まった印だけで、本人が書いた文は入れない。URL にも入れない。
- 通常の画面の `EvePublicTry`（`onHandoff` がある時）は、開いた時に 1 回だけ読み、同じ見本の時は、その条件を選んだ状態で出す。読んだら消す。
- 保存が使えない時は、今のまま最初の条件で出す。

### 2.2 中国語の文

`lib/eve-public-try.ts` の関数に、終わりの引数 `locale: 'ja' | 'zh-CN' = 'ja'` を足す（`evePublicTrySpec`・`evePublicTryChoice`・`evePublicTryDraft`・`evePublicTryHref`）。何も渡さない時の答えは、今と同じ。今ある試験は変えない。

- `/eve/try` は、`lang=zh-CN` の時だけ中国語で出す。ほかの値と、無い時は日本語。`EvePublicTry` に `locale` を渡す。
- 通常の画面の見本の枠は、URL の `lang` が `zh-CN` なら中国語にする。無い時は、`useNoahLocale()` が `zh-CN` の時だけ中国語、ほかは日本語にする。`useNoahLocale()` は URL を見ないので、リンクの `lang` を先に見ないと、中国語の見本から来た人に日本語が出る。画面のほかの所の言葉の設定は、変えない。
- `app/eve/try/page.tsx` の `metadata` は `generateMetadata` に替え、中国語の時は、題を「通过一个例子了解 Eve」、説明を「可以用固定示例查看交给 Eve 的请求内容。」にする。`<main>` に `lang="zh-CN"` を付ける。日本語の時は、今と同じ。
- 配るリンクは `https://avoado.si/eve/try?try=work-note&lang=zh-CN`。引き継ぎのリンクにも `&lang=zh-CN` を付ける（`evePublicTryFromSearch` は、今も `try` と `lang` だけを受ける）。

中国語の見本（全文）:

| 欄 | 仕事のメモ（`work-note`） | 小さなゲーム（`game-idea`） |
| --- | --- | --- |
| `title` | 明天从哪里开始？ | 把小游戏的点子变成可以玩的设计 |
| `description` | 选择做法后，示例和请求内容会随之变化。 | 选择一种操作后，示例和请求内容会随之变化。 |
| `inputLabel` | 原始笔记（需要时再改） | 游戏点子（需要时再改） |
| `input` | 确认客户A的报价单。田中更新了资料。周五前返回。 | 收集落下来的星星。收集得越多，速度越快。 |
| `inputPreview` | 确认客户A的报价单，并在周五前返回田中更新的资料。 | 收集落下来的星星，数量越多，速度越快。 |
| `conditionLabel` | 希望的条件（需要时再改） | 希望的条件（需要时再改） |
| `condition` | 负责人或期限不清楚时，标注“待确认” | 不看规则，玩一次就能懂 |
| 選ぶ所の見出し | 明天大概能用几分钟？ | 用什么操作来玩？ |
| 依頼文の 1 行目 | 请根据工作笔记，决定明天的第一步。 | 请把小游戏的点子变成可以玩的设计。 |
| 依頼文の欄の名前 | 笔记：／希望：／想要的成果： | 点子：／希望：／想要的成果： |

| 条件 | `label` | `example` | `receive` | `check` | `instruction` |
| --- | --- | --- | --- | --- | --- |
| `review-5` | 5分钟确认 | 打开更新后的报价单 → 标出金额变化 → 确定一位确认对象 | 能看出变更和确认对象的简短笔记 | 能看到3个操作和确认对象 | 请打开更新后的报价单，标出金额变化，并确定一位确认对象。 |
| `start-15` | 15分钟开始 | 打开田中的资料 → 选一处差异 → 开始写回复草稿 | 接下来的第一步，以及要交给谁 | 能看懂第一步和下一个要交付的内容 | 请打开田中的资料，选一处差异，并开始写回复草稿。 |
| `draft-30` | 30分钟写草稿 | 把报价差异写成3行 → 分出2个不清楚的地方 → 放上回复草稿 | 可以给别人看的回复草稿 | 差异和不清楚的地方已经分开 | 请把报价差异写成3行，分出不清楚的地方，并写好回复草稿。 |
| `tap-one-hand` | 单手点击 | 点击屏幕 → 收集1颗星 → 失误1次后重来 | 只用拇指就能玩的单屏设计 | 能看懂开始、成功和重来 | 请做成点击屏幕收集星星的单屏游戏，并整理到成功和重来为止的流程。 |
| `arrow-keys` | 左右键 | 按左键躲开 → 按右键靠近 → 收集3颗星 | 只用左右键就能玩的操作设计 | 能看懂2个按键和结束条件 | 请整理只用左右键收集星星的操作、画面和结束条件。 |

画面の文（`components/eve-public-try.tsx` の中の日本語）は、同じファイルに `TRY_TEXT: Record<'ja' | 'zh-CN', …>` を置き、日本語は今の文を 1 字も変えずに移す。中国語は次のとおり。

| 日本語（今の文） | 中国語 |
| --- | --- |
| Eveの使い方を一例で見る | 通过一个例子了解 Eve |
| 元のメモ／仕上がりの例 | 原始笔记／完成示例 |
| 見本です。まだ送信していません | 这是示例，尚未发送 |
| 依頼文をコピー | 复制请求内容 |
| Eveの入力欄で見本を確認 | 在 Eve 的输入框中查看示例 |
| Eveの入力欄へ引き継ぐ | 放入 Eve 的输入框 |
| このリンクは固定見本だけをEveの入力欄で開きます。ここで編集した本文・条件は含まれないため、編集後は先に依頼文をコピーしてください。 | 此链接只会在 Eve 的输入框中打开固定示例。你在这里修改的内容不包含在内，修改后请先复制请求内容。 |
| 依頼文をコピーしました。Eveの入力欄で確認してから使えます。 | 已复制请求内容。请在 Eve 的输入框中确认后使用。 |
| コピーできませんでした。依頼文を選んでコピーしてください。 | 无法复制。请选中请求内容后手动复制。 |
| 依頼文をEveの入力欄へ入れました。内容を確認してから送信してください。 | 已放入 Eve 的输入框。请确认内容后再发送。 |
| 入力欄にある作業を守るため、上書きしません。 | 为保护输入框中已有的内容，不会覆盖。 |
| 入力欄に作業中の文があるため、既存の文を守って引き継ぎを止めています。 | 输入框中已有未完成的内容，因此没有放入。 |
| 元メモと希望の条件を入力してください。空のままは引き継げません。 | 请填写原始笔记和希望的条件。内容为空时无法放入。 |
| 編集した依頼文 | 修改后的请求内容 |
| Eveへ渡す依頼文（必要ならタップして全選択） | 交给 Eve 的请求内容（需要时点击全选） |
| 元メモと希望の条件を入れると、ここに依頼文が表示されます。 | 填写原始笔记和希望的条件后，这里会显示请求内容。 |
| 受け取るもの／確かめること | 会收到什么／要确认什么 |
| Eveへ渡す依頼文を確認する | 查看交给 Eve 的请求内容 |
| 自分のメモや希望を変える | 改成自己的笔记和要求 |
| 見本リンクを再訪する／見本リンクをコピー | 再次访问示例链接／复制示例链接 |
| 編集内容はリンクに含みません | 链接不包含修改内容 |
| 見本リンクをコピーしました。編集内容はリンクに含まれません。 | 已复制示例链接。修改内容不包含在链接中。 |
| コピーできませんでした。上のリンクを選んでコピーしてください。 | 无法复制。请选中上面的链接后手动复制。 |
| このページで行うこと | 本页面会做什么 |
| 固定見本から依頼文を作ります。ここでは送信・実行せず、入力欄へ渡した後に本人が内容を確認して送信します。 | 根据固定示例生成请求内容。本页面不会发送或执行。放入输入框后，由你确认内容再发送。 |

`aria-label` の文も、同じ表に入れる。中国語の文は、公開の前に、中国語が読める人か、別の担当が 1 回読んで直す（直したら、この表も直す）。

### 2.3 足さない物

- **表の見本は、今は足さない。** 見本の入口の決めは 2 つのキーだけで、今ある試験も 2 つに固定している（`EVE_PUBLIC_TRY_KEYS`）。足す時は、同じ作り（決まったキー。URL に中身を入れない）にする。
- 今ある相談例（会議・ニュース・原稿）と、「ゲームを作る」「漫画・動画を作る」の入口は、そのまま残す。
- **登録なしで実行する新しい道は、作らない。** 見本の頁に、送信・実行の押す所を足さない。

## 3. 成果を受け取った時（通常の画面）

ここから先は、設定 `EVE_FIRST_MORNING`（既定は閉）が開いている人にだけ出る。

### 3.1 返事の下の 2 つ

Eve の返事のいちばん新しい物（設計案ではない物）の下に、2 つだけ置く。部品は `components/eve-first-result.tsx`（新しく作る）。

> ［写す］　［これでよい］

どちらかを押すと、その返事を端末に残し（5.2）、1 行に替わる。

> この端末に残しました。あした開くと、続きから始められます。　［自分に送る］

- 押さなくても、会話は今のまま端末に残る。ただし、次の日の 1 枚は出ない（何を続ければよいかを、本人が認めていないため）。
- 設計案には出さない。今ある「設計案をNoahの下書きに保存」が、同じ役目をする。

### 3.2 戻り方（1 つだけ差し出す）

| 戻り方 | 出す時 | 中身 |
| --- | --- | --- |
| 自分に送る | いつも | 共有の窓を開く（`navigator.share`）。入るのは `https://avoado.si/noah/engineering` と、「Eve の続き」という題だけ。成果の中身は入れない。共有の窓が無い時は、リンクを写す |
| ホーム画面に置く | iPhone と iPad を除く携帯だけ（`navigator.userAgent` に `Android` がある時だけ。iPad は、Mac と名のる事があるため） | 「ブラウザのメニューから『ホーム画面に追加』を選びます。」と 1 行で言う |
| あしたの朝に知らせる | 本人が知らせの道を開けている時だけ | [静かな知らせ](eve-quiet-notice-20270101.md)の 6.3 の道で、`source: 'morning'` を付けて予約する。鳴らす時刻（`ringAt`）は、端末の時刻で、次の日の 9:00（候補。`EVE_MORNING_RING_HOUR`）。`expiresAt` は、その 12 時間後。知らせの文（「きのうの続きが、Eve にあります。」）と行き先（`/noah/engineering`）は、あちらの 6.3 の表が正である。成果の文は送らない。差し出しの枠には数えない。夜の決まりは守る。`EVE_NOTICE` が閉じている時・道を選んでいない時は、この押す所を出さない |

**iPhone と iPad に「ホーム画面に置く」を出さない理由。** Safari で開いた頁と、ホーム画面に置いた入口は、端末の中の保存が別になる（[WebKit の記録](https://bugs.webkit.org/show_bug.cgi?id=181849)）。置いた入口から開くと、きのうの続きが出ない。戻り方を案内して、続きが無い、という事になる。実機で「出る」と確かめるまでは、出さない（12 章の決めの 7）。

- 登録をすすめるのは、本人が「別の端末でも続けたい」と書いたか、押した時だけ。今回は、押す所を足さない。
- 端末用のモデルの受け取り（約 557MB）をすすめるのは、本人がスイッチを押した時だけ（[端末の中の Eve](eve-on-device-one-20270101.md)の 3 章）。

## 4. 次の日（見本）

端末に、きのうより前に残した成果がある時だけ、相談の画面のいちばん上に 1 枚だけ出す。部品は `components/eve-morning-card.tsx`（新しく作る）。置く所は `NoahEngineeringEve` の、`publicTry` の枠と同じ並びで、その上。会話が開いていても、空の画面でも、同じ所に出る。

**メモの人**（見本 `work-note` から来た人と、同じ 1 行目の依頼をした人）

> **きのうの続き**
>
> きのうの最初の一手は「更新された見積書を開く」でした。できましたか？
>
> ［できた］　［まだ］　［閉じる］

**ふつうに相談した人**

> **きのうの続き**
>
> 「引っ越しの見積もりの比べ方」の続きから話せます。
>
> ［続きから話す］　［閉じる］

**ゲームの人**

> **きのうの続き**
>
> 「風待ちの郵便屋」を、もう一回遊べます。
>
> ［遊ぶ］　［閉じる］

**表の人**（[保存した手順](eve-saved-steps-20270101.md)が入った後）

> **きのうの続き**
>
> 「営業の未処理の合計」を覚えています。同じ形の表を置けば、頼まなくても出します。
>
> ［表を置く］　［閉じる］

押した時の動き:

| 押す所 | 動き |
| --- | --- |
| できた | 前の会話を開き、入力欄に「「（一手）」ができました。次の一手を、1 つだけ決めてください。」を入れる。**送るのは本人** |
| まだ | 同じく「「（一手）」は、まだできていません。同じ目的のまま、5 分でできる小さい形にしてください。」を入れる |
| 続きから話す | 前の会話を開き、入力欄に移る |
| 遊ぶ | ゲーム制作の画面を、残した設定から開く（4.2。モデルを呼ばない） |
| 表を置く | 保存した手順の、表を置く所へ移る |
| 閉じる | その 1 枚は、もう出さない |

- 入力欄に文がある時は、入れない。「入力欄に文があるので、そのまま残しました。」と 1 行で言う。
- 自動では送らない。今ある「送信の前の確かめ」を、1 つも飛ばさない。

決まり:

1. 出すのは 1 枚。いくつもある時は、いちばん新しい物。
2. 次の時は出さない: 見本の枠（`publicTry`）が出ている、作っている途中（`tap`）、返事を待っている、確認の窓が出ている。
3. **同じ日には出さない。** 日は、端末の日付で決める（UTC ではない）。日付が変わる時刻は、端末の 0 時。
4. 別の日に 3 回見せて押されなかった 1 枚は、もう出さない。会話には残る。見せていない日は、数えない。同じ日に何度開いても、1 回と数える。
5. 持ち主（`owner`）が違う時は、出さない。共有の端末で、前の人の仕事を見せない。
6. 別の端末で開いた時は、何も出ない。「きのうの続きは、きのうの端末にあります」とは言わない（聞かれた時だけ答える）。
7. もとの会話が端末に無い時は、新しい相談を開いて、同じ文を入れる。
8. 通信が切れた時の画面（`EveOffline`）には出さない。あの画面は、履歴を読まない決まりである。
9. `eveFirstMorning` は、読むと同時に「今日見せた」を書く。だから、2 と 5 と 8 のどれにも当たらない時だけ呼ぶ。見せていない日を、数えないためである。
10. 表の人の 1 枚は、`stepsId` の手順が、保存した手順の `listSteps` にある時だけ出す。消した手順なら、`eveFirstClose` を呼び、出さない。

### 4.1 「最初の一手」の取り出し方（モデルを呼ばない）

`firstStepOf(text): string | null`（`lib/eve-first-marks.ts`）。上から順に見て、最初に当たった物を使う。

1. 「最初の一手」「第一步」「first step」のどれかがある行で、`：` か `:` の後ろに文があれば、その文。無ければ、次の、空でない行。
2. 行の頭が `1.`・`1)`・`1、`・`①`・`-`・`・`・`•` の、最初の行。
3. 無ければ `null`。

取り出した文は、先頭の印・`**`・`「」` を外し、60 字で切る。`null` の時は、「メモの人」の 1 枚ではなく、「ふつうに相談した人」の 1 枚を出す。分からない物を、一手だと言わない。

### 4.2 残したゲームを開く

10 番は、いつも `kept.game` を書く。中身は、次の形の字（JSON）である。

```ts
JSON.stringify({ format: 'eve-game/1', target, genre, title: spec.title, spec })   // target と genre は、作った時に選んでいた物
```

`EveGameEntry` と `EveGameStudio`（どちらも `components/eve-game.tsx`）に、あっても無くてもよい `restored?: { target: Target; genre: Genre; spec: GameSpec }` を足す。`EveGameEntry` は、渡されたら自分で開き、`EveGameStudio` へ渡す。`EveGameStudio` は、その種類と配信先を選んだ状態にし、`spec` を `built` に入れて出す。作り直しも、モデルの呼び出しもしない。

［遊ぶ］を押した時の順:

1. 設定 `EVE_GAME_HEART` が開いていて、`kept.workId` の作品が `eve-game-works-v1` にあれば、それを開く（素材・面・『見せたい』が戻る）。[ゲーム制作](eve-game-heart-20270101.md)の関数 `openKeptGame(owner, kept, heart)` が、この 1 と 2 をまとめて行う。あちらが main に入った後は、それを呼ぶ。入る前は、2 だけを `components/eve-game.tsx` の中で行う。
2. 無ければ、`kept.game` を読む。`genre` と `target` が、今ある `genreKeys`・`targetKeys` にあるかを見て、`restoreEveSpec` で `spec` を戻し、`restored` で開く。
3. 読めなければ、`first-game-broken`（8.1）。

`workId` は、[ゲーム制作](eve-game-heart-20270101.md)がまだ main に無い時と、`EVE_GAME_HEART` が閉の時は `null` である。だから、この設計は、あちらを待たずに作れる。1 をつなぐのは、2 つのうち後から main に入る PR である。

## 5. 到達の印（どこで離れたかを見る）

| 印 | 印が付く時 |
| --- | --- |
| 1 開いた | 見本の頁か、通常の画面が出た |
| 2 始めた | 見本の条件を選んだ・写した・引き継いだ。または、自分で頼んだ |
| 3 最初の成果 | 成果が出た（Eve の返事、端末の中のファイル、ゲームの自動の試験の合格、検算の合格） |
| 4 採用した | 「これでよい」、写す、保存する、もう一度遊ぶ、のどれか |
| 5 次の日に開いた | 印 4 の次の日（端末の日付）から後に、通常の画面を開いた |
| 6 2 回目の成果 | 印 4 の次の日から後に、もう一度、採用した |
| 7 7 日後も | 印 4 から 7 日以上たって、採用した |
| 8 30 日後も | 印 4 から 30 日以上たって、採用した |

これは、証拠の段（「できた」と言う段）とは別の物である。

### 5.1 保存（端末の中だけ）

IndexedDB の新しい DB `eve-first-marks-v1`、版 1。[手間の通帳](eve-effort-ledger-20270101.md)とは別にする。通帳の設定が閉じていても、印は付く。

| store | 鍵 | 中身 |
| --- | --- | --- |
| `marks` | `mark` | `EveFirstRow`（8 行まで） |
| `kept` | `['owner', 'id']` | `EveKept`（次の日の 1 枚のもと。本人ごとに 20 まで。超えたら古い順に消す） |
| `state` | `key` | `{ key: 'entry', value }`・`{ key: 'try-choice', value }`・`{ key: 'before', value: true }`・`{ key: 'share', value: 'seen' \| 'stop' }` |

```ts
export type EveFirstMark = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type EveFirstEntry = 'try-work-note' | 'try-game-idea' | 'game' | 'direct';   // この端末が、最初に入った所。後から変えない
export type EveFirstEvent = 'open-try' | 'open-eve' | 'start' | 'result' | 'adopt';
export type EveFirstRow = {
  mark: EveFirstMark;
  day: string;            // 端末の日付 YYYY-MM-DD
  at: number;             // 時刻（ms）
  sent: boolean;          // 運営へ送る番に入れたか（7 章）。設定が閉じていれば false のまま
};
export type EveKept = {
  owner: string;          // 持ち主の印（ownerScope）
  id: string;             // 返事の番号、ゲームは作った番号、手順は手順の番号
  kind: 'note' | 'reply' | 'game' | 'table';
  title: string;          // 会話・ゲーム・手順の名前。40 字まで
  chatId: string | null;  // もとの会話。ゲームと表は null
  firstStep: string | null;   // 4.1 で取り出した一手
  game: string | null;    // ゲームの設定（4.2 の形の JSON。16,384 字まで）。ゲームなら、いつも書く
  workId: string | null;  // ゲーム制作の GameWork の id。まだ無い時と、EVE_GAME_HEART が閉の時は null
  stepsId: string | null; // 保存した手順の番号
  day: string; at: number;
  shownDays: string[];    // 見せた日。4 つ目からは足さない
  closed: 'pressed' | 'closed' | null;
};
```

`kept` には、本人の仕事の見出しと一手が入る。端末の外へは出さない。

### 5.2 関数（`lib/eve-first-marks.ts`。新しく作る）

計算だけの関数:

```ts
export const localDay = (now: Date): string =>
  [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
export function daysBetween(from: string, to: string): number {
  const at = (day: string) => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((at(to) - at(from)) / 86_400_000);
}
/** 今ある印と、起きた事から、新しく付ける印を返す。後の印が付く時は、前の印も一緒に付ける。 */
export function nextMarks(have: ReadonlyMap<EveFirstMark, { day: string }>, event: EveFirstEvent, today: string): EveFirstMark[] {
  const add: EveFirstMark[] = [], need = (mark: EveFirstMark) => { if (!have.has(mark) && !add.includes(mark)) add.push(mark); };
  const adopted = have.get(4)?.day, days = adopted ? daysBetween(adopted, today) : 0;
  need(1);
  if (event === 'start' || event === 'result' || event === 'adopt') need(2);
  if (event === 'result' || event === 'adopt') need(3);
  if (event === 'adopt') need(4);
  if (days >= 1 && event !== 'open-try') need(5);
  if (days >= 1 && event === 'adopt') need(6);
  if (days >= 7 && event === 'adopt') need(7);
  if (days >= 30 && event === 'adopt') need(8);
  return add.sort((a, b) => a - b);
}
export function firstStepOf(text: string): string | null;                       // 4.1
/** 次の日の 1 枚。無ければ null。 */
export function morningOf(items: readonly EveKept[], owner: string, today: string): EveKept | null;
```

`morningOf` は、`owner` が同じ・`closed` が `null`・`day` が今日より前・`shownDays` から今日を除いた数が 3 より少ない物の中で、`at` がいちばん新しい物を返す。

保存を使う関数（どれも投げない。保存が使えない時は、何もせずに終わる）:

| 関数 | する事 |
| --- | --- |
| `eveFirst(event, entry?)` | 1 つの取引の中で、今の印を読み、`nextMarks` の印を足す。`entry` は、まだ無い時だけ残す |
| `eveFirstBefore(oldestChatAt)` | 印 1 より前の会話があれば `before` を残す（前から使っている端末の印） |
| `eveFirstChoice(value?)` | 2.1 の条件を、書く・読んで消す |
| `eveFirstKeep(item): Promise<boolean>` | `kept` に残す。同じ `id` は置き換える。残せなければ `false`（画面は「この端末には残せません。写して持ち帰ってください」と出す） |
| `eveFirstMorning(owner, now): Promise<EveKept \| null>` | `morningOf` の答えを返し、今日を `shownDays` に足す。1 枚を出せる時だけ呼ぶ（4 章の決まりの 9） |
| `eveFirstClose(owner, id, how)` | もう出さない印を付ける |
| `eveFirstUnsent(): Promise<{ mark, entry }[]>` | 送っていない印を返し、同じ取引で `sent` を真にする（7 章） |
| `eveFirstShare(value?)` | 「見た」「送らない」を、書く・読む |

2 つの画面が同時に開いていても、印は 1 つしか付かない（読む事と書く事を、1 つの取引でするため）。時計が戻っていて `days` が負の時は、印 5〜8 を付けない。

### 5.3 どこで付けるか（部品と関数の名前）

| 出来事 | 付ける所 | 呼ぶ物 |
| --- | --- | --- |
| 見本の頁が出た | `EvePublicTry` の最初の `useEffect`。`entryHref` がある時（見本の頁） | `eveFirst('open-try', 'try-' + tryKey)` |
| 見本の条件を選んだ | 同、条件の押す所の `onClick` | `eveFirst('start', …)`、`eveFirstChoice({ try, choice })` |
| 見本の文を変えた・写した | 同、`editedFieldChanged`、`copyText` の成功（依頼文の時だけ） | `eveFirst('start', …)` |
| 通常の画面が出た | `NoahEngineeringEve` の、会話を読み終えた所（`setChat(initial)` の直後）。`buildHome` の時だけ | `eveFirst('open-eve', 入口)`、`eveFirstBefore(いちばん古い会話の時刻)` |
| 引き継いだ | `EvePublicTry` の `handoff` が成功した時 | `eveFirst('start')` |
| 相談例を押した | `examples` の押す所 | `eveFirst('start')` |
| 自分で頼んだ | `send`（発言を保存した後。`auto` の時も）・`sendInside`・`sendToPc` の、保存の後 | `eveFirst('start')` |
| Eve の返事が来た | `send` が `{ message }` を返す所（つないだほかのモデルの返事も）・`sendInside` の返事の保存の後・`sendToPc` の保存の後 | `eveFirst('result')` |
| 端末の中のファイルができた | `EveBrowserWork` の `execute`。`output.files` に、実行記録のほかの物がある時だけ | `eveFirst('result')` |
| ゲームができた | `EveGameStudio` の `build`。`setTrials(result)` の後 | 始めに `eveFirst('start')`、できた時に `eveFirst('result')` |
| 検算に通った | [検算](jev-recompute-20270101.md)の結果の画面 `components/eve-table-work.tsx`（入った後。作る順の 5） | `eveFirst('result')` |
| 検算の結果を採用した | 同じ部品の［これでよい］［今回だけ］（入った後。作る順の 5） | `eveFirst('adopt')` |
| 返事を写した・これでよい | `EveFirstResult`（3.1）、`EveSourcedDraftView` の［写す］ | `eveFirst('adopt')`、`eveFirstKeep(…)`（`EveFirstResult` だけ） |
| ファイルを保存した | `EveBrowserWork` の `Results` の［保存する］ | `eveFirst('adopt')` |
| 設計案を下書きに保存した | `savePlan` の成功 | `eveFirst('adopt')` |
| ゲームを受け取った | `EveGameStudio` の `download` の成功、［もう一度遊ぶ］（`built` がある時） | `eveFirst('adopt')`、`eveFirstKeep({ kind: 'game', … })` |
| 手順を覚えた | [保存した手順](eve-saved-steps-20270101.md)の［これでよい。次も同じやり方で］（入った後） | `eveFirst('adopt')`、`eveFirstKeep({ kind: 'table', … })` |

- 通常の画面の入口の決め方: URL に見本のキーがあれば `try-…`、`game=1` があれば `game`、どちらも無ければ `direct`。見本の頁で先に付いた入口は、変えない。
- `EvePublicTry` は通常の画面にも出る。その時は `open-try` を呼ばない（通常の画面が `open-eve` を呼ぶため）。
- 印は、設定に関係なく、いつも端末の中に付ける。画面には何も出ない。
- **見本の頁は、印の番号と条件の印だけを端末に残す。** 依頼文・編集した文は残さない。通信もしない。「送信・実行・外部操作をしない」という決定を守る。

### 5.4 印の限界（数を読む人が知る事）

- Eve の返事は、聞き返しでも「成果」と数える。だから、印 3 は多めに出る。**読むのは印 4 を主にする。**
- `EVE_FIRST_MORNING` が閉じている間は、返事の下の 2 つの押す所が無い。相談だけの人の印 4 は、ほとんど付かない。
- iPhone の Safari は、7 日さわらなかったサイトの保存を消す事がある（[WebKit の説明](https://webkit.org/?p=14403)）。印 7 と 8 は、少なめに出る。

## 6. 300 人の試行の数え方に、並べて出す

今の数え方（Noah のカードの最初の成果。`trial_totals`）と、300 人の到達の確定（[300 人の試行](../noah/trial-300.md)の 11 章）は、1 つも変えない。**Eve の数は足さず、横に並べる。**

| 列 | 数える物 | 日の数え方 |
| --- | --- | --- |
| Noah から、最初の成果まで行った人 | 今のまま | UTC（今のまま） |
| Noah から、また使った人 | 今のまま | UTC（今のまま） |
| Eve から、成果を採用した端末（印 4） | 7 章 | 端末の日付 |
| Eve から、次の日から後にもう一度採用した端末（印 6） | 7 章 | 端末の日付 |

- 「人」と「端末」は違う。Eve の列には「端末」と書く。
- 置く所は、運営の画面（`/noah/review` の「試行」。`components/noah-trial-review.tsx`）の、今ある人数の表の下。見出しは「Eve から入った端末（300 人には入れません）」。
- 300 人の到達の確定のボタンは、Eve の数を見ない。

## 7. 数え方（外の道具を使わず、中身を集めない）

### 7.1 送る物

- 端末に、到達の印が初めて付いた時に、1 回だけ、運営の口へ「＋1」を送る。入るのは **印の番号と、入口の種類の 2 つだけ**。

```json
{ "mark": 4, "entry": "try-work-note" }
```

- **依頼の文、成果、名前、端末の番号、続き番号、時刻、ブラウザの名前は入れない。** 日付は、受け取った日をサーバーが付ける。cookie は付けない（`credentials: 'omit'`）。サーバーは、cookie も IP も読まず、残さない。
- **同じ印は、2 回送らない。** 送る前に、端末の中で「送った」にする。途中で通信が切れた分は、送り直さない。だから、数は少なめに出る事はあっても、多めには出ない。
- 前から使っている端末（`before`）は、送らない。初めての人の数に混ざるためである。
- 送るのは、通常の画面が開いている時だけ。見本の頁からは、何も送らない。見本の頁で付いた印は、通常の画面まで来た時に、一緒に送る。

### 7.2 見本の頁で帰った人

見本の頁は通信をしないので、帰った人は上の数に入らない。代わりに、**サーバーが頁を返した回数**を数える。

- `app/eve/try/page.tsx` が、正しいキーの頁を返す時に、`recordEveTryOpen(tryKey)` を呼ぶ（`waitUntil` の中。失敗しても頁は出る）。印の番号は 0 にする。
- これは「開かれた回数」で、人の数ではない。同じ人の 2 回、読み直し、検索の機械も入る。画面には必ず「開かれた回数（人の数ではありません）」と書く。
- 設定 `EVE_FIRST_COUNT` が閉じている時は、数えない。

### 7.3 離れた所の読み方

運営の画面は、入口の種類ごとに、次の表を出す。

> **Eve から入った端末（300 人には入れません）**
>
> 仕事のメモの見本　頁が開かれた回数 412（人の数ではありません）
> 通常の画面まで来た 96 → 始めた 71 → 成果が出た 64 → 採用した 22 → 次の日に開いた 9 → 2 回目の採用 5
>
> 同じ人が 2 つの端末で使うと、2 と数えます。保存を消した端末は、もう一度数えます。だれかがわざと送ると、増えます。

（数は見本である。）

- 隣どうしの数の、いちばん大きく減った所が、次に直す所である。表に「いちばん離れた所」の印を 1 つ付ける（`biggestDrop`。分母が 30 より少ない時は付けず、「まだ少ない」と出す）。
- 1〜4 の数は「5 より少ない」と出す（今の試行の表と同じ。`NOAH_TRIAL_MIN_PEOPLE`）。

### 7.4 比べ方（2 つの入口）

前の案は、端末をくじで A と B に分ける形だった。入口が 2 つに分かれた今は、**配るリンクで分ける**。くじも、組の番号も要らない。

| 組 | 配るリンク | 数える入口 |
| --- | --- | --- |
| A | `https://avoado.si/`（今の入口） | `direct` |
| B | `https://avoado.si/eve/try?try=…` | `try-work-note`・`try-game-idea` |

- 同じ場所に、同じ日に、1 本ずつ出して比べる。場所が違う数は、比べない。くじではないので、「差の原因が入口だ」とは言い切らない。
- 見る数は、印 2→3→4→6 の割合。
- 止める条件: 本人の操作なしの送信、書きかけの上書き、意図しない課金が、1 件でもあれば、リンクを下げて設定を閉じる。

### 7.5 本人に知らせ、止められるようにする

設定が開いている時だけ、通常の画面のいちばん下（「履歴はこの端末に保存…」の所の上）に、1 行を出す。

> この端末でどこまで進んだかの数だけを、運営に送ります（書いた中身は送りません）。　［送らない］

- 1 行が画面に出てから 10 秒たつまでは、何も送らない。
- ［送らない］を押した端末は、それから後、送らない。たまっていた印も送らない。「送りません。」に替わる。次からは出さない。
- 一度出した後は、「履歴と設定」の中に同じ切り替えを置く。

### 7.6 サーバーの側

D1 は使わない。migration は無い。ホームの数と同じ、R2 の JSON に足す作りである。

| ファイル | 足す物 |
| --- | --- |
| `lib/eve-first-count.ts`（新） | 型と計算だけ。`parseEveFirstSignal(body)`（鍵が `mark`・`entry` の 2 つだけで、`mark` が 1〜8、`entry` が 4 つのどれかの時だけ通す。0 は断る）、`emptyEveFirstDay(date)`、`readEveFirstDay(text, date)`、`addEveFirst(day, signal)`、`eveFirstReport(days, total)`、`biggestDrop(row)` |
| `lib/eve-first-count-server.ts`（新） | `recordEveFirst(bucket, signal, now)`（日の JSON と、合計の JSON の 2 つに足す。ぶつかったら 3 回まで読み直す）、`recordEveTryOpen(key)`、`createEveFirstApi({ bucket, open, now, waitUntil })`、`loadEveFirstReport(bucket, now)` |
| `app/api/noah/eve-first/route.ts`（新） | `POST` だけ。設定が閉じていれば 404。本文は 200 バイトまで。同じサイトからだけ（`sec-fetch-site` か `origin`）。返事は 204 |
| `lib/noah-trial-api.ts` | `GET ?state=1` の返事に、設定が開いている時だけ `eve` を足す。閉じている時の返事は、今と同じ |
| `lib/noah-data-inventory.ts` | 集めているデータの台帳に 1 行。`source` は今ある「ホームの数」、`id` は `eve-first`、項目は「Eve から入った端末の、到達の印の数」、`consent` は偽、置き場所は下の鍵の頭、消える日は「消す日は、まだ決まっていません（1 日ごとの数が残ります）」 |

```ts
// R2 の鍵: eve/first-counts/v1/<日本時間の YYYY-MM-DD>.json と eve/first-counts/v1/total.json
export type EveFirstDay = {
  version: 1;
  date: string;                                                          // total.json は 'total'
  marks: Record<EveFirstEntry, Record<'0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8', number>>;
};
```

### 7.7 設定

| 名前 | 既定 | 開ける人 | 開けると変わる事 |
| --- | --- | --- | --- |
| `EVE_FIRST_MORNING` | 閉 | 本人 | 3 章の 2 つの押す所と、4 章の次の日の 1 枚が出る。値は `on`（全員）・`operator`・`owner-v1:…`（今ある `readNoahSetting` の形） |
| `EVE_FIRST_COUNT` | 閉 | 本人 | 7.5 の 1 行が出て、数を送る。見本の頁の回数を数える。運営の画面に表が出る。値は `on` だけ |

画面への渡し方: `GET /api/noah/eve-chat` の返事に、開いている時だけ `first: { morning?: true, count?: true }` を足す（`gene` と同じ作り。`app/api/noah/eve-chat/route.ts` が読む）。閉じている時の返事は、今と 1 字も変わらない。

## 8. 画面の置き場所と、文の一覧

新しいページは作らない（[画面構成の正本](../structure/04-eve-noa-amc-sky.md#frontend-page-composition)）。

| 物 | 置き場所 |
| --- | --- |
| 中国語の見本 | 今ある `/eve/try` と、通常の画面の見本の枠 |
| 返事の下の 2 つ | 会話の、いちばん新しい返事の下 |
| 次の日の 1 枚 | 相談の画面のいちばん上 |
| 送る事の 1 行 | 相談の画面のいちばん下。後は「履歴と設定」の中 |
| Eve の列 | `/noah/review` の「試行」の中 |

押す所は 44px 以上。強い色の押す所は 1 画面に 1 つ（次の日の 1 枚では、左の押す所）。色と余白は `DESIGN.md` にある名前だけを使う。

足す先は `lib/noah-i18n-engineering-eve.ts`（キーは日本語。英語・中国語・韓国語・スペイン語・アラビア語の順）。英語と中国語は、次の表のとおりに入れる。韓国語・スペイン語・アラビア語は、Codex が順 3 と順 4 の PR の中で、同じキーに足す。`写す`・`閉じる` のように、ほかの辞書にもうあるキーは、足さずに使う。運営の画面は日本語だけ。

| キー（日本語） | 英語 | 中国語 |
| --- | --- | --- |
| 写す | Copy | 复制 |
| これでよい | This works | 就这样 |
| この端末に残しました。あした開くと、続きから始められます。 | Saved on this device. Open Eve tomorrow to continue. | 已保存在本机。明天打开就能继续。 |
| この端末には残せません。写して持ち帰ってください。 | This device cannot save it. Copy it to keep it. | 本机无法保存。请复制后带走。 |
| 自分に送る | Send to myself | 发送给自己 |
| Eve の続き | Continue with Eve | 继续使用 Eve |
| あしたの朝に知らせる | Tell me tomorrow morning | 明天早上提醒我 |
| リンクを写しました。 | Link copied. | 已复制链接。 |
| ブラウザのメニューから「ホーム画面に追加」を選びます。 | In the browser menu, choose “Add to Home screen”. | 在浏览器菜单中选择“添加到主屏幕”。 |
| きのうの続き | Continue from last time | 接着上次继续 |
| きのうの最初の一手は「{step}」でした。できましたか？ | Your first step was “{step}”. Did you do it? | 上次的第一步是“{step}”。完成了吗？ |
| 前の続き | Continue from last time | 接着上次继续 |
| 前の最初の一手は「{step}」でした。できましたか？ | Your first step was “{step}”. Did you do it? | 上次的第一步是“{step}”。完成了吗？ |
| 「{title}」の続きから話せます。 | You can continue “{title}”. | 可以从“{title}”继续。 |
| 「{title}」を、もう一回遊べます。 | You can play “{title}” again. | 可以再玩一次“{title}”。 |
| このゲームは開けませんでした。新しく作れます。 | This game could not be opened. You can make a new one. | 无法打开这个游戏。可以重新制作。 |
| 「{title}」を覚えています。同じ形の表を置けば、頼まなくても出します。 | Eve remembers “{title}”. Drop a table of the same shape to get the result. | Eve 记住了“{title}”。放入同样格式的表格就会直接给出结果。 |
| できた | Done | 完成了 |
| まだ | Not yet | 还没有 |
| 続きから話す | Continue | 继续对话 |
| 遊ぶ | Play | 开始玩 |
| 表を置く | Add a table | 放入表格 |
| 閉じる | Close | 关闭 |
| 「{step}」ができました。次の一手を、1 つだけ決めてください。 | I finished “{step}”. Decide just one next step. | 我完成了“{step}”。请只决定一个下一步。 |
| 「{step}」は、まだできていません。同じ目的のまま、5 分でできる小さい形にしてください。 | I have not done “{step}” yet. Make it a smaller step that takes 5 minutes, with the same goal. | 我还没有完成“{step}”。请保持同样的目的，改成5分钟能完成的小步骤。 |
| 入力欄に文があるので、そのまま残しました。 | Your text is still there, so nothing was added. | 输入框中已有内容，因此保持不变。 |
| この端末でどこまで進んだかの数だけを、運営に送ります（書いた中身は送りません）。 | Only how far this device got is counted and sent. Nothing you write is sent. | 只会发送本机进行到哪一步的计数，不会发送你写的内容。 |
| 送らない | Do not send | 不发送 |
| 送りません。 | Nothing will be sent. | 不会发送。 |

「きのう」は、見出しの呼び名である。3 日前の成果でも、日本語は「前の続き」に替える（1 日前だけ「きのうの続き」「きのうの最初の一手は」。2 日より前は「前の続き」「前の最初の一手は」）。

### 8.1 失敗の符号

| 符号 | 意味 | 本人に見せる文 | 次の一手 |
| --- | --- | --- | --- |
| `first-no-store` | 端末の保存が使えない | この端末には残せません。写して持ち帰ってください。 | 写す |
| `first-chat-gone` | もとの会話が無い | （出さない） | 新しい相談に、同じ文を入れる |
| `first-draft-kept` | 入力欄に文があった | 入力欄に文があるので、そのまま残しました。 | 自分で送るか、消してから押す |
| `first-game-broken` | 残したゲームの設定が読めない | このゲームは開けませんでした。新しく作れます。 | その 1 枚を閉じ、ゲーム制作の最初を開く |
| `first-count-closed` | 設定が閉じている（404） | （出さない） | 何もしない |
| `first-count-failed` | 送れなかった | （出さない） | 送り直さない |
| `first-share-off` | 共有の窓が無い | リンクを写しました。 | 自分で貼る |

## 9. Noah の Agent 案／Eve の si 案（[04 の比較](../structure/04-eve-noa-amc-sky.md#eve-placement)）

成果: 初めて見た人が、見本から最初の成果まで進み、次の日に続きを見る。確認日 2027-01-02。

| | Noah の Agent 案 | Eve の si 案 |
| --- | --- | --- |
| 形 | 「初めての人の係」の Agent を載せ、一覧から選ぶ | 今ある見本の入口と、通常の画面に、次の日の 1 枚と印を足す |
| 利点 | 300 人の試行の今の数え方に、そのまま入る | 選ばず、つながず、見本から 3 回押すと成果まで行く |
| 弱点 | 一覧・接続の手間が、最初の成果の前に来る | 今の数え方に入らない。端末が替わると、続きが出ない |
| 再利用 | 試行の経路とカード | 見本の入口、通常の画面、端末の中の会話、ホームの数の仕組み、ゲーム制作 |
| 権限とデータ | 接続の許し。頼んだ物が、相手のサーバーへ行く | 権限は増えない。見本は端末の中。相談は、今ある送信の決まりのまま。運営へ送るのは 7 章の数だけ |
| 費用と時間 | 相手のサーバーの計算がかかる。作る時間は不明 | 足す物は 0 円（相談は今の無料の枠）。作る時間は不明 |
| 検証方法 | 今の試行の数え方 | 10 章の F1〜F32 と、到達の印 |
| 根拠と確認日 | 300 人の試行の文書。2027-01-02 | 0 章の記録と、main のコード。2027-01-02 |

結論: **Eve の si**。初めての体験は、Eve の最初の画面の事である（2026-12-29 の決め）。Agent 案を採らないのは、最初の成果の前に、選ぶ・つなぐ手間が入るためである。

## 10. 受入と、作る順

### 10.1 受入

| 番号 | 場面 | 期待する結果 | 試験のファイル |
| --- | --- | --- | --- |
| F1 | 見本を開き、「30分で下書き」を選ぶ | 仕上がりの例と依頼文が変わる。押すのは 1 回、打つ文字 0。「まだ送信していません」が出ている | 今ある `tests/eve-public-try.test.mjs`（変えない） |
| F2 | 見本を開いた後に通信を切り、F1 を行う | 同じ結果。通信 0 | `tests/eve-first-try.test.mjs`（新） |
| F3 | 登録をしていない人が、見本から進む | 見本では本人確認の通信 0。通常の画面では、今ある門だけを通り、登録の画面は出ない。押すのは 3 回（確認・引き継ぐ・送信） | 同 |
| F4 | 書きかけの文がある時に、見本を引き継ぐ。次の日の 1 枚の［できた］を押す | どちらも上書きしない。後の方は 1 行が出る | `tests/eve-morning-card.test.mjs`（新） |
| F5 | 設定を開けて、返事の下の［これでよい］を押す | 1 行に替わる。`kept` が 1 つ。押さなければ、`kept` は 0 で、会話は残る | `tests/eve-morning-card.test.mjs` |
| F6 | 次の日（端末の日付）に開く | 1 枚だけ出る。会話が開いていても、いちばん上に出る | 同 |
| F7 | 同じ日の朝に、もう一度開く（日本時間 8:50 に残し、9:10 に開く。UTC では日が変わる） | 出ない | `tests/eve-first-marks.test.mjs`（新） |
| F8 | 別の日に 3 回見せて、押されなかった後に、また開く。別に、残した 4 日後に初めて開く | 前の物は出ない。後の物は出る。同じ日に 5 回開いても 1 回と数える | 同 |
| F9 | 別の端末で開く。同じ端末を、別の持ち主で開く | どちらも出ない | 同 |
| F10 | 2 つの画面で、同時に印 4 に届く。次に、`eveFirstUnsent` を 2 つの画面から同時に呼ぶ（まだ何も送らない） | 印は 1 つ。同じ印を受け取るのは、片方の画面だけ。もう一度呼んでも返らない | 同 |
| F11 | `EVE_FIRST_COUNT` が閉 | 送った数 0、口は 404、7.5 の 1 行は出ない、`eve-chat` の返事に `first` が無い。印は端末の中に付く | `tests/eve-first-count.test.mjs`（新） |
| F12 | 送る中身を全部調べる | 鍵は `mark` と `entry` の 2 つだけ。cookie 無し。鍵が 3 つの本文、`mark` 0 と 9、知らない入口は 400 | 同 |
| F13 | 1 行が出て 5 秒後に［送らない］を押す | 送った数 0。次の日に印が増えても 0 | 同 |
| F14 | 端末の中だけのスイッチを押していない人 | モデルの受け取りをすすめる文は、3 章にも 4 章にも出ない | `tests/eve-morning-card.test.mjs` |
| F15 | 見本と次の日の 1 枚の、全部の押す所を押す | 依頼の送信 0、課金・登録の画面への移動 0 | 同 |
| F16 | 保存が使えないブラウザで、［これでよい］を押す | 「この端末には残せません。」。相談は続けられる | 同 |
| F17 | 見本の頁で `draft-30` を選び、通常の画面を開く | 「30分で下書き」が選ばれている。もう一度開くと、最初の条件。URL は `try` だけ | `tests/eve-first-try.test.mjs` |
| F18 | `/eve/try?try=work-note&lang=zh-CN` | 画面と依頼文が中国語。日本語の字（かな）が 0。`lang` が無い時は、今と 1 字も変わらない。ブラウザの言葉が日本語でも、引き継いだ先の枠と依頼文は中国語 | 同 |
| F19 | 一手の取り出し。「最初の一手：見積書を開く」「1. 資料を読む」「よく考えましょう。」 | 「見積書を開く」「資料を読む」`null` | `tests/eve-first-marks.test.mjs` |
| F20 | 印 4 が 1 月 2 日。その後に初めて起きた事が、1 月 3 日に開く／1 月 9 日に採用する／2 月 1 日に採用する（3 つは別の端末） | 新しく付くのは、5／5・6・7／5・6・7・8。時計が 1 月 1 日に戻った時は、何も付かない | 同 |
| F21 | 前から使っている端末（印 1 より前の会話がある） | 印は付く。送った数 0 | `tests/eve-first-count.test.mjs` |
| F22 | ゲームを受け取り、次の日に［遊ぶ］（`workId` は `null`） | 同じ種類・同じ配信先・同じ題・同じ配置で開く。モデルの呼び出し 0。壊れた設定なら `first-game-broken` | `tests/eve-morning-card.test.mjs` |
| F23 | 見本の頁を 1 回開く（設定が開／閉） | 印 0 の数が 1／0。数える所が失敗しても、頁は 200 | `tests/eve-first-count.test.mjs` |
| F24 | 運営の画面 | Eve の数は別の表。Noah の 4 つの数と、到達の確定は、今と同じ。3 は「5 より少ない」。分母 29 では「まだ少ない」 | 同 |
| F25 | `EVE_FIRST_MORNING` が閉 | 返事の下の 2 つも、次の日の 1 枚も出ない。今ある画面の試験が全部通る | `tests/eve-morning-card.test.mjs` |
| F26 | iPhone の Safari の名のりで、［これでよい］の後 | 「ホーム画面に置く」は出ない。［自分に送る］は出て、共有の中身に成果の文が無い | 同 |
| F27 | `workId` があるのに、`EVE_GAME_HEART` が閉か、`eve-game-works-v1` に作品が無い | `kept.game` から開く。F22 と同じ。作品がある時に、そちらを開く事は、ゲーム制作の設計の試験（H29）で確かめる | 同 |
| F28 | 次の日に、見本の枠が出ている画面を 3 日続けて開く。4 日目に、枠の無い画面を開く | 3 日は 1 枚を出さず、`shownDays` は空のまま。4 日目に 1 枚が出る | 同 |
| F29 | 検算で `pass` の結果が出て、［これでよい。次も同じやり方で］を押す。次の日に開く。別に、手順を消してから開く | 印 3 と 4 が付き、表の人の 1 枚が出る。手順を消した時は出ない | 同 |
| F30 | `EVE_NOTICE` が閉、または知らせの道を選んでいない時に、［これでよい］の後を見る | ［あしたの朝に知らせる］が出ない | 同 |
| F31 | 印を送る途中で、通信が切れる。次に、画面を開き直す | 送ろうとしたのは 1 回。切れた分は送り直さない | `tests/eve-first-count.test.mjs` |
| F32 | `EVE_NOTICE` が開いていて、知らせの道を選んである時に、［あしたの朝に知らせる］を押す | 予約が 1 つ。本文に `source: 'morning'` があり、成果の文は無い。押すまでは、予約 0 | `tests/eve-morning-card.test.mjs` |

### 10.2 作る順

[作業票 480](../../codex/tasks/480-eve-first-morning.md)。1 つが 1 つの PR である。設定は 2 つとも閉じたまま入れる。

| 順 | 中身 | 変えるファイル（＋は新しく作る） | 通す試験 | 確かめの命令 | 終わりの条件 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 到達の印（5 章）と、選んだ条件の引き渡し（2.1） | ＋`lib/eve-first-marks.ts`、＋`tests/eve-first-marks.test.mjs`、＋`tests/eve-first-try.test.mjs`、`components/eve-public-try.tsx`、`components/noah-engineering-eve.tsx`、`components/eve-browser-work.tsx`、`components/eve-sourced-draft.tsx`、`components/eve-game.tsx`、`tests/fixtures/noah/screen.mjs`（新しい lib を一覧に足すだけ） | F1〜F3・F7〜F10・F17・F19・F20 | `node --experimental-strip-types --test tests/eve-first-marks.test.mjs tests/eve-first-try.test.mjs tests/eve-public-try.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 手元のブラウザで、見本から返事まで進み、印 1〜3 が端末の中にある |
| 2 | 中国語の見本（2.2） | `lib/eve-public-try.ts`、`components/eve-public-try.tsx`、`app/eve/try/page.tsx`、`components/noah-engineering-eve.tsx`（見本の枠に `locale` を渡す）、`tests/eve-first-try.test.mjs` | F18 と、今ある `tests/eve-public-try.test.mjs` の全部 | `node --experimental-strip-types --test tests/eve-first-try.test.mjs tests/eve-public-try.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 順 1 の後。390px と 1280px で、はみ出し 0 |
| 3 | 返事の下の 2 つと、次の日の 1 枚（3・4 章） | ＋`components/eve-first-result.tsx`、＋`components/eve-first-result.module.css`、＋`components/eve-morning-card.tsx`、＋`components/eve-morning-card.module.css`、＋`tests/eve-morning-card.test.mjs`、`components/noah-engineering-eve.tsx`、`components/eve-game.tsx`（`restored`）、`lib/eve-chat-api.ts`・`app/api/noah/eve-chat/route.ts`（`first.morning`）、`lib/noah-i18n-engineering-eve.ts`、`.env.example`、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時） | F4〜F6・F14〜F16・F22・F25〜F28・F30 | `node --experimental-strip-types --test tests/eve-morning-card.test.mjs tests/eve-first-marks.test.mjs tests/eve-chat.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 順 1 の後。端末の日付を 1 日進めて、1 枚が出る |
| 4 | 数え方と、運営の画面（6・7 章） | ＋`lib/eve-first-count.ts`、＋`lib/eve-first-count-server.ts`、＋`app/api/noah/eve-first/route.ts`、＋`components/eve-first-share.tsx`、＋`tests/eve-first-count.test.mjs`、`app/eve/try/page.tsx`、`components/noah-engineering-eve.tsx`（7.5 の 1 行と、「履歴と設定」の切り替え）、`lib/eve-chat-api.ts`・`app/api/noah/eve-chat/route.ts`（`first.count`）、`lib/noah-i18n-engineering-eve.ts`、`lib/noah-trial-api.ts`、`lib/noah-trial-server.ts`、`components/noah-trial-review.tsx`、`lib/noah-data-inventory.ts`、`.env.example`、`docs/noah/trial-300.md`（7 章に「Eve の数は別」の 1 行）、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時） | F11〜F13・F21・F23・F24・F31 と、今ある `tests/noah-trial.test.mjs`・`tests/noah-data-inventory.test.mjs` の全部 | `node --experimental-strip-types --test tests/eve-first-count.test.mjs tests/noah-trial.test.mjs tests/noah-data-inventory.test.mjs tests/eve-chat.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 順 3 の後。設定を閉じた本番で、口が 404 |
| 5 | 表の人の 1 枚（4 章の 4 つ目）と、検算の結果の印 | `components/eve-morning-card.tsx`、`components/noah-engineering-eve.tsx`（［表を置く］で、表を置く所へ移る）、`tests/eve-morning-card.test.mjs`、`components/eve-table-work.tsx`（結果が `pass` で `eveFirst('result')`。［これでよい］［今回だけ］で `eveFirst('adopt')`。［これでよい。次も同じやり方で］で、さらに `eveFirstKeep({ kind: 'table', stepsId, … })`） | F29 | `node --experimental-strip-types --test tests/eve-morning-card.test.mjs tests/eve-table-work.test.mjs tests/eve-saved-steps-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 順 3 と、[検算](jev-recompute-20270101.md)の順 5・[保存した手順](eve-saved-steps-20270101.md)の順 3 が main に入った後 |
| 6 | ［あしたの朝に知らせる］（3.2） | `components/eve-first-result.tsx`、`lib/eve-first-marks.ts`（定数 `EVE_MORNING_RING_HOUR` を足す）、`tests/eve-morning-card.test.mjs`、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時） | F32 | `node --experimental-strip-types --test tests/eve-morning-card.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 順 3 と、[勝手に気づく](eve-quiet-notice-20270101.md)の 6.3 の道（`source: 'morning'` を受ける所まで）が main に入った後。それまでは、この押す所を作らない |

順 1〜4 は、ほかの設計書を待たない。順 5 と順 6 だけが待つ。全部の PR で、入れる前に `npm run verify` を通す。入れた後に、本番で、見本から返事までを 1 回通す（送る文は、固定の見本のまま）。

`components/eve-public-try.tsx` が新しい lib を読むので、画面の試験の台に対応を足す。保存が無い試験では、印の関数は何もせずに終わる。今ある試験は書き換えない。

## 11. 数字と、変える所

| 数字 | 値（候補） | 変える所 |
| --- | --- | --- |
| 見せて押されなければ、もう出さない日数 | 3 | `EVE_MORNING_DAYS`（`lib/eve-first-marks.ts`） |
| 朝の知らせを鳴らす時刻 | 次の日の 9:00（端末の時刻） | `EVE_MORNING_RING_HOUR`（同） |
| 残す成果の数 | 本人ごとに 20 | `EVE_KEPT_MAX`（同） |
| 一手の長さ・題の長さ | 60 字・40 字 | `firstStepOf`・`eveFirstKeep`（同） |
| 7 日後・30 日後 | 7・30 | `nextMarks`（同） |
| 送り始めるまでの秒 | 10 | `EVE_FIRST_SHARE_WAIT_MS`（`components/eve-first-share.tsx`） |
| 少ない数を隠す線 | 5 より少ない | `NOAH_TRIAL_MIN_PEOPLE`（`lib/noah-trial.ts`。今ある） |
| 「いちばん離れた所」を出す分母 | 30 | `EVE_FIRST_DROP_MIN`（`lib/eve-first-count.ts`） |
| 運営の画面の日数 | 直近 14 日と、合計 | `loadEveFirstReport` |
| 目安（つなぐ 9 割・成果 5 割・次の日 2 割） | 今のまま | `NOAH_TRIAL`（`lib/noah-shelf.ts`。今ある） |

## 12. 決めた事

2027-01-02、本人の一任（「全部任せるから完璧な設計書にして」）で、Claude が決めた。本人は、いつでも変えられる。

| 番号 | 問い | 決め | 理由 | 変えたい時に変える所 |
| ---: | --- | --- | --- | --- |
| 1 | 到達の印の数を、運営へ送ってよいか | 閉じたまま作る。開けるのは本人 | 外へ出す物は、既定で閉じる | `EVE_FIRST_COUNT` |
| 2 | 「次の日」の数え方 | 端末の日付 | 日本の朝 9 時までを「同じ日」にしない | `localDay` |
| 3 | Eve から入った人を、300 人に足すか | 足さない。並べて出す | 数える物（人と端末）が違う。足すと、300 人の到達の意味が変わる | 6 章 |
| 4 | 最初の見本 | 今ある 2 つ（仕事のメモ・小さなゲーム）を正とする。表は、今は足さない | 2027-01-01 の決定と、今ある試験 | `EVE_PUBLIC_TRY_KEYS` |
| 5 | 登録なしの 1 分で、何を渡すか | 見本まで。本当の成果は、通常の画面で | 同じ決定（見本の入口から、送信・実行をしない） | 04 の「Eveの固定題材見本入口」 |
| 6 | 2 つの入口の比べ方 | 配るリンクで分ける。くじと組の番号は使わない | 送る物が 1 つ減る。画面に仕掛けが要らない | 7.4 |
| 7 | iPhone で「ホーム画面に置く」を出すか | 出さない。［自分に送る］だけ | Safari と保存が別になり、続きが出ないため | 3.2 |
| 8 | ［できた］を押した時に、自動で送るか | 送らない。入力欄に入れるまで | 本人の操作なしの送信 0 を守る | 4 章の表 |
| 9 | 見本の頁から、数を送るか | 送らない。頁を返した回数を、サーバーが数える | 見本の入口は通信をしない、という決定 | 7.2 |
| 10 | 数の置き場 | R2 の JSON。D1 の表は足さない | 人を見分けない数だけで、同じ作りがもうある | 7.6 |
| 11 | 中国語の文を足すか | 足す（2 つの見本だけ） | 中国語圏に配る見本が、日本語しか無い | 2.2 |
| 12 | 次の日の 1 枚を、いつも出すか | 本人が［写す］か［これでよい］を押した物だけ | 本人が認めていない物を「続き」と言わない | 3.1 |
| 13 | 残したゲームを、どこから開くか | いつも自分の `kept.game` を書く。ゲーム制作の作品（`workId`）があれば、そちらを先に開く | ゲーム制作の設計を待たずに作れる。素材や面があれば、それも戻る | 4.2 |
| 14 | 朝の知らせを、いつ差し出すか | 知らせの道を、本人がもう選んでいる時だけ。押した時だけ予約する | 勝手に知らせない | 3.2 |

本人にしかできない事は、無い。設定を開けるかどうかは、作った後に、本人がいつでも決められる。

## 13. やらない事・戻し方・ほかの設計書との関係

やらない事:

- 登録なしで実行する新しい道を作らない。見本の頁で、送信・実行・外部の操作をしない。
- 最初の成果の前に、登録・モデルの受け取り・説明を求めない。
- 外の計測の道具を入れない。中身を集めない。端末に番号を付けない。
- 見本から、課金や登録へ勝手に進めない。
- 知らせで、初めての人を呼び戻さない。
- 300 人の数え方と、到達の確定を変えない。

戻し方: `EVE_FIRST_MORNING` と `EVE_FIRST_COUNT` を閉じれば、画面と通信は今の main と同じに戻る。端末の中の印は残るが、どこへも出ない。R2 の数は残る。消す時は、鍵の頭 `eve/first-counts/v1/` を消す（消すのは本人の許しを得てから）。

| 相手 | 使う物・渡す物 | 順番 |
| --- | --- | --- |
| [手間の通帳](eve-effort-ledger-20270101.md) | 別の DB。通帳の設定と関係なく印が付く。見本の頁にいた秒は、どちらも測らない。通常の画面で送った後の秒は、通帳が測る | どちらが先でもよい |
| [検算](jev-recompute-20270101.md)・[保存した手順](eve-saved-steps-20270101.md) | 表の人の 1 枚。手順の番号（`stepsId`）で `listSteps` から手順を引き、消えていれば出さない。検算の結果の画面が、印 3 と 4 を付ける | 順 5 だけが、後 |
| [端末の中の Eve](eve-on-device-one-20270101.md) | 受け取りと同意は、あちらの決まり。端末の返事も、印 3 に数える | どちらが先でもよい |
| [ゲーム制作](eve-game-heart-20270101.md) | 残したゲームを開く道（`restored`）と、`GameWork` の `id`（`workId`）。4.2 の順で開く。「もう一回」の数え方は、あちらが持つ | どちらが先でもよい |
| [勝手に気づく](eve-quiet-notice-20270101.md) | 朝の知らせは、あちらの 6.3 の道だけ。`source: 'morning'` を付けて予約する。差し出しの枠には数えない | 知らせは、あちらの後 |
| [300 人の試行](../noah/trial-300.md) | 運営の画面に、表を 1 つ並べる | — |
