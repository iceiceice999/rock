# 379 — 377 を本物の Mac と Codex で確かめる。利用枠切れの見分けの材料を集める

作成: 2026-12-25（Fable）。実装する人: Codex（Mac の上で動かせる人）。先に要る物: 377（main に入っている事）。

## なぜ

377（決まりのファイルと、送る前の確かめ）は、偽物の Codex・偽物の確認の窓・偽物の網で試験した。本物の Mac では、まだ動かしていない。確かめていないのは次の 4 つ。

1. `codex login status` の終了値（ログインしている時は 0、していない時は 0 でない、という前提）。
2. Mac の確認の窓の 3 つの答え（送る・キャンセル・60 秒答えない）の読み分け。
3. 行き先へつながらない時の、Mac での誤りの名前。
4. Codex の利用枠が切れた時の出力（今は見分けられず、止まる）。

## 守る事

- 本人の Codex のログインを切らない。Wi-Fi を切らない。利用枠をわざと使い切らない。
- 依頼の文・Codex の出力の本文を、リポジトリに入れない。入れるのは、終了値・誤りの名前・出来事の種類の名前だけ。
- 結果は、この作業票の一番下の「結果」に書く。

## 手順（番号の順に）

1. main を取り込み、Mac の Eve を作り直す。

   ```sh
   umask 077
   dir="$HOME/Library/Application Support/Noah/eve-mac"
   node scripts/build-eve-mac.mjs "$dir/eve.next.mjs" && mv "$dir/eve.next.mjs" "$dir/eve.mjs"
   ```

2. 決まりのファイルを置き、読み取りを確かめる。`found` が `true`、終了値が 0 である事。`rules` の行の数は、main に入っている作業票で決まる（377 だけなら 7 行。380 までで 9 行。381 までで 10 行。382 までで 11 行）。数を結果に書く。

   ```sh
   cp examples/eve-agent-engineering/EVE.md "$HOME/Library/Application Support/Noah/EVE.md"
   chmod 600 "$HOME/Library/Application Support/Noah/EVE.md"
   node scripts/eve-amc.mjs rules; echo "exit=$?"
   ```

3. ログインの終了値を確かめる。2 行目は、空の置き場を使うので、本人のログインに触らない。

   ```sh
   codex login status >/dev/null 2>&1; echo "logged-in exit=$?"
   CODEX_HOME="$(mktemp -d)" codex login status >/dev/null 2>&1; echo "empty-home exit=$?"
   ```

   1 行目が 0、2 行目が 0 でない事。違った時は、`scripts/eve-operation.mjs` の `signInState` の前提が崩れているので、結果に書いて、ここで止まる。

4. 送る前の確かめを、本物で 1 回ずつ動かす。1 行目は `null`、2 行目は `signed-out`、3 行目は `false` が出る事。

   ```sh
   node --experimental-strip-types -e "import('./scripts/eve-operation.mjs').then(async m => console.log(await m.outsideReady('codex', AbortSignal.timeout(20000))))"
   CODEX_HOME="$(mktemp -d)" node --experimental-strip-types -e "import('./scripts/eve-operation.mjs').then(async m => console.log(await m.outsideReady('codex', AbortSignal.timeout(20000))))"
   node --experimental-strip-types -e "import('./scripts/eve-operation.mjs').then(async m => console.log(await m.reachable(['invalid.invalid'], AbortSignal.timeout(20000))))"
   ```

5. 役割表の `codex` の席で、ログインを確かめられない時に続く事を確かめる。計画は本物のログインで作り、動かす時だけ空の置き場を使う。

   ```sh
   job="$(mktemp -d)/job"
   node scripts/eve-amc.mjs goal "$job" "今日から大晦日まであと何日かを表示するNode.jsの小さなコマンドを、標準機能だけで作る。" --crew qwen+code=codex
   node scripts/eve-amc.mjs approve "$job" 0 synthetic-test
   CODEX_HOME="$(mktemp -d)" node scripts/eve-amc.mjs run "$job"
   node scripts/eve-amc.mjs status "$job" | grep -c "ログインを確かめられないので"
   ```

   最後の数が 1 以上である事。Codex の利用枠が減っていない事（Codex の画面で見る）。

6. 確認の窓（ここは本人が押す。3 回で 5 分ほど）。デスクトップの `Eve.command` を開き、短い目標で設計し、「Codexに渡す」を 3 回試す。

   | 回 | する事 | 出るはずの物 |
   | --- | --- | --- |
   | a | 「Codexに送る」を押す | 見出しが `Codexの実装案` |
   | b | 「キャンセル」を押す | `Macで確認されなかったため、送信しませんでした。` |
   | c | 60 秒、何も押さない | `本人の確認が無かったので、Codex へは送らず、Qwen（…）で続けました。` と、見出し `Qwen（…）の実装案` |

