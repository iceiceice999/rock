# 271 Noah を、iPhone の上から呼ぶ（押して話す・ロック画面とダイナミックアイランドで見せる・共有で受ける）

> 2026-12-11 の注: この作業票は 2026-12-08 に書いた物で、その日は GitHub へ push できず main に入らなかった。番号を 195 から 271 へ変えた以外、本文は変えていない。始める前に、設計書の末尾の「2026-12-11 に足した事」を読む（拡張の「これ不便」・受け取り箱・「探して無い時に、その場で作る」との受け持ちの分け方が書いてある）。12-08 の後に main が進んでいるので、本文が挙げるファイルの行や名前が今と違う時は、今の main に合わせる。

2026-12-08。設計の正本は [docs/services/noah-agent-in-place.md](../../docs/services/noah-agent-in-place.md)。この文書は、Codex に渡す指示書です。task 270（PC の Chrome）とは独立しています。

## 0. 先に言っておく事（iPhone でできない事）

- iPhone は、他のアプリの画面を読めず、その上に自分の画面を重ねられない。この task は、それを破る作りにしない。
- 画面共有（ReplayKit のブロードキャスト）は、本人が毎回始める操作が要り、背景から自動では始められない（Apple の技術支援の回答、2026-12-08 に確認）。この task では**入れない**（設計書「本人に聞く事」の 3。既定案は「入れない」）。
- 他のアプリの上に出せる「見せる所」は、Live Activity（ダイナミックアイランドとロック画面）だけ。大きさ・更新・時間に決まりがある（設計書の表）。

## 1. この task で出来上がる物

既存の `toolkits/noah-ios-autofill`（XcodeGen の `project.yml`、iOS 18 以上）に、次の 3 つを足す。

| # | 物 | 何をするか |
| --- | --- | --- |
| 1 | Control（Controlセンター・ロック画面・アクションボタンの部品） | 押すと、Noah が「聞いています」の状態になり、不便を話せる。録音中は Live Activity を出す |
| 2 | Live Activity | 道具ごとの状態（入る前／作業中／入りました／入れませんでした）を、ダイナミックアイランドとロック画面に出す |
| 3 | 共有メニューの拡張（Share Extension） | 見ているアプリの「共有」から、リンクを Noah に渡す。渡すのは URL と題名だけ |

加えて、状態の部品（Swift の `Codable` の型）を `Native/Shared/` に置く。PC の `lib/noah-in-place-state.ts`（task 270）と**同じ遷移の決まり**にする（後戻りしない、`done` は `total` を超えない、見せかけの進み具合を作らない）。

## 2. 決まっている事（変えない）

- 押している間だけ聞く。常時は聞かない。
- 声の録音は残さない。文字起こしは、端末の中だけで行う（`SFSpeechRecognizer` の `requiresOnDeviceRecognition = true`。使えない言語・端末では、文字の入力に切り替える。外へ送らない）。
- 声や文の中身を、実行の承認に使わない。「作る」「頼む」は、アプリの画面で本人が別に押す。
- 他のアプリの画面・入力・通知を読まない。ユーザー補助・キーボードの全アクセスも使わない。
- 不便の文を、URL に載せない（アプリの中と App Group の共有領域で渡す）。
- 共有メニューで受けた物は、URL と題名だけ。ページの中身は取りにいかない。

## 3. 作る物

### 3.1 Control と音声

- `ControlWidget`（WidgetKit。iOS 18）で、`AppIntent` を実行するボタンを作る。Controlセンター・ロック画面・アクションボタンから選べる。
- 声を聞く入口は `AudioRecordingIntent`（iOS 18 以上）。**録音の間は Live Activity を出し続ける決まり**（出さないと録音が止まる）。そのため、開始のたびに Live Activity を作る。システムの録音の表示（オレンジの点）は消さない。
- ロック画面や背景から、Control だけで Live Activity の開始・録音が失敗する報告がある（フォーラム）。**失敗した時は、`OpenIntent` で Noah のアプリを開き、アプリの中の「押して話す」ボタンに落とす**。失敗を成功と見せない。実機で、ロック中・ロック解除後・他のアプリの上の 3 つの場合を確かめて、結果を記録に書く。
- 聞き終わったら、話から道を出す。`lib/eve-pain-intake.ts` は TypeScript なので、Swift 側では使えない。どちらか選んで、選んだ理由を PR 本文に書く。
  - A: 文字起こしの文を、アプリ内の `WKWebView`（または JavaScriptCore）で、esbuild で固めた `evePainPlan` に渡す。同じ入力で同じ結果になる事が、PC と同じ試験で確かめられる。
  - B: 文字起こしの文を、`avoado.si` の既存の道（`/noah/pain` の画面）に、**文を URL に載せずに**渡す。
  - 迷ったら A。通信が要らず、押している間だけ聞く決まりを守りやすい。

### 3.2 Live Activity

- `ActivityKit` の `ActivityAttributes` に、道具の行の一覧（名前・状態・今の 1 文・n/N）を入れる。**データは 4 KB 以内**（超えたら、行を減らして 1 行目に「他 n 件」を出す）。Live Activity 自身は通信できない。
- 見せ方:
  - ダイナミックアイランドの小さい形: 今の道具の名前と n/N。
  - 長押しで開く形、ロック画面: 道具ごとの行。状態は言葉と形で出す（色だけにしない）。
  - 「入りました」の瞬間は、システムが決める動きに任せる（Live Activity の中の動きは、システムが管理する）。独自の長い動きを作らない。
