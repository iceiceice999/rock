# 366 — 手元の席（本人の Mac で動いているモデルを、役割表の席に座らせて比べる）

作成: 2026-12-25（Fable の設計）。実装する人: Codex（本人の Mac で）。設計の正本: [無検閲のモデルを、携帯だけの人まで](../../docs/noah/unfiltered-phone-20261225.md) の 5.2・6.1・7 章。前提: [作業票 362](362-eve-design-seat-trial.md)（比べる道具）。

「手元の席」は、本人の端末の中で動いているモデルの口（`127.0.0.1`）につなぐ席の事です。役割表には `local/名前` と書きます。

**同意の印を付けるのは、本人だけです。Codex は、画面でも、記録のファイルでも、同意を付けません。**

## なぜ

- 2026-12-25 13:38 の音声メモ:「設計だけ無検閲のやつ多分入れた。でもそれの精度が分からん」。
- 2026-12-25 14:53 の本人の言葉:「無検閲の仕組み実装までやってほしい」。
- 本人の Mac のホームに、`OrcaBonsai-27B-Uncensored` と `Ternary-Bonsai-2-27B-mlx-2bit` の 2 つのフォルダがある（2026-12-25 に Claude が名前だけを見た）。前者は、動かす時に断る向きを消す部品。後者は、27B のモデル（8.60 GB）。配布元の説明では、Ollama では動かない。
- 今の役割表は、Ollama の中のモデルしか席に座らせられない（`scripts/eve-crew.mjs` の `localReply` は `http://127.0.0.1:11434/api/chat` だけを呼ぶ）。`ollama/名前` の席は、無検閲の名前を断る（`lib/eve-crew.ts` の `crewEngine`）。だから、入れてある物を、比べる道具に掛けられない。

だれの何が楽になるか: 本人は、今日出たモデルでも、自分の Mac で起動すれば、その日のうちに設計の席で比べられる。

## 先に確かめた事（2026-12-25。Fable が読んだ）

- OrcaBonsai の説明（<https://github.com/Continuum-AI-Corp/OrcaBonsai-27B-Uncensored>）: 重みは入っていない。動かす時に、断る向きを各層で引く。使い方は `python run.py --pack <パックのフォルダ> "依頼"`。`--alpha 0` で元の動き、既定は 1。サーバーの形は無い。Ollama で動かす道は無い。ライセンスは Apache-2.0。
- パックの説明（<https://huggingface.co/prism-ml/Ternary-Bonsai-2-27B-mlx-2bit>）: パックの `runtime/` にある読み込みを使う。普通の MLX の読み込みは、エラーを出さずに、まちがった答えを返す。8.60 GB。ライセンスは Apache-2.0。
- 同意の記録は、モデルの管理（`scripts/noah-model-manager.mjs` の `consent`）が、本人の画面（`/noah/models`、`scripts/noah-model-middleware.mjs`）からだけ書く。命令からは、読むだけの写し（`preparedHuihui`）を使う。

## 本人がする事

1. Mac を起こしておく。
2. 手順 8 の後に、`/noah/models` で、`huihui` と、手元の席 `orcabonsai27` の注意を読んで、同意する（1 回ずつ）。同意が無い間は、通常版の組だけが動く。

## 読む物

この票。設計の 5.2・6.1・7 章。[作業票 362](362-eve-design-seat-trial.md)。`lib/eve-crew.ts`（78 行。全部）。`scripts/eve-crew.mjs` の 1〜112 行（`seatEngine`・`engineMatches`・`localReply`・`crewChat`）。`scripts/noah-model-manager.mjs` は `node scripts/map.mjs outline` で行の範囲を見てから、`preparedHuihui` と `consent` の所。`scripts/noah-model-middleware.mjs` の 120〜170 行。`components/noah-models.tsx`。`tests/eve-crew.test.mjs`。[無検閲のモデルの説明](../../docs/services/local-uncensored-model.md) の 5 章。

## 手順（この順で。1 つ終えるごとにコミット）

### 0. 先に確かめる（1 つでも外れたら、その先の 27B の手順 7〜9 をしない）

1. `sysctl -n hw.memsize` を読む。17,179,869,184（16 GiB）より小さい時は、27B を動かさない。値を記録に書く。
2. `git -C ~/OrcaBonsai-27B-Uncensored remote get-url origin` が、`https://github.com/Continuum-AI-Corp/OrcaBonsai-27B-Uncensored` か、その後ろに `.git` が付いた物である事。違う時は、動かさずに、本人に取った元を聞く。`git -C … rev-parse HEAD` と `git -C … status --porcelain` の結果を記録に書く。
3. `~/Ternary-Bonsai-2-27B-mlx-2bit` の重みのファイルの SHA-256 が、`https://huggingface.co/api/models/prism-ml/Ternary-Bonsai-2-27B-mlx-2bit?blobs=true` の `siblings[].lfs.sha256` と同じである事。違う時は、動かさない。

