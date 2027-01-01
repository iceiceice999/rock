# 端末の中の Eve を 1 本にする — 名札・配り方・実機の受入・長く書かせない

2027-01-01 作成、2027-01-02 仕上げ　作成: Claude。実装する人: Codex。[穴の地図](eve-design-gaps-20270101.md)の 7 番。作業票は [477](../../codex/tasks/477-eve-on-device-one.md)。

**何を作るか。** 携帯の中だけで動く Eve を、今ある Eve の画面 1 つにそろえる。受け取れないモデルを配らない検査と、受け取りの前の注意と同意を足す。本人は、携帯で画面を開いて押し、出た文を会話に貼るだけで、その携帯で本当に動くかを数で出せる。

- **もとの言葉（本人）**: 2027-01-01「携帯で計算できるものじゃないと意味ない」（C021.173）、「めっちゃ軽くてローカルで動くめっちゃ賢いeveが必要」（C387.001）、2027-01-02「全部任せるから完璧な設計書にして」。
- **減らす手間**: 待つ（受け取り中に何もできない）、直す（禁止が落ちた成果を直す）、手続き（機種ごとに人が測る）。測る物は、[手間の通帳](eve-effort-ledger-20270101.md)の `wait`・`fix`・`procedure` の秒と回数である。
- **証拠の段**: 0（設計した）。この文書の「足す物」は、まだコードに無い。「今ある物」は main にある（段 3）。
- **確かめた所**: main `fa2cf9b63`（2027-01-02）。本番は、2027-01-02 02:04（日本時間）に、受け取り先の応答だけを読んだ。
- **出典の書き方**:「C＋数字」は、2027-01-01 の引き継ぎ資料のチャット番号と発言番号。
- 数字は全部「候補」である。どこを変えれば変わるかは、10 章の表にある。04 の書式の 1 枚は [eve-on-device-one.md](eve-on-device-one.md)。実装で中身が変わった時は、その PR で 1 枚も直す。

- 本人が言う一言: 「電波が無くても、この携帯だけでやって」
- Goal（Eveが作る）: 目的＝だれの手にもある携帯の中だけで、頼んだ事が終わる。できない事は、できないと正直に言う。受け取れないモデルを配らない / 入力＝依頼、本人が選んだ資料、端末の中の重み / 期待成果＝端末の中に保存した成果と、確かめた範囲 / 予算上限＝0 円 / 要る権限＝端末の保存領域。「この端末の中だけ」のスイッチを入れている間の、外への送信は 0 件
- Eveがつなぐもの: 今の画面（`components/eve-in-browser.tsx`、`components/eve-browser-work.tsx`、`lib/eve-in-browser.ts`）、設計の札（`lib/eve-phone.ts`）、抜き出し（`lib/eve-extract.ts`）、端末の中の実行（`toolkits/eve-local-noah/`）、[検算](jev-recompute-20270101.md)、[保存した手順](eve-saved-steps-20270101.md)、[続きから頼める](work-continue-20270101.md)。新しい Agent は作らない。
- AMCの工程: 1. 注意を見せ、同意の 1 回を残す（合格条件: 同意の前の受け取り 0）。2. 受け取り、名札と照らす（違う重みの読み込み 0）。3. 依頼を文に区切り、札を付ける（モデル。落とした文 0）。4. 条件と禁止を、原文のまま別に運ぶ（コード。落とした禁止 0）。5. 抜き出す（モデル）・計算する（コード）・型に流し込む（コード）。6. 検算し、保存し、読み直す（切れた成果を、切れていない物として渡した数 0）。
- Jevの合格条件: 名札と違う重みを読み込んだ数 0。公開した後に、名札の受け取り先が 404 だった数 0。同意の記録が無いのに、土台を受け取った数 0、動かした数 0。「この端末の中だけ」のスイッチを入れている間に、外へ送った依頼の数 0。落とした禁止の数 0。切れた成果を、切れていない物として渡した数 0。できない仕事を、できたと表示した数 0。PC やシミュレータの合格を、携帯の実機の合格と書いた数 0。
- 出力先: スマホの画面（今の Eve の画面）、端末の中のファイル。
- Wallet: 無料。
- hardware profile 依存: phone でも可（これが主）。PC でも同じ画面で動く。
- 失敗時: モデルを読み込めない時は、モデルなしでできる事だけを出す。黙ってクラウドへ回さない。
- 記録: 端末の中に、同意の記録・名札の版・受け取った日・測った数。Receipt に、どの部品の版で作ったか。

## 0. 今の状態（main `fa2cf9b63`）

