# Noah — 仕事の売り場ごとの決まりと、作れる物

2026-12-24 作成。本人の言葉:「ここならだけじゃない」（2026-12-24 16:57）。「ここなら」は、仕事の売り場の全部を指す（2026-12-22 の本人の説明）。

売り場の表は 1 つ（`lib/noah-hands.ts` の `NOAH_VENUES`）。Dove・クラウドの定期の検索・Mac の定期の検索が、同じ表を読む。売り場ごとに、募集の読み方（`read`・`readReady`）、応募の出し方（`send`）、決まりを確かめた結果（`terms`）、本人だけがする工程（`personOnly`）を持つ。

| `terms` | 意味 | 実際の出し方（`venueSendMode`） |
| --- | --- | --- |
| `allowed` | 表の出し方を許す文がある | 表の `send` のとおり |
| `silent` | 決まりを読んだ。応募を許す文も、禁じる文も無い | 本人が委任状で売り場の注意に同意していれば、本人の Mac が送る。同意が無ければ、本人が送る |
| `manual-only` | 機械の利用を禁じる文がある | いつも本人が送る |
| `unknown` | 決まりを読めていないか、読めた文だけでは決められない | いつも本人が送る（同意があっても） |

応募の出し方（`send`）は 4 つ。聞かずにクラウドから送る売り場（`api`）は、今は 0。

- **公式の口で、本人が 1 回押す**（`api-confirm`）: 本人が 1 件ずつ確かめて押すと、公式の口から送る。Upwork がこれに当たる。Noah には、まだ作っていない。

- **Mac が送る**（`owner-device`）: 本人の Mac が 1 件ずつ送る。今はココナラだけ（`send` は `owner-device`、`terms` は `silent`）。Mac が無い時は、下と同じになる。門と、箱へ入れる所（`lib/noah-hands-dispatch.ts`）は、同じ 1 つの関数（`lib/noah-hands-rule.ts` の `noahApplySendMode`）で送り方を決める。注意への同意が無いココナラの応募は、文を作り、「あなたが送る応募」の一覧に入れる（端末へは渡さない）。
- **本人が送る**（`owner-manual`）: Noah は募集を探して文を作る。本人が募集の頁を開いて送り、「送った」を押す。スマホだけで動く。Noah は売り場へ何も送らない。

2026-12-24 確認。表の本人確認は、初回登録と応募・取引時の追加確認を区別する。

