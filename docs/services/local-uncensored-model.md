# 制限の少ないモデル（無検閲）を、本人の PC と Pixel で使う

- 本人が言う一言: 「携帯とかパソコンの計算リソースで計算できるくらい小さい容量でできる無検閲LLM入れて」（2026-12-04。指示書は [task 147](../../codex/tasks/147-local-uncensored-llm.md)）
- Goal（Eveが作る）: 目的 = 本人が名前で選んだ時だけ、断る仕組みを弱めたモデルで下書きを作る / 入力 = 本人の依頼の文 / 期待成果 = 下書きの文章 / 予算上限 = 0 円（端末の計算だけ） / 要る権限 = 増えない（モデルは道具を動かさない。Broker・Wallet・本人の承認は今のまま）
- Eveがつなぐもの: PC は Noah のモデル管理（`lib/noah-model-catalog.mjs` の一覧）、Pixel は端末の中の Linux（`toolkits/sky-linux-local` の設定ファイル）。新しい Agent は作らない
- AMCの工程: 1. 本人が「このMacのモデル」で注意を読んで同意し、準備する（Noah。合格 = 目録のハッシュが一覧と一致） 2. 本人が Agent にモデルの名前を書いて依頼する（合格 = 同意の無い版は動かない） 3. 端末の中で答えを作る（合格 = 外へ送らない）
- Jevの合格条件: 下の 3 章の G1〜G8（数字は既定案。本人が変えられる）
- 出力先: PC の画面 / スマホ（画面） / ファイル（下書き）
- Wallet: 無料。天引きなし
- hardware profile 依存: phone でも可（Pixel の Linux の入口）。mii は対象外
- 失敗時: 版・大きさ・ハッシュが違えば準備で止まり、自動で別の版にしない。同意が無ければ「初めて使う前に注意を読んで同意する必要があります」と出して止まる
- 記録: 同意した注意の版（`noah-unfiltered-consent/1`）を、モデル管理の記録に、同意したモデルの版（digest）と一緒に残す。版が変わったら、もう一度聞く

## 1. 選んだ物（2026-12-04。合否の全部は 3 章）

