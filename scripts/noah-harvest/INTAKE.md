# 取り込み手順

Noah の仕入れは3つの口から入る。すべて読み取り専用で、取り込んだコードは実行しない。
検査ゲートを通った物だけがカタログに載る。

## 1. 公開/アクセス可能なリポジトリ(HuggingFace・GitHub)

索引はされているが埋もれているもの(gated モデル、限定公開リポジトリ)を自動で拾う。

```bash
# 一次スクリーニング(カード/READMEだけを見て明らかな悪性を落とす)
python -m harvest.cli scan --source huggingface --search agent --gated-only
python -m harvest.cli scan --source github --query "mcp agent"

# 二段階で登録まで(一次通過→本体を取り寄せて全ファイル再検査→通れば登録)
python -m harvest.cli harvest --source github --query "mcp agent" \
    --domain development --deep
```

GitHub の限定公開を本人の権限で読むには、環境変数 `GITHUB_TOKEN` を設定する。

一次は「安く明らかな悪性を落とす」段、`--deep` は「本体まで見て最終判定する」段。
カードがきれいでも本体に窃取コードが入っている、という取りこぼしは `--deep` で捕まえる。

## 2. コミュニティ配布(Discord・Telegram 等で手に入れたもの)

自動では索引できないので、手でダウンロードして取り込む。zip でもフォルダでもよい。

```bash
# zip を local 源が読める形(1エージェント=1サブフォルダ)に安全展開する
python -m harvest.cli intake --zip bundle.zip --dest staged

# zip 全体が1つのエージェントなら
python -m harvest.cli intake --zip myagent.zip --dest staged --single

# 展開したフォルダを検査して登録
python -m harvest.cli harvest --source local --path staged \
    --domain development --deep
```

`intake` は zip slip(`..` や絶対パスで外へ書き出す攻撃)を弾く。展開するだけで実行はしない。

すでにフォルダで手元にあるなら、`intake` を飛ばして直接:

```bash
python -m harvest.cli harvest --source local --path <そのフォルダ> --domain development
```

## 取り込んだ後

```bash
# Noah 本体が読むカタログ形式に書き出す
python -m harvest.cli export --registry <カタログ> --out noah_catalog.json

# 系統樹(親→子)をHTMLで見る
python -m harvest.cli viz --registry <カタログ> --out lineage.html
```

## 判定の意味

- `accept` … 検査を通った。カタログに登録される。
- `review` … 怪しい点がある(ライセンス不明、説明文中の実行コマンド等)。人の確認に回す。自動では通さない。
- `reject` … 致命的な兆候(窃取・破壊・明確な悪性目的・他人の秘密鍵)。登録しない。

## 審査したAgentをNoahの紹介に渡す

運営が取得した公開の配布物を、候補ごとに一つのフォルダへ置く。公開ウェブ・コミュニティ・公開Tor v3 の出どころから入った候補を同じ形で審査する。マニフェストと承認は候補フォルダの外で運営が作る。配布された `meta.json` は承認として読まない。

```json
{
  "schema": "noah-harvest-drops/1",
  "candidates": [{
    "folder": "csv-helper",
    "origin": {"kind": "public", "url": "https://example.org/catalog/csv-helper"},
    "project": "https://example.org/tools/csv-helper",
    "evidence": "https://example.org/tools/csv-helper/about",
    "observedAt": "2026-12-05T08:00:00Z",
    "name": "CSV Helper",
    "maker": "Example",
    "license": "MIT",
    "summaryJa": "CSVを整形する。"
  }]
}
```

`origin.kind` は `public`・`community`・`onion`。最後の種類には提供元が公開した正しいTor v3 URLを使う。 `project` と `evidence` は、いずれも提供元を確認できる公開HTTPSのURL。実際に審査する時は例のURLと日時を観測値に置き換える。候補フォルダにはライセンス本文を置く。固定した上流のGitコミットまたは成果物のSHA-256がある場合は、`sourceRevision` に記録する。これは審査と版の照合用で、公開カードのURLには含めない。 共用リポジトリに複数のAgentがある場合は、`project` に対象だけを識別できる公式パッケージのURLを、`evidence` に検査した上流版のURLを置く。

```bash
python -m harvest.cli review-drops --manifest /path/to/candidates.json --path /path/to/staged
```

提供元・ライセンスと掲載の権利を確認し、静的検査が `accept` の版に承認を記録する。 `reviewDigest` は先のコマンドの結果、 `reviewedAt` は実際の審査時刻をUTCで書く。

```json
{
  "schema": "noah-harvest-approvals/1",
  "approvals": [{
    "reviewDigest": "<検査結果の64桁SHA-256>",
    "decision": "approve",
    "rightsConfirmed": true,
    "reviewedAt": "2026-12-05T08:15:00Z",
    "reviewer": "審査担当"
  }]
}
```

```bash
python -m harvest.cli review-drops --manifest /path/to/candidates.json \
  --path /path/to/staged --approvals /path/to/approvals.json \
  --scout-out /path/to/new-harvest-leads.json
```

公開用のJSONだけを `data/noah-scout/harvest-leads.json` として審査のうえmainへ入れる。既存の収集機が「Noahが読んだ」の紹介に合流させる。候補本体、観測元のTor URL、審査用マニフェストは手元に置く。撤回する時は `decision` を `withdraw` に変えて同じ公開ファイルを再作成する。全件撤回なら、有効な空の `leads` を反映する。
