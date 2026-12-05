# noah-harvest

Noah の仕入れパイプライン。**表（公開ウェブ）に出ていない埋もれた合法エージェントを集め、安全・品質の試験ゲートに通し、通った物だけを系統付きで Noah カタログに登録する**ための仕組み。

ダークウェブのクローラーではない。ダークウェブを機械で漁ると、拾える物の大半が違法マーケット・盗難データ・悪性LLM（WormGPT系）で、まともな1個と見分けられず、Noah にそれらを混ぜて配ることになる。だからこの仕組みは、埋もれているが**合法で、索引はされていない**供給源だけを対象にする。

## 何を解決するか

Noah の仕入れを「検索エンジンに出てこない所」まで広げたい。その"隠れた供給"は実在するが、ダークウェブではなくここにある:

- **gated な HuggingFace モデル／Space**（申請して入るもの）
- **限定公開・組織内の GitHub リポジトリ**（本人が共有してくれる範囲）
- **Discord・Telegram 等のコミュニティで配布されているもの**（手動でローカルに落としてから投入）

これらを自動で集め → 検査で毒を落とし → 系統を付けて登録する。

## 流れ

```
仕入れ口(Source)         ゲート(Gate)                    レジストリ(Registry)
  ローカルフォルダ         悪性コード兆候 ─┐
  HuggingFace Hub    ──→   プロンプト注入 ─┤               通ったものだけ
  GitHub                  危険な能力   ─┼─→ 総合判定 ──→   系統(親子)付きで
  (コミュニティ配布)        ライセンス   ─┤   accept/          Noah カタログ(JSON)
                          秘密情報     ─┤   reject/review     に登録
                          品質         ─┘
```

**候補のコードは絶対に実行しない。** ゲートは静的走査（ファイルを読んでパターンを探す）だけで判定する。実行して動作を見る動的検査は、サンドボックス隔離を別途入れるまで行わない。

## 二段階の検査

仕入れは2段。一次は安く明らかな悪性を落とす段、深い走査は本体まで見て最終判定する段。

1. **一次スクリーニング** … カード/READMEだけを見る。明らかな悪性(窃取・破壊・WormGPT系)を安く落とす。
2. **深い走査**(`--deep`) … 一次を通ったものの本体を取り寄せ、全ファイルをゲートにかけ直す。カードはきれいでも本体に窃取コードが入っている、という取りこぼしをここで捕まえる。

## 使い方（リポジトリ内）

コマンドはこのフォルダ（`scripts/noah-harvest`）の中から `python3 -m harvest.cli` で呼ぶ。
標準ライブラリだけで動く。実ネットの仕入れ（`huggingface`・`github`）には `requests` があると速い
（無ければ `urllib` にフォールバックする）。

```bash
cd scripts/noah-harvest

# ネット不要。フィクスチャで一連の流れを見る
python3 demo/run_demo.py

# 検査だけ(登録しない)
python3 -m harvest.cli scan --source github --query "mcp agent"

# 二段階で登録まで(一次通過→本体を取り寄せて全ファイル再検査→通れば登録)
python3 -m harvest.cli harvest --source github --query "mcp agent" --domain development --deep

# 配布zipを安全展開 → 検査・登録(Discord/Telegram配布分。詳しくは INTAKE.md)
python3 -m harvest.cli intake --zip bundle.zip --dest staged
python3 -m harvest.cli harvest --source local --path staged --domain development --deep

# Noah本体が読むカタログに書き出す / 系統樹をHTMLで見る
python3 -m harvest.cli export --registry <カタログ> --out noah_catalog.json
python3 -m harvest.cli viz --registry <カタログ> --out lineage.html
```

検証（合格条件のまとめ。標準ライブラリだけ・pytest 不要）はリポジトリのルートから:

```bash
npm run noah:harvest:check      # = python3 scripts/noah-harvest/check_harvest.py
```

開発中の細かいテストは `python3 -m pytest scripts/noah-harvest`（pytest が要る）。