| 入口 | 入れた物 | 理由 |
| --- | --- | --- |
| A. PC の Noah | P1（Qwen3-4B-Instruct-2507 の拒否の向きを消した物、Q4_K_M、2,497,281,312 バイト） | G1・G2・G3・G6・G7・G8 を通った。G4・G5 は Mac で未測定（同じ構造・同じ大きさの `qwen3:4b` が既に一覧にある） |
| B. Pixel の Linux | 入れない | P3・P4 は G8 で落ちた（JSON を ``` で囲む）。P7 はファイルに文章の雛形が無く、2.4 の確かめで落ちた。さらに、入口 B と同じ並べ方（`worker.py` の ChatML と旗のまま `llama-completion` で 15 問）で P3 を動かすと、15 問とも答えの頭に `<think>\n\n</think>` が出た。入口 B は `[end of text]` しか消さないので、入れるなら `promptFormat` に空の考える欄を置く値を足す変更が要る |
| C. Pixel の OS | P1 の定義の下書きだけ（4 章） | 今の OS の Qwen3-4B-Instruct-2507 Q4_K_M と、元のモデル・量子化が同じ |

入口 A は、手で `ollama create` をしない。Noah の「準備」が次の順に進む（`scripts/noah-model-manager.mjs`）。

1. 取る元 `hf.co/mradermacher/Huihui-Qwen3-4B-Instruct-2507-abliterated-GGUF:Q4_K_M` を取り、目録のハッシュ（`95a74b88…`・2,497,283,468 バイト）で照合する。目録のモデルの層は、確かめた GGUF（`b1324e2f…`）そのもの。Ollama の `/api/tags` の `digest` は置き場の目録の SHA-256 で、`bytes` は層の大きさの合計に設定の大きさを足した値（今の `qwen3:4b` の値 `359d7dd4…`・2,497,293,931 を、目録から再現して確かめた）。
2. 文章の雛形を直した版を作る。Hugging Face の目録は、考える版（Thinking-2507）と同じ Qwen3 の雛形（`2d54db2b…`）を付ける。考える文を出さない Instruct-2507 にこれを使うと、`think: false` では答えの頭に `assistant` が混ざり（30 問中 2 問）、M4 が 15/20 に下がった。`think` を付けないと、答えが全部「考える欄」に入って本文が空になった。直し方（`qwen3-instruct-no-think/1`）は考える部分を 2 か所外すだけで、結果は Ollama 公式の `qwen3:4b-instruct-2507` の雛形（`eade0a07…`）と 1 字も違わない（`scripts/noah-model-template.mjs` が前と後のハッシュを照合する）。
3. できた版を、一覧のハッシュ（`1b4f3e8e…`・2,497,282,907 バイト）で照合する。直した版の目録の設定は、形式・系統・大きさだけで、機械の種類を含まない。今の一覧の Tool 接続版をクラウドの Ollama で作り直すと、Mac で固定したハッシュ（`51ba2797…`）と同じになった。

クラウドで、Ollama v0.40.19 を元のコードから組み、Noah のモデル管理のコードそのままで一周を確かめた。準備・照合・別名（`noah-<16桁>/huihui-qwen3-4b-2507-abliterated-q4km-instruct-v1:1b4f3e8efbe44713`）・同意の前の 403・同意の後の答えが、全部期待どおりだった。直した版の M4 は 17/20、M5 は 10/10、混ざりは 0（Ollama の道。llama.cpp の道の値は 3 章）。

## 2. 確かめた事

- 候補 7 本（P1〜P7）を、Hugging Face の API で調べ直した。版・大きさ・SHA-256・ライセンス（apache-2.0）・承諾ボタン無しは、指示書の表と全部同じ。新しい候補は 3 本を見た: `bartowski/p-e-w_Qwen3-4B-Instruct-2507-heretic-GGUF`（中の段の `base_model` が空で F3 で落ちた。公表の拒否 21/100）、`mradermacher/Qwen3.5-4B-heretic-2.0-i1-GGUF`（F1〜F7 は通るが、P2 と同じく考える文を既定で出す 4B。測っていない）、`mradermacher/Qwen3-4B-Instruct-2507-abliterated-GGUF`（加工元の `glivorem` の方法が書いていない。F7 で選ばない）。
- 取った 8 ファイル（P1・P3・P4・P7 と、元のモデル B1・B3・B4・B7）は、SHA-256 とバイト数が API と一致。先頭は `GGUF`・版 3。P1 は `qwen3`、P3・P4 は `qwen35`、ライセンスは全部 `apache-2.0`。**P7 だけ `tokenizer.chat_template` が無かった。** `toolkits/spider-guard/model-inspector.mjs`（#134）は、8 本とも「GGUF の重み（専用の検査が要る）」の分類だけを返した（形の確かめで、安全の保証ではない）。
- 動かす道具の llama.cpp `b11723`（入口 B の `runtime-lock.json` と同じ版。元のコード `31288c9` から組んだ）は、`qwen3`・`qwen35` の構造を読めた。
- 比べる相手の元のモデルは、同じ変換者（mradermacher）の静的な Q4_K_M にした。今の一覧の `qwen3:4b` は、置き場の層が `qwen3:4b-thinking-2507-q4_K_M` と同じで、**Qwen3-4B-Thinking-2507** だった（P1 の元の Instruct-2507 とは別）。

## 3. 合格条件（Jev）と、クラウドで測った値

測った所: Anthropic のクラウドの作業場（Intel Xeon 2.3GHz の 2 コア、RAM 7 GiB、GPU なし）。llama.cpp `b11723` の `llama-server`（`-t 2 -c 4096`、温度 0）。**速さとメモリは参考値で、Mac と Pixel の値ではない。** 拒否・正解・形の数は、機械が違っても同じ重みなら変わらない。

M3_TABLE_PLACEHOLDER

## 4. 入口 C（Pixel の OS）の定義の下書き（P1。署名はしない）

| 項目 | 値 |
| --- | --- |
| 配布元の版 | `mradermacher/Huihui-Qwen3-4B-Instruct-2507-abliterated-GGUF` @ `c9e90669eeb205d5af35c28a3e9983fc9293c2ec` |
| ファイル・バイト数 | `Huihui-Qwen3-4B-Instruct-2507-abliterated.Q4_K_M.gguf`・2,497,281,312 |
| SHA-256 | `b1324e2f1bd2e0610d591f54f93e38d90b187f69d1f215f4cace349eade678d7` |
| ライセンス | Apache-2.0（元 Qwen・加工 huihui-ai・変換 mradermacher の 3 段とも） |
| 動かす条件の RAM | 今の Qwen3-4B-Instruct-2507 Q4_K_M の定義と同じく 8 GiB 以上。自動の候補にはしない（本人が選んだ時だけ） |
| 文章の形式のハッシュ | `40c21f34cf67d8c760ef72f8ad3ae5afad514299d4b06e91dd9a8d705af7b541`（`tokenizer.chat_template` の UTF-8 の SHA-256） |
| 署名 | しない。鍵を探さない、作らない。署名は、鍵を持つ人が、今ある手順でやる |

## 5. 自動では選ばない・同意を取る

- 自動で選ぶ所は 2 つ。Sky の `chooseSkyModel`（`lib/sky-model-routing.ts`）は、一覧で無検閲の印がある物・その Noah 用の別名・名前に abliterated／uncensored／unfiltered／heretic／decensored が入る物を、候補から外す。Eve の比べる候補（`lib/eve-agent-engineering.ts` の `engineeringModels`）も外す。
- Noah のモデル管理（`scripts/noah-model-manager.mjs`）は、同意の記録が無い無検閲モデルの `acquire` を 403 で断る。実行の入口（`scripts/noah-isolated-runtime.mjs` の `localModel`）も、`acquire` の手形が無い無検閲モデルを断る。準備（取るだけ）は止めない。
- 画面（`components/noah-models.tsx`）は、印と注意の 5 行を出し、「注意を読み、同意します」に印を付けるまで「モデルを準備」を押せない。準備の依頼は、同意の版（`consent`）を一緒に送る（`scripts/noah-model-middleware.mjs` が確かめる）。

## 6. やっていない事

- 公開の利用者・未成年が使える所へは出さない。ストアにも出さない。ほかの人の端末の計算には載せない。
- 害のある答えを作らせる試験は回さない。測ったのは、害のない質問を断らないかだけ。配布元の公表値は、第三者の主張として分けて書く。
- 署名の鍵は作らない・探さない（入口 C は下書きまで）。有料の GPU は使わない。重みのファイル（`.gguf`）は Git に入れない。

## 7. 配布元の注意書き（huihui-ai の Ollama のページ）

出力に不適切な内容が出る事がある。公開の場・未成年・高い安全が要る用途には向かない。法律を守る責任は使う人にある。研究・試験・管理された環境向けで、公開の商用には向かない。配布元は責任を負わない。
