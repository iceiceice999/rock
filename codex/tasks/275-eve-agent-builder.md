# 275 Eve の子エージェントを作る Codex エージェント

Codex で「`eve-agent-builder` を使って、会議のたびに宿題を拾い直す手間を減らしたい。手元には会議メモがある」と依頼する。Eve は負が消えた証拠を決め、負の台帳に通った道があれば再利用する。手持ちの素材・使える部品・証拠・費用から道を選び、試運転で実費と本人の分数を測る。残った手間が次の候補になる。[Agent Engineering の決まり](../../docs/services/agent-engineering-rules.md#3-公式を導く)

部品が足りないときは、目的・入出力・制約・評価例を `eve-agent-rules/1` の設計票にして既存の Eve ビルドに渡す。本人用 Noah Agent の ZIP と未計測のモデル候補が得られる。

```sh
node scripts/eve-agent-builder.mjs --rules examples/eve-agent-engineering/meeting-actions.json meeting-actions.zip
```

組み合わせを作る場合は [Noah の遺伝子の式](../../docs/noah/agent-genome.md#3-記録遺伝子) で、親の版、継承した工程、眠った工程を記録する。

下書きの JSON 単体がある場合は、リポジトリのルートで実行する。

```sh
node scripts/eve-agent-builder.mjs draft.json
node scripts/eve-agent-builder.mjs draft-v2.json draft-v1.json
```

登録済みの親は自動で読み込む。ローカルにしかない親と、それぞれの前の版は第 2 引数以降に渡す。出力の `combination` が子の組み合わせ、`genome` が親の版と hash・働く単位・眠る単位を含む記録。次の版を作るときは `combination` を単体で保存した JSON を使う。 `structuralCheck` は既存の構造検査の結果。利用開始に必要な Jev の判定は既存の経路に引き継ぐ。

## 確かめる点

- 登録済みの親を基に子を作り、同じ下書きから同じ hash を得る。
- 既存の工程を差し替え、前の工程を眠っている単位として記録する。
- 親の版が見つからない場合と既存版の重複を検出する。
- `npm run bot:check` と、既存の遺伝子・系統の試験を通す。

対象試験は `node --test tests/eve-agent-builder.test.mjs tests/eve-agent-lineage.test.mjs tests/noah-genome*.test.mjs` の 33 件。レントラックスの版 2 を親にする新規作成、版の更新、親の欠落、重複を合成データで確認した。別の Codex セッションから役割を呼び出し、登録済みの親の参照とコマンドを返すことも確認した。

2026-12-13 の修正で、既存の設計票から会議メモ用の Agent を ZIP にできること、モデルを未計測と返すこと、既存 ZIP を保全することを検証した。作成・選定規則・系統の対象試験は 51 件。