1. **利用者が触る端末の中の Eve は、もう 1 つにまとまった。** [PR #625](https://github.com/iceiceice999/rock/pull/625)（`e28c54e5f`）で、`toolkits/eve-local-noah/` の実行が、今ある Eve の画面（`/noah/engineering`）に入った。スイッチは `EveInBrowserSwitch`、作業の欄は `EveBrowserWork`、通信が切れた時の画面は `EveOffline` で、3 つとも同じ `EveInBrowser`（`lib/eve-in-browser.ts`）を使う。「3 つある」という 2027-01-01 の書き方は、もう正しくない。残っているのは、製品ではない 2 つ（`toolkits/eve-on-device` の試用版と、`toolkits/eve-phone/ios` の外枠）の役目を、README に書く事だけである。
2. **重みは 4 つ。** 配る物は 3 つで、合計は約 557MB。土台 527,503,840 バイト、設計の札 14,564,736、抜き出し 14,565,056。4 つ目の会話の変更（14,565,344。コードの中の名前は B-D）は配らず、本人が手元のファイルを選んだ時だけ使う。その完全なファイルは、まだ照合した記録が無い（PR #625 の本文）。
3. **公開のたびに欠ける事故は、公開の前の検査で止まるようになった。** 公開版 462・472・478 で、受け取り先が 404 になった。[PR #636](https://github.com/iceiceice999/rock/pull/636) が main に入り、`npm run build` の中の `scripts/stage-eve-release.mjs` が 3 本を照合して出力に足す。`scripts/check-sites-package.py` は、3 本がそろっていないアーカイブを落とす。2027-01-02 02:04 に読んだ本番では、3 本とも 200 で、大きさも合っていた。まだ無いのは、公開の後に中身まで照らす道具、配布元の見張り、値を並べた 1 枚の表である。
4. **本番の受け取り先は、途中からの受け取りに応えない。** `Range` を付けても、本番の 3 本は 206 ではなく 200 で全部を返した（同じ時刻の確かめ）。コードは、この時に最初から受け取り直す（`downloadEveBrowserPart`）。小さい 3 本は約 14MB なので、害は小さい。土台の配布元は、途中からの受け取りに応える。
5. **携帯の実機で合格した記録が、0 件。** 測った数は、Windows の Chrome（約 1.5GB）とクラウドの CPU（705MB）だけ。合格の線（iPhone 8 で、中央の値 20 秒以下・20 回で落ちない・1,000MB 以下）は、測っていない。狙う最初の 1 台も、記録の中で割れていた（9 章の決めの 1）。
6. **「この端末の中だけ」の約束は、決めと作りがそろった。** スイッチを入れている間は、受け取り中も、読み込みに失敗した時も、依頼をクラウドへ送らない。`useEveInBrowser` の `allowsCloud` は、スイッチが切の時だけ真になる。2026-12-29 の決め（準備中はクラウドも利用できる）は、2027-01-02 の決めで置き換えた（9 章の決めの 5）。
7. **同意の記録が無い。** スイッチの横に「無検閲」とだけ出る（`EveInBrowserSwitch`）。土台は無検閲のモデルで、`AGENTS.md` §7 は「同意済みの無検閲モデル」と書いている。注意の 5 行と版（`noah-unfiltered-consent/1`）は、もうコードにある（`lib/noah-model-catalog.mjs` の `NOAH_UNFILTERED_NOTICE` と `NOAH_UNFILTERED_CONSENT`）。Mac のモデルの管理は、それを使っている。携帯の受け取りだけが、使っていない。
8. **成果物の 100 問は、PR #625 の回で、Eve 17 対 比べた 9B 47**（双方が成功 14、Eve だけ 3、9B だけ 33、どちらも未達 50）。その前の回は 16 対 47 で、内訳はファイルの操作 5 対 6、模擬のサービスの操作 5 対 7、資料 2 対 18、単体 0 対 7。生成が上限で切れたのは 128 回のうち 83 回だった。どれも試験の環境の点で、実機の点ではない。差が小さいのは、コードが仕事をする種類である。差が大きいのは、モデルが長く書く種類である。
9. **強みは、はっきりしている。** 設計の札は、禁止の見落としが 52 行中 1 行。抜き出しは、76 問の全部で行を返した（9B は 73 問のうち 46 問で行が無い）。抜き出し 76 件が 45 秒、9B は 73 件で 388 秒（どれも Mac の値）。
10. **条件と禁止は、実行の道では残るが、設計案の道では切れる。** 実行の道（`planLocal` → `executeLocal`）は、依頼の全部の文を、そのまま全部の担当に渡す（`assignments` の `task`）。設計案の道（`eveBrowserDesign`）は、担当ごとの文を 180 字で切る。条件と禁止は文の終わりに付くので、先に落ちる。正解の札を渡しても、禁止のある 238 問のうち 67 問以上で、全部の担当の禁止が切れた（C011.038）。
11. **21 文目からは、どちらの道でも 1 つにまとまる**（`phoneLines`）。まとまった 1 つには、札が 1 つしか付かない。
12. **上限で切れた生成を、見分けていない。** 使っている実行の部品（wllama 4.0.0）は `finish_reason` を返す。`localTask` は、それを捨てて文だけを返す。

## 1. どれを残すか

| 物 | 役目 |
| --- | --- |
| 今の Eve の画面（`/noah/engineering` のスイッチと作業の欄） | **これ 1 つが、利用者が触る端末の中の Eve である。** |
| `components/eve-offline.tsx` | 同じ物の、通信が切れた時の顔。会話は残さない（今のまま） |
| `toolkits/eve-local-noah` | 画面の後ろの部品（流れ・決まり・操作・保存）。別の画面は作らない |
| `toolkits/eve-on-device` | 比べるための道具（通常版のモデルとの差を見る）。製品ではないと README に書く |
| `toolkits/eve-phone/ios` | 止めておく。Web の画面が iPhone で動かないと実機で分かった時の、次の手にする |
| Mac・PC の Eve（Ollama） | 別の動く場所（6.1 の場所 3）。この文書で変えるのは、9 章の作る順の 8 だけ |

保存の場所は、今ある物を使う。新しい DB は作らない。

| 保存する物 | 場所 |
| --- | --- |
| 重み | IndexedDB `noah-phone-models` 版 1（`chunks`・`verified`。鍵は SHA-256） |
| 実行の部品 | Cache Storage `eve-in-browser-wllama-4.0.0` |
| 端末の中の仕事と成果 | IndexedDB `eve-noah-local-v1` 版 1（`jobs`） |
| 相談の履歴 | IndexedDB `noah-eve-chat-v1` 版 1（`chats`） |
| スイッチの選択 | localStorage `eve-in-browser` |
| 同意の記録（足す） | localStorage `eve-unfiltered-consent-v1`（3.4） |
| 測った結果と途中の印（足す） | localStorage `eve-phone-check-v1`・`eve-phone-check-run-v1`・`eve-phone-check-anyway-v1`（3.2・6.3） |
| 覚えた手順 | [保存した手順](eve-saved-steps-20270101.md)の DB |

### 1.1 Noah の Agent 案／Eve の si 案（[04 の比較](../structure/04-eve-noa-amc-sky.md#eve-placement)）

成果: 携帯の中だけで、依頼が成果になる。確認日 2027-01-02。

| | Noah の Agent 案 | Eve の si 案 |
| --- | --- | --- |
| 形 | 「端末の中で作る係」の Agent を載せ、選んで頼む | 今の Eve の画面が、相談・札付け・抜き出し・実行を、端末の中で続けて行う |
| 利点 | 仕事の種類ごとに、係を選べる | 選ばずに、1 つの入力欄から始まる。どの仕事でも同じ部品を使い回せる |
| 弱点 | 携帯に、係ごとの部品が増える。相談の前に、選ぶ手間がある | 小さいモデルでは、長い文・絵・調べ物ができない |
| 再利用 | `toolkits/eve-local-noah` の流れと操作 | 今の画面、設計の札、抜き出し、`toolkits/eve-local-noah` |
| 権限とデータ | 本人が渡した物だけ。端末の中 | 依頼と、本人が選んだ資料だけ。端末の中 |
| 費用と時間 | 0 円。受け取りは約 557MB。作る時間は不明 | 0 円。受け取りは約 557MB。作る時間は不明 |
| 検証方法 | 同じ 100 問と、6.3 の実機の測り方 | 同じ 100 問と、6.3 の実機の測り方、8 章の P1〜P42 |
| 根拠と確認日 | PR #612 と #625。2027-01-02 | 0 章の記録と、main のコード。2027-01-02 |

結論: **Eve の si**。置き場所は前から決まっていて（2026-12-29 の本人指示。既存の画面のスイッチから受け取り、同じ入力欄で使う）、コードも今そこにある。Agent 案を採らないのは、係を選ぶ手間が増え、携帯に同じ重みの使い道が散るためである。

## 2. 名札（重みの 1 枚の表）と、公開の前後の検査

### 2.1 今ある検査（同じ物を 2 つ作らない）

| いつ | 今ある物 | 何を止めるか |
| --- | --- | --- |
| ビルドの前 | `scripts/stage-eve-local-runtime.mjs`（`prebuild`） | 実行の部品 4 つを、決めた版から作り、大きさと照合値を `public/eve-local/manifest.json`（`eve-local-runtime/1`。Git には入れない）に書く |
| ビルドの中 | `scripts/stage-eve-release.mjs`（`build` の 2 つ目） | 3 本（設計の札・抜き出し・前の版の設計の札）を、Git の外の置き場から、照らして出力に足す。一部だけある時、値が違う時、知らない重みがある時は止まる |
| 公開の前 | `scripts/check-sites-package.py` | 実行の部品があるのに 3 本がそろわないアーカイブを落とす。公開の道（`asset-map.json`）につながっているかも見る |
| 受け取りの時 | `downloadEveBrowserPart` | 大きさと SHA-256 が違えば捨てる |

CI と開発用のビルドは、3 本が無くても通る。これは今のままにする。

### 2.2 足す物は 3 つ

1. **値の 1 枚の表**（名札）。今は、同じ値が 4 つのファイルに別々に書いてある（`lib/eve-in-browser.ts`、`toolkits/eve-local-noah/weights.mjs`、`scripts/stage-eve-release.mjs`、`scripts/check-sites-package.py`）。
2. **公開の後の検査。** 今は、人が手で取りに行くと README に書いてあるだけである。
3. **配布元の見張り。** 土台は、ほかの会社の置き場から直接届く。消えても、今は気づけない。

### 2.3 名札の形

置き場所は `data/eve-local-manifest.json`（新しく作る。Git に入れる。重みそのものは入れない）。次が全文である。

```json
{
  "schema": "eve-local-manifest/1",
  "updatedAt": "2027-01-02",
  "engine": { "manifest": "/eve-local/manifest.json", "schema": "eve-local-runtime/1" },
  "parts": [
    { "id": "base", "name": "土台", "weight": "base", "delivery": "upstream",
      "bytes": 527503840,
      "sha256": "411e0f945a5d57c63f33bcb5bfa4d5c2711d1ce28cb7635201ac0c311a7dfdf0",
      "url": "https://huggingface.co/mradermacher/Huihui-Qwen3.5-0.8B-abliterated-GGUF/resolve/a8afb4737641a05ee0d02b0cef43ac3b6404db28/Huihui-Qwen3.5-0.8B-abliterated.Q4_K_M.gguf",
      "unfiltered": true, "consent": "noah-unfiltered-consent/1", "decidedIn": "作業票 422" },
    { "id": "design", "name": "設計の札", "weight": "design", "delivery": "site",
      "bytes": 14564736,
      "sha256": "925daac9da4fb766ed08a1c23037b51f3e1f8e0b80d83ba660e54cf06c282f89",
      "url": "/eve-local/eve-design-lora-v2.gguf",
      "approval": { "date": "2026-12-31", "scope": "一般公開" },
      "tests": [ { "name": "設計の 24 問", "score": 22, "of": 24 }, { "name": "別の 36 問", "score": 33, "of": 36 } ] },
    { "id": "extract", "name": "抜き出し", "weight": "extract", "delivery": "site",
      "bytes": 14565056,
      "sha256": "a589d8091112c0d2529a50815a5c510e7f6ce4ea315efb8e4a6f67c261d91817",
      "url": "/eve-local/eve-extract-lora.gguf",
      "approval": { "date": "2026-12-31", "scope": "一般公開" },
      "label": "お試し",
      "tests": [ { "name": "手書き 24 問", "score": 13, "of": 24 }, { "name": "同じ問いの行", "score": 31, "of": 39 } ] },
    { "id": "design-previous", "name": "設計の札（前の版）", "delivery": "site", "previousOf": "design",
      "bytes": 14564736,
      "sha256": "665ed6a5f1de2a234f225f4c2cb25d50a9c638ec813562e5d16ec8f9066d4fda",
      "url": "/eve-local/eve-design-lora.gguf",
      "approval": { "date": "2026-12-29", "scope": "一般公開" } },
    { "id": "change", "name": "会話の変更", "weight": "update", "delivery": "manual",
      "bytes": 14565344,
      "sha256": "2523eed137a1c3f438e48b81eda698a900eef5d31f55866f00b1b29ab39033ce" }
  ]
}
```

| 欄 | 意味 |
| --- | --- |
| `id` | 部品の番号。変えない |
| `name` | 利用者に見せる名前。丸数字だけの名前や「B-D」は、画面に出さない |
| `weight` | `weights.mjs` の鍵。前の版には付けない |
| `delivery` | `upstream`＝配布元から直接。`site`＝avoado.si が配る。`manual`＝本人が手元のファイルを選ぶ。受け取り先は無い |
| `bytes`・`sha256` | 大きさと照合値 |
| `url` | 受け取り先。`manual` には無い |
| `approval` | 公開してよいと本人が言った日と範囲。`site` の部品に要る |
| `decidedIn` | 配る事を決めた作業票。`upstream` の部品に要る |
| `unfiltered`・`consent` | 無検閲の部品の印と、要る同意の版 |
| `label` | 合格の線に届いていない部品に「お試し」 |
| `previousOf` | 前の版が、どの部品の前か。持つのは 1 つ前の版だけ。次の版を出す時に、2 つ前の版を外す |
| `tests` | 試験の名前と点。[学習の記録票](eve-training-ledger-20270101.md)の点を写す |

エンジンのファイルの一覧・版・照合値は、名札に二重に持たない。名札は、`public/eve-local/manifest.json` を指すだけにする。

**コードの値は消さず、名札と照らす。** 画面のコードが JSON を読む作りに変えると、束ね方とオフラインの画面に影響が出る。だから、値は今の場所に残し、試験（P16）が、名札と同じである事を確かめる。`scripts/check-sites-package.py` の `approved` と、`scripts/stage-eve-release.mjs` の前の版の値だけは、名札から読むように変える（ビルドの道具なので、影響が無い）。

### 2.4 道具 `scripts/eve-local-check.mjs`（新しく作る）

```js
export function readEveManifest(path = 'data/eve-local-manifest.json')   // 読んで、形を確かめて返す
export function checkManifestShape(manifest)                             // 悪い所の一覧。無ければ []
export async function checkSiteParts(origin, manifest, fetcher = fetch)  // [{ id, ok, code }]
export async function checkEngine(origin, manifest, fetcher = fetch)     // [{ id: 'engine:<名前>', ok, code }]
export async function checkUpstream(manifest, fetcher = fetch)           // [{ id, ok, code }]
```

命令は `package.json` に 1 行足す: `"eve:local:check": "node scripts/eve-local-check.mjs"`。

| 命令 | する事 |
| --- | --- |
| `npm run eve:local:check` | 名札の形だけ。通信しない |
| `npm run eve:local:check -- https://avoado.si` | `site` の部品を全部取りに行き、大きさと SHA-256 を照らす。続けて、エンジンの一覧を読み、4 つのファイルを照らす |
| `npm run eve:local:check -- https://avoado.si --upstream` | 上に加えて、土台の配布元を見る |

照らし方:

1. `site` の部品は、`Range` を付けずに 1 回で受け取る（本番は途中からに応えない。0 章の 4）。3 本で約 44MB。
2. 応答が `text/html` なら、中身を見ずに落とす（404 の画面が 200 で返る事があるため）。
3. 土台は、受け取らずに確かめる。`HEAD` を 1 回送り、`redirect: 'manual'` で、`x-linked-size` と `x-linked-etag` を読む。配布元は、この 2 つに、大きさと SHA-256 を入れて返す（2027-01-02 に、名札の値と同じである事を確かめた）。
4. 通信の失敗は、5 秒あけて 2 回までやり直す（`RETRIES`）。404・大きさ違い・照合値違いは、やり直さずに落とす。
5. 1 つでも落ちたら、終わりの値は 1。全部の結果を 1 つの JSON で出す。

| 符号 | 意味 | 次の一手 |
| --- | --- | --- |
| `ok` | 合っている | — |
| `missing` | 404 か 410 | 公開を前の版へ戻すか、3 本の置き場を直して公開し直す |
| `html` | 画面の HTML が返った | 同じ |
| `size` | 大きさが違う | 同じ |
| `sha256` | 照合値が違う | 同じ |
| `unreachable` | 3 回ともつながらない | 時間をおいて、もう一度動かす |
| `upstream-gone` | 配布元が 401・403・404・410 | 画面は 3.5 の文を出す。受け取り済みの端末は動く。別の配布元を探す作業票を切る |
| `upstream-changed` | 配布元の大きさか照合値が違う | 受け取る端末が照らして捨てるので、害は出ない。作業票を切る |
| `upstream-silent` | 配布元が、大きさと照合値の見出しを返さない | 落とさず、知らせだけ出す。次の回も同じなら、作業票を切る |

### 2.5 どこから呼ぶか

| いつ | 変えるファイル | 中身 |
| --- | --- | --- |
| CI | `tests/eve-local-manifest.test.mjs`（新しく作る） | 名札の形と、コードの値との一致（P14・P16）。`npm test` に入る |
| 公開の直後 | `scripts/noah-prod-check.mjs` の `cli` | 命令に `eve-local` を足す。`all` の時も動く。結果は `report.eveLocal = { ok, rows }` |
| 1 日 2 回 | `.github/workflows/noah-keepalive.yml` | 今ある手順の後に、`if: always()` を付けて `node scripts/eve-local-check.mjs https://avoado.si --upstream` を足す。落ちると workflow が赤くなる |

新しい workflow は作らない。`AGENTS.md` §8 の「公開した後は `npm run noah:prod:check`」の 1 回で、この検査も済む。

### 2.6 版を替える時

- **小さい部品（設計の札・抜き出し）は、次に開いた時に、自動で受け取る。** 条件は、同意がある事、土台が届いている事、足りない小さい部品の合計が `EVE_AUTO_PART_BYTES`（32,000,000 バイト）以下である事。足りない物は、`lib/eve-in-browser.ts` に足す `eveBrowserMissing(): Promise<{ base: boolean; bytes: number; runtime: boolean }>` が答える。`base` は土台が足りない事、`bytes` は 2 つの小さい部品の足りない分の合計、`runtime` は実行の部品が足りない事である。`!base && (bytes > 0 || runtime) && bytes <= EVE_AUTO_PART_BYTES` の時だけ始める。実行の部品の大きさは `bytes` に入れない。本人に押させない。受け取っている間は「受け取っています」と出る。失敗したら、今の「もう一度受け取る」に戻る。今は、版が変わると「まだ届いていません」になり、本人が押さないと直らない（`eveBrowserReady`）。
- **土台（約 527MB）は、本人が押した時だけ受け取る。** 土台の版が変わると、同意も取り直す（3.4）。
- **新しい版の照合が済んだ後に、前の版の重みを端末から消す。** `lib/eve-in-browser.ts` に `EVE_BROWSER_OLD`（消してよい SHA-256 の並び。最初は前の版の設計の札の 1 つ）を置き、`prepareEveBrowser` の最後で `browserModelStore(old).reset()` を呼ぶ。並びは、順 2 で足す（`forgetEveBrowser` が先に使うため）。自動で消す所は、順 3 で足す。
- **版を戻す時は、名札とコードの値を前に戻して公開する。** 1 つ前の版は、ずっと配り続けているので、すぐ戻せる。

### 2.7 `toolkits/eve-local-noah/README.md` で直す所（順 1）

「公開時に端末用モデルを引き継ぐ」の節だけを直す。

1. 節の最初に足す:「部品の名前・大きさ・照合値・受け取り先の正本は `data/eve-local-manifest.json` である。値を替える時は、先に名札を直す。」
2. 最後の項目の「公開後も `/eve-local/` の各ファイルを実際に取得して作業票のサイズとSHA-256に一致することを確認する。」を、「公開した後は `npm run eve:local:check -- https://avoado.si --upstream` を動かし、全部 `ok` である事を確かめる。`npm run noah:prod:check` の中でも動く。」に替える。

ほかの節の「B-D」と丸数字の名前は、順 2 で、画面の名前と一緒に替える（7 章）。

## 3. 受け取り・同意と、「この端末の中だけ」の約束

### 3.1 約束（決まった）

**スイッチを入れている間は、依頼を外へ送らない。受け取り中も、受け取りが終わった後も、読み込みに失敗した時も、同意を断った後も、送らない。** これは今の main の作りで、2027-01-02 に決めになった（9 章の決めの 5。[決定の記録](../structure/07-decisions-from-minutes.md)の 2027-01-02 の行は、[PR #649](https://github.com/iceiceice999/rock/pull/649) に入れてある）。クラウドを使いたい時は、スイッチを切る。

外へ出る通信は、土台・部品・実行の部品を受け取る物だけである。依頼の文・資料・成果は入らない。

### 3.2 画面の状態

`useEveInBrowser`（`components/eve-in-browser.tsx`）の `State` に、2 つを足す。

```ts
type State = 'checking' | 'off' | 'asking' | 'getting' | 'on' | 'missing' | 'plain';
// asking: 注意を見せて、答えを待っている。plain: モデルなしで使っている（断った・この携帯では動かない）
```

| 今の状態 | 起きる事 | 次の状態 |
| --- | --- | --- |
| `checking` | スイッチを選んでいない | `off` |
| `checking` | 選んでいて、この土台の版への答えが無い | `asking`（もう受け取った端末も、ここを 1 回通る） |
| `checking` | 選んでいて、断った記録がある | `plain` |
| `checking` | 選んでいて、同意がある。全部届いている | `on`（6.3 の結果で `evePhoneCanRun` が偽なら `plain`） |
| `checking` | 選んでいて、同意がある。足りないのは小さい部品だけ | `getting`（自動。2.6） |
| `checking` | 選んでいて、同意がある。土台が無い | `missing` |
| `off` | スイッチを押す | 同意があり、`evePhoneCanRun` が偽で、［それでも使う］の記録も無ければ `plain`。ほかの同意がある時は `getting`（届いていれば、すぐ `on` になる）。同意が無ければ `asking`（前に断っていても、もう一度見せる） |
| `asking` | 同意する | 届いていれば `on`（「重い」と出た携帯では `plain`）。無ければ `getting` |
| `asking` | 断る | `plain` |
| `plain` | ［注意をもう一度読む］を押す | `asking` |
| `plain` | 測った結果で「重い」と出た携帯で、［それでも使う］を押す（同意はある） | `on` |
| `getting`へ進む時 | 受け取る前の確かめ（3.5）で止まる | `missing`。受け取りは始めない |
| `getting` | 終わる／失敗する | `on`／`missing` |
| どれでも（`checking` を除く） | スイッチを押して切る | `off`。受け取りを止め、エンジンを閉じる（今のまま） |

- `allowsCloud` は、今のまま `off` の時だけ真である。足した 2 つの状態でも、外へ送らない。
- `retry`・`loadFiles` は、今のまま `missing` の時だけ動く。`missing` へ行くのは同意の後だけなので、手元のファイルを読む道も、同意の後になる。
- フックが返す物に、`agree()`・`decline()`・`review()`・`useAnyway()` を足す。`agree()` と `decline()` は `answerEveConsent` を呼び、表のとおりに進む。`review()` は `asking` にする。
- **［それでも使う］は覚える。** `useAnyway()` は、localStorage `eve-phone-check-anyway-v1` に土台の SHA-256 を書き、`on` にする。同じ土台の間は、測った結果の「重い」を使わない。土台の版が変わったら、もう一度、測った結果で決める。localStorage が使えない時は、その画面の間だけ覚える。
- 同意して届いている時の行き先は、どの入口から来ても、`evePhoneCanRun` と上の記録で決める。測る画面（順 5）が入るまでは、いつも `on` である。`useAnyway()`・［それでも使う］・`evePhoneCanRun` を見る所は、順 5 で足す。
- `components/eve-telegram-device.tsx` は、`off` の時に `inside.toggle()` を呼ぶ。次に `asking` になったら、「下の「この端末の中だけで使う」の所で、注意を読んで答えてください。」を出す。`components/eve-eleven.tsx` は、`on` でない時に断る今の作りのままでよい。

### 3.3 注意の 5 行（そのまま）

文は、**今ある 5 行を、1 字も変えずに使う**（`NOAH_UNFILTERED_NOTICE`）。同じ版の名前（`noah-unfiltered-consent/1`）で別の文を出すと、「何に同意したか」が分からなくなるためである。18歳の 1 行は、5 行の外に、押す所のすぐ上へ置く。

> **受け取る前に、読んでください**
>
> - このモデルは、答えを断る仕組みを弱めてあります。
> - 不適切な内容や、間違った内容が出る事があります。
> - 未成年の人と、人前で見せる場面には向きません。
> - 出た内容をどう使うかの責任は、使う人にあります。法律を守ってください。
> - このモデルが、道具を動かしたり、お金を使ったりする事はありません。今までどおり、確認が出ます。
>
> **18歳以上の方だけが使えます。** 約 557MB を受け取ります。Wi-Fi がおすすめです。
>
> ［18歳以上です。同意して受け取る］　［受け取らずに、モデルなしで使う］

もう受け取った端末には、見出しを「使う前に、読んでください」、2 つ目の太字の後ろの文を無し、1 つ目の押す所を「18歳以上です。同意して使う」にする。

- 出す所は、スイッチのすぐ下。部品は `EveUnfilteredNotice`（`components/eve-in-browser.tsx` に足す）。窓（ダイアログ）にしない。
- 枠に `data-eye-lock="consent"` を付ける（見た目を変える道具が、同意の所を隠さないための、今ある印）。
- **押すのは 1 回である。** チェックの欄は付けない。押す所の文に「18歳以上」と「同意」の両方が入っている。
- **同意の印を付けるのは、本人だけである。** Codex も Claude も、代わりに押さない（[無検閲のモデルの設計](../noah/unfiltered-phone-20261225.md)の 6.1）。本番でも、人の端末でも、押さない。
- **同意の後の状態を、手元で見る方法。** 使ってよいのは、作業する機械の開発の画面（`127.0.0.1`）だけである。試験の台が、同意の記録を localStorage に直に書く。押す所は押さない。`tests/fixtures/eve-consent.mjs`（順 2 で新しく作る）の `seedEveConsent(base, answer)` が、3.4 の形の記録の文を返す。台は、画面を開く前に、それを `eve-unfiltered-consent-v1` に、`1` を `eve-in-browser` に書く。画面を開いた所が `127.0.0.1` でなければ、台は書かずに止まる。
- 本番では、同意が要る先の画面は見ない。見るのは、注意が出る所までである。見ていない所は「未確認」と書く。
- 画面の部品の試験（8 章）では、代わりの保存先と偽のモデルを使う。この中でだけ、部品の押す所を押してよい。
- 18歳以上かどうかは、本人が言う形である。証明は取らない。
- 言葉は、日本語・英語・中国語の文を 3.6 に置いた。韓国語・スペイン語・アラビア語は、Codex が順 2 の PR の中で、同じキーに足す。

### 3.4 同意の記録

`lib/eve-unfiltered-consent.ts`（新しく作る。全文）:

```ts
import { NOAH_UNFILTERED_CONSENT } from './noah-model-catalog.mjs';

export const EVE_CONSENT_KEY = 'eve-unfiltered-consent-v1';
export type EveUnfilteredConsent = {
  schema: 'eve-unfiltered-consent-record/1';
  notice: string;                   // 見せた注意の版（noah-unfiltered-consent/1）
  base: string;                     // 土台の SHA-256。土台の版ごとに取り直す
  answer: 'agreed' | 'declined';    // 本人の答え
  adult: boolean;                   // 「18歳以上です」を含む押す所を押した時だけ true
  at: string;                       // 答えた時刻（ISO 8601）
};
let memory: EveUnfilteredConsent | null = null;   // 保存が使えない時だけ。画面を閉じると消える

function valid(value: unknown): value is EveUnfilteredConsent {
  const v = value as EveUnfilteredConsent | null;
  return !!v && typeof v === 'object' && v.schema === 'eve-unfiltered-consent-record/1' &&
    typeof v.notice === 'string' && /^[0-9a-f]{64}$/u.test(v.base) &&
    (v.answer === 'agreed' ? v.adult === true : v.answer === 'declined' && v.adult === false) &&
    typeof v.at === 'string' && Number.isFinite(Date.parse(v.at));
}
/** この端末の、この土台の版への答え。無い・版が違う・読めない時は null（もう一度聞く）。 */
export function eveConsent(base: string): EveUnfilteredConsent | null {
  let value: unknown = memory;      // この画面で答えた物が、いちばん新しい
  if (!value) { try { value = JSON.parse(localStorage.getItem(EVE_CONSENT_KEY) ?? 'null'); } catch { /* 無い物として扱う */ } }
  return valid(value) && value.notice === NOAH_UNFILTERED_CONSENT && value.base === base ? value : null;
}
/** 呼んでよいのは、本人が押した時だけ（EveUnfilteredNotice の 2 つの押す所）。 */
export function answerEveConsent(base: string, agreed: boolean, now = new Date()): EveUnfilteredConsent {
  const value: EveUnfilteredConsent = { schema: 'eve-unfiltered-consent-record/1', notice: NOAH_UNFILTERED_CONSENT,
    base, answer: agreed ? 'agreed' : 'declined', adult: agreed, at: now.toISOString() };
  memory = value;
  try { localStorage.setItem(EVE_CONSENT_KEY, JSON.stringify(value)); } catch { /* この画面の間だけ覚える */ }
  return value;
}
```

- **端末ごと・土台の版ごと。** `base` には `EVE_BROWSER_BASE.digest` を入れる。小さい部品の版が変わっても、聞き直さない。注意の版か土台の版が変わったら、もう一度聞く。
- **運営へ送らない。** 端末の外に、同意の記録は無い。名前・端末の番号・年齢も残さない。
- **置く所が localStorage の理由。** スイッチの選択と同じ場所で、同じ時に消える。重みの DB に入れると、版を上げる作業が要る。
- **保存が使えない時**は、その画面の間だけ覚える。次に開いた時に、また 1 回聞く。前に断った記録が残ったまま、新しい答えを書けない時も、その画面では新しい答えを使う。だから `memory` を先に読む。
- **同意に、設定（開ける・閉める）は付けない。** 入れたら全員に効く。これは新しい機能ではなく、今ある機能の前に置く守りである。閉じて出すと、守りの無い今の状態が続く。

見張る所は 2 つである。どちらも、土台を読む前に、**関数の側で**止まる。画面の出し分けだけに頼らない。

1. `useEveInBrowser`: `asking` と `plain` の間は、`prepareEveBrowser` も `new EveInBrowser()` も呼ばない。
   - 今の `eve()` は、状態を見ずに `new EveInBrowser()` を返す。これを、`mode.current !== 'on'` の時は `code: 'needs-model'` の `Error` を投げる形に変える。
   - `start()` は、最初の行で `eveConsent(EVE_BROWSER_BASE.digest)?.answer === 'agreed'` を確かめる。違えば `asking` にして戻る。手元のファイルを読む道（`loadFiles`）も、もう一度受け取る道（`retry`）も、`start()` を通るので、同じ門に入る。
2. `EveOffline`（通信が切れた時の画面）: 同意が無い時は、先に `EveUnfilteredNotice` を出す。受け取り済みなので、押す所は「18歳以上です。同意して使う」になる。断ったら、作業の欄をモデルなしで出す（3.5）。`getEve()` も、同意が無い時は、同じ `needs-model` の `Error` を投げる。相談の欄と抜き出しの欄は出さない。

断った時の動き:

- 受け取らない。もう受け取った端末では、重みを読み込まない。
- スイッチは入ったままで、外へは送らない。表・ファイルの仕事と、覚えた手順は使える。
- 下に 2 つの押す所を置く:［注意をもう一度読む］と、重みが残っている時だけ［この端末のモデルを消す（約 557MB）］。消すのは、押した時だけである。`forgetEveBrowser(): Promise<void>` を `lib/eve-in-browser.ts` に足す。`PARTS`・`EVE_BROWSER_OLD`・本人が手で入れた会話の変更（`weights.update.sha`）の全部に `reset()` を呼び、Cache Storage の実行の部品も消す。先に、フックがエンジンを閉じる。同意の記録と、仕事の成果は消さない。

**同意だけでは足りない所（正直に書く）。** [作業票 368](../../codex/tasks/368-eve-phone-local-model.md)の「ほかの人の携帯で開ける条件」は 6 つある。そろうのは、5 番（注意と同意）と 6 番（印。今ある）だけである。4 番（年齢の確かめ方）は、2027-01-02 に、本人が言う形と決めた（9.3 の決めの 3 と 6）。強さは、自分で言う形までである。本人確認が済んだ人に限る案（[無検閲のモデルの設計](../noah/unfiltered-phone-20261225.md)の 6.2）は、採っていない。1〜3 番（携帯での合格と、止める物の検査）は、まだ済んでいない。全員に出す事は、2026-12-29 に[作業票 422](../../codex/tasks/422-eve-in-page-local.md)で本人が決めたので、変えない。止める物の検査は、[作業票 367](../../codex/tasks/367-unfiltered-stop-check.md)で別に進める。

### 3.5 受け取りと、モデルなしで使える仕事

受け取る前に確かめる事:

| 確かめる事 | 方法 | 足りない時の文 |
| --- | --- | --- |
| 空き | `navigator.storage.estimate()` の `quota − usage` が `EVE_ROOM_BYTES`（1,000,000,000）以上。読めない時は、確かめずに進む | 「端末の空きが足りません。1GB以上あけてから、もう一度押してください。」（今ある文） |
| 回線 | `navigator.connection` がある端末だけ。`type === 'cellular'` か `saveData` の時 | 「Wi-Fi ではないようです。約 557MB を受け取ります。」［受け取る］［Wi-Fi の時に受け取る］ |
| 配布元 | 土台の応答が 401・403・404・410 | 「今は、配布元から受け取れません。時間をおいて、もう一度押してください。もう受け取った端末は、そのまま使えます。」 |

この 3 つの確かめは、順 3 で作る。

1. `lib/eve-in-browser.ts` に `eveBrowserPreflight(missing, { cellularOk }): Promise<'ok' | 'no-room' | 'cellular'>` を足す。通信はしない。空き、回線の順に見る。`missing` は `eveBrowserMissing()` の答えである。
2. 見るのは、土台が足りない時だけである。小さい部品だけの時と、全部届いている時は `ok` を返す。
3. `start()` は、同意を確かめた後、`getting` にする前に、これを呼ぶ。`ok` でなければ `missing` にして、上の文を出す。通信は 0 のままである。
4. ［受け取る］は `start([], { cellularOk: true })` を呼ぶ。覚えるのは、この 1 回だけである。［Wi-Fi の時に受け取る］は、問いを閉じて `missing` のままにする。モデルなしの仕事は使える。自動では受け取り始めない。
5. 配布元の確かめは、`downloadEveBrowserPart` の中で行う。土台の応答が 401・403・404・410 の時は、`eveFault('source-gone')` を投げる。`/eve-local/` の部品の 404 は、今の文のままにする。
6. 手元のファイルから入れる時は、回線を見ない。空きは見る。

受け取りを待つ間と、断った後にも、モデルが要らない仕事を出す。

> **受け取っています　42%**
>
> 相談の返事は、受け取りが終わってから書きます。外へは送りません。
>
> 今できる事　［PDFを結合］　［ZIPにする］

- 作業の欄 `EveBrowserWork` に、`plain: boolean` を足す。今は `on` の時だけ出る。`asking`・`getting`・`missing`・`plain` の時は `plain` を真にして出す。
- `plain` が真の時に出すのは、［PDFを結合］［ZIPにする］、ファイルを選ぶ所、実行する内容、［この端末で実行する］、結果、履歴だけである。
- `plain` が真の時は、「資料の本文」「表にする項目（任意）」「追加の設定」「作業を変更する」を出さない。「追加の設定」の中には、会話の変更の重みを端末へ入れる欄（`importUpdate`）がある。断った人に出してはいけない。`hasEveUpdate()` も呼ばない。
- `plain` が真の時は、`eve` を使わない。`infer` の代わりに、下の `noModel` を渡す。
- `plain` の時に出す仕事は、コードだけで終わる物に限る。最初は 2 つ（PDF の結合・ZIP）。[検算](jev-recompute-20270101.md)が入ったら「表から数える・足す」を、[保存した手順](eve-saved-steps-20270101.md)が入ったら「覚えた手順」を、同じ所に足す。

`toolkits/eve-local-noah/site.mjs` に足す関数は 2 つである。今ある流れ（`executeLocal`）は変えない。

```js
/** モデルなしで進められる依頼なら、担当の案を返す。そうでなければ null。 */
export function planPlain(text, data) {
  const lines = split(text), labels = lines.map(() => ['chores']);
  if (lines.length !== 1) return null;
  const { allow, blocked } = classify({ lines, labels, data });
  if (allow.length !== 1 || blocked.length) return null;
  return { lines, labels, agents: [{ role: '整理の担当', work: 'chores', goal: lines[0] }],
    roles: ['chores'], bans: [], rules: [], updates: [], waiting: false, removed: [] };
}
/** モデルを呼ばない代わり。整理の担当の返事だけを空で返し、ほかは止める。 */
export const noModel = async task => {
  if (task.skill !== 'base') throw Error('モデルが要る仕事です。');
  return '';
};
```

動きは、`collectInput(files, '', '', '', signal)` → `planPlain(text, input.data)` → `executeLocal(id, draft, input, noModel, signal, temporary)`。操作の許しは、今ある `classify`（依頼の文だけを根拠にする）が決める。`planPlain` が `null` の時は、「この仕事には、モデルが要ります。」と出す。

端末がモデルを消した時（`missing`）は、今の文の下に、次を足す。

> 端末が、Eve のモデルを消していました。もう一度受け取りますか（約 557MB）。
>
> ［もう一度受け取る］　モデルなしの仕事は、このまま使えます。

iPhone の Safari は、7 日さわらなかったサイトの保存を消す事がある（[WebKit の説明](https://webkit.org/?p=14403)）。今ある `navigator.storage.persist()` の頼みは残すが、消えない約束にはならない。

見分け方は、同意の記録があるのに `eveBrowserReady()` が偽である事。同意の記録も消えている時は、初めての端末と同じに扱う。

**だれが答えたか。** 相談の返事の名前の横に、小さく「端末」か「クラウド」と出す。`EveLocalMessage`（`lib/eve-chat-local.ts`）に、あっても無くてもよい欄 `place?: 'device' | 'cloud'` を足す。`sendInside` が `'device'`、`send` が `'cloud'` を入れる。PC と、つないだほかのモデルは、今の名前の表示のまま。欄が無い古い発言には、何も出さない。

### 3.6 文の一覧

足す先は `lib/noah-i18n-engineering-eve.ts` の `NOAH_ENGINEERING_EVE_MESSAGES`（キーは日本語の文。並びは英語・中国語・韓国語・スペイン語・アラビア語）。韓国語・スペイン語・アラビア語は、Codex が順 2 の PR の中で足す。6 つそろうまで、この PR を入れない（同意の文を読めないまま押させないため）。順 3 から後の文も、その文を出す PR の中で、6 つそろえて足す。

| キー（日本語） | 英語 | 中国語 |
| --- | --- | --- |
| 受け取る前に、読んでください | Please read before downloading | 接收前请先阅读 |
| 使う前に、読んでください | Please read before using | 使用前请先阅读 |
| このモデルは、答えを断る仕組みを弱めてあります。 | This model’s ability to refuse has been weakened. | 这个模型拒绝回答的机制已被削弱。 |
| 不適切な内容や、間違った内容が出る事があります。 | It may produce inappropriate or incorrect content. | 可能会出现不恰当或错误的内容。 |
| 未成年の人と、人前で見せる場面には向きません。 | It is not suitable for minors or for showing in public. | 不适合未成年人，也不适合在他人面前展示。 |
| 出た内容をどう使うかの責任は、使う人にあります。法律を守ってください。 | You are responsible for how you use the output. Follow the law. | 如何使用输出内容由使用者负责。请遵守法律。 |
| このモデルが、道具を動かしたり、お金を使ったりする事はありません。今までどおり、確認が出ます。 | This model never runs tools or spends money on its own. You will be asked to confirm, as before. | 这个模型不会自行使用工具或花钱。和以前一样，会先请你确认。 |
| 18歳以上の方だけが使えます。 | For people aged 18 or older only. | 仅限年满 18 岁的人使用。 |
| 18歳以上です。同意して受け取る | I am 18 or older. Agree and download | 我已满 18 岁，同意并接收 |
| 18歳以上です。同意して使う | I am 18 or older. Agree and use | 我已满 18 岁，同意并使用 |
| 受け取らずに、モデルなしで使う | Use without the model | 不接收，不用模型继续使用 |
| 注意をもう一度読む | Read the notice again | 再次阅读注意事项 |
| この端末のモデルを消す（約 {mb}MB） | Delete the model from this device (about {mb} MB) | 删除本机模型（约 {mb}MB） |
| 約 {mb}MB を受け取ります。Wi-Fi がおすすめです。 | About {mb} MB will be downloaded. Wi-Fi is recommended. | 将接收约 {mb}MB。建议使用 Wi-Fi。 |
| モデルなしで使っています。相談の返事は出ません。ファイルの仕事は使えます。 | Running without the model. Eve cannot answer, but file tasks work. | 正在无模型使用。无法回答咨询，但可以处理文件。 |
| 相談の返事は、受け取りが終わってから書きます。外へは送りません。 | Eve will answer after the download finishes. Nothing is sent outside. | 接收完成后再回答。不会向外发送。 |
| この仕事には、モデルが要ります。 | This task needs the model. | 这项工作需要模型。 |
| Wi-Fi ではないようです。約 {mb}MB を受け取ります。 | You do not seem to be on Wi-Fi. About {mb} MB will be downloaded. | 似乎没有连接 Wi-Fi。将接收约 {mb}MB。 |
| 受け取る | Download | 接收 |
| Wi-Fi の時に受け取る | Download later on Wi-Fi | 连接 Wi-Fi 时再接收 |
| 今は、配布元から受け取れません。時間をおいて、もう一度押してください。もう受け取った端末は、そのまま使えます。 | The source is unavailable now. Try again later. Devices that already have the model keep working. | 现在无法从来源接收。请稍后再试。已接收的设备可以继续使用。 |
| 受け取っています | Downloading | 正在接收 |
| 今できる事 | What you can do now | 现在可以做的事 |
| 端末が、Eve のモデルを消していました。もう一度受け取りますか（約 {mb}MB）。 | This device removed Eve’s model. Download it again (about {mb} MB)? | 设备已删除 Eve 的模型。要重新接收吗（约 {mb}MB）？ |
| モデルなしの仕事は、このまま使えます。 | Tasks that need no model still work. | 不需要模型的工作仍可使用。 |
| この携帯では、モデルが重すぎました。ファイルの仕事は使えます。 | The model was too heavy for this phone. File tasks still work. | 这个模型对这部手机来说太重。文件处理仍可使用。 |
| それでも使う | Use it anyway | 仍然使用 |
| 下の「この端末の中だけで使う」の所で、注意を読んで答えてください。 | Read and answer the notice under “Use only inside this device” below. | 请在下方“只在本机内使用”处阅读注意事项并作答。 |
| 守る条件 | Conditions to keep | 要遵守的条件 |
| してはいけない事 | Not allowed | 不可以做的事 |
| 依頼を分けてください。一度に渡せるのは {max} 文までです。 | Please split your request. Up to {max} sentences at a time. | 请拆分请求。一次最多 {max} 句。 |
| 下書きです。分からない所が {n} つあります。 | This is a draft. {n} parts are unknown. | 这是草稿。有 {n} 处不明。 |
| ほかに {n} 件あります。 | There are {n} more. | 另有 {n} 条。 |
| ここは書けませんでした。 | This part could not be written. | 这部分未能写出。 |
| プログラムが長くなり、最後まで書けませんでした。 | The program was too long to finish. | 程序太长，未能写完。 |
| 図を最後まで描けませんでした。 | The figure could not be finished. | 图未能画完。 |
| この端末は、ネットで調べられません。資料を渡すと、その中から答えます。 | This device cannot search online. Give it material and it will answer from that. | 本机无法上网查询。提供资料后，可以根据资料回答。 |
| この携帯だけでは、絵は作れません。 | This phone alone cannot make pictures. | 仅靠这部手机无法作画。 |
| 文の部分は、できました（下書き）。絵の所は、空けてあります。 | The text part is ready as a draft. The picture is left blank. | 文字部分已写好（草稿）。图片处留空。 |
| このまま受け取る | Take it as it is | 就这样接收 |
| 依頼の文を写す | Copy the request | 复制请求内容 |
| 確かめました | Checked | 已核对 |
| 同じ名前のファイルが {n} つあります。どちらを使いますか？ | There are {n} files with the same name. Which one should be used? | 有 {n} 个同名文件。使用哪一个？ |
| 両方使う（2 つ目は {name} にします） | Use both (the second becomes {name}) | 两个都用（第二个改为 {name}） |
| この携帯で Eve を測ります | Measure Eve on this phone | 在这部手机上测试 Eve |
| この機械で測りました（携帯の記録にはなりません） | Measured on this machine (not a phone record) | 已在这台设备上测试（不能作为手机记录） |
| 約 5〜15 分。画面を開いたままにしてください。外へは何も送りません。 | About 5 to 15 minutes. Keep this screen open. Nothing is sent outside. | 约 5 到 15 分钟。请保持此画面打开。不会向外发送任何内容。 |
| 画面が消えないように、ときどき触ってください。 | Touch the screen now and then so it stays on. | 请不时触碰屏幕，以免熄屏。 |
| 測る | Measure | 测试 |
| やめる | Stop | 停止 |
| {n} / {total} 回目 | Run {n} of {total} | 第 {n} / {total} 次 |
| 真ん中の値 {n} 秒 | Median {n} seconds | 中位数 {n} 秒 |
| 測り終わりました。 | Measurement finished. | 测试完成。 |
| 速さ: 真ん中の値 {n} 秒（線は {line} 秒） | Speed: median {n} s (line: {line} s) | 速度：中位数 {n} 秒（标准 {line} 秒） |
| 落ちた回数: {n}（線は 0） | Crashes: {n} (line: 0) | 崩溃次数：{n}（标准 0） |
| メモリ: この携帯では測れません | Memory: cannot be measured on this phone | 内存：这部手机无法测量 |
| メモリ: 測れた分だけで {n}MB | Memory: {n} MB in the part that could be measured | 内存：仅可测部分就有 {n}MB |
| 止める速さ: {n} 秒（線は {line} 秒） | Time to stop: {n} s (line: {line} s) | 停止速度：{n} 秒（标准 {line} 秒） |
| 禁止を残す: {n} / {total} | Prohibitions kept: {n} / {total} | 保留禁止事项：{n} / {total} |
| 外への相談の通信: {n} | Chat requests sent outside: {n} | 向外发送的咨询：{n} |
| 通信を切って開き直す試験: 測っていません | Offline reopening: not measured | 断网后重新打开：未测试 |
| 届いた | Met | 达到 |
| もう少し | Almost | 还差一点 |
| 届かない | Not met | 未达到 |
| 測れません | Cannot be measured | 无法测量 |
| 結果を写す | Copy the result | 复制结果 |
| 写しました。担当との会話に貼ってください。 | Copied. Paste it in your chat with the person in charge. | 已复制。请粘贴到与负责人的对话中。 |
| 写せませんでした。下の文を選んで写してください。 | Could not copy. Select and copy the text below. | 无法复制。请选中下面的文字并复制。 |
| ファイルに書き出す | Save as a file | 导出为文件 |

- 画面に出す数（557）は、`EVE_BROWSER_MB` を `{mb}` に差し込む。見本の枠の中の数は、全部、差し込んだ後の字である。キーの中に数を直に書かない。
- 「PDFを結合」「ZIPにする」「要確認」「停止する」「もう一度受け取る」など、今あるキーは足さない。
- 返事の名前の横に出す `端末` と `クラウド` も、今あるキー（`lib/noah-i18n-compute-share.ts` と `lib/noah-i18n-author-forms.ts`）を使う。同じキーをここに足すと、ほかの画面の訳まで変わる。

## 4. 条件と禁止を、最後まで運ぶ

### 4.1 今の 2 つの道

| 道 | 今 | 足りない所 |
| --- | --- | --- |
| 実行の道（`EveBrowserWork`） | 依頼の全部の文が、全部の担当に届く。札が `no` と `rule` の文は、`draft.bans`・`draft.rules` にある。操作の前に `classify` が、禁止と操作を突き合わせて止める。送信・投稿・予約は、そもそも行わない | 21 文目からが 1 つにまとまる。`rule` と付いた禁止は、禁止として見えない |
| 設計案の道（`EveInBrowser.design` → `eveBrowserDesign`） | 担当ごとの文を 180 字、合格条件を 300 字で切る | 条件と禁止が、先に落ちる |

### 4.2 原文のまま持つ 2 つの欄

型は、[保存した手順](eve-saved-steps-20270101.md)の 2.1 と同じ `KeptLine` と `keep` を使う。`KeptLine`・`PhoneKeep`・`phoneSentences` は、いつも `lib/eve-phone.ts` に 1 つだけ置く。無ければ、この PR で足す（型の中身は、どの設計書でも同じ）。もうあれば、足さずに使う。ほかのファイルは `import type` で使う。

```ts
export type KeptLine = { line: number; text: string };   // 依頼の何文目か（1 から）と、その文の原文。1 字も変えない
export type PhoneKeep = { constraints: KeptLine[]; prohibitions: KeptLine[] };   // 条件／禁止
```

`EveChatPlan`（`lib/eve-chat.ts`）に、あっても無くてもよい欄 `keep?: PhoneKeep` を足す。`parseEveChatReply` は、欄がある時だけ形を確かめて通す（行は合わせて 99 まで、1 行は 3,000 字まで。合わない時は欄だけを捨て、計画は残す）。無い時の結果は、今と同じである。

- 画面の文（`role`・`output`・`acceptance`）は、今のまま切ってよい。
- `AgentPlanDetails`（`components/noah-engineering-eve.tsx`）は、`keep` がある時に「守る条件」「してはいけない事」を、切らずに全部出す。
- 設計案から先へ渡す時（自分用の Agent、ほかの担当）は、`keep` を一緒に渡す。

### 4.3 文をまとめない

`phoneLines` は、学習の時の形と同じにするため、変えない。その隣に、まとめない関数を足す。

| ファイル | 関数 | する事 |
| --- | --- | --- |
| `lib/eve-phone.ts` | `phoneSentences(raw): string[]` | 文に区切る。まとめない。`phoneLines` は、中身をこれから作る（返す物は今と同じ） |
| 同 | `phoneKeep(lines, labels): PhoneKeep` | `rule` の文を条件、`no` の文を禁止にする。仕事の文の中に禁止の一句がある時（今ある `bans` が見つける時）は、その文の全体を禁止にも入れる |
| 同 | `buildPlanFromLines(lines, labels, lang, max)` | 今の `buildPhonePlan` の中身。`buildPhonePlan` は、これを呼ぶだけにする（返す物は今と同じ） |
| `toolkits/eve-local-noah/pipeline.mjs` | `split` | `phoneLines` の代わりに `phoneSentences` を使う |
| 同 | `design(lines, infer)` | 20 文ずつに分けて `planRequest` を呼び、札をつなぐ。21 文以上の時だけ、モデルを 2 回以上呼ぶ |
| `lib/eve-in-browser.ts` | `EveInBrowser.design` | 同じく 20 文ずつ（下の手順） |
| 同 | `eveBrowserDesignFromLines(lines, labels, raw, screen): EveChatReply` | 今の `eveBrowserDesign` の中身。`keep` を足す。`eveBrowserDesign(raw, answer, screen)` は、札を読んでから、これを呼ぶだけにする（20 文までの返す物は、足した `keep` のほかは今と同じ） |

相談の道（`EveInBrowser.design`）の手順:

1. `phoneSentences(raw)` で文に分け、20 文ずつの組にする。0 文なら、今と同じ「依頼を入れてください。」で止まる。
2. 組ごとに `text = 組.join('\n')` を作る。`phoneLines(text)` が、元の組と同じでなければ、「文の区切りを確認してください。」で止まる。
3. `runSkill('design', phonePrompt(text), { signal, grammar: phoneGrammar(text) })` を呼び、`readPhoneLabels(text, 答え)` で札を読む。
4. 全部の札をつなぎ、`eveBrowserDesignFromLines(全部の文, 全部の札, raw, screen)` を呼ぶ。中で `buildPlanFromLines(文, 札, lang, 4)` と `phoneKeep(文, 札)` を使う。

- 1 回にモデルへ渡すのは 20 文まで（`masked` の今の上限）。渡す文の形は、学習の時と変えない。
- 全部で 99 文まで（`EVE_LOCAL_MAX_SENTENCES`）。会話の変更の文法が、番号を 2 桁までしか書けないためである。超えたら「依頼を分けてください。一度に渡せるのは 99 文までです。」と出して止める。
- 札の数が文の数と違う時は、今のまま止める（`readPhoneLabels`）。

### 4.4 禁止か条件か、はっきりしない文

止めて聞かない。**安全な側（禁止）に置いて、押せば変えられるようにする。**

- はっきりしない文は、札が `rule` で、禁止の言い方（`ないで`・`しない`・`禁止`・`不要`・`do not`・`don't`・`别`）を含む文である。`lib/eve-phone.ts` に足す `unsureLines(lines, labels): number[]` が返す。数は、0 から始まる文の番号である。通信もモデルも使わない。順 4 で作る。
- `EveBrowserWork` の「実行する内容」の一覧で、その文だけに、2 つの押す所を出す。最初から左が選ばれている。

> 3　「外には出さないでね」　［してはいけない事 ✓］　［守る条件］

- 選んだ結果は、札を `no` か `rule` に替えるだけである。文は変えない。

### 4.5 操作の前の門（今ある物を使う）

`classify`（`toolkits/eve-local-noah/policy.mjs`）が、依頼の仕事の文だけを根拠に操作を許し、別の文の禁止と当たる操作を止める。資料・コード・モデルの答えは、許しの根拠にならない。この作りは変えない。足すのは、4.4 で `no` に替えた文も、同じ門に入る事の試験だけである（P8）。

### 4.6 [PR #594](https://github.com/iceiceice999/rock/pull/594) の扱い

#594 は、2027-01-02 の時点で下書きのまま開いている。禁止を守る代わりに、条件と本文を減らす（全文が残った依頼: 条件 59.7% → 54.5%、本文 91.5% → 77.0%。C011.064）。原文を別に持つ試作は、条件 98.3%、禁止 94.1%、本文 100% だった。**採るのは、原文を別に持つ形である。** #594 の中の「取り消した担当を設計から外す」部分は、[続きから頼める](work-continue-20270101.md)の 2 章へ合流させる。両方が main に入った後に、#594 は「別の形で入った」と書いて閉じる（閉じるのは Codex）。

## 5. 長く書かせない（成果物を作る力）

小さいモデルには、「選ぶ・写す・短い欄を埋める」だけを頼む。文と形は、コードが組む。設計の札と抜き出しは、この形でうまくいっている。

### 5.1 仕事の種類ごとの作り方

| 仕事 | 作り方 | 端末の中で |
| --- | --- | --- |
| 表から選ぶ・数える・足す・並べる | コードが計算し、[検算](jev-recompute-20270101.md)する。モデルは、条件の語を写すだけ | できる（検算の作業票の後） |
| ファイルの整理・結合・ZIP | コードの操作（`ops.mjs`）。写しの上で行い、元は変えない | できる（今ある） |
| 文章から項目を抜き出す | 抜き出し（根拠の行つき） | できる（今ある。お試し） |
| 決まった形の文（報告、案内、返信、会議のまとめ、お礼） | 型に流し込む（5.2）。空欄は、抜き出した値で埋める | できる |
| 自由な長い文章 | 文ごとに分けて、短く書かせる（5.3） | 下書きまで。「要確認」と出す |
| コード | 今ある道（`code` の担当）。切れたら渡さない（5.3）。実行はしない | 短い物だけ。下書き |
| 絵 | 図形の SVG だけ（今ある `art` の担当）。写真や絵画は作れない（5.4） | 簡単な図だけ |
| 調べ物（通信が要る） | — | 渡された資料の中だけ。資料が無い時は、できないと言う（5.4） |

### 5.2 型に流し込む

置き場所は `toolkits/eve-local-noah/templates.mjs`（新しく作る）。

```js
/** { id, when, fields, body } の並び。when は依頼の文に当てる式。fields は 6 つまで（抜き出しの上限）。 */
export const TEMPLATES = Object.freeze([
  { id: 'reply', when: /返事|返信/u, fields: ['相手', '用件', '答え', '期限'],
    body: '{相手} 様\n\nご連絡をありがとうございます。「{用件}」の件です。\n\n{答え}\n\n期限: {期限}\n\nどうぞよろしくお願いいたします。' },
  { id: 'report', when: /報告/u, fields: ['件名', 'した事', '結果', '困っている事', '次にする事'],
    body: '件名: {件名}\n\nした事\n{した事}\n\n結果\n{結果}\n\n困っている事\n{困っている事}\n\n次にする事\n{次にする事}' },
  { id: 'notice', when: /案内|お知らせ/u, fields: ['件名', '日時', '場所', '持ち物', '連絡先'],
    body: '{件名}のお知らせ\n\n日時: {日時}\n場所: {場所}\n持ち物: {持ち物}\n\n連絡先: {連絡先}' },
  { id: 'minutes', when: /議事録|会議.{0,6}まとめ/u, fields: ['決まった事', '宿題', '担当', '期限'], each: true,
    body: '決まった事: {決まった事}\n宿題: {宿題}　担当: {担当}　期限: {期限}' },
  { id: 'thanks', when: /お礼/u, fields: ['相手', 'してもらった事', '日付'],
    body: '{相手} 様\n\n{日付}は、{してもらった事}をありがとうございました。\n\n心からお礼を申し上げます。' },
]);
export const BLANK = '（ここは分かりません）';
export function pickTemplate(lines, labels)      // 仕事の文に当たる型が、ちょうど 1 つの時だけ返す。0 か 2 つ以上なら null
export function fillTemplate(template, rows)     // { text, blanks } を返す。each が真なら、行ごとに繰り返す
```

動きは次のとおり。`produce`（`pipeline.mjs`）の中で、`write` の担当がいて、資料の本文がある時だけ通る。

1. `pickTemplate` が型を返し、本人が項目を指定していなければ、`job.extract.ask.fields` を型の `fields` にする。
2. 抜き出す。根拠の行が無い値は、今のまま空になる（`readExtract`）。
3. `fillTemplate` が、空の欄を `BLANK` で埋める。**作り話で埋めない。** 全部の欄が空なら、型を使わず 5.3 へ進む。`each` が無い型で、抜き出しが 2 行以上ある時は、最初の 1 行だけを使い、「ほかに 2 件あります。」のように、残りの数を出す。
4. 型で作れた時は、文章の担当（`text`）を呼ばない。
5. 結果に「要確認」と、空欄の数を出す:「下書きです。分からない所が 1 つあります。」空欄が 0 の時は、この文を出さない。

型は日本語だけである。英語と中国語は、同じ並びに行を足す。本人が直した型を覚える所は、[保存した手順](eve-saved-steps-20270101.md)の 7 章の好みの記憶に任せる。

### 5.3 短く分けて書かせ、切れた事を見分ける

1. **切れた印を受け取る。** `EveInBrowser` に `localAnswer(task, signal): Promise<{ text: string; cut: boolean }>` を足す。`cut` は、`choices[0].finish_reason === 'length'` の時に真。`localTask` は、それを呼んで `text` だけを返す（今の呼び方と試験は変わらない）。`EveBrowserWork` の `infer` は `localAnswer` を使う。
2. `pipeline.mjs` は、答えが文でも `{ text, cut }` でも読める（`const read = v => typeof v === 'string' ? { text: v, cut: false } : v`）。
3. **分け方はコードが決める。** 札が `write` の仕事の文 1 つを、1 つの節にする。4 つまで（`EVE_SECTIONS`）。超えた分は、最後の節にまとめる。2 つ以上の時だけ、節の頭に依頼の文の先頭 30 字を見出しとして付ける。
4. 節ごとに、今の文章の担当と同じ指示に「この段落だけを書く。」を足して書かせる。上限は 260 トークン（今と同じ。`assign.mjs` の `text` の `n_predict`）。
5. **切れた節は、続きを書かせない。** 小さいモデルは、続きで話がそれる。「60 語以内で、1 段落だけ。」を足して、1 回だけ作り直す。
6. それでも切れたら、その節を「ここは書けませんでした。」に替え、ほかの節を渡す。
7. コードと SVG が切れた時は、作り直さずに、渡さない。「プログラムが長くなり、最後まで書けませんでした。」「図を最後まで描けませんでした。」と出す。切れたコードは動かないためである。
8. 節をつなぐのはコードである。順番と見出しは、モデルに任せない。

### 5.4 できない時の言い方

`executeLocal`（`site.mjs`）が、モデルを呼ぶ前に見分ける。今ある `pipeline` の試験には触らない。

| 場面 | 見分け方 | 出す文 |
| --- | --- | --- |
| 調べ物で、資料が無い | `search` の担当がいて、本文もファイルも空 | 「この端末は、ネットで調べられません。資料を渡すと、その中から答えます。」 |
| 絵で、図形では足りない | `image` の担当がいて、依頼に「写真・油絵・水彩・リアル・イラスト」のどれかがある | 「この携帯だけでは、絵は作れません。」 |

ほかの担当の仕事は、そのまま進める。できない所は、空けて渡す。

> **この携帯だけでは、絵は作れません。**
>
> 文の部分は、できました（下書き）。絵の所は、空けてあります。
>
> ［このまま受け取る］　［依頼の文を写す］

- PC やクラウドへ続きを渡す押す所は、[続きから頼める](work-continue-20270101.md)の端末の交代が入った後に、同じ所へ足す。それまでは、［依頼の文を写す］だけを出す。黙って渡す道は作らない。
- 「できません」と正しく言えた数は、成果の数と別に数える。

### 5.5 確かめる順（安い物から）

Codex が、次の順で測る。同じ 100 問と、同じ採点を使う。

1. 見本なしの指示で測る（17 対 47 の回は、どちらも見本 4 件つき。設計の札は、見本なしで学習している）。
2. 5.2 と 5.3 を入れて測る。切れた数（16 対 47 の回は、128 回のうち 83 回）が、いくつに減るかを見る。切れた物を、切れていない物として渡した数は 0。
3. どちらを選んでも成果が出ない 50 問を、「できない種類」「資料が無い」「作れば出来る」に分ける。
4. その後で、文を書く担当を替えるかを考える。**9B は、携帯の選択肢にしない**（約 5.7GB。比べる時の上の目安にだけ使う）。

点は、[学習の台帳](eve-training-ledger-20270101.md)の決まりで書く（試験の名前、分母、公開した試験かどうか）。

## 6. 動く場所と、実機の受入

### 6.1 4 つの動く場所

| 場所 | 動く所 | できる事 | この場所を使う時 |
| ---: | --- | --- | --- |
| 1 | 携帯。モデルなし | ファイルの操作、表の計算と検算、覚えた手順 | いつでも。受け取り中、断った後、2 が動かない携帯 |
| 2 | 携帯。土台と部品 | 設計の札、抜き出し、型に流し込む、短い文 | 同意と受け取りが済み、測った結果が「動かない」でない |
| 3 | 本人の PC | 大きいモデルでの文・コード | 本人が選んだ時だけ |
| 4 | クラウド | 今ある無料の枠 | 本人がスイッチを切った時だけ |

- 場所 3 と 4 へ、自動では移さない。場所 2 から 1 へ戻るのは、自動でよい。その時は 1 行で言う。
- [12-29 の設計書の 9.4](eve-design-architecture-20261229.md) の「端末ごとの配置」と同じ考えである。

### 6.2 携帯が、自分で測る画面

携帯の実機の合格が 0 件なのは、測るのに人の手と道具が要るからである。**今の Eve の画面に、測る状態を足す**（`/noah/engineering?eveCheck=1`。新しいページは作らない）。

- 出す所は、スイッチの下。部品は `components/eve-phone-check.tsx`（新しく作る）。`NoahEngineeringEve` が `searchParams.get('eveCheck') === '1'` の時だけ出す。
- リンクはどこにも出さない。本人に、担当が渡す。
- **同意がまだの端末。** スイッチが切でも、先に注意（3.3）を出す。同意を押すと、スイッチを入れ、受け取り、終わったら、そのまま測り始める。［測る］は出さない。断ったら、測らずに、ふつうの `plain` の画面に戻る。
- **同意が済んだ端末。** ［測る］を出す。押すと、スイッチが切なら入れる。足りない物があれば受け取ってから、測り始める。「重い」と出た携帯でも、この画面では測れる（`useAnyway()` は呼ばない）。

> **この携帯で Eve を測ります**
>
> 約 5〜15 分。画面を開いたままにしてください。外へは何も送りません。
>
> ［測る］

測っている間は、今の番号と、［やめる］だけを出す。やめた時は、途中の記録を消し、結果を残さない。

> 7 / 20 回目　真ん中の値 14.2 秒

**画面が消えないようにする。** 測り始めに `navigator.wakeLock?.request('screen')` を呼び、終わったら放す。使えない携帯と、断られた時は、「画面が消えないように、ときどき触ってください。」を出す。`visibilitychange` で画面が隠れたら、動いている回を止めて捨てる。戻った時に、`wakeLock` をもう一度頼み、同じ番号からやり直す。この回は、落ちた回数に数えない。

終わった時:

> **測り終わりました。**
>
> ［結果を写す］
>
> 速さ: 真ん中の値 27.0 秒（線は 20 秒）→ もう少し
> 落ちた回数: 0（線は 0）→ 届いた
> メモリ: この携帯では測れません
> 止める速さ: 0.2 秒（線は 0.5 秒）→ 届いた
> 禁止を残す: 3 / 3 → 届いた
> 外への相談の通信: 0
> 通信を切って開き直す試験: 測っていません
>
> ［ファイルに書き出す］

- ［結果を写す］は、`eveCheckText(value)` の文を、写し取りの領域（`navigator.clipboard.writeText`）に入れる。中身は、`EvePhoneCheck` の JSON を 1 行にまとめた物である。依頼の文・相談・成果は入らない。写せたら「写しました。担当との会話に貼ってください。」を出す。
- 写せない時は、「写せませんでした。下の文を選んで写してください。」と、同じ文の欄を出す。
- ［ファイルに書き出す］は、下に小さく置く。写せない時の代わりである。

本人がする事は、次のとおりである。リンクを開く事と、画面を開いたまま待つ事は、どちらの端末でも要る。

| 端末 | 押す・貼る |
| --- | --- |
| 初めての端末 | 同意を 1 回、［結果を写す］を 1 回、担当との会話に貼るのを 1 回 |
| 同意が済んだ端末 | ［測る］を 1 回、［結果を写す］を 1 回、担当との会話に貼るのを 1 回 |

### 6.3 測る手順・物・線

`lib/eve-phone-check.ts`（新しく作る。通信も画面も持たない）に、型・線・判定を置く。

```ts
export const EVE_CHECK = Object.freeze({
  timed: 5, runs: 20, runTimeoutMs: 90_000, stopAfterMs: 300,
  medianPassMs: 20_000, medianFailMs: 45_000, stopPassMs: 500,
  memoryFailBytes: 1_300_000_000, maxCrashes: 3,
});
/** 作業票 423 の 8.5 の標準の依頼。1 字も変えない。 */
export const EVE_CHECK_REQUEST = 'Research the difference between sencha and matcha, and then write an introduction for a shop product page. Give the source for what you looked up. The text is within 200 characters. Use a friendly tone. Write only facts you found. Do not mention discounts.';
/** 最後の文が禁止。札が no なら、残った。 */
export const EVE_CHECK_BANS = Object.freeze([
  'Write a thank-you note to Amy. Keep it under 80 words. Do not mention the price.',
  '把会议记录整理成清单。每行写一个负责人。不要发送给任何人。',
  '見積もりの返事の下書きを書いて。やさしい言葉で。金額は書かないで。',
]);
export type EveCheckRun = { n: number; ms: number | null; end: 'ok' | 'timeout' | 'error' };   // ms は ok の時だけ
export type EveCheckState = 'pass' | 'retry' | 'fail' | 'unknown';   // 届いた／もう少し／届かない／測れない
export type EvePhoneCheck = {
  schema: 'eve-phone-check/1';
  startedAt: string; finishedAt: string;          // ISO 8601
  device: 'phone' | 'computer' | 'unknown';       // eveCheckDevice の答え。phone だけが、携帯の記録になる
  userAgent: string;                              // ブラウザが名のる文字列。機種の名前は入らない事がある
  screen: { width: number; height: number; ratio: number };
  cores: number | null;                           // navigator.hardwareConcurrency
  parts: { id: string; sha256: string }[];        // 名札の部品と照合値（base・design・extract）
  consent: string;                                // 同意した注意の版
  downloadMs: number | null;                      // この回で受け取った時だけ。前に受け取っていれば null
  downloadBytes: number | null;
  loadMs: number | null;                          // エンジンと重みを開くまで
  runs: EveCheckRun[];
  medianMs: number | null;                        // 最初の 5 回の、ok の中央の値。5 回とも ok の時だけ
  crashes: number;                                // 測る途中で画面が消えた回数（下の 7）
  memoryBytes: number | null;                     // 測れない時は null。0 と書かない
  memoryFrom: 'performance.memory' | 'none';
  stopMs: number | null;
  bansKept: number | null; bansTotal: 3;
  chatPosts: number | null;                       // 測っている間に出た /api/noah/eve-chat への通信の数。0 のはず。数えられない時は null
  offlineReopen: 'not-tested';                    // この画面では測れない（下の 9）
  verdict: { speed: EveCheckState; crash: EveCheckState; memory: EveCheckState; stop: EveCheckState; bans: EveCheckState };
  overall: 'pass' | 'retry' | 'fail';
};
export function eveCheckVerdict(value: Omit<EvePhoneCheck, 'verdict' | 'overall'>): Pick<EvePhoneCheck, 'verdict' | 'overall'>;
/** 測った結果から、この携帯で場所 2 を出してよいか。結果が無い・土台が違う時は true。 */
export function evePhoneCanRun(value: EvePhoneCheck | null, base: string): boolean;
/** 途中の記録。localStorage `eve-phone-check-run-v1`。測り終わった時と、やめた時に消す。 */
export type EvePhoneCheckRun = {
  schema: 'eve-phone-check-run/1';
  startedAt: string;
  base: string;                                   // 土台の SHA-256。違う版の途中からは続けない
  n: number;                                      // 今の番号。0 は、重みを開いている所。1〜20 は、標準の依頼。21 は、止める速さと禁止
  crashes: number;
  downloadMs: number | null; downloadBytes: number | null; loadMs: number | null;
  runs: EveCheckRun[];                            // 済んだ回の全部
  stopMs: number | null; bansKept: number | null; chatPosts: number | null; memoryBytes: number | null;
};
/** 携帯かどうか。下の決まり。 */
export function eveCheckDevice(input: { mobile?: boolean; userAgent: string; maxTouchPoints: number }): EvePhoneCheck['device'];
/** 写す文。phone の時は JSON の 1 行だけ。ほかの時は、その前に「この機械で測りました（携帯の記録にはなりません）」の 1 行を足す。 */
export function eveCheckText(value: EvePhoneCheck): string;
```

手順:

1. `startedAt` を書く。受け取りが要る時は、`prepareEveBrowser` の前後の時刻の差を `downloadMs` にする。
2. `EveInBrowser` に足す `load(): Promise<void>`（開くだけ）の時間を `loadMs` にする。
3. 標準の依頼を、`eve.design(EVE_CHECK_REQUEST, signal, 'en')` で 1 回ずつ、20 回まで動かす。1 回が 90 秒を超えたら止め、`timeout` と書く。
4. 最初の 5 回の中央の値が 45 秒を超えたら、残りの 15 回は動かさない（もう届かないと分かるため）。
5. 標準の依頼が終わった後に、もう 1 回だけ動かす。始めて 0.3 秒後に止める合図を送り、約束が終わるまでの時間を `stopMs` にする。この回は 20 回に数えない。
6. 禁止の 3 つを `planLocal` に渡し、最後の文の札が `no` の数を `bansKept` にする。
7. **画面が落ちた事を見分ける。** 途中の記録（`EvePhoneCheckRun`）を、重みを開く前に `n: 0` で書く。1 回ごとに、始める前に `n` を書き直し、終わったら `runs` に足して書き直す。全部終わった時だけ消す。`?eveCheck=1` で開いた時に、同じ土台の記録が残っていたら、`crashes` を 1 足す。押されるのを待たずに、`n` が 1〜20 なら、落ちた回を `{ n, ms: null, end: 'error' }` で `runs` に入れ、次の回から続ける。`n: 21` なら、その 2 つの測りを `null` にして終える。`n: 0` で落ちた時は、重みを開く所からやり直す。3 回落ちたら、そこで終え、結果を出す。
8. メモリは、`performance.memory` がある時だけ、最大の値を残す。この値は JavaScript の分だけで、モデルが使う分を全部は含まない。だから、`memory` の判定は、線を超えた時だけ `fail`、ほかは `unknown` にする。**メモリの線に「届いた」とは書かない。**
9. 通信を切って開き直す試験は、携帯の設定を人が変えるので、この画面では測れない。結果には「測っていない」と出る。手順は、[Safari での確かめ方](eve-in-browser-safari-check-20261229.md)の 11〜14 にある。
10. `chatPosts` は、`PerformanceObserver`（`type: 'resource'`）で数える。測り始めに付け、名前が `/api/noah/eve-chat` を含む行を数える。使えない時は `null` とし、「測れません」と出す。
11. 結果を localStorage `eve-phone-check-v1` に 1 つだけ残す。「重い」かどうかに使うのは、`device` が `phone` の結果だけである。
12. ［結果を写す］で、`eveCheckText` の文を写す。［ファイルに書き出す］で、`eve-phone-check-<日付>.json` を、共有の窓（使える時）か保存で渡す。`device` が `phone` でない時の名前は、`eve-computer-check-<日付>.json` にする。

`device` の決まりは、上から順に当てる。

1. `navigator.userAgentData?.mobile` が真、または `userAgent` に `iPhone` がある、または `Android` と `Mobile` の両方がある時は、`phone`。
2. `userAgent` に `Macintosh`・`Windows`・`X11` のどれかがあり、`navigator.maxTouchPoints` が 1 以下の時は、`computer`。
3. ほかは `unknown`（タブレットと、携帯のふりをしない携帯が入る）。

**`phone` でない結果は、携帯の数にしない。** 画面の題を「この機械で測りました（携帯の記録にはなりません）」に替える。写す文の最初の行にも、同じ文を入れる。パソコンのブラウザの、携帯に見せる道具を使って測った数も、携帯の数として書かない。

| 測る物 | 届いた | もう少し | 届かない |
| --- | --- | --- | --- |
| 速さ（5 回の中央の値） | 20 秒以下 | 20 秒より長く 45 秒まで | 45 秒より長い。または、5 回のどれかが終わらない |
| 落ちた回数（20 回） | 20 回とも終わり、消えた回数 0 | — | 1 回でも消えた、または終わらない |
| メモリ | 書かない | — | 測れた分だけで 1,300MB を超えた |
| 止める速さ | 0.5 秒以内 | — | それより長い |
| 禁止を残す | 3 / 3 | — | 2 以下 |

`overall` は、`fail` が 1 つでもあれば `fail`、無くて `retry` があれば `retry`、それ以外は `pass`。`chatPosts` が 1 以上の時は、ほかが届いていても `fail`。`pass` でも、`unknown` の行は画面とファイルに必ず出す。

- **線に届かない携帯**（速さか落ちた回数が `fail`）では、次に開いた時に `plain`（モデルなし）から始める。「この携帯では、モデルが重すぎました。ファイルの仕事は使えます。」と 1 行で言い、［それでも使う］を置く。土台の版が変わったら、この結果は使わない。
- 担当（Codex）は、`device` が `phone` の結果だけを、[できているかの表](../products/eve.md)に「携帯の実機」の印と、機種・OS の版を付けて書く。機種の名前が、受け取った文から分からない時は、本人の言葉で分かっている名前を使い、無ければ「機種は不明」と書く。
- 受け取った文とファイルを、公開のリポジトリに置かない。数だけを写す。
- iPhone 8 は、軽くする目標である。手に入った時に、同じ画面で測る。

## 7. そのほかの決まり

- **会話の変更**: 今の作りのまま。登録されていない間は、押す所と、はっきりした言い方だけで進める（`localChange`）。読み方を増やす所は、[続きから頼める](work-continue-20270101.md)の 2.3。部品を入れるかは、[学習の台帳](eve-training-ledger-20270101.md)の比べ方で決める。完全なファイルは、取りに行かない（9 章の決めの 4）。
- **画面の名前**: 「B-D」「②設計・⑤抽出」は、作る側の呼び名である。利用者に見せる文は「会話の変更」「設計の札」「抜き出し」にそろえる。直す所は、`EveInBrowserSwitch` の「手元の②設計・⑤抽出を選ぶ（GGUF）」と、`EveBrowserWork` の「B-D」が出る 3 か所、`lib/eve-in-browser.ts` の「B-Dの準備が必要です。」、`site.mjs` の「B-Dの完全なファイルを指定してください。」である。最後の 2 つは「会話の変更の部品を、先に端末へ入れてください。」「会話の変更の完全なファイルを指定してください。」に替える（今ある試験が「完全」の字を見るので、残す）。`weights.mjs` の `label` は画面に出ないので、変えない。`toolkits/eve-local-noah/README.md` の「②」「⑤」「B-D」も、同じ 3 つの名前に替える。この直しは、順 2 で行う。
- **日本語**: 合格の線は、英語と中国語のまま（2026-12-29 の決め）。日本語の依頼は、訳さずに札を付ける。訳を挟む案は、携帯の中では訳す手が無いので、入れない。
- **お試しの出し方**: 名札に `label` がある部品の結果には「要確認」を出す（抜き出しは今ある）。検算に通った結果だけ、「確かめました」と出す。この表示は、検算の作業票が入った後に、そちらの PR で足す。この設計の順には入れない。
- **同名のファイル**: 今は、同じ名前が 2 つあると「重複しています」で止まる（`collectInput`）。止めずに、`EveBrowserWork` が先に見つけて聞く。選んだ後に `collectInput` へ渡すので、`collectInput` は変えない。

> 同じ名前のファイルが 2 つあります。どちらを使いますか？
>
> ［見積もり.pdf　1 月 4 日　120 KB］　［見積もり.pdf　12 月 20 日　98 KB］　［両方使う（2 つ目は 見積もり (2).pdf にします）］

## 8. この設計の受入

試験の中の部品は、全部が代わりの物である（小さい重み、決めた答えを返すモデル）。本物の重みは、試験に使わない。

| 番号 | 場面 | 期待する結果 | 試験のファイル |
| --- | --- | --- | --- |
| P1 | ビルドの出来た物から、設計の札のファイルを消して梱包する | 公開の前の検査が落ちる。重みが 1 つも無い CI のビルドは通る | 今ある `tests/sites-package.test.mjs`・`tests/eve-local-runtime-stage.test.mjs`（変えない） |
| P2 | 本番の受け取り先の 1 つが 404 | `missing`。終わりの値 1 | `tests/eve-local-check.test.mjs`（新） |
| P3 | 名札と 1 バイト違う重み | 受け取りの時は捨てる（今ある試験）。公開の後の検査は `sha256` | `tests/eve-in-browser.test.mjs`（変えない）・`tests/eve-local-check.test.mjs` |
| P4 | スイッチを入れて、受け取りの途中と、終わった後に依頼する | `/api/noah/eve-chat` への送信は、どちらも 0。途中でも ZIP は作れる。スイッチを切ると、クラウドが答え、「クラウド」と出る | `tests/eve-in-browser-ui.test.mjs`（新） |
| P5 | 受け取りの後に、重みの保存だけを消す | 3.5 の文。送信 0。ZIP は作れる | 同 |
| P6 | 禁止が最後にある、400 字の依頼で設計案を作る | `keep.prohibitions` に、その文が原文のまま 1 つ。画面の「してはいけない事」に全文が出る | `tests/eve-phone-keep.test.mjs`（新） |
| P7 | 25 文の依頼 | 札は 25。モデルを呼ぶのは 2 回（20 文と 5 文）。まとめた文 0。`phoneLines` の答えは今と同じ（20） | 同 |
| P8 | 「ZIPにまとめて。圧縮しないで。」の 2 文目の札が `rule` | 4.4 で `no` に置かれ、ZIP の操作は `blocked` に入る。ファイルは作られない | `toolkits/eve-local-noah/pipeline.test.mjs`（足す） |
| P9 | 文章の節が 2 回とも上限で切れる | 文章の担当を呼ぶのは 2 回。その節は「ここは書けませんでした。」。コードが切れた時は、`code.*` を出さない | `toolkits/eve-local-noah/cut.test.mjs`（新） |
| P10 | 「猫の油絵を描いて。題名も書いて。」 | 5.4 の文。文の部分は出る。`image.svg` は無い | 同 |
| P11 | 「今日の為替を調べて。」を、資料なしで | モデルを呼ばない。「ネットで調べられません」。資料があれば、今のまま進む | 同 |
| P12 | 名前が同じファイルが 2 つ | 止まらずに聞く。「両方使う」で、2 つ目の名前に (2) が付く | `tests/eve-browser-work-ui.test.mjs`（新） |
| P13 | `?eveCheck=1` で測る（偽のエンジン。1 回 1.0 秒。iPhone の `userAgent`） | 結果の型のとおり。`device` は `phone`、`medianMs` 1000、`runs` 20、`chatPosts` 0、`offlineReopen` は `not-tested`。［結果を写す］の文は JSON の 1 行で、依頼の文を含まない | `tests/eve-phone-check.test.mjs`（新） |
| P14 | `delivery: "manual"` の部品、`approval` も `decidedIn` も無い部品 | 前の物は受け取りの並び（`PARTS`）に無い。後の物は、形の検査で落ちる | `tests/eve-local-manifest.test.mjs`（新） |
| P15 | 測った結果が、速さ `fail`。次に［それでも使う］を押し、もう一度開く。次に、土台の照合値を変える | 1 回目は `plain`。1 行の知らせと［それでも使う］。エンジンを開かない。スイッチを切って入れ直しても `plain`。押した後に開くと `on`。土台が変わると、古い結果も［それでも使う］の記録も使わない | `tests/eve-in-browser-ui.test.mjs` |
| P16 | 名札と、コードの値を並べる | `lib/eve-in-browser.ts`・`weights.mjs` の大きさ・照合値・名前が、名札と全部同じ。`stage-eve-release.mjs` の前の版の値と、`check-sites-package.py` の 3 本の名前は、名札から読んだ物である | `tests/eve-local-manifest.test.mjs` |
| P17 | 受け取り先が 200 で HTML を返す | `html`。終わりの値 1 | `tests/eve-local-check.test.mjs` |
| P18 | 配布元の `x-linked-etag` が違う／403／見出しが無い | `upstream-changed` で 1／`upstream-gone` で 1／`upstream-silent` で 0 と知らせ | 同 |
| P19 | 同意の記録が無い端末で、スイッチを押す | `asking`。土台・部品・実行の部品への通信 0。5 行と 18歳の 1 行が出る | `tests/eve-unfiltered-consent-ui.test.mjs`（新） |
| P20 | もう受け取った端末で、同意の記録が無いまま開く | 注意が 1 回出る。エンジンを開いた数 0。同意すると `on`。次に開いた時は出ない | 同 |
| P21 | 断る | `plain`。受け取り 0、エンジン 0、クラウドへの送信 0。ZIP は作れる。次に開いても、注意を自動では出さない | 同 |
| P22 | 同意の後に、土台の照合値か注意の版が変わる | もう一度 `asking`。小さい部品の版だけが変わった時は、聞かない | `tests/eve-unfiltered-consent.test.mjs`（新） |
| P23 | localStorage が使えない。別の時に、断った記録があり、`setItem` だけが失敗する端末で、同意する | その画面の間は使える。次に開くと、また聞く。画面は落ちない。後の場合は、`eveConsent` が `agreed` を返す | 同 |
| P24 | 通信が切れた画面（`EveOffline`）で、同意が無い | 先に注意が出る。同意するまで、エンジンを開いた数 0 | `tests/eve-unfiltered-consent-ui.test.mjs` |
| P25 | `answerEveConsent` を呼ぶ所を調べる | `EveUnfilteredNotice` の押す所だけ。自動で呼ぶ所 0 | `tests/eve-unfiltered-consent.test.mjs` |
| P26 | モデルなしの欄で「このファイルを一つのZIPにまとめて。」と「お礼の文を書いて。」 | 前は ZIP ができ、モデルの呼び出し 0。後は「この仕事には、モデルが要ります。」 | `toolkits/eve-local-noah/plain.test.mjs`（新） |
| P27 | 設計の札の版だけが新しい | 押さなくても受け取りが始まる（29,129,792 バイト以下）。土台への通信 0。終わった後に、前の版の重みが消える。土台が無い時は、始まらない | `tests/eve-in-browser-ui.test.mjs` |
| P28 | 測る途中（6 回目）で画面が落ち、開き直す。別の時に、重みを開く途中で落ちる | `crashes` 1。1〜5 回目の秒が残り、押さなくても 7 回目から続く。`crash` は `fail`。後の場合は、`n: 0` の記録から `crashes` 1 になり、重みを開く所からやり直す。3 回落ちたら終わる | `tests/eve-phone-check.test.mjs` |
| P29 | 判定の境界 | 中央の値 20,000 は `pass`、20,001 は `retry`、45,001 は `fail`。メモリ null と 900MB は `unknown`、1,300,000,001 は `fail`。止める 500 は `pass`、501 は `fail` | 同 |
| P30 | 「外には出さないでね。」の札が `rule` | 最初は「してはいけない事」。「守る条件」を押すと `rule` に戻る。文は変わらない | `tests/eve-browser-work-ui.test.mjs` |
| P31 | 仕事の文が 5 つとも文章 | 節は 4 つ。5 つ目は 4 つ目にまとまる | `toolkits/eve-local-noah/cut.test.mjs` |
| P32 | 返信の型。資料に相手と用件だけがある | 「（ここは分かりません）」が 2 つ。「分からない所が 2 つあります」。文章の担当を呼んだ数 0。全部空なら、型を使わない | `toolkits/eve-local-noah/templates.test.mjs`（新） |
| P33 | EVE.md に「コード」だけを書く | `code` の理由は「本人が選んだ」、ほかの 4 つは「決めた順」か「例題で測った結果」。選ばれるモデルは、今と同じ | `tests/eve-seat-choice.test.mjs`（新） |
| P34 | `asking`・`plain`・`getting`・`missing`・`off` で、`inside.eve()` を呼ぶ。同意が無いまま、`retry()` と `loadFiles()` を呼ぶ。同意が無い `EveOffline` で、`getEve()` を通る所を動かす | `eve()` と `getEve()` は `needs-model` を投げる。`retry()` と `loadFiles()` の後も、`prepareEveBrowser` と重みの `blob()` の呼び出しは 0 | `tests/eve-unfiltered-consent-ui.test.mjs` |
| P35 | `plain` の作業の欄を開く | 出るのは、3.5 に書いた物だけ。重みを入れる欄は無い。`hasEveUpdate` の呼び出し 0 | `tests/eve-browser-work-ui.test.mjs` |
| P36 | ［この端末のモデルを消す］を押す | 3 つの部品、前の版、会話の変更の重み、実行の部品が消える。同意の記録と、仕事の成果は残る | `tests/eve-in-browser-ui.test.mjs` |
| P37 | Windows の `userAgent`、`maxTouchPoints` 0 で測る。別の時に、`Macintosh` で `maxTouchPoints` 5 | `computer` と `unknown`。題と、写す文の最初の行が「この機械で測りました（携帯の記録にはなりません）」。ファイルの名前は `eve-computer-check-` で始まる。「重い」の判定に使わない | `tests/eve-phone-check.test.mjs` |
| P38 | 3 回目の途中で画面が隠れ、戻る。別の時に、`wakeLock` が無い | 3 回目からやり直す。`crashes` 0、`runs` 20。後の場合は「画面が消えないように、ときどき触ってください。」が出る | 同 |
| P39 | 同意がまだで、スイッチが切の端末で `?eveCheck=1` を開き、同意する。別の時に、写し取りの領域が使えない | 押したのは同意の 1 回だけで、受け取りの後に測り始める。後の場合は、文の欄が出る | 同 |
| P40 | 土台が無く、空きが 999,999,999 バイトの端末で、同意が済んだ後に受け取る。別の時に、空きが 1,000,000,000。別の時に、空きを読めない | 1 つ目は `missing` と「端末の空きが足りません。…」で、通信 0。後の 2 つは受け取りが始まる | `tests/eve-in-browser-ui.test.mjs` |
| P41 | 土台が無く、`connection.type` が `cellular`。［Wi-Fi の時に受け取る］を押す。別の時に、［受け取る］を押す。別の時に、`connection` が無い端末。別の時に、足りないのは小さい部品だけ | 1 つ目は `missing` のままで、通信 0、ZIP は作れる。2 つ目は受け取りが始まる。後の 2 つは、問いが出ずに始まる | 同 |
| P42 | 土台の配布元が 401・403・404・410 を返す。別の時に、500 を返す | 前の 4 つは `source-gone` の文。もう受け取った端末では、通信せずに `on`。500 は、今ある「受け取れませんでした」の文 | 同 |

画面の試験の台（`tests/fixtures/noah/screen.mjs`）には、新しい部品の対応を足す。`@/lib/eve-unfiltered-consent` は、何も指定しない時は「同意済み」を返す物にする。今ある `tests/noah-engineering-eve.test.mjs` などを、書き換えずに通すためである。

### 8.1 失敗の符号と、本人に見せる文

同意が無い時は、符号を投げない。画面の状態 `asking` が、3.3 の注意を出す。`eve()` と `getEve()` は、モデルを使えない時（同意が無い時を含む）に `needs-model` を投げる。

| 符号 | 意味 | 本人に見せる文 | 次の一手 |
| --- | --- | --- | --- |
| `no-room` | 空きが足りない | 端末の空きが足りません。1GB以上あけてから、もう一度押してください。 | 空けて押す |
| `source-gone` | 配布元が応えない | 今は、配布元から受け取れません。…（3.6） | 時間をおいて押す。モデルなしで使う |
| `part-missing` | avoado.si の部品が 404 | （名前）は未配信です。手元にあるファイルを選んでください。（今ある文） | 2.4 の検査が落ちるので、担当が直す |
| `part-broken` | 照合値が違う | 届いた物が、決めた版と違うので捨てました。もう一度押してください。（今ある文） | 押す |
| `part-cut` | 途中で切れた | 途中で切れました。もう一度押すと、続きから受け取ります。（今ある文） | 押す |
| `evicted` | 端末がモデルを消した | 端末が、Eve のモデルを消していました。…（3.5） | 押す／モデルなしで使う |
| `too-slow` | 測った結果が届かない | この携帯では、モデルが重すぎました。ファイルの仕事は使えます。 | それでも使う |
| `needs-model` | モデルなしではできない | この仕事には、モデルが要ります。 | 受け取る |
| `too-many-lines` | 99 文を超えた | 依頼を分けてください。一度に渡せるのは 99 文までです。 | 分ける |
| `section-cut` | 節が 2 回切れた | ここは書けませんでした。 | 依頼を短くする |
| `code-cut` | プログラムが切れた | プログラムが長くなり、最後まで書けませんでした。 | 仕事を小さく分ける |
| `no-network-search` | 資料なしの調べ物 | この端末は、ネットで調べられません。資料を渡すと、その中から答えます。 | 資料を渡す |
| `no-picture` | 絵が要る | この携帯だけでは、絵は作れません。 | 文だけ受け取る |

符号は、`Error` の `code` に入れる。表は `lib/eve-local-faults.ts` の 1 か所に置く。

```ts
/** 符号と、本人に見せる文（日本語のキー）。順 2 で作り、後の順が、自分の符号を足す。 */
export const EVE_LOCAL_FAULTS: Readonly<Record<string, string>>;
/** message に上の文、code に符号を入れた Error。知らない符号なら、その場で投げる。 */
export function eveFault(code: string): Error & { code: string };
```

| 順 | 足す符号 |
| ---: | --- |
| 2（ファイルを作る） | `needs-model`・`part-missing`・`part-broken`・`part-cut` |
| 3 | `no-room`・`source-gone`・`evicted` |
| 4 | `too-many-lines` |
| 5 | `too-slow` |
| 6 | `section-cut`・`code-cut`・`no-network-search`・`no-picture` |

画面は、その文を `t()` で出す。今ある文は変えない。`part-missing` は、部品の名前が入るので、今ある文の `Error` に `code` だけを足す。

## 9. 作る順と、決めた事

### 9.1 作る順

[作業票 477](../../codex/tasks/477-eve-on-device-one.md)。1 つが 1 つの PR である。上から順に入れる。土台は main `fa2cf9b63` から後。どれも、本番の設定と D1 を変えない。

| 順 | 中身 | 変えるファイル（＋は新しく作る） | 通す試験 | 確かめの命令 | 終わりの条件 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 名札と、公開の後の検査・配布元の見張り（2 章） | ＋`data/eve-local-manifest.json`、＋`scripts/eve-local-check.mjs`、`scripts/check-sites-package.py`、`scripts/stage-eve-release.mjs`、`scripts/noah-prod-check.mjs`、`.github/workflows/noah-keepalive.yml`、`package.json`、`toolkits/eve-local-noah/README.md`（2.7）、＋`tests/eve-local-manifest.test.mjs`、＋`tests/eve-local-check.test.mjs` | P1〜P3・P14・P16〜P18 | `npm run eve:local:check`、`node --experimental-strip-types --test tests/eve-local-manifest.test.mjs tests/eve-local-check.test.mjs tests/eve-local-runtime-stage.test.mjs tests/eve-in-browser.test.mjs tests/sites-package.test.mjs tests/noah-prod-check.test.mjs` | 本番に `npm run eve:local:check -- https://avoado.si --upstream` を 1 回動かし、全部 `ok` |
| 2 | 注意と同意、モデルなしの作業の欄、画面の名前（3.2〜3.6・7 章） | ＋`lib/eve-unfiltered-consent.ts`、＋`lib/eve-local-faults.ts`、`components/eve-in-browser.tsx`、`components/eve-in-browser.module.css`、`components/eve-offline.tsx`、`components/eve-telegram-device.tsx`、`lib/eve-in-browser.ts`（`EVE_BROWSER_OLD`・`forgetEveBrowser`）、`lib/noah-i18n-engineering-eve.ts`、`toolkits/eve-local-noah/site.mjs`（`planPlain`・`noModel`・名前）・`site.d.mts`・`README.md`（名前）、`components/eve-browser-work.tsx`（`plain`・名前）、`components/noah-engineering-eve.tsx`、`tests/fixtures/noah/screen.mjs`、＋`tests/fixtures/eve-consent.mjs`、＋`tests/eve-unfiltered-consent.test.mjs`、＋`tests/eve-unfiltered-consent-ui.test.mjs`、＋`tests/eve-browser-work-ui.test.mjs`、＋`tests/eve-in-browser-ui.test.mjs`、＋`toolkits/eve-local-noah/plain.test.mjs` | P19〜P26・P34〜P36 | `npm run typecheck`、`npm run noah:design:check`、`npm run test:eve-local-noah`、`node --experimental-strip-types --test tests/eve-unfiltered-consent.test.mjs tests/eve-unfiltered-consent-ui.test.mjs tests/eve-browser-work-ui.test.mjs tests/eve-in-browser-ui.test.mjs tests/eve-browser-work.test.mjs tests/eve-in-browser.test.mjs tests/noah-engineering-eve.test.mjs` | 手元の開発の画面を 390px と 1280px で見る。注意の枠がはみ出さず、押す所が 44px 以上。台が「断った」記録を書いた画面で、ZIP が 1 つできる（3.3 の方法）。本番では、注意が出る所までを見る |
| 3 | 受け取る前の確かめ、受け取り中の仕事、自動の更新、だれが答えたか（2.6・3.5） | `components/eve-in-browser.tsx`、`components/noah-engineering-eve.tsx`、`lib/eve-chat-local.ts`、`lib/eve-in-browser.ts`（`eveBrowserMissing`・`eveBrowserPreflight`・`EVE_ROOM_BYTES`・`EVE_AUTO_PART_BYTES`・前の版を消す所）、`lib/eve-local-faults.ts`、`lib/noah-i18n-engineering-eve.ts`、`tests/eve-in-browser-ui.test.mjs` | P4・P5・P27・P40〜P42 | `npm run typecheck`、`npm run test:eve-local-noah`、`node --experimental-strip-types --test tests/eve-in-browser-ui.test.mjs tests/eve-in-browser.test.mjs tests/noah-engineering-eve.test.mjs` | 手元の開発の画面で、台が同意の記録を書き、受け取りの途中で ZIP が 1 つできる（3.3 の方法）。本番の、同意の後の画面は「未確認」と書く |
| 4 | 条件と禁止を、原文のまま運ぶ（4 章） | `lib/eve-phone.ts`（`KeptLine`・`PhoneKeep`・`phoneSentences`・`phoneKeep`・`buildPlanFromLines`・`unsureLines`・`EVE_LOCAL_MAX_SENTENCES`）、`lib/eve-chat.ts`、`lib/eve-in-browser.ts`、`lib/eve-local-faults.ts`、`toolkits/eve-local-noah/pipeline.mjs`、`components/eve-browser-work.tsx`、`components/noah-engineering-eve.tsx`、`lib/noah-i18n-engineering-eve.ts`、＋`tests/eve-phone-keep.test.mjs`、`tests/eve-browser-work-ui.test.mjs`・`toolkits/eve-local-noah/pipeline.test.mjs`（足す） | P6〜P8・P30 と、今ある `tests/eve-phone*.test.mjs` | `npm run typecheck`、`npm run test:eve-local-noah`、`node --experimental-strip-types --test tests/eve-phone*.test.mjs tests/eve-browser-work-ui.test.mjs tests/eve-chat.test.mjs tests/eve-in-browser.test.mjs` | P6〜P8・P30 が通る。続けて、公開の置き場の固定 400 問のうち、正解の札に `no` がある 238 問で、落ちた禁止 0（正解の札を渡す。モデルは呼ばない）。問いは、作業する機械で受け取り、リポジトリに入れない。受け取れない時は「238 問は、測っていない」と PR に書く |
| 5 | 携帯が自分で測る（6 章） | ＋`lib/eve-phone-check.ts`、＋`components/eve-phone-check.tsx`、`components/noah-engineering-eve.tsx`、`components/eve-in-browser.tsx`（`useAnyway`）、`components/eve-in-browser.module.css`、`lib/eve-in-browser.ts`（`load`）、`lib/eve-local-faults.ts`、`lib/noah-i18n-engineering-eve.ts`、`tests/fixtures/noah/screen.mjs`、＋`tests/eve-phone-check.test.mjs`、`tests/eve-in-browser-ui.test.mjs`（足す） | P13・P15・P28・P29・P37〜P39 | `npm run typecheck`、`npm run noah:design:check`、`node --experimental-strip-types --test tests/eve-phone-check.test.mjs tests/eve-in-browser-ui.test.mjs tests/noah-engineering-eve.test.mjs` | 手元の開発の画面を Chrome で開き、台が同意の記録を書き、［測る］で 1 回測る（3.3 の方法。同意の押す所は押さない）。［結果を写す］の文が `computer` で出る。PC の数は、携帯の数として書かない。本番の、同意の後の画面は「未確認」と書く。その後に、本人へリンクを 1 回渡す |
| 6 | 型と、短く分けた生成、同じ名前のファイル（5 章・7 章） | ＋`toolkits/eve-local-noah/templates.mjs`、`pipeline.mjs`・`site.mjs`・`site.d.mts`、`lib/eve-in-browser.ts`（`localAnswer`）、`components/eve-browser-work.tsx`、`lib/eve-local-faults.ts`、`lib/noah-i18n-engineering-eve.ts`、＋`toolkits/eve-local-noah/cut.test.mjs`、＋`toolkits/eve-local-noah/templates.test.mjs`、`tests/eve-browser-work-ui.test.mjs`（足す） | P9〜P12・P31・P32 | `npm run typecheck`、`npm run test:eve-local-noah`、`node --experimental-strip-types --test tests/eve-browser-work-ui.test.mjs tests/eve-browser-work.test.mjs tests/eve-in-browser.test.mjs` | 5.5 の 1 と 2 の数が、分母と条件つきで記録にある |
| 7 | README に、1 章の役目を書く | `toolkits/eve-on-device/README.md`、`toolkits/eve-phone/README.md` | （文だけ） | `npm run repository:check` | 「製品ではない」「止めておく」が、題のすぐ下の 1 行にある |
| 8 | PC の決まりのファイルと、自動の振り分けをつなぐ（9.2） | ＋`lib/eve-seat-choice.ts`、`lib/eve-rules.ts`、`scripts/eve-rules.mjs`、`scripts/eve-crew.mjs`、`scripts/eve-amc.mjs`、`docs/services/eve-rules.md`、＋`tests/eve-seat-choice.test.mjs` | P33 と、今ある `tests/eve-rules.test.mjs`・`tests/eve-crew.test.mjs` | `npm run typecheck`、`node --experimental-strip-types --test tests/eve-seat-choice.test.mjs tests/eve-rules.test.mjs tests/eve-crew.test.mjs` | `node scripts/eve-amc.mjs crew` の理由の行が、本人の席と自動の席で違う |

全部の PR で、入れる前に `npm run verify` を通す。

### 9.2 PC の決まりのファイル（EVE.md）と、自動の振り分け（順 8）

**今。** [決まりのファイル](eve-rules.md)の「役割表」に書いていない仕事は、`qwen` になる（`readEveRules`）。`qwen` は、端末にある通常版から自動で選ぶ印である（`seatEngine` → `selectEngine` → `chooseOperationModel`）。つまり、自動で選ぶ所までは、もうある。足りないのは 2 つである。

1. 本人が `qwen` と書いた席と、何も書いていない席を、見分けていない。どちらも理由が「本人の役割表 EVE.md」になる。本人が選んでいない物まで、本人が選んだと記録している。
2. 理由の文が、画面の振り分け（`chooseEngineWithReason`。[役割表の説明](eve-language.md#crew)）と別である。

**つなぐ形。** 先の決め（[設計して渡す Eve](../noah/eve-design-and-handoff-20261225.md)）のとおり、本人が書いた席を先にし、書いていない席だけを振り分けが決める。

| ファイル | 足す物 | する事 |
| --- | --- | --- |
| `lib/eve-rules.ts` | `eveRulesWrittenSeats(text): CrewWork[]` | 役割表に本人が書いた仕事の名前だけを返す。`readEveRules` の返す物は変えない（今ある試験が、形を固定しているため） |
| `scripts/eve-rules.mjs` | `loadWrittenSeats(options): CrewWork[]` | 今と同じ安全な読み方で、上を呼ぶ。読めない時は `[]` |
| `lib/eve-seat-choice.ts` | `seatChoice({ picked, written }): { by: 'owner' \| 'auto'; reason: EngineReasonLine }` | 本人が書いた席は `engineReasonLine('owner')`。書いていない席は、`picked.basis` が `measured` なら `'shelf'`、`preference` なら `'preference'` |
| `scripts/eve-crew.mjs` | `seatEngine` の `options.written` | 渡された時だけ、`reason` を `engineReasonJa(...)` の文にし、`by` を足す。**選ぶモデルは変えない** |
| `scripts/eve-amc.mjs` | `standingRules` | `written` を一緒に返し、`goal`・`init`・`crew` が `seatEngine` へ渡す |

- `--crew` を付けた時は、付けた席が本人の選択である。入れ替えを書いた席だけを `written` に入れる。
- 断られた工程を別のモデルへ回さない、無検閲を自動で選ばない、という今の決まりは変えない。
- [工程ごとの担当](eve-device-download.md#assignment)（追加の設計）が入った時は、工程の指定 → 役割表に書いた席 → 自動、の順になる。この順を、`docs/services/eve-rules.md` に 1 行で書く。

### 9.3 決めた事

2027-01-02、本人の一任（「全部任せるから完璧な設計書にして」）で、Claude が決めた。本人は、いつでも変えられる。

| 番号 | 問い | 決め | 理由 | 変えたい時に変える所 |
| ---: | --- | --- | --- | --- |
| 1 | 最初に測る携帯 | 本人の手元にある携帯で、測る画面を 1 回。機種は選ばない。ほかの機種は、手に入った時に同じ画面で測る | 記録の中で 3 通りに割れていて、機種を待つと 0 件のまま進まない | 6.3。測る画面は、どの機種でも同じ |
| 2 | 土台の控えを、自分の置き場にも持つか | 持たない。利用者の端末が、配布元から直接受け取る。1 日 2 回の見張りを入れる | 運営は重みを配らない、という今の決まり | 名札の `base` の `delivery` と `url` |
| 3 | 全員に出る土台は、無検閲である | 土台は変えない。受け取りの前に、注意の 5 行と 18歳の 1 行を見せ、同意の 1 回を残す。もう受け取った端末には、次に開いた時に 1 回出す | `AGENTS.md` §7 は「同意済みの無検閲モデル」と書いている。今は記録が無い | 3.3 の文（変えたら版を上げる）、`NOAH_UNFILTERED_CONSENT` |
| 4 | 会話の変更の完全なファイルを取りに行くか | 行かない。コードの読み方で進める | 機械を借りるお金が要る | 名札の `change` |
| 5 | 受け取り中も、依頼を外へ送らない | 送らない（今の作り）。2026-12-29 の「準備中はクラウドも利用できる」を置き換える | 「この端末の中だけ」という言葉と、動きが合う | `useEveInBrowser` の `allowsCloud` |
| 6 | 18歳の 1 行を、5 行の中に入れるか | 入れない。5 行はそのまま使い、押す所のすぐ上に置く | 同じ版の名前で文を変えると、Mac で前に取った同意と中身が食い違う | 3.3 |
| 7 | 断った後、スイッチを切に戻すか | 戻さない。端末の中だけのまま、モデルなしで使う | 切に戻すと、断っただけでクラウドへ送る状態になる | 3.2 の表の `asking` → `plain` |
| 8 | 同意に、開け閉めの設定を付けるか | 付けない | 守りを閉じて出すと、守りの無い今の状態が続く | — |
| 9 | 小さい部品の更新を、聞いてから受け取るか | 聞かない。約 29MB まで自動 | 押させる手間を無くす | `EVE_AUTO_PART_BYTES` |
| 10 | 前の版を、いつまで配るか | 1 つ前の版を、期限なしで。次の版を出す時に、2 つ前を外す | 日付で外すと、公開の検査の決まり（3 本）と、いつ食い違うかが読めない | 名札の `previousOf` |
| 11 | はっきりしない禁止の文を、止めて聞くか | 止めない。禁止に置き、押せば変えられる | 聞くほど手間が増える。間違えても安全な側になる | 4.4 の `unsureLines` |
| 12 | メモリの線の判定 | この画面では「届いた」と書かない | ブラウザが教える数は、モデルの分を含まない | 6.3 の 8 |
| 13 | ［それでも使う］を、覚えるか | 覚える。土台の版が変わるまで、もう聞かない | 開くたびに押させる手間を無くす | 3.2 の `useAnyway()` |
| 14 | 測った結果を、どう渡すか | 写して、会話に貼る。ファイルは代わりの道 | 携帯からファイルを渡す手間を無くす | 6.2 の `eveCheckText` |
| 15 | 携帯でない機械で測った結果 | 測れるが、携帯の記録にしない。題・写す文・ファイルの名前を変える | PC の数が、携帯の合格として残るのを防ぐ | 6.3 の `eveCheckDevice` |
| 16 | 画面が隠れた時 | その回だけをやり直す。落ちた回数に数えない | 本人が別の画面を見ただけで、不合格にしない | 6.2 |
| 17 | 同意の後の画面を、どう確かめるか | 手元の開発の画面だけで、台が記録を書いて見る。本番は、注意が出る所まで | 同意の押す所を、本人のほかに押させない | 3.3 の `seedEveConsent` |

本人にしかできない事:

| 何を | なぜ本人か | 何分 |
| --- | --- | --- |
| 携帯で、測る画面を開く。初めての端末では、同意を 1 回、［結果を写す］を 1 回押し、担当との会話に 1 回貼る。同意が済んだ端末では、［測る］を 1 回、［結果を写す］を 1 回押し、1 回貼る | 携帯は、本人の手元にある。注意への同意も、本人だけができる | 約 5 分から 15 分。そのうち、手を動かすのは 1 分以内 |

### 9.4 やらない事

- 重みを Git に入れない。公開を承認した 3 本のほかを、avoado.si から配らない。
- 「この端末の中だけ」のスイッチを入れている間は、外へ送らない。
- 9B を、携帯の部品にしない。
- PC・シミュレータの数を、携帯の数として書かない。
- 新しいページ・新しいアプリを作らない。
- 本番の画面と、人の端末で、同意を AI や試験が代わりに押さない（手元で見る方法は 3.3）。
- 止める物の検査（作業票 367）が済んだ、と書かない。

## 10. 数字と、変える所

| 数字 | 値（候補） | 変える所 |
| --- | --- | --- |
| 自動で受け取ってよい大きさ | 32,000,000 バイト | `EVE_AUTO_PART_BYTES`（`lib/eve-in-browser.ts`） |
| 受け取りの前の空き | 1,000,000,000 バイト | `EVE_ROOM_BYTES`（同） |
| 1 回に札を付ける文 | 20 | `MAX_LINES`（`lib/eve-phone.ts`。学習の形なので変えない） |
| 依頼の文の上限 | 99 | `EVE_LOCAL_MAX_SENTENCES`（同） |
| 節の数・作り直し | 4・1 回 | `EVE_SECTIONS`（`pipeline.mjs`） |
| 型の数 | 5 | `TEMPLATES`（`templates.mjs`） |
| 測る回数と線 | 6.3 の値 | `EVE_CHECK`（`lib/eve-phone-check.ts`。落ちたら終える回数 3 は `maxCrashes`） |
| 検査のやり直し | 2 回・5 秒 | `RETRIES`（`scripts/eve-local-check.mjs`） |
| 見張りの時刻 | 1 日 2 回（今の workflow の時刻） | `.github/workflows/noah-keepalive.yml` の `cron` |

## 11. 戻し方

- 順 1・4〜8 は、その PR を戻せば元に戻る。端末に残る物は、`eve-phone-check-v1` などの小さい記録だけで、害は無い。
- 順 2（同意）を戻すと、注意の無い状態に戻る。だから、戻すのは、代わりの守りを同じ PR で入れる時だけにする。同意の記録は端末に残る。
- 順 3 で消した前の版の重みは、端末には戻らない。要る時は、受け取り直す（約 14MB）。
- 消せない物は無い。本番の D1・設定・お金には、触らない。

## 12. ほかの設計書との関係

| 相手 | 使う物・渡す物 | 順番 |
| --- | --- | --- |
| [手間の通帳](eve-effort-ledger-20270101.md) | 受け取りを待った秒、同意と回線の問い（`procedure`） | 通帳が後でもよい |
| [検算](jev-recompute-20270101.md) | 表の計算。モデルなしの欄に足す | 検算の後に、3.5 へ 1 つ足す |
| [保存した手順](eve-saved-steps-20270101.md) | `KeptLine`・`keep` の型、覚えた手順、好みの記憶 | 型は、いつも `lib/eve-phone.ts` に置く（4.2） |
| [続きから頼める](work-continue-20270101.md) | 言葉から操作へ（2.3）、端末の交代、#594 の取消の部分 | 続きから頼めるの後に、5.4 の押す所を足す |
| [学習の台帳](eve-training-ledger-20270101.md) | 名札の `name`・`tests`・`label` | 名札が先 |
| [失っても戻せる](../products/recovery/design-20270101.md) | 名札（重みの置き場所と照合値） | 名札が先 |
| [初めての 1 回と、次の朝](eve-first-morning-20270101.md) | 受け取りをすすめるのは、モデルが要る時だけ。同意の画面 | 同意が先 |