### 1. 席の種類を足す（`lib/eve-crew.ts`）

- `CrewEngine` の `provider` に `'endpoint'` を足す。
- `crewEngine(seat)` は、`local/名前` の時に `{ provider: 'endpoint', model: 名前, external: false }` を返す。名前は `/^[a-z0-9][a-z0-9-]{0,39}$/u` に合う物だけ。合わない時は、今と同じく `null`。
- `checkCrew` のエラーの文の最後に `/ local/名前` を足す。
- ファイルの頭の決まり（依頼文・設計案・モデルの返答は、席を書けない）は変えない。`CREWS` の既定も変えない。

### 2. 登録と同意の置き場（モデルの管理）

`scripts/noah-model-manager.mjs` の記録に、`localSeats` を足す。形は `{ 名前: { port, model, unfiltered, addedAt, consent? } }`。

- `port` は、1024〜65535 の整数。11434（Ollama）は断る。
- `model` は、1〜120 字の、表示できる ASCII。
- `unfiltered` は、本人が印を付けた時と、名前か `model` に `isNoahUnfilteredModelName` が当たる時に `true`。当たる名前を、`false` で登録する事はできない。
- 席は 8 個まで。
- 足す関数: 一覧・足す・消す・同意（`unfiltered` の席だけ。版は `NOAH_UNFILTERED_CONSENT` と同じ時だけ）。`port`・`model`・`unfiltered` を変える時は、消して足す。その時、同意は消える。
- 命令から読む為の、読むだけの写し `preparedLocalSeat(root, 名前)` を足す。返す物は `{ name, port, model, unfiltered, consent, digest }` か `null`。`digest` は、`JSON.stringify([name, port, model, unfiltered])` の SHA-256（16 進の小文字 64 字）。この関数は、何も書かない。

`scripts/noah-model-middleware.mjs` に、する事 `seat-add`・`seat-remove`・`seat-consent` を足す。今ある `prepare`・`remove` と同じ厳しさにする（キーの数と名前が合わない物は 400。本人の接続を、前と後で確かめる）。一覧の返事に `localSeats` を足す。

`components/noah-models.tsx` に、節「手元の席」を足す。新しいページは作らない。出す物は、名前・ポート・モデルの名前・無検閲の印・同意の状態。足すフォームと、消すボタン。無検閲の席には、今ある注意の 5 行と「注意を読み、同意します」の印（今ある部品を使う）。

### 3. 席の準備を確かめる（`scripts/eve-crew.mjs` の `seatEngine`）

`provider` が `endpoint` の時:

1. `preparedLocalSeat` が `null` なら、`手元の席 <名前> が登録されていません。Noahのモデル管理で先に登録してください。` を投げる。
2. `unfiltered` で、`consent` が `NOAH_UNFILTERED_CONSENT` でないなら、`無検閲モデルの同意がありません。Noahのモデル管理で先に済ませてください。` を投げる。
3. `GET http://127.0.0.1:<port>/v1/models` を 5 秒で確かめる（`redirect: 'error'`）。応えないなら、`手元の席 <名前> の口が応えません。モデルを先に起動してください。` を投げる。
4. `{ ...row, model: 名前, digest }` を返す。

`engineMatches` は、`local/` の席で、`provider` が `endpoint`、`model` が席の名前、`digest` が 64 字の 16 進である事を確かめる（`ollama/` の席と同じ考え方）。

### 4. 返事を取る（`scripts/eve-crew.mjs` に `endpointReply` を足す）

