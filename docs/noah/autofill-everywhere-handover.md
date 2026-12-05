# どこでも自動入力 — 引き継ぎの報告書（2026-12-04、Fable から Opus へ）

この文書だけ読めば続きができるように書いた。**2 回目の作業（Opus 5.5）の結果と、更新した次の手順は [11 章](#11-2-回目の作業2026-12-04opus-55)。task の番号は 147 から 156、さらに 157 に変わった（2026-12-05、main に 156-company-money-basis が入ったため）。**作業ブランチは `claude/noah-autofill-everywhere-20261204`、下書きの PR は [#187](https://github.com/iceiceice999/rock/pull/187)。task は [147](../../codex/tasks/157-noah-autofill-everywhere.md)、仕様は [docs/services/noah-autofill-everywhere.md](../services/noah-autofill-everywhere.md)。

## 0. 3 行のまとめ

- 本人の依頼は「登録Agentを Noah の外でも働かせる」。登録情報をよその入力欄へ入れ、よそで打った値を覚え、月額を払い続けたくなる便利さにする。
- できた物: どの端末でも使う中核（欄の判定・入れる計画・覚える計画）、ブラウザの画面の読み書き、PC の Chrome で動く拡張機能の試作。全部、試験と本物の Chrome で確かめた。
- まだ無い物: iPhone と Android に入れる部品、Noah の登録情報とのつなぎ、重要な項目の保存先、契約の確認。本人への質問 16 個の回答待ち（8 章）。

## 1. 本人の依頼（2026-12-04 03:44 の音声入力。言葉のまま要約）

- 今、登録エージェントを作っている。登録情報は、氏名・住所・電話番号・銀行口座・パスポート番号・マイナンバーの個人番号など。各自が入れたい物を任意で入れる。
- エージェントは ON/OFF を切り替えられる。Noah に月額を払い続けている間、ON にしておくと、Noah を使っていない時でも働く。
- 例: アメリカへ行く時の ESTA 申請。登録の時にパスポート番号を入れてあれば、申請の画面に個人情報を読み取って勝手に入れる。
- 携帯の中の、どこで情報を入力しても、それを覚えてくる。「画面を監視」と言うと大げさだが、見ていてほしい。
- 今の自動入力は、1 回ごとに「登録しますか」の同意が出る。Chrome でしか使えない。ブラウザごとに保存先が別。これを 1 つにまとめたい。
- 登録情報の入力は、人にとって一番のストレス。作り手の側も、会員情報を取る事が一番高いハードル。双方に得がある。
- 月 800 円。外したら戻れないくらい便利な物にしたい。

## 2. リポジトリで分かった事（作業の前提）

### 2.1 登録Agentの今の姿（[noah-registration-agent.md](../services/noah-registration-agent.md) を読んだ結果）

- 登録情報は `lib/noah-profile-contract.ts` の `NOAH_PROFILE_FIELDS`。項目は、氏名・フリガナ・表示名・メール・電話・住所（1 行）・生年月日・屋号・紹介文・スキル・銀行名・支店・口座種別・口座番号・口座名義・書類の有効期限。**姓と名は分かれていない。郵便番号・都道府県・パスポートの項目は無い。**
- 保存は R2。AES-256-GCM。鍵は運営の秘密設定 `NOAH_PROFILE_KEYS`。つまり**運営が復号できる**。
- 受取口座と本人確認の書類は、サインインした本人だけが保存できる（`NOAH_PROFILE_SIGNED_IN_GROUPS`）。
- パスワードは保存しない決まり。送る前に、送り先・項目・規約を本人が確かめる決まり。
- 外部への登録は、サーバーで許可した登録先だけ。クラウドの分離ブラウザ（`services/noah-registration-browser`）が、決まったセレクターの欄にだけ入れる（2026-11-30）。
- 過去の決め: 2026-11-25「iPhone では、他のアプリの中身を読めない」「銀行アプリを開いた時に口座を自動で集める案は採らない（会話で『ちょっと怖い』）」。2026-11-26 に Noah 自身の入力欄へ `autocomplete` を付けた。2026-11-27「初回でも 1 ボタンで自動入力」。
- 今回の依頼は、これらに無い新しい部分。「Noah の外の入力欄に、端末の側から入れる」「よそで打った値を覚える」。

### 2.2 本人の鍵での暗号化（[task 104](../../codex/tasks/104-owner-key-encryption.md)）

- 決め K3（2026-11-21）: データの鍵を本人の端末で作り、パスキーの PRF か復旧コードで包む。運営は読めない。
- 対象は Memory と成果のファイルだけと書いてある。登録情報は対象に入っていない。
- **main に `lib/owner-key.ts` は無い**（未実装）。重要な項目（パスポート・口座）を運営も読めない形で置くには、これを先に作る必要がある。

### 2.3 このリポジトリの作業の決まり（AGENTS.md・CLAUDE.md）

- main へ直接 push しない。ブランチと PR。記録は `CHANGELOG.md` の先頭と PR 本文。`progress.txt`・`tests.json`・`init.sh` は作らない。
- 新サービスは `docs/services/<name>.md`（04 §3 の書式、100 行以内）。決定は `docs/structure/07` の先頭に日付つきで 1 行。
- 全体 grep をしない。`archive/`・`docs/evidence/` に触らない。App Store・Google Play への公開、本番 D1 の migration は本人の許可が要る。
- 「解約しにくい」を UI・広告に書かない。
- コミットの作者は `noellesugar99 <noellesugar99@users.noreply.github.com>`、コミッターは Claude のまま。

### 2.4 つまずいた所（次の人が同じ所で止まらないように）

| 所 | 起きた事 | 対処 |
| --- | --- | --- |
| DOM の型 | `tsconfig` が `@cloudflare/workers-types` を入れていて、全域の `Element` が上書きされる。`HTMLInputElement` を `Element`・`HTMLElement` に代入できない。`element.append()` も別の型になる | DOM の要素は `HTMLElement` で受けて `as HTMLElement` で渡す。子を足す時は `appendChild`。`lib/noah-autofill-dom.ts` の冒頭の注記を参照 |
| lint | 文字クラスの中の `\[` が `no-useless-escape`。`Object.getOwnPropertyDescriptor(...).set` を取り出すと `unbound-method` | かっこは `(` と `【` だけ扱う。値の設定は `Reflect.set(prototype, 'value', v, element)` |
| Write の道具 | ファイルに `㐀` と書くと、実際の文字に変わって保存された | 正規表現の範囲は Python で `\\u` と書いて入れ直した |
| `sky:a2a:workflow:test` | この作業環境だけ失敗。wrangler が「Proxy environment variables detected」の警告を JSON の後ろに出し、スクリプトの `JSON.parse` が落ちる | 今回の変更と無関係。プロキシの無い環境（本人の Mac）で実行する |
| ブラウザの試験 | `playwright-core` はリポジトリに無い。一時の置き場に入れて `NOAH_PLAYWRIGHT_PACKAGE` で渡した。Chrome は `/usr/bin/google-chrome`（Chrome for Testing 158） | 別の環境では、入れ直して同じ環境変数で渡す |

## 3. 端末ごとにできる事（一次資料を開いて確かめた）

| 端末・場所 | フォーム全体に 1 操作 | よそで打った値を覚える | 仕組みと出典 |
| --- | --- | --- | --- |
| Android の全部のアプリと Chrome | できる | できる（OS が保存を知らせる） | OS の自動入力サービス。Chrome は他社の自動入力サービスに対応。パスワード・パスキー・住所・支払い情報。最初の予定は Chrome 131、本対応は **Chrome 135** へ移った。本人が Chrome の設定で「別のサービスで自動入力」を選ぶ必要がある（[Android Developers Blog 2024-10](https://android-developers.googleblog.com/2024/10/chrome-3p-autofill-services.html)） |
| RockstarOS（自社の Android） | できる | できる | 同じ仕組みを、最初から入った既定のサービスにできる。Google Play の審査の外 |
| iPhone の Safari | できる | Safari の中だけできる | Safari の拡張機能（iOS 15 から。[Apple WWDC21 10104](https://developer.apple.com/videos/play/wwdc2021/10104/)）。iPhone アプリに同梱して App Store で配る |
| iPhone のほかのアプリ・ほかのブラウザ | **できない**。欄を長押しして 1 項目ずつ | **できない** | AutoFill の拡張が、どの入力欄にも文字を入れられる。`prepareInterfaceForUserChoosingTextToInsert()`、**iOS 18.0 以降**。Info.plist の `ASCredentialProviderExtensionCapabilities` → `ProvidesTextToInsert = true`（[Apple](https://developer.apple.com/documentation/authenticationservices/ascredentialproviderviewcontroller/prepareinterfaceforuserchoosingtexttoinsert())）。この拡張が渡せるのは、パスワード・パスキー・認証コード・文字。**住所やカードを OS の自動入力へ渡す口は、他社に無い** |
| PC のブラウザ | できる | できる | ブラウザの拡張機能。今回、Chrome 用の試作を作った |

補足:

- iPhone では、ほかのアプリの画面を読む・監視する事は OS が許していない。本人の言う「画面を見て覚える」は、iPhone ではできない。Android でも、画面を読む権限（ユーザー補助）は使わない方がよい。Google Play は、パスワード管理アプリを「補助の道具ではない」と名指しし、目立つ説明と同意、申告、動画の提出を求め、自律的に操作を始める・計画する・実行する事を禁じている（[Google Play の方針](https://support.google.com/googleplay/android-developer/answer/10964491?hl=en)）。メッセージやパスワードまで読めるので、信頼の面でも採らない。
- iPhone の AutoFill 拡張には、iOS 26.2 でパスワードの保存と生成の口が増えた（`ASSavePasswordRequest`・`ASGeneratePasswordsRequest`）。住所やパスポートには使えない。
- iPhone の Chrome で拡張機能が動くという一次資料は見つけていない（未確認）。見つけた記事は 2014 年の共有メニューの話で、別の物。Chrome の拡張機能の 2026 年の公式まとめ（2026-05）にも、モバイルの記述は無い。
- 日本ではスマホ新法で iPhone に WebKit 以外のブラウザが認められた（2025-12）。拡張機能への影響は調べていない。
- iPhone で集める代わりの手: Noah のアプリのカメラでパスポートの下の 2 行（機械読み取りの部分）を読む。これは案で、未実装。

## 4. 法律で分かった事（弁護士の確認が要る。調べた範囲の記録）

| 項目 | 分かった事 | 出典 | 設計への反映 |
| --- | --- | --- | --- |
| 個人番号 | 番号法 20 条。決められた事務のほかで、他人の個人番号を含む情報を集める・保管する事を、誰にも禁じている。「収集」は「集める意思を持って自己の占有に置くこと」 | [個人情報保護委員会 ガイドライン（事業者編）第4-3-(3)](https://www.ppc.go.jp/legal/policy/my_number_guideline_jigyosha/) | 運営が読める形で預からない |
| 個人番号 | 占いやチェックデジットの確認を名目に、番号の入力を促す事は、違反のおそれがある（Q9-5）。画面の番号を書き取る・印刷する事は「収集」（Q3-14 の注）。自分の番号をネットに載せると提供制限の違反のおそれ（Q9-6） | [Q&A の PDF（令和7年4月）](https://www.ppc.go.jp/files/pdf/guidelineqa_250401.pdf) | **確認が済むまで「保存しない」の段に置いた**。判定はするが、入れない・覚えない |
| 個人番号 | クラウドの事業者が、契約と接続の制限で、番号を含むデータを「取り扱わない」なら、委託に当たらない（Q3-12・Q3-13）。これは事業者が自社の従業員の番号を置く場面の話 | 同上 | 「本人の端末だけに置き、運営は読めない」形なら通る余地はあるが、利用者向けのサービスにそのまま当てはまるかは未確認 |
| パスポート番号・口座番号 | 個人情報。安全管理の義務がある | — | 「重要」の段。本人の鍵での暗号化（task 104）の後に保存を始める |
| カード番号 | 割賦販売法と PCI DSS の対象になる。今回は調べていない | — | 「保存しない」の段 |
| 月額の払い方 | iPhone のアプリの中で月額の機能を開ける時の Apple の決まりは、調べていない | — | 質問 9 |

## 5. 設計で決めた事と、その理由

### 5.1 項目の 3 つの段

| 段 | 項目 | 覚える時 | 入れる時 |
| --- | --- | --- | --- |
| 普通 | 氏名（漢字・カナ・ローマ字、姓と名）・メール・電話・郵便番号・都道府県・市区町村・番地・建物・住所（1 行）・生年月日・会社名 | 新しい値は聞かずに保存（設定で変えられる）。保存済みと違う値は聞く | 本人の 1 操作 |
| 重要 | 銀行名・支店・口座種別・口座番号・口座名義・パスポート番号・発行日・有効期限・発行国・国籍 | 毎回、本人に確かめる | 送り先と項目を見せて、本人が確かめてから。https・アプリの画面・localhost だけ |
| 保存しない | パスワード・認証コード・カード番号・カードの有効期限・セキュリティコード・カード名義・個人番号・秘密の質問 | 保存しない | 入れない |

### 5.2 守る決まり（全部、試験がある）

1. 決められない欄は空のまま。推測で埋めない。理由を返す（例: `needs-roman`）。
2. 見えない欄には入れない。見えない欄で自動入力の値を盗む手口があるため。`display:none`・`opacity:0`・画面の外・8px 未満・`aria-hidden`・`hidden`・`inert`・`disabled`・`readonly`。
3. ページを開いただけでは入れない。本人の操作の時だけ。
4. 本人が打った値を上書きしない。分かれた欄（電話 3 つなど）は、1 つでも本人の値があれば全部そのまま。
5. 本人ではない人・場所の欄には入れない。緊急連絡先・保護者・配偶者・家族・親・紹介者・勤務先・出生地・本籍・旧姓・ミドルネーム。
6. 保存済みと違う値は聞く。贈り物の送り先で自宅の住所を上書きしないため。
7. Agent が入れた値からは覚えない。ブラウザが本物の操作と認めた通知（`isTrusted`）だけを「本人が打った」と数える。
8. 形が合わない値は覚えない。メールの形・電話 10〜15 桁・郵便番号 7 桁・実在する日付・カナだけ・ローマ字だけ・パスポート番号 6〜9 文字で数字を含む。
9. 月と日の順が分からない日付（`04/05/1990`）は、入れない・覚えない。
10. 英語のフォームには、ローマ字の値だけを入れる。漢字の氏名・日本語の住所は入れない。
11. OFF の時と、契約が有効でない時は、入れない・覚えない。

### 5.3 判定の順

`autocomplete` → ラベル → placeholder → `name`・`id`。「保存しない欄」はどの手がかりで見つけても最優先。ラベルが「入れない」と決めた欄は、`autocomplete` があっても入れない。氏名は `autocomplete` が「姓」でもラベルが「セイ」ならカナを採る（そういうサイトが多い）。ラベルの中の注記（「建物名まで入力してください」）は外し、短い言い分け（「（姓）」「（全角カナ）」）は残す。`name`・`id` だけで決めた欄は、入れるが覚えない。

フォーム全体で決める事: 同じ見出しの 3 つの電話の箱 → 3 つに分ける。2 つだけ → 分け方が決まらないので入れない。郵便番号 2 つ → 3 桁と 4 桁。年月日 3 つ → 選択肢の中身（12 まで＝月、31 まで＝日、4 桁＝年、January＝月）か、桁数か、日本語の並び。「お名前」の下の 2 つ → 姓・名（日本語のフォームだけ）。「住所」とだけ書いた欄 → 都道府県・市区町村の欄があるかで、どこから入れるかを決める。「住所1」「住所2」→ 2 つ目は建物名。「支店」「account number」→ 銀行の文脈がある時だけ。

### 5.4 考えたが、今回は入れていない事

- 性別（ラジオボタン）。ESTA では要る。ラジオとチェックボックスは今、全部無視している。
- 和暦の選択肢。国番号つきの電話（+81）。フリガナからローマ字を作る事（しない。パスポートのつづりは本人しか分からない）。
- 1 行の住所から市区町村を切り出す事（しない。「四日市市」「大町市」「町田市」で正規表現が外れる。やるなら市区町村の一覧か、郵便番号からの引き当て）。
- iframe の中の欄（拡張機能は一番上のページだけ）。上に別の要素をかぶせて隠した欄の検出。
- 公式サイトの一覧。ESTA は代行サイトが多いので、「ここは公式」「ここは公式ではない」を見せると価値になる。案だけ。
- 外部のサイトが組み込む「Noah で登録」ボタン。本人の「作り手側のメリット」がこの意味かは未確認（質問 12）。
- クラウドの Agent が ESTA を代わりに申請する形（質問 11）。
- 家族の分の保存（質問 14）。

## 6. 作った物

### 6.1 中核（`lib/`。DOM にも通信にも触らない純関数）

| ファイル | 中身 |
| --- | --- |
| `lib/noah-autofill-fields.ts` | `AUTOFILL_FIELDS`（29 項目と段）、`AUTOFILL_NEVER`（8 種）、`normalizeAutofillValue`（保存する前の形の確かめ）、文字の変換（全角と半角・ひらがなとカタカナ・半角カナ）、`parseAutofillDate`、`countryCode`・`countryNames`（`Intl.DisplayNames` から作る。国の表を持たない）、`prefectureName`、`phoneParts`、`vaultFromProfileFields`（今の Noah の登録情報からの読み替え。氏名が空白で 2 語の時だけ姓と名に分ける） |
| `lib/noah-autofill-classify.ts` | `classifyAutofillField`（1 つの欄）、`classifyAutofillForm`（フォーム全体）。決まりは `NEVER_RULES`・`FILL_RULES` の表と、氏名の関数。入力の型は `AutofillFieldSignals`（tag・type・autocomplete・name・id・label・placeholder・section・maxLength・options・lang・visible・value）。Android の欄の情報も同じ形に直せば使える |
| `lib/noah-autofill-plan.ts` | `planAutofill`（入れる計画。`fills`・`needsConfirm`・`skipped` と理由）、`planAutofillLearning`（覚える計画。`save`・`ask`・`ignored`）、`autofillOriginSecure`。値の書き方（ハイフン・全角・カナの種類・日付の形・姓名の間の空白）は、ラベルと placeholder の見本から決める |
| `lib/noah-autofill-dom.ts` | `readAutofillForm`（ラベルを label・aria・表の見出し・dt・行の形から探す。見出しを legend と h1〜h6 から探す）、`autofillVisible`、`writeAutofillValues`（ブラウザ本来の value の設定と input・change の通知。React の欄にも伝わる）、`trackAutofillTouches`、`autofillRootOf` |

### 6.2 拡張機能の試作（`toolkits/noah-autofill-extension/`。Chrome の Manifest V3）

- 組み立て: `node toolkits/noah-autofill-extension/build.mjs [出力先]`。Chrome の「拡張機能」→「デベロッパーモード」→「パッケージ化されていない拡張機能を読み込む」で、出力先のフォルダを選ぶ。
- `src/content.ts`: ページの側。欄を読む・値を入れる・本人が送ったフォームを知らせる、だけ。**登録情報を持たない**。「保存しない欄」の値は空にしてから外へ渡す。
- `src/engine.ts`・`src/popup.ts`: ポップアップ。最初に 1 回の同意。ON/OFF。「このページに入れる」。重要な項目は「送り先: ドメイン」と項目名を見せて「確かめて入れる」。値は確かめる前に見せない。「覚えるか確かめる物」の一覧（覚える・覚えない）。
- `src/background.ts`: 覚える処理。普通の新しい値は保存、違う値と重要な項目は確かめ待ち（アイコンに数字）。
- `src/options.ts`: 登録情報を見る・直す・全部消す（2 回押し）。
- `src/storage.ts`: **普通の項目は `chrome.storage.local`、重要な項目は `chrome.storage.session`（メモリだけ。ブラウザを閉じると消える）**。本人の鍵の保存先ができるまでの仮の扱い。
- Noah のサーバーとは通信しない。対象は https と localhost だけ。
- iPhone の Safari の拡張は、この中身を Xcode の `safari-web-extension-converter` でアプリに包む形で作れる見込み（未確認。Xcode が要るので、この環境では試していない）。

### 6.3 文書

`docs/services/noah-autofill-everywhere.md`（仕様）、`codex/tasks/157-noah-autofill-everywhere.md`（task と質問）、`docs/structure/07` の先頭の 1 行、`docs/structure/04` の先頭の 1 段落、`codex/tasks/00-index.md` の 156 の行、`CHANGELOG.md` の先頭の 1 行、この報告書。

## 7. 確かめた結果（2026-12-04、この作業環境）

| 確かめ | 結果 |
| --- | --- |
| `node --experimental-strip-types --test tests/noah-autofill.test.mjs` | 12 件成功。試験ベクトル 88 件（`tests/fixtures/noah-autofill/field-vectors.json`）が全部一致 |
| `scripts/test-noah-autofill-browser.mjs`（本物の Chrome、390px と 1280px） | 12 場面成功。日本語の会員登録に 17 欄、見えない欄 5 つとパスワードは空。英語の渡航フォームはローマ字の氏名・生年月日・メールが先、パスポート 9 欄は確かめの後。出生地・親・英語の住所・カードは空。http ではパスポートを入れない。キーボードで打った値だけ覚える |
| `scripts/test-noah-autofill-extension.mjs`（拡張機能を Chrome に入れて） | 6 場面成功。登録情報の保存（形の合わない口座番号は拒否）、同意の前は入れない、17 欄、パスポートは確かめの後、建物名を覚える・違うメールは確かめ待ち、パスワードは保存先に無い、OFF、全部消す |
| `npm run typecheck`・`npm run lint:product` | 終了コード 0 |
| verify のうち 26 工程（private・project・repository・noah:screenless・version・schema・database・release・release:signing・baseline・avocado:r5・design・system:composition・llm:architecture・csv・sky・sky:launch・sky:a2a:workflow:positive・sky:agent-runtime・android:architecture・device-support・android:first-flash・shared・mission・work・bot） | 終了コード 0 |
| `sky:a2a:workflow:test` | 失敗。原因は 2.4 のプロキシの警告。今回の変更と無関係 |
| `npm test`（全体） | 5,959 件のうち成功 5,919、失敗 36、スキップ 4。**自動入力の 12 件は成功**。失敗は D1 の履歴とバックアップ（1929〜1953 の 23 件）、MCP（1838・1890・1891）、ツールの承認（1828・1830）、PC citations（2069）、Noah browser（2691）、installation（2974）、operation packs（3050）、Mini unifont（5327）、Workbench（1602）。今回のファイルに触れない試験。ほかの検査と同時に動かした事と、この環境（root・プロキシ・子パッケージ未導入）が原因と見ているが、**main だけでの再実行で確かめてはいない** |
| 実行していない物 | verify の後半（fashion・mcp・sdk の package:check、billing:check、operator-dock:check、test:noah-coconala、test:fashion-brand-ops、test:avocado-mini-site、test:public-preview、build、release:web-bundle・web-assets、test:api）。Safari・iPhone・Android の実機。実在のサイト |

再現の命令（`<PW>` は playwright-core の絶対パス、`<OUT>` は Git の外の出力先）:

```
node --experimental-strip-types --test tests/noah-autofill.test.mjs
NOAH_PLAYWRIGHT_PACKAGE=<PW> NOAH_CHROME_PATH=/usr/bin/google-chrome NOAH_TEST_OUTPUT=<OUT> node scripts/test-noah-autofill-browser.mjs
NOAH_PLAYWRIGHT_PACKAGE=<PW> NOAH_CHROME_PATH=/usr/bin/google-chrome NOAH_TEST_OUTPUT=<OUT> node scripts/test-noah-autofill-extension.mjs
```

## 8. 本人に聞く事（16 個。括弧は、回答が無い時の既定案）

全文は [task 157](../../codex/tasks/157-noah-autofill-everywhere.md) の「本人に聞く事」。要点: ①最初の端末（iPhone の Safari の拡張と PC の拡張）②iPhone では Safari と Noah のアプリの中だけで覚える形でよいか ③iPhone アプリを App Store に出してよいか・Apple Developer の登録はあるか ④個人番号は保存しないでよいか・弁護士に聞くか ⑤パスポートと口座を本人の鍵で暗号化してよいか ⑥普通の項目は 1 回の同意の後は聞かずに覚えてよいか ⑦入れる操作は「欄を押して 1 回」でよいか ⑧解約の後も見る・書き出す・消すをできるようにしてよいか ⑨料金は eSIM の月 800 円に含めるか ⑩登録情報の項目を増やしてよいか・パスポートのカメラ読み取り ⑪クラウドの Agent による代行申請もやるか ⑫「作り手側のメリット」は「Noah で登録」ボタンの意味か ⑬カードは対象外でよいか ⑭家族の分 ⑮最初は日本の書き方だけでよいか ⑯Android は RockstarOS だけか、Google Play にも出すか。

## 9. 次にやる事（順番）

1. 本人の回答を task 157 と `docs/structure/07` に書く。
2. main で `npm test` を単独で実行し、7 章の 36 件が今回の変更と無関係である事を確かめる。PR 本文に結果を書く。verify の後半も実行する。
3. PR #187 を main の最新に合わせる。`CHANGELOG.md`・`docs/structure/04`・`07`・`00-index.md` は追記型なので、両側を残す。開いている PR が 20 本以上あり、task 146 は番号が 2 本重なっている（PR #171・#172）。147 が重なっていないか確かめる。
4. 登録情報の項目を増やす（質問 10 の後）。`NOAH_PROFILE_FIELDS` に、姓・名・カナの姓名・ローマ字の姓名・郵便番号・都道府県・市区町村・番地・建物を任意の項目として足す。重要な項目は、本人の鍵（task 104）の後。
5. 拡張機能と Noah の登録情報をつなぐ。`/api/noah/profile` を読む口と、覚えた値を書く口。認証の設計が要る。今の拡張機能は、通信しない。
6. 欄を押した所に Noah の候補を出す（今はツールバーのボタンだけ）。
7. iPhone: Safari の拡張（6.2 の中身を包む）と、AutoFill の拡張（3 章の API）。Swift で `AutofillFieldSignals` → 判定を書く時は、`field-vectors.json` の 88 件で確かめる。
8. Android・RockstarOS: 自動入力サービス。Kotlin も同じ 88 件で確かめる。
9. ON/OFF と契約の確認を、サーバーの状態とつなぐ。

## 10. 判定の弱い所（直す時の入口）

- 判定は、DOM からラベルを見つけられるかに左右される。ラベルの無い欄は、直前の欄と同じまとまりとして扱う（電話は 3 つまで、郵便番号は 2 つまで、年月日は 3 つまで、氏名は 2 つまで）。電話の欄の次に、ラベルを見つけられない別の欄が 1 つだけ続くと、「2 つの電話」と見て両方入れない。
- 分かれた欄の「全部か、入れないか」は、項目の種類ごとにまとめている。1 つのフォームに電話 3 つの組が 2 つあると、片方が止まれば両方止まる。
- ラベルがあるのに決まりに合わない時は、`name`・`id` で決める。ラベルと `name` が食い違うサイトでは、誤る余地がある（この時は「入れるが覚えない」）。
- 英語の「branch」「account number」は、銀行の文脈が無いと入れない。日本語の「口座」は、それだけで銀行の文脈になる。
- 覚える処理は、送信の通知と、送信らしいボタンのクリックで動く。画面を切り替えるだけのアプリでは、動かない場合がある。
- 日本の書き方（住所・電話・氏名）だけに対応している。

## 11. 2 回目の作業（2026-12-04、Opus 5.5）

### 11.1 3 行のまとめ

- 最新の main を取り込み、task の番号を 147 から 156 へ移した。main だけで全体の試験を流し、36 件の失敗が自動入力と無関係だと確かめた。
- 判定の弱い所を直した。前は、電話の組が 2 つあるフォームで、長さの上限が無い 6 つの箱と、関係の無い欄にまで、電話番号の全体が入っていた。
- PC の Chrome の拡張機能に「欄の下の候補」を足した（質問 7 の既定案）。送らずに離れたフォームの値は、聞かずに保存せず、確かめ待ちにする。

### 11.2 分かった事

- main に task 147（携帯と PC で動く小さい無検閲 LLM）が入っていた。開いている PR は 155 番まで使っていた（#188 が 153〜155）。だから 156 にした。
- main（ec110be0）だけで `npm test` を単独で流した結果: 5,978 件のうち失敗 36。内訳は D1 の履歴とバックアップ（`tests/migration-aliases.test.mjs`）24、MCP 5、`game-work-draft-ui`・`mr-pc-adapter`・`noah-eve-browser`・`noah-mac-runner`・`noah-operation-packs`・`undici-dependency-security` が 1 ずつ、入れ子の 1 件。ブランチでも同じ 36 件だけが失敗する。
- 電話の組の不具合: ラベルが「電話番号」の 3 つの箱と「携帯電話」の 3 つの箱が続くと、組の区切りが無く、どの箱にも番号の全体が入った。次の行のラベルの無い欄（`q_7`）にも入った。直した後は、2 つの組を 3 つずつに分け、`q_7` は空のまま。

| フォーム（`tests/fixtures/noah-autofill/groups-ja.html`） | 直す前 | 直した後 |
| --- | --- | --- |
| 電話番号の 3 つの箱 | 3 つとも `09000001234` | `090`・`0000`・`1234` |
| 携帯電話の 3 つの箱 | 3 つとも `09000001234` | `090`・`0000`・`1234` |
| 連絡のつく電話（1 つの欄） | `09000001234` | `09000001234` |
| 次の行のラベルの無い欄 | `09000001234` | 空のまま |

- 候補の細工: 候補をずっと板で隠しておき、ボタンを押し下げた瞬間に板を外すと、押した時だけは「見えている」。ブラウザの「見えているか」の知らせは最大 100ms 遅れる。だから、押した後 200ms 待ち、押す前から 300ms 以上続けて見えていた時だけ入れる形にした。直す前の作りに同じ試験を当てると入ってしまう事も確かめた。

### 11.3 やった事（コミット）

| コミット | 中身 |
| --- | --- |
| d65098dc | main の取り込み。task を 156 へ。追記型の文書は両側を残した。structure/04 の 2026-12-03 の行は、main の書き直し（3 分類）を採った |
| f32ce95f | 分かれた欄をラベルの変わり目で組に分ける。役割を決められない組には入れない。画面を読む部品が `joined`（前の欄と同じ行か）を渡す。入れる時の「全部か、入れないか」と覚える時の組み立てを、組ごとにした |
| e347fe60 | 拡張機能: 欄の下の候補（閉じた shadow root・本物のクリックだけ・透明化の細工で消える・重要な項目は送り先を見せて 0.9 秒後に押せる確かめ）。「次へ」のようなボタンも送った扱い。送らずに離れたフォームは全部を確かめ待ち。設定に候補の ON/OFF |
| 38243066 | 候補: 押した後に待って、続けて見えていた時だけ入れる。閉じる・入れないはすぐ動く。見出しが変わる所でも組を区切る |
| （この記録） | CHANGELOG・task 157・仕様・structure/04（`toolkits/noah-autofill-extension/` を書いた。`sky:check` が求める）・この章 |

### 11.4 確かめた結果（2026-12-04、この作業環境）

| 確かめ | 結果 |
| --- | --- |
| `node --experimental-strip-types --test tests/noah-autofill.test.mjs` | 15 件成功（新しい 3 件は、2 件が直す前のコードで失敗する事を確かめた） |
| `scripts/test-noah-autofill-browser.mjs` | 14 場面成功（390px・1280px。電話の組の場面を足した） |
| `scripts/test-noah-autofill-extension.mjs` | 6 場面成功（候補が出ても、前からの場面は変わらない） |
| `scripts/test-noah-autofill-inline.mjs`（新しい） | 10 の場面が成功。候補の中身をページから読めない・ページのクリックで入らない・390px で画面の内側・18 欄に入る・パスポートは確かめの後・出てすぐの確かめは受けない・透明にされたら消える・覆われていたら入らない（板を外すと入る）・押す直前の板・押した瞬間に板を外す細工・Esc・×・打ち始めたら消える・パスワードの欄に出ない・OFF で出ない・送らずに離れた 4 つの値は確かめ待ち・「次へ」で保存 |
| `npm test`（全体、ブランチだけで単独） | 5,993 件のうち成功 5,953、失敗 36、スキップ 4。失敗は main だけの時と同じ 36 件で、ほかの失敗は無い |
| `npm run typecheck`・`npm run lint:product` | 終了コード 0 |
| verify のほかの工程（1 つずつ実行） | 成功: private・project・repository・noah:screenless・version・schema・database・release・release:signing・baseline・avocado:r5・design・system:composition・llm:architecture・csv・sky（`toolkits/noah-autofill-extension/` を structure/04 に書いた後）・sky:launch・sky:a2a:workflow:positive・sky:agent-runtime・android:architecture・device-support・android:first-flash・shared・sdk:package・billing・operator-dock・test:fashion-brand-ops・test:avocado-mini-site（子パッケージの依存を入れた後）・test:public-preview・build・release:web-bundle・release:web-assets・test:api・mission・work・bot |
| main でも同じく失敗する工程 | `sky:a2a:workflow:test`（プロキシの警告）、`fashion:package:check`・`mcp:package:check`（保存してある ZIP が元のファイルと合わない）、`test:noah-coconala`（専用の Chrome で応募・納品する 1 件） |
| 実行していない物 | Safari・iPhone・Android の実機。実在のサイト |

再現の命令（`<PW>` は playwright-core の絶対パス。`npm --prefix toolkits/noah-coconala ci` の後なら省ける）:

```
NOAH_PLAYWRIGHT_PACKAGE=<PW> NOAH_CHROME_PATH=/usr/bin/google-chrome NOAH_TEST_OUTPUT=<OUT> node scripts/test-noah-autofill-inline.mjs
```

### 11.5 次にやる事（9 章を更新）

- 済み: 2（main だけの `npm test`）、3（main の取り込みと番号の確認）、6（欄を押した所に候補を出す）。
- 残り: 1（本人の回答を task 157 と structure/07 に書く。質問は 19 個に増えた）、4（登録情報の項目を増やす）、5（拡張機能と Noah のつなぎ。質問 19）、7（iPhone）、8（Android・RockstarOS）、9（ON/OFF と契約をサーバーとつなぐ）。
- 新しく分かった残り:
  - フォーム全体の試験ベクトル。今の共通の表（88 件）は 1 つの欄だけ。Swift・Kotlin に移す時に、組の分け方と住所の役割も同じ結果になるかを確かめる表が要る。
  - iframe の中の欄と、Web Components（shadow DOM）の中の欄は、読めない。
  - Safari では、候補が本当に見えているかをブラウザに確かめさせる仕組み（trackVisibility）が無い。見た目（透明・変形・フィルター）は確かめるが、押しても下へ通り抜ける板で覆う細工は見抜けない。Safari の拡張を作る時の課題。
  - ESTA の性別（ラジオボタン）と出生地（質問 17）。

### 11.6 判定の弱い所（10 章を更新）

- 直した: 電話の組が 2 つあると片方が止まれば両方止まる所。電話の欄の次にラベルの無い別の欄が続くと両方入れない所（画面を読む部品が行を渡す時）。画面を切り替えるだけのアプリでは覚えない所（確かめ待ちで覚える）。
- 残る: ラベルと `name` の食い違い。英語の「branch」「account number」。日本の書き方だけ。行を渡さない部品（Android など）では、同じ見出しの下のラベルの無い別の欄を、電話の続きと見る事がある。