GitHub の限定公開やレート制限向けに `--github-token`(既定 `$GITHUB_TOKEN`)、
HuggingFace の gated 向けに `--hf-token`(既定 `$HF_TOKEN`)。

本体の取り寄せは、まず浅いクローン(`git clone --depth 1`)で一括取得する。1回の操作で
全ファイルが取れ、API のレート制限に当たらず、公開リポジトリは token も要らない。
git が無い環境では tree API + raw.githubusercontent にフォールバックする。

## 構成

| 場所 | 役割 |
| --- | --- |
| `harvest/models.py` | 候補・判定・登録・系統のデータ構造 |
| `harvest/sources/` | 仕入れ口。`base.py`(基底)、`local.py`、`huggingface.py`、`github.py` |
| `harvest/gate/` | 安全・品質ゲート。`checks.py`(個別検査)、`pipeline.py`(総合判定) |
| `harvest/deep.py` | 深い走査層(本体を取り寄せて全ファイル再検査) |
| `harvest/registry.py` | カタログ登録と系統記録 |
| `harvest/catalog.py` | Noah本体が読むカタログ形式とエクスポート |
| `harvest/lineage_viz.py` | 系統樹(親→子)のHTML可視化 |
| `harvest/intake.py` | 配布zipの安全展開(zip slip 対策) |
| `harvest/cli.py` | scan / harvest / export / viz / intake のつなぎ |
| `demo/` | オフラインのデモとフィクスチャ |
| `tests/` | pytest によるゲート・登録・深い走査・可視化・取り込みの検証 |
| `check_harvest.py` | 標準ライブラリだけの合格判定（`npm run noah:harvest:check`） |

取り込みの詳しい手順は `INTAKE.md`。設計書は [docs/services/noah-harvest-gate.md](../../docs/services/noah-harvest-gate.md)。

## 安全の線

- 仕入れ口は**読み取り専用**。公式API・公開リポジトリ・ユーザーが手で置いたフォルダだけを読む。取り寄せたコードは実行・ビルド・import しない。
- Tor/.onion への接続機能は**持たない**。
- ゲートで reject になった物は登録されず、理由が記録される。
- review（判定保留）は人の確認に回す。自動では通さない。

## 検査の計算（現実のエージェントで誤判定を避けるための調整）

実在のリポジトリで回して合わせた分:

- README 等の**説明文**中の実行コマンド（install 例の `curl … | sh`）は WARN（→review）。同じものがスクリプト本体にあれば BLOCK のまま。
- `test/` `fixtures/` `examples/` などにある鍵・証明書は使い捨ての例が多いので WARN。本番の置き場なら BLOCK。
- `.env` を読むのは普通（dotenv）なので単独では警告しない。ただし**読んで外部へ送る**なら BLOCK（インフォスティーラー）。
- 暗号資産ウォレットの検出は固有語（`wallet.dat` `mnemonic` `seed phrase` 等）に絞り、TLS の "private key" を誤検出しない。
- ノートブック・min 化・lock ファイルの巨大 base64 は正当なので検査しない。
- 同一ファイルの同じ指摘は1つにまとめる。

## Noah の取り込み設計との関係

これは [Noah の大量取り込み設計](../../docs/services/noah-agent-intake.md)のうち、既存の口（`mcp-remote`・`space-mcp` など接続して試す口）が拾わない**埋もれた合法供給**（gated な HuggingFace、限定公開 GitHub、コミュニティ配布）に向けた、**静的な安全・品質ゲート**の実装。取り込み設計の「見分ける・確かめる」を、接続試験ではなくソースの静的走査で行う別軸。Spider（読むだけ）が読み、Jev（判定）が accept / review / reject を出す区切りに対応する。

現段階は単体で動く参照実装。候補のコードは実行しない。D1 の取り込み表（`noah_intake_*`）や Web の一覧への接続は後続（PR 本文の「次の人へ」参照）。設計の全体は [docs/services/noah-harvest-gate.md](../../docs/services/noah-harvest-gate.md)。
