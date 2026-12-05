# Noah — どこでも自動入力（登録Agentの端末側）

- 本人が言う一言: 「Noahを使ってない時でも、登録情報を読み取って勝手に入れてほしい。どこで入力した情報も覚えてきてほしい」（2026-12-04）
- Goal: Noah の登録情報（氏名・住所・電話・口座・パスポートなど、本人が任意で入れた物）を、Noah の外の Web やアプリの入力欄へ本人の 1 操作で入れる。本人がよそで打った値を覚え、ブラウザごとに分かれた保存先を 1 つにまとめる。予算上限なし。要る権限は端末ごとの自動入力の許可。
- Eveがつなぐもの: 既存の[登録Agent](noah-registration-agent.md)の登録情報（`/api/noah/profile`）。新規Agentは作らない。端末側の部品（下の表）を登録Agentの入口として足す。
- AMCの工程: 1. 画面の欄を読む（端末） 2. 欄が求める物を判定する（`lib/noah-autofill-classify.ts`） 3. 入れる計画を作り、重要な項目は送り先と項目を本人に見せる（`lib/noah-autofill-plan.ts`） 4. 本人の操作で入れる 5. 本人が送ったフォームから覚える候補を作り、普通の項目は保存、重要な項目は本人に聞く。
- Jevの合格条件: 見えない欄への入力 0、パスワード・カード番号・認証コード・個人番号への入力と保存 0、本人が打った値の上書き 0、Agent が OFF の時の入力と保存 0、http の画面への重要な項目の入力 0、判定できない欄への入力 0（空のまま渡す）、本人以外（緊急連絡先・親・勤務先）の欄への入力 0。試験ベクトル（`tests/fixtures/noah-autofill/field-vectors.json`）の一致 100%。
- 出力先: スマホと PC の、本人が開いている入力欄。mii では画面に欄が出る場面だけ。
- Noah 自身の画面（avoado.si と、その下のホスト）では動かさない（2026-12-05、既定案・本人の確認待ち）。Noah の画面の欄は、保存した情報の再利用・「Appleで続ける」「Google で続ける」（[登録Agent](noah-registration-agent.md) の 2026-12-04 の節）・ブラウザの自動入力で埋める。同じ欄に 2 つの自動入力を重ねず、Noah の画面で打った値を Noah の保存とは別に覚えないため。拡張機能は、ページの側を動かさず（manifest の `exclude_matches`）、裏で動く部分も候補を出さない・入れない・覚えない（`lib/noah-autofill-plan.ts` の `autofillNoahOwnOrigin`）。ポップアップは「Noah の画面では使いません」と答える。
- Wallet: 既存の月額（eSIM の月 800 円。数字は候補）に含める。新しい課金型は作らない。契約が有効でない時と Agent が OFF の時は、入れない・覚えない。保存した情報の閲覧・書き出し・削除は、解約した後もできるようにする。
- hardware profile 依存: phone でも可（下の表のとおり、端末ごとにできる範囲が違う）。
- 失敗時: 判定できない欄・書き方が決まらない欄は空のまま残し、理由を本人に見せる（例: 「ローマ字の氏名を登録すると入ります」）。自動で送信はしない。
- 記録: 入れた日時・送り先の名前（ドメインかアプリ名）・項目の種類だけ。値そのものは記録に残さない。

## 端末ごとにできる事（2026-12-04 に一次資料で確認）

