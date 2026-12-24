# 353　Eveが次の仕事を作り続ける

Eveは入力にある仕事のIDと進捗を照合する。担当、必要な入力、成果物、合格条件を先に固定する。モデルに決定を任せるのは不足する文章だけ。同じIDは一度だけ扱う。内容が矛盾したら保留する。応募、契約、入金処理はしない。

## 運営アカウントのクラウド

[Eveの仕事案](https://avoado.si/noah/engineering?starter=work-planner)で「公開募集から仕事を作り続ける・運営用」を開く。[運転画面](https://avoado.si/eye/operations)で登録スキルと再利用の設定、専用Agentの接続を確認する。公開募集の取得元は既存のココナラ。どちらのモードも結果は運転画面に直近10件を表示する。

- 「仕事案だけを作り続ける」は登録スキルと募集条件から本人が確認する仕事案を作る。LLMの呼び出しは0回。
- 「試作も作る」は新しい募集の試作を1件ずつ行い、内容に不足があれば修正を1回まで行う。処理中は保存した実行番号で結果だけを確認する。応答が不明なまま自動で発注し直さない。
- 約15分ごとの探索、実行中は1分ごとの照会。既存の署名付き定期実行、本人、権限、接続、計算枠の確認を使う。停止後の再開でも履歴を引き継ぐ。受付後に停止しても進行中の試作は終了することがある。推論の試行は送信前に記録し、未受付が確定した分を戻す。料金や確定利用量ではない。

## 本人のMac

`node scripts/eve-next-work.mjs` が1回分。Macの本人用フォルダ `~/Library/Application Support/Noah/eve-next-work/` で、提案を `次の仕事.txt`、状態を `status.json`、再実行を防ぐ履歴を `proposals.sqlite` に保存する。端末を開いていなくてもログイン中は定期実行できる。スリープ中と電源オフの間は停止する。

既存の検索が保存した `avokado-orders/last-run.json` から、2時間以内の開発募集の番号と人数を使い、条件を確かめる仕事を作る。進行中・完了・保留・見送り済みを除く。応募や他のサービスへの接続を始めない。まだ来ていない検索結果は取得待ちにする。

本人の追加の仕事は同じフォルダの `inbox.json` に下の形式で置ける。入力の先頭を優先し、1回最大3件。reasonがあればモデル不要。ない場合だけ通常の端末内モデルで根拠の一文を補い、本人が確認する。担当や成果物は変えさせない。重複を避けるため仕事のIDは別の仕事に再利用しない。

```json
{
  "goal": "会議の決定を整理する",
  "incoming": [
    {"id":"meeting-01","description":"担当と期限を整理","owner":"本人","input":"公開用メモ","output":"担当と期限の表","acceptance":"メモと一致し、不明な期限は未定と書く","reason":"新しいメモがある"}
  ],
  "active": [],
  "done": []
}
```

停止は本人用フォルダに空の `STOP` ファイルを置く。再開する時は名前を変える。実行中に停止、入力の変更、モデル異常があった仕事は確認待ちのまま再送しない。確認後に新しい仕事として明示する場合だけ別のIDを使う。

## 端末で確かめたこと

- 2026-12-25 04時45分（日本時間）、本人用のLaunchAgent `si.avokado.eve-next-work` を登録した。ログイン時と900秒ごとに上のフォルダの `worker.mjs` を1回実行する。既存の検索の設定や頻度は変更していない。初回と手動の再起動は正常終了。どちらも取得待ち0、該当する新着0、モデル呼び出し0だった。状態は `launchctl print "gui/$(id -u)/si.avokado.eve-next-work"` で確認できる。
- 端末の実行ファイルはこの版の `scripts/eve-next-work.mjs` と依存する処理をesbuildでまとめたもの。更新時はリポジトリ直下で次のコマンドを実行し、テスト用のホームで動作を確認してから交換する。リポジトリの更新だけで実行中の版は変わらない。

```sh
node_modules/.bin/esbuild scripts/eve-next-work.mjs --bundle --platform=node --format=esm --define:import.meta.main=false --footer:js='if (import.meta.main) await runNextWork();' --outfile=/private/tmp/eve-next-work-test.mjs
HOME="$(mktemp -d)" node /private/tmp/eve-next-work-test.mjs
```

- 別の一時フォルダで架空の募集2件を渡した。進行中を除き、根拠が足りない1件だけに端末内の `qwen3:4b` を使った。1周目は提案1・推論1、同じ入力の2周目は提案0・推論0。自作部分は候補の絞り込み、推論の要否の判断と結果の検査。学習実験中の小型モデルは使っていない。
- `node --test tests/eve-next-work.test.mjs tests/eve-revenue-cloud.test.mjs tests/eve-operation*.test.mjs` は21件合格。ローカルのChromiumで運営用APIを模擬し、設計例からの遷移、仕事案だけの開始、結果と元の募集へのリンクを確認。幅390px、1280pxで停止時と運転時のはみ出しと44px未満の操作箇所は0件。