- 高さは 160 pt を超えると切られる。最大 8 時間（ロック画面は最大 12 時間）。終わったら必ず `end` する。作業が終わった後に出し続けない。
- 更新の手段:
  - アプリが生きている間は、アプリから更新する。
  - アプリが背景に入った後の更新は、ActivityKit のプッシュ（APNs）が要る。**リポジトリの `app/api/noah/push`（`lib/noah-push-server.ts`）は、Web プッシュ（VAPID）で、APNs の送り口ではない**。APNs のキーの発行・保管・本番での送信は、AGENTS.md §6（外部サービスとの契約・本番鍵）にあたるので、**この task では作らない**。
  - この task の v1: プッシュ無しで、アプリが生きている間（Control から開始した直後の短い間と、アプリを開いている間）だけ更新する。それ以降は、Live Activity の最後の状態に「Noah のアプリで見る」を出し、アプリを開くと全部の状態が見える。**ロック画面に、最新の進み具合が出ているように見せない**。
  - 次の task で、本人が許可したら、APNs を足す。PR 本文に「APNs を足す時の手順（送り口の候補・必要な物）」を 10 行以内で残す。

### 3.3 共有メニューの拡張

- `NSExtension`（`com.apple.share-services`）。受ける物は URL と、その題名だけ（`NSExtensionActivationRule` で、URL とテキストだけに絞る。画像・動画・ファイルは受けない）。
- 受けた物は、App Group `group.si.avoado.noah.autofill`（既存）の共有領域に置き、アプリを開いた時に「この画面を渡す」の候補に出す。**共有メニューの拡張から、Noah のアプリを直接開けない場合がある**（公式の説明は無く、フォーラムの回答のみ）。開けない場合は、拡張の中に「Noah のアプリを開くと見えます」と出して閉じる。実機で確かめ、結果を記録に書く。

### 3.4 `project.yml`

- 新しいターゲット: `NoahControl`（app-extension、WidgetKit。Control と Live Activity）、`NoahShare`（app-extension、Share）。アプリ本体の `dependencies` に `embed: true` で足す。`bundle id` は既存の形に合わせる（`si.avoado.noah.autofill.control`、`si.avoado.noah.autofill.share`）。
- アプリ本体の Info.plist に `NSSupportsLiveActivities: true`、`NSMicrophoneUsageDescription`、`NSSpeechRecognitionUsageDescription` を足す。説明文は日本語で、「押している間だけ聞きます。録音は残しません」と書く。
- Apple Developer 側（bundle ID・App Group・capability の登録）、署名、実機への入れ方は、本人が Xcode で行う。Codex は `.xcodeproj` を作る手順（`xcodegen generate`）が通る所まで。App Store への提出・TestFlight への配布は、AGENTS.md §6 の通り本人の許可が出るまでしない。

## 4. 試験と、完了の条件

Codex の環境には、Xcode と iPhone が無い場合がある。ある物だけを確かめ、無い物は「実機で確かめる手順」にして残す。**確かめていない物を、通ったと書かない。**

| 条件 | 確かめ方 |
| --- | --- |
| 状態の部品の遷移（後戻り・飛び越え・`done > total` が例外になる） | Swift の単体試験（`swift test` が動く環境なら）。動かない環境では、同じ遷移表を `tests/` に JSON で置き、PC の部品の試験と同じ表を読む |
| Live Activity のデータが 4 KB 以内 | 最大の行数（道具 8 つ、名前 30 字）で、`JSONEncoder` の出力の大きさを試験で測る |
| `project.yml` が通る | `xcodegen generate --spec toolkits/noah-ios-autofill/project.yml` |
| ビルドが通る | macOS と Xcode 16.4 のある環境で `xcodebuild`。無い環境では、手順だけを書く |
| 権限 | Info.plist に、マイクと音声認識の説明があり、ユーザー補助・キーボードの全アクセスの権限が無い |
| 実機（本人が行う） | ① Control から押して話せる（ロック中・解除後・他のアプリの上）。② 録音中、ダイナミックアイランドとロック画面に Live Activity が出て、システムの録音表示が消えない。③ 終わったら Live Activity が閉じる。④ 共有メニューで、Safari の URL が渡る。⑤ 録音が残っていない |

- `npm run verify` を通す（TypeScript 側に変更がある場合）。Swift 側だけの変更でも、`npm run verify` が壊れていない事を確かめる。

## 5. やらない事

- 画面共有（ReplayKit）。他のアプリの画面の読み取り。常時の録音。
- APNs の送り口と本番鍵（3.2 の通り）。
- App Store・TestFlight への提出、署名鍵の生成と保管、端末の購入・初期化（AGENTS.md §6）。
- Safari の拡張・自動入力の既存の動作を変える事。
- 見本の動き（時間で進む作り物）を、そのまま製品に入れる事。

## 6. 報告の形

PR 本文に、次を書く。

1. 作った物の一覧と、4 章の各条件の結果（コマンドと、通った・落ちた・動かせなかった）。
2. 3.1 の A・B のどちらを選んだか、その理由。
3. 実機で確かめる手順（本人用。5 行以内）と、確かめていない物の一覧。
4. APNs を足す時の手順（3.2）。
5. 未完了と、次の担当が再開するための手順。