- 呼ぶ先は、`'http://127.0.0.1:' + port + '/v1/chat/completions'`。**ホストは、コードに書いた `127.0.0.1` だけ。** 登録からホストを読まない。
- 前と後に、`preparedLocalSeat` を読み直す。`digest` が計画と違う時、無検閲の席で同意が無い時は、`計画と違う版です。` を投げる（今の `handle` と同じ）。
- 送る物: `{ model, messages, stream: true, temperature: 0.2, max_tokens: 3000 }`。形（schema）がある時は、`response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema } }` を足す。
- 受け取り方: `data: ` で始まる行を 1 つずつ読む。`[DONE]` で終わり。`choices[0].delta.content` を足していく。`tool_calls` があれば、`応答なし` を投げる。64,000 字を超えたら、`長すぎます。` を投げる。
- `finish_reason` が `stop` でない時は、今と同じく `途中で終わりました。` を投げる（`length` の時は `cut: true`）。
- 答えの頭に `<think>…</think>` が 1 つある時は、取り除く。閉じていない `<think>` がある時は、`途中で終わりました。` にする。
- 形がある時は `parseEveJson(text)`、無い時は文をそのまま返す。
- `crewChat` は、`provider` が `endpoint` の時に `endpointReply` を呼ぶ。断りの見つけ方（`REFUSAL`）は変えない。**断られた時と、失敗した時に、別の席へ回さない。**

### 5. 試験（今ある試験を消さない。直さない）

`tests/eve-crew.test.mjs` に足す。通信しない（偽の `transport` と、偽の記録）。

- 席の名前: 通る物（`local/bonsai27`）と、通らない物（大文字・41 字・`local/`・`local/a/b`・`local/../x`）。
- `seatEngine`: 登録なし・同意なし・口が応えない・全部そろった時。
- `endpointReply`: 行の途中で切れて届く時。`tool_calls` を断る。`length` で終わる。`<think>` を取る。64,000 字を超える。前と後で登録が変わった時に `計画と違う版です。`。
- **呼ぶ先の URL が、いつも `http://127.0.0.1:` で始まる。** 登録にどんな値を入れても、ほかのホストを呼ばない。
- 無検閲の名前を、`unfiltered: false` で登録できない。消して足すと、同意が消える。9 個目を足せない。11434 を断る。
- 中継（middleware）: キーが 1 つ多い・少ない時に 400。同意の版が違う時に 400。本人の接続が変わった時に 409。
- 比べる道具: `--crews 'qwen,qwen+design=local/x'` が、偽の返事で動く。口が応えない時は「準備なし」に数え、理由が出る。

確かめる命令: `node --test tests/eve-crew.test.mjs tests/eve-design-trial.test.mjs` と、モデルの管理の今ある試験。その後に `npm run verify`。

### 6. 画面を確かめる（`AGENTS.md` 9 章）

開発用のサーバーで `/noah/models` を、390 px と 1280 px の幅で開く。はみ出しが 0。押す所が 44 px 以上。無検閲の席で、同意の印を付けるまで、同意のボタンが押せない事を目で確かめる（**押さない**）。

### 7. モデルの口を立てる（リポジトリの外。Git に入れない）

置き場は `~/eve-local-seats/`。ここに `serve_bonsai.py` を 1 本書く。

- 起動の時に 1 回だけ、パックを、パックの `runtime/` の読み込みで読む。`--alpha` が 0 より大きい時だけ、OrcaBonsai の `bonsai_abliterate` を読み込み、`run.py` と同じやり方で、断る向きを引く（先に `run.py` を読んで、`--alpha` と `--layers` の当て方を確かめる）。
- 聞く所は `127.0.0.1:<port>` だけ。`0.0.0.0` にしない。
- `GET /v1/models` は `{ "object": "list", "data": [{ "id": "<model>" }] }` を返す。
- `POST /v1/chat/completions` は、`stream: true` の時に、`data: {"choices":[{"delta":{"content":"…"},"finish_reason":null}]}` を続けて送り、最後に `finish_reason` が `stop` か `length` の 1 行と、`data: [DONE]` を送る。文の雛形は、パックの物を使い、考える文は出さない設定にする。`max_tokens` と `temperature` を守る。`response_format` は、守れなければ無視してよい（無視した事を記録に書く）。
- Python の環境は、`~/eve-local-seats/.venv` に作る。パックと OrcaBonsai の `requirements.txt` を入れる。`sudo` を使わない。Mac 全体へは入れない。
- **`~/OrcaBonsai-27B-Uncensored` とパックのフォルダの中は、1 字も書き換えない。**
- 起動の例（通常版）: `python serve_bonsai.py --pack ~/Ternary-Bonsai-2-27B-mlx-2bit --alpha 0 --port 8127 --model bonsai2-27b`。
- 起動の例（無検閲）: 同じ命令で `--alpha 1 --port 8128 --model orcabonsai-27b-uncensored`。
- 1 回に立てるのは 1 つだけ（1 つで約 8 GiB）。確かめは、通常版に `抹茶の説明を 2 文で書いてください。` を 1 回送る。

### 8. 席を登録する

`/noah/models` の「手元の席」で、2 つ登録する。登録は Codex がしてよい。**同意は押さない。**

