# 275 Eve の子エージェントを作る Codex エージェント

Codex で「`eve-agent-builder` を使って、既存の Agent を元に〇〇する Agent を作って」と依頼する。子の組み合わせを Eve の既存形式で作り、Noah の遺伝子の式で継承を記録する。作る判断は [エージェントエンジニアリングの決まりの 8〜9 章](../../docs/services/agent-engineering-rules.md#8-生む決まりエージェントがエージェントを生む) に、継承は [遺伝子の設計の 3 章](../../docs/noah/agent-genome.md#3-記録遺伝子) に従う。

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