7. 確認なしの決まり。EVE.md の `- codex: 毎回確認する` を `- codex: 確認なしで渡す（1日2回まで）` に替え、「Codexに渡す」を 3 回押す。1 回目と 2 回目は窓が出ず、`今日 1 回目`・`今日 2 回目` の 1 行が出る。3 回目は窓が出る。`eve-sends.json` の権限が `600` である事（`stat -f '%Lp'`）。終わったら、EVE.md を元の行に戻す。

8. 画面の文。「Codexに渡す」の下の文が `返事が無い時と、Macでの確認に答えが無い時は、このMacのモデルで続けます。` になっている事。390px と 1280px で、横のはみ出しが無い事。

9. 利用枠切れの材料（**自然に切れた時だけ**）。Codex が利用枠の上限を知らせた時に、次を 1 回動かし、出来事の種類の名前と、誤りの文の最初の 40 字だけを控える。本文は控えない。

   ```sh
   printf '%s' 'こんにちは' | codex exec --ephemeral --skip-git-repo-check --sandbox read-only --json - 2>/dev/null | jq -r '.type' | sort | uniq -c
   ```

   材料がそろったら、見分け方の案（どの種類の出来事の、どの欄で見分けるか）を「結果」に書く。実装は別の作業票にする。見分けられる形が無ければ、「見分けられない」と書く。

   見分けた後の動き（別の置き場へ 1 回回すか）は、[作業票 370](370-eve-engine-router.md) の `classifyStall`・`decideFallback`（`rate-limit`）が決める。この票が集めるのは、Codex の出力を `rate-limit` と見分ける材料だけ。

## 2026-12-25 17:25 の本人の答えで足す手順（作業票 380 が main に入っている時。手順 9 の後に行う）

10. **送る量の上限。** EVE.md の `## 外のモデル` に `- codex に送る量: 1日1000字まで` を足す。手順 5 と同じ計画を、新しいフォルダで、本物のログインのまま動かす。

    ```sh
    job="$(mktemp -d)/job"
    node scripts/eve-amc.mjs goal "$job" "今日から大晦日まであと何日かを表示するNode.jsの小さなコマンドを、標準機能だけで作る。" --crew qwen+code=codex
    node scripts/eve-amc.mjs approve "$job" 0 synthetic-test
    node scripts/eve-amc.mjs run "$job"
    node scripts/eve-amc.mjs status "$job" | grep -c "上限に届いたので"
    cat "$HOME/Library/Application Support/Noah/eve-sends.json"
    ```

    最後から 2 つ目の数が 1 以上である事（コードの担当への依頼は 1,000 字を超えるので、Codex へ送らず、端末のモデルで続く）。`eve-sends.json` に、依頼の文が入っていない事（日付・回数・文字の数だけ）。終わったら、足した行を消す。

11. **書き直し。** 手順 5 で作った計画（Codex のログインを確かめられず、端末のモデルで続けた物）を使う。本物のログインがある状態で、次を動かす。

    ```sh
    next="$(mktemp -d)/job"
    node scripts/eve-amc.mjs rewrite "$job5" "$next"; echo "exit=$?"     # $job5 は、手順 5 のフォルダ
    node scripts/eve-amc.mjs approve "$next" 0 synthetic-test
    node scripts/eve-amc.mjs run "$next"
    node scripts/eve-amc.mjs status "$next" | grep -c '"switched"'
    ```

    `rewrite` の終了値が 0 で、標準エラーに `書き直しの下書きを作りました。` の 1 行が出る事。動かした後、`switched` の数が 0（今度は Codex が答えた）。手順 5 のフォルダの中身が、変わっていない事（`rewrite` の前後で `shasum -a 256 "$job5"/*.json` を比べる）。ネットを切らずに確かめる。

12. **おすすめの決まりを置く（本人の答え「適切に設定して」）。** 確かめが全部終わったら、`examples/eve-agent-engineering/EVE.recommended.md` を、`~/Library/Application Support/Noah/EVE.md` に写す（`chmod 600`）。`node scripts/eve-amc.mjs rules` の出力を、結果に書く。Mac の「Codexに渡す」を 1 回押し、窓が出ずに `今日 1 回目` の 1 行が出る事。**置いた事を、本人に知らせる。**（戻す時は、このファイルを消す。）

返事が無かった後の 10 分の休み（380 の 4.2）は、本物の Codex を黙らせる方法が無いので、この票では確かめない（偽物での試験だけ）。

## 合格の条件

手順 2〜5 と 7、足した 10〜12 が、書いたとおりに出る。6 の 3 回が、表のとおりに出る。違った所は、直さずに、結果に書く（直すのは、設計を確かめてから）。

## 結果

（まだ）
