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