| 端末・場所 | フォーム全体に 1 操作で入れる | よそで打った値を覚える | 仕組み |
| --- | --- | --- | --- |
| Android（全部のアプリと Chrome） | できる | できる（OS が保存を知らせる） | OS の自動入力サービス。Chrome は 135 から他社の自動入力サービスに対応（住所・支払い情報を含む）。本人が Chrome の設定で「別のサービスで自動入力」を選ぶ（[Android Developers Blog](https://android-developers.googleblog.com/2024/10/chrome-3p-autofill-services.html)） |
| RockstarOS（自社の Android） | できる | できる | 上と同じ仕組みを、最初から入った既定のサービスにできる |
| iPhone の Safari | できる | できる（Safari の中だけ） | Safari の拡張機能（[Apple WWDC21](https://developer.apple.com/videos/play/wwdc2021/10104/)）。Noah のアプリに同梱する |
| iPhone のほかのアプリ・ほかのブラウザ | できない。欄を長押しして 1 項目ずつ入れる | できない | AutoFill の拡張が、どの入力欄にも文字を入れられる（iOS 18 以降。[Apple](https://developer.apple.com/documentation/authenticationservices/ascredentialproviderviewcontroller/prepareinterfaceforuserchoosingtexttoinsert())）。Apple は住所やパスポートを渡す口を他社に開いていない |
| PC のブラウザ | できる | できる | ブラウザの拡張機能（Chrome・Edge・Firefox・Safari） |

- iPhone では、ほかのアプリの画面を読む・監視する事は OS が許していない。「画面を見て覚える」は iPhone ではできない。代わりに、Safari の拡張と、Noah のアプリの中でのパスポートの読み取り（カメラ）で集める。
- Android で画面を読む仕組み（ユーザー補助）は使わない。Google Play は、補助の道具でないアプリに目立つ説明と同意を求め、自律的な操作を禁じている（[Google Play の方針](https://support.google.com/googleplay/android-developer/answer/10964491?hl=en)）。メッセージやパスワードまで読めてしまうので、OS の自動入力サービスだけを使う。
- iPhone の Chrome で拡張機能が動くという一次資料は、今回は見つけていない（未確認）。

## デスクトップChromeの登録情報（2026-12-05）

- Mac版Chromeは「自分のカードを読み込んで保存」を押すと、氏名・フリガナ・メール・電話番号・住所をその場で反映して、このChromeに保存する。空の項目は既存値を保つ。相棒との連携を有効にしている間は、相棒側の登録情報を自動入力に使う。
- Native Messagingを使い、macOSの連絡先へのアクセスを許可した端末だけで自分のカードを読み込む。ヘルパーはChrome拡張のIDを指定して `node toolkits/noah-autofill-extension/macos/install.mjs <拡張機能ID>` でユーザー領域に登録する。vCardを使う操作も設定に残す。
- Agent設定のJSON書き出しには自動入力の設定と接続状態を含める。登録情報の各値と相棒に接続する識別子は含めない。

- ChromeのNöahポップアップで、サイトごとに「登録欄を選ぶだけで自動入力」を選べる。選んだサイトでは本人が欄をクリックするかTabキーで移ったときに、普通の項目だけが入る。口座とパスポートは従来通り入力前に確認する。登録AgentがOFFの間は作動しない。

## 項目の段

| 段 | 項目 | 覚える時 | 入れる時 |
| --- | --- | --- | --- |
| 普通 | 氏名・カナ・ローマ字・メール・電話・郵便番号・住所・生年月日・会社名 | 新しい値は聞かずに保存（設定で変えられる）。保存済みと違う値は聞く | 本人の 1 操作 |
| 重要 | 口座（銀行名・支店・種別・番号・名義）、パスポート（番号・発行日・有効期限・発行国）、国籍 | 毎回、本人に確かめる | 送り先と項目を見せて、本人が確かめてから。https とアプリの画面だけ |
| 保存しない | パスワード、認証コード、カード番号・有効期限・セキュリティコード・名義、個人番号、秘密の質問 | 保存しない | 入れない |

- 保存済みと違う値を聞くのは、贈り物の送り先で自宅の住所を上書きしないため。
- パスワードは OS とブラウザのパスワード管理に任せる。Noah の登録情報にパスワードを保存しない既存の決まり（登録Agent）を変えない。

## 法律上の制限（弁護士の確認が要る。ここは調べた範囲の記録）

- 個人番号: 番号法 20 条は、決められた事務のほかで、他人の個人番号を集める・保管する事を禁じている（[個人情報保護委員会のガイドライン](https://www.ppc.go.jp/legal/policy/my_number_guideline_jigyosha/)）。同委員会の Q&A は、番号の入力を促すサービスを違反のおそれがあるとしている（[Q9-5](https://www.ppc.go.jp/files/pdf/guidelineqa_250401.pdf)）。運営が読める形で預かる事はできない。確認が済むまで「保存しない」の段に置く。
- パスポート番号と口座番号は個人情報。今の登録情報は運営の鍵（`NOAH_PROFILE_KEYS`）で暗号化しているので、運営が復号できる。重要な段は、本人の鍵で暗号化する方式（[task 104](../../codex/tasks/104-owner-key-encryption.md) の案 K）へ載せてから保存を始める。

## 相棒とChromeをつなぐ（2026-12-05）

1. 相棒のガチャ後の画面で、氏名・メール・電話番号・住所のうち使う項目を保存する。Safariでは「連絡先を自動入力」を使える。
2. PCで `node toolkits/noah-autofill-extension/build.mjs` を実行する。Chromeの拡張機能管理でデベロッパー モードをオンにし、「パッケージ化されていない拡張機能を読み込む」で `toolkits/noah-autofill-extension/dist` を選ぶ。拡張機能メニューに会社ロゴと「Nöah」が表示され、ピンで固定できる。
3. 同じChromeでNoahの本人の保存先を開く。拡張機能の設定で「Noahの相棒とつなぐ」を押し、自動入力をONにする。
4. 外部サイトの空欄で「Noah で入れる」を選ぶ。相棒が項目を判定し、対応する空欄をまとめて埋める。本人が内容を確認して送信する。

Chrome拡張は相棒とつないだ本人の保存先を照合し、候補の表示と入力のたびに既存の同意・再利用・停止の状態を確かめる。取得するのは氏名・メール・電話番号・住所。拡張に登録情報を複製せず、連携中に外部サイトで打った値は保存しない。テストは合成のNoah応答と外部サイトで行った。iOSとAndroidの手順は下記。

## 相棒をiPhoneで使う（2026-12-05）

- アプリ「Nöah」にSafari Web ExtensionとiOS AutoFill Credential Provider Extensionを同梱する。iOS 18以降。Safariで相棒の画面を開き、機能拡張の「Nöah」を選んで中央のロゴを押す。iOSの自動入力設定でも「Nöah」を選ぶ。
- Safariの外部HTTPSサイトは、ページメニューの「Noahで入れる」で、現在のフォームの対応する空欄を入力する。アプリは入力欄の「自動入力」からNöahを選び、1項目ずつ挿入する。
- Safariの本人セッションから発行した7日間有効の連携情報をiOSの保護された共有領域に保存する。端末に連絡先の控えを置かず、入力の都度Noahから氏名・住所・メール・電話番号を取得する。連携解除、期限切れ、再利用の停止で入力を止める。
- [Xcodeでのビルドと設定](../../toolkits/noah-ios-autofill/README.md)。

## 相棒をAndroidで使う（2026-12-05）

NoahのAndroidアプリ内の保存先で相棒に氏名・メール・電話番号・住所を保存し、Androidの自動入力でNoahを選ぶ。対応するアプリとHTTPSサイトの空欄で、Noahの候補を押し、入力先と項目を確認して一項目ずつ入れる。7日間の連携情報はAndroid Keystoreの鍵で保護し、再利用の許可を入力時に確認する。

Pixel 10のVanadiumと別パッケージのネイティブ試験フォームで入力を確認した。[ビルドと端末での設定](../../toolkits/noah-android-autofill/README.md)。

## 2026-12-04 時点の記録

- ある: 項目の判定・入れる計画・覚える計画（純関数）と、ブラウザの画面を読む・書く部品（`lib/noah-autofill-*.ts`）。分かれた欄（電話 3 つ・郵便番号 2 つ・年月日・姓名）は、ラベルの変わり目と「前の欄と同じ行か」で組に分け、組ごとに全部入れるか入れないかを決める。単体試験 14 件と、本物の Chrome での確認（`scripts/test-noah-autofill-browser.mjs`、390px・1280px）。値は全部、作り物。
- 試作がある: PC の Chrome の拡張機能（`toolkits/noah-autofill-extension/`。Noah とは通信しない。重要な項目はメモリだけに置く）。入れられる空の欄を押すと、欄の下に「Noah で入れる」が出る（閉じた shadow root・本物のクリックだけ・透明化や覆いの細工があると入れない・重要な項目は送り先を見せて少し待ってから押す確かめ）。送らずに離れたフォームの値は、全部を確かめ待ちにする。試験は `scripts/test-noah-autofill-extension.mjs`（6 場面）と `scripts/test-noah-autofill-inline.mjs`（8 場面）。調べた事と続きの手順は[引き継ぎの報告書](../noah/autofill-everywhere-handover.md)。
- 無い: iPhone と Android に入れる部品（Safari の拡張・iOS の AutoFill 拡張・Android のサービス）、登録情報を端末へ渡す API、重要な段の保存先、ON/OFF と契約の確認をサーバーとつなぐ所。本人の回答（[task 157](../../codex/tasks/157-noah-autofill-everywhere.md) の質問）の後に作る。
- 登録情報の項目を増やす変更（姓と名を分ける・郵便番号・パスポートなど）は、まだ `lib/noah-profile-contract.ts` に入れていない。今の 1 行の氏名・住所は `vaultFromProfileFields` が読み替える。