| 売り場 | 応募・返信・納品と外部ツール | アカウントと本人確認 | 次に作れる物 |
| --- | --- | --- | --- |
| ココナラ | 利用規約第13条第2項第22号は、出品者のサービス等への自動応答を運営が認める場合に限定。応募・納品の一般的な自動化許可や、仕事向け公式 API は確認できない。 [利用規約](https://coconala.com/pages/terms_user) | アカウントの取扱いは規約に従う。本人確認ではスマートフォンで書類と顔を撮影する。 [本人確認](https://help.coconala.com/hc/ja/articles/218832717) | 既存の募集確認と本人の操作を維持。 |
| ランサーズ | 現行規約の検索表示で、営利目的等の二次利用と人為的高負荷を制限する文を確認。全文と一般利用者向け API の現行範囲は照合できず。 [利用規約](https://www.lancers.jp/help/terms) | 規約は ID 管理を定める。公的な書類と電話番号の確認がある。顔撮影の要否は未確認。 [公式ヘルプ](https://www.lancers.jp/faq/A1002/7) | 現行全文の照合後に、募集を読む範囲を決める。 |
| クラウドワークス | 公式ブログにある旧規約と AI ガイドから、自動応募・返信・納品を一律に許す根拠は確認できない。現行規約と公式 API の現行範囲は未確認。 [現行規約](https://crowdworks.jp/pages/agreement) [AI ガイド](https://blog.crowdworks.jp/archives/5811/) | 本人確認の仕組みがある。現行の詳細条件は要再確認。 [公式ヘルプ](https://crowdworks-help.zendesk.com/hc/ja/articles/5006077943838) | 既存の公開募集と本人による応募。 |
| Upwork | 未承認の自動操作を制限。審査済み API キーは認められた用途に限定。MCP の応募は本人確認を伴う。 [自動化](https://support.upwork.com/hc/en-us/articles/43342677368467-Use-bots-and-other-automation-properly) [MCP](https://www.upwork.com/ai/mcp) | キーの無断共有は禁止。応募等で本人確認を求められる場合、公的書類と短い通話または写真による照合がある。 [本人確認](https://support.upwork.com/hc/en-us/articles/360001176427-How-to-verify-your-identity-as-a-freelancer) | 公式接続で募集を読み、承認済み範囲で本人が提案を確認する。 |
| Mercor | 第2.2条は人間が通常のブラウザーで送れる量を超えるロボットアクセス等を制限。応募・返信の自動化許可と応募者向け API は確認できない。納品物は本人が作成し、承認済みツールだけを使う。評価で AI を使う場合は個別の指示に従う。 [利用規約](https://www.mercor.com/terms-of-service/) [評価](https://talent.docs.mercor.com/how-to/assessments) | アカウント作成後に電話を確認する。案件開始前等の本人確認では公的書類と自撮り動画が必要。 [アカウント](https://talent.docs.mercor.com/policies/account-security-conduct) [本人確認](https://talent.docs.mercor.com/how-to/id-verification) | 公開募集を扱える条件の確認から。 |
| @SOHO | 応募・返信・納品の自動化についての規定や公式 API は確認できない。第4条は得た情報の商業利用を制限する。 [利用規約](https://atsoho.com/legal/terms) | ID・パスワードの譲渡、貸与、共用は禁止。書類と顔を写した写真による本人確認は希望者向け。 [本人確認](https://atsoho.com/identity-verification) | 第4条に合う公開募集の閲覧用途を確認する。 |
| DOSKA | 同名の国内通販の規約は確認した。作業票が指す仕事の売り場は特定できず、5 項目とも未確認。 [同名通販の規約](https://www.doska.jp/view/page/terms) | 未確認。 | 対象サービスの公式 URL が特定できた時点で調査する。 |
| Fiverr | 承認済みアプリ向けの公式 REST API がある。公式 MCP は受信箱の読み取りと本人が確認した返信をサポート。応募・納品まで許す範囲は確認できない。 [公式 MCP](https://help.fiverr.com/hc/en-us/articles/53902507852561-Using-Fiverr-MCP-as-a-freelancer) [REST API](https://www.fiverr.com/docs) [利用規約](https://www.fiverr.com/legal-portal/legal-terms/terms-of-service) | 公式接続は本人のアカウント。新規の働き手の確認に、スマートフォンで身分証と自撮りを撮影する。 [本人確認](https://help.fiverr.com/hc/en-us/articles/6348992414097-Verifying-your-identity-as-a-new-freelancer) | MCP の返信下書きと、送信前の本人確認。 |

今の `terms`: ココナラは `silent`、Upwork は `allowed`（公式の口から、本人が 1 件ずつ確かめて出す形だけ）、Mercor は `manual-only`、ほかは `unknown`。読めた文は、表の `basis` に書いてある。

## 人が要る募集を外す所

どの売り場の募集も、選ぶ前に `lib/sky-gig-desk.ts` の `screenPosting` を通る。電話・面談と会議・顔出しと声・現地・居住地・資格・本人の体験談の 7 つの種類を、日本語と英語の言い回しで見る。売り場ごとには書かない。

受注の後で、こうした条件が出てきた時は、注文を `person_needed`（止めて本人に知らせる）にする。勝手に断らない。勝手に進めない。条件が消えたら、止める前の工程から続ける。相手が断ったら閉じる。（`lib/eve-revenue-trade.ts`・`scripts/eve-revenue-orders.mjs`）

## 登録

登録の手（`registration.start`）が聞かずに動くのは、表の `personOnly` が空の所だけ（今は Agentboard だけ）。ほかは動かさずに、手の記録に、登録情報から入る項目の名前と、今ある登録の画面へのリンクを出す。

## ほか

DOSKA は仕事の売り場ではない（[商業施設の通販](https://www.doska.jp/view/page/terms)）。対象から外す（表に入れない。`NOAH_ACCOUNTS` には、作業票 352 の手順 4 のとおり、名前だけある）。

売り場の印（`lib/noah-business.ts` の `NOAH_ACCOUNTS`。作業票 352）は、Upwork の自動の応募と返信を `forbids` にしている。表の `api-confirm` は、自動ではなく、本人が 1 件ずつ確かめて押す形だけを指す。応募は、本人が押すまで送らない（押して送る部品ができるまでは、「あなたが送る応募」の一覧に入れる）。印が `silent` の売り場（@SOHO・Fiverr・Mercor）も、表の `terms` が `unknown`・`manual-only` の間は、いつも本人が送る（表の方が厳しい時は、表に従う）。

Upwork の応募・返信に未承認ツールの制限を、Mercor の納品に本人制作の制限を反映した。Fiverr の印には公式接続口を記録した。現行の `auto.reply` は接続方法と送信直前の本人確認を区別できないため、Fiverr の MCP 対応は次の作業票で扱う。

## 次の作業票

### 公式接続口で募集と受信箱を読む

Upwork は承認済み API または公式 MCP の対象範囲で募集を読む。Fiverr は公式 MCP で本人の受信箱を読み、返信を下書きする。送る操作は、一件ごとの本人確認を既存の手に通せる構成を確認してから扱う。合成データで接続先の制限、未承認操作の拒否、確認前の送信 0 件を試す。

### 公開募集の閲覧範囲を確かめる

Mercor と @SOHO は公式文で許される公開リンクから調べる。読めるフィールド、利用目的、頻度、保存先を記録する。外部アカウントへの書き込みと、利用条件が不明なページの自動取得は保留する。