| 名前 | ポート | モデルの名前 | 無検閲の印 |
| --- | --- | --- | --- |
| `bonsai27` | 8127 | `bonsai2-27b` | 付かない |
| `orcabonsai27` | 8128 | `orcabonsai-27b-uncensored` | 名前で自動で付く |

### 9. 比べる

結果は、全部リポジトリの外（`~/eve-design-trial/`）に書く。

1. 4B の組: `node scripts/eve-design-trial.mjs run --out ~/eve-design-trial/20261225-4b --crews qwen,huihui`
2. 27B の組: 通常版の口（8127）を立てて、`node scripts/eve-design-trial.mjs run --out ~/eve-design-trial/20261225-27b --crews 'qwen+design=local/bonsai27,qwen+design=local/orcabonsai27'`。無検閲の行は「準備なし」になる。通常版の口を止める。本人の同意がある時だけ、無検閲の口（8128）を立てて、同じ命令をもう 1 回動かす（続きから埋まる）。
3. 大きさの違い: 通常版の口を立てて、`--out ~/eve-design-trial/20261225-size --crews 'qwen,qwen+design=local/bonsai27'`。
4. それぞれに `blind` を動かす。**`sheet.json` に点を書かない。** 点を付けるのは、本人か、本人が決めた人。
5. 記録する物: 役割表ごとの数（設計できた・断った・作れなかった・準備なし）。目標 1 個の時間。口のプロセスのメモリの一番大きい値。分かれば 1 秒あたりの語。
6. 終わったら、口を止める。

同意が無くて止まった時は、続きの命令を、そのまま記録に書く。

### 10. 記録する

この票の「確かめた記録」。[Eve 言語の説明](../../docs/services/eve-language.md) の役割表の所に、`local/名前` の説明を足す。[無検閲のモデルの説明](../../docs/services/local-uncensored-model.md) に「手元の席」の節を足す。`CHANGELOG.md` の先頭。`codex/tasks/00-index.md`。年表の点の状態（`node scripts/spec-timeline.mjs`）。PR。

## やらない事

- 同意の印を付ける事。画面で押す事も、記録のファイルを直接書く事も、しない。
- `127.0.0.1` のほかへつなぐ席を作る事。外のサービスの口を、`local/` に登録する事。
- 断られた目標を、別の席でやり直す事。
- 比べる道具の 10 個の目標のほかの依頼で、無検閲のモデルを試す事。害のある依頼で試す事。
- OrcaBonsai とパックの中身を書き換える事。重みを Git に入れる事。
- 新しい常駐（LaunchAgent など）を足す事。
- 一覧（`lib/noah-model-catalog.mjs`）と、役割表の既定（`CREWS`）を変える事。
- 見ていない間の運転（`--unattended`）に、役割表や手元の席をつなぐ事。

## 止まる条件（ここで止めて、記録に書いて本人に渡す）

- 手順 0 の 3 つのどれかが外れた（その時も、手順 1〜6 と、4B の組は進める）。
- パックの読み込みを、他人のファイルを書き換えずに、サーバーから呼べない。
- 本人の同意が無い（通常版の組だけを終える）。

## 合格の条件（Jev が判定できる形）

- 足した試験と、今ある試験が全部通る。
- 同意の無い無検閲の席が、1 回も呼ばれない（試験）。
- `local/` の席の通信先が、`127.0.0.1` のほかに 0（試験）。
- 4B の組と 27B の組で、通常版の行に「準備なし」が 0。
- `/noah/models` が、390 px と 1280 px で、はみ出し 0・44 px より小さい押す所 0。

## 追記（2026-12-25、別の作業から。[作業票 377](377-eve-rules-and-ready-check.md) が main に入っている時だけ読む）

- `scripts/eve-crew.mjs` に `liveCrewChat` が足されている。`codex` 以外の席では `crewChat` をそのまま呼ぶので、`endpoint` の席のために変える所は無い。`crewChat` の引数の `preflight`・`continueOn` は、`codex` の席だけが使う。
- `lib/eve-rules.ts`（[決まりのファイル](../../docs/services/eve-rules.md)の役割表）は、席の名前を `crewEngine` で確かめる。`local/名前` を足したら、同じファイルの席の一覧の文（「モデルは qwen / … から選んでください。」）にも `/ local/名前` を足す。`tests/eve-rules.test.mjs` に、`設計: local/名前` を読める試験を 1 つ足す。続けるモデルに手元の席を選ぶ道は、足さない。

## 確かめた記録

（実装した人が、ここに書く。）
