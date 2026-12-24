# 318　月70万円の目標とCardputer ADVの案件準備

2026-12-21　[案件別の運転](../../docs/structure/04-eve-noa-amc-sky.md#monthly-orders) ・ [接続・検収・着金](275-eve-agent-builder.md#revenue-run) ・ [本体の操作と停止](../../systems/rock-star-os/targets/avocado-mini/noah-lite/README.md#local-work)

## 読み方

目標はMacとマイコンで一つ。日本時間の当月に照合した銀行着金から確定直接費を引く。未接続時の実額・残額は null。接続後も対象台帳以外の残高は含めない。見積もり、応募、仮払い、下書きの件数は着金に足さない。

- 商品名とコピーを10点で8万円とする仮説では手数料22%、修正の予備10%、作業・確認費1,160円/点、受注対応と営業3,000円/件を引く。残り39,800円/件で18件。受注率10%を仮定すると提案180件、営業と確認78時間。税・固定費は別。明示された点数を超える提案は作らない。実需・受注率・月内着金は未検証。
- 開発・業務自動化は個別見積用に分ける。最新100件の公開番号と表示予算・応募人数・参照先・取得時刻を記録する。担当が範囲・費用・利用条件と最新の受付状態を確認する。文章の見積もりや自動応募には入れない。
- Macが起きている間の公開検索は既存の LaunchAgent `si.avokado.eve-order-search` 1本。前の作業場所から依存のfflateがなくなり停止していた。旧設定を退避し、本人専用の実行用コピーと `--cardputer` に切替。6時間ごとから1時間ごとに変更した。ログイン時にも実行する。自動応募・支払は無効。クラウド常駐は行わない。

## 確認と再開

Macの `~/Library/Application Support/Noah/avokado-orders` 内の monthly.txt、last-run.json と必要に応じ development.json を読む。STOP を置けば次回から停止。取り除くと次の定期検索で再開する。本体は別にSで停止する。時刻を確認し、前回の記録を今回分と混同しない。

```sh
node scripts/eve-revenue-run.mjs --status
launchctl print "gui/$(id -u)/si.avokado.eve-order-search"
# 検証後の再配置時のみ。表示された新しいディレクトリに実行用コピーを作る。
node scripts/eve-revenue-package.mjs "$HOME/Library/Application Support/Noah/avokado-orders"
```

Node 26とlockfileの依存が必要。実行用コピーは起動時の依存、登録確認とUSBの処理を収録。独立プロセスで読込を検査する。専用接続や実取引の初期化にはソース側の手順を使う。旧plistは更新時に退避。設定を戻す場合は同じジョブを停止し、戻す実行先の依存と引数を確認してから再登録する。

本体の仕事画面でJを押すと試算が切り替わる。USBは待機中の登録済み端末へ、今回の新規候補から最大1件の分類と数値だけを送る。再照会は `node scripts/eve-revenue-cardputer.mjs <公開募集番号>`。配信失敗でMacの台帳を失わない。本体の停止時、接続中の別アプリ、締切当日、金額・応募人数が不明なときは転送を見送る。開発の表示はRAM上で1件限り。自動的な再送はしない。

## 検証記録

- 12月21日05時54分 JSTの更新後、定期検索の初回終了は0。公開一覧40件から新規提案0件、開発の見積候補0件。受注、送信、納品は0件。本人専用Chromeの終了済みプロセスの古いロックを退避。読取専用の接続確認でログインが必要。取引用の署名元も未登録。本人確認・口座状態・着金額は不明。秘密鍵を準備端末へ渡さない。
- 登録済みCardputer ADVの全8MiBを本人用フォルダに退避し、再読出しとの一致を確認。区画表と旧アプリを照合し、許可されたアプリ領域だけを更新。全域読戻しで書込セクター外は元の退避と一致。アプリのSHA-256は `7bbf41a964971d7aa046081a5b6d3c702e192fd9adcb6a5e10efc592cb8cebb0`。再起動で元の下書きを確認。WORK PLANは10、8、1点の試算がMacと一致。公開中の開発案件をUSBへ渡し、応募過多でSKIP。実機の画面目視・電池運転・Wi-Fi単独取得は未確認。登録先Wi-Fiの検出は0件。
- `node --test tests/eve-revenue-*.test.mjs tests/eve-reinvestment.test.mjs` 69件、noah-liteで `python3 -B tests/work_report_test.py` 3件、`c++ -std=c++17 -Itests tests/work.cpp -lz -o /tmp/eve-work && /tmp/eve-work`、`pio run -e esp32s3` が成功。独立検収の指摘を受け、商品点数の範囲と人数不明、AI禁止表現、開発の誤判定、USBでの重複と低予算の判定を修正。
- `npm run verify` は初回に追加試験のlintを修正。再試行で型・lint・設計に合格、全体8,289件中8,282件合格、6件省略、既存の計算端末のHTTP試験1件が失敗。単独の `node --test tests/noah-compute-pool-runner.test.mjs` でも電池駆動と判定して3台が参加を拒否。電源条件は変更していない。後から追加したCSV候補と履歴の検査は関連試験を再実行した。
- 全体試験以降の17コマンドを分割して実行し、パッケージ、課金の模擬試験、Webビルド、配布物、ローカルAPI、運用検査がすべて成功。本番Webの変更・公開はなし。

<a id="unattended"></a>

## 2026-12-25　携帯やMacを操作しない間の運転

**端末を閉じている間**は個人用のクラウドタスク「Eveの在宅案件選定と試作」が公開募集の選定、試作、応募文の下書きを行う。日本時間の6時15分、12時15分、18時15分、23時15分を目安に確認する。該当する新規案件がある時だけ本人に結果を残す。タスクはMacの台帳や売り場のログイン状態にアクセスしない。下書きの自動転送はない。止める場合はクラウドタスクを一時停止する。

**本人のMacが起きている間**は、既存の定期検索を1時間に1度の `node scripts/eve-revenue-run.mjs --unattended` に切り替えられる。新たな常駐処理を重ねない。ココナラの公開募集を読み、生成AIの利用が認められ、対象の納品物と条件が合うものを試作する。本人の参加や広告運用を伴う仕事、成果報酬、旧版の未確認提案は送信しない。接続できない場合も公開情報の処理と署名済みの着金照合は継続する。見積額は収入に計上しない。

- 記録と停止は従来と同じ。本人専用フォルダの `monthly.txt` に保留の理由、`last-run.json` に最終実行と接続結果を保存する。`STOP` があれば次の処理と新規の送信を止める。手動の確認に戻す時は定期検索の引数を `--cardputer` に戻す。クラウドタスクには別の停止操作が必要。
- 初期設定では外部送信は無効。[取引接続](275-eve-agent-builder.md#noah-connection)の本人名義、出品者の一致、本人確認と受取口座、4発行元、`scheduled: true` が必要。認証や発行元の登録を自動化しない。各工程の署名を発行する外部システムが必要で、実行側に発行用秘密鍵を置かない。
- `node scripts/eve-revenue-package.mjs <本人専用の親ディレクトリ>` で再配置できる。Node 26、ルートと `toolkits/noah-coconala` の固定版の依存が必要。実行用コピーの `coconala-login.command` は本人専用のChromeを開き、`connection.command` は接続状態のみ照会する。別のNoahクラウド機能の確認は `cloud-status.command`。画面を開かずに1回だけ調べる時は `node scripts/eve-revenue-loop.mjs cloud-probe`。本人認証が切れている時も待機せず終了する。ログインしただけで応募は送られない。

### 自動で納品してよい条件

[従来の署名対象と照合](275-eve-agent-builder.md#revenue-run)に加え、本人名義の自動運転では応募と納品の両方のBroker署名に `unattended: true` を求める。標準は人の検収を伴う。**商品1点の商品名2案・コピー1本**だけは、次の条件がすべて揃えば人の検収を挟まず進められる。商標・競合調査は扱わない。

1. 応募文に自動制作・検査・納品を明記する。応募時のBrokerの署名対象を固定する。応募、注文、独立検収、納品の4つの署名済み記録に同じ `reviewPolicy: "copy-review/1"` が必要。
2. 売り場の署名済み注文で購入者の同意 `buyerApprovedAutomatedReview: true` と `humanReviewRequired: false` を照合する。金額、仮払い、素材の利用権と生成AIの許可も必要。
3. 制作側と独立したJevの署名に `pass`、`independent`、`contentChecked`、`rightsChecked`、`scopeChecked` がすべてtrue、`humanReviewed` がfalseと記録されていること。品目、文字数、主題語を再確認する。形式検査だけでは合格にしない。許可や原本が変わった時は保留する。
4. 納品前に元の応募、注文、検収、納品の署名を再照合する。送信結果が不明な時は再送しない。購入者の受領とWalletの着金・直接費の確定を別々に待つ。

### 確認記録

`node --test tests/eve-revenue-*.test.mjs tests/eve-reinvestment.test.mjs toolkits/noah-coconala/test/*.test.mjs` は96件成功。合成の署名で自動運転の入口から応募、制作、独立検収、納品、受領、入金までを検査。途中の停止と再開、署名の撤回、二重送信と重複計上の防止を含む。

Macの定期実行を切り替え、04:32と04:36 JSTの2回とも終了コード0。公開一覧40件、新規0件、既存の提案1件保留。本人用の取引接続はサインインと署名元登録待ち。実際の送信・入金・利益の増加は未確認。個人用クラウドタスクは設定の有効化まで確認。Noahの運営本人用クラウドはサインイン待ち。

全体の `npm run verify` はMacの共有計算試験（`tests/noah-compute-pool-runner.test.mjs` の実プロセス3台のHTTP試験）が電池駆動を検知して参加を拒否。単独再実行でも同じ結果。電源判定と試験は保持。OpenSSL 3をPATHの先頭に置き、固定版の依存を入れて型・lintを検査した。年表、地図、設計の検査は成功。

[新着の判定](353-eve-next-work.md)を含むmainの `9635aef413c` を統合し、上記に `tests/eve-next-work.test.mjs` を加えた105件が成功。Macで全体試験より後の17項目を分割して実行し、配布物、課金の模擬試験、ビルド、Web資産640参照、仕事API 1,918項目、CSVと運用の検査まで成功。実行用コピーの収益処理13ファイルとコミットの一致を確認。

[Linuxの全体検証](https://github.com/iceiceice999/rock/actions/runs/51654600690)は `f1667fbec95` で成功。統合後の案件運転のスクリプト7本と取引試験は検証時と同一。統合後に `npm run typecheck`、`npm run lint:product`、設計、地図、年表の検査も成功した。
