# 328 Eveの役割表を公開し、MacとWebで本物のQwenを確かめる

状態: 未着手。担当: Codex（ノエルのMac）。コードはmainに入っている。この票では、公開と確認だけをする。

正本: [Web版の役割表](../../docs/services/eve-language.md#crew-web)、[Macの役割表](../../docs/services/eve-language.md#crew)。

## 順番（1つずつ。前が終わるまで次へ進まない）

1. mainを最新にする。`git fetch origin && git switch main && git pull --ff-only`。未保存の変更があれば、消さずに別のworktreeを作る。
2. 試験: `node --experimental-strip-types --test tests/eve-role-table.test.mjs tests/eve-crew.test.mjs tests/noah-free-cloud.test.mjs tests/noah-cloud-runtime.test.mjs tests/eve-chat-runtime.test.mjs`。1つでも落ちたら止めて報告する。
3. クラウドの実行器を更新する。`services/noah-cloud-agents` で `npm ci`、続けて `npx wrangler deploy --config ./wrangler.free.jsonc`。更新の前に `npx wrangler deployments list --config ./wrangler.free.jsonc` の今の版を控える。秘密の値は変えない。表示や記録にも出さない。`wrangler.jsonc`（有料のコンテナ版）は配備しない。
4. avoado.siを、AGENTS.md §8の手順でSitesへ公開する。この変更にmigrationは無い。
5. 本番の `https://avoado.si/noah/engineering?eveStart=new` を開く。「役割表」を開き、「全部Qwenにする」を押せる事を確かめる。押せなければ手順3を見直す。
6. 私的な情報を入れず、「会議メモから担当者別のタスクを作りたい」と相談する。設計案が出たら「自分用に作成」を押し、できたAgentに架空の会議メモを1件渡す。使う無料枠を抑えるため、1周だけにする。
7. 6が失敗したら、同じ事を繰り返さない。HTTPの状態と `error` の値を控える。`invalid_reply` なら、返答の `finish_reason` と `content` の型だけを調べる（本文は記録しない）。直す時は新しい枝とPRにする。直らなければ、手順3で控えた版へ `npx wrangler rollback <版> --config ./wrangler.free.jsonc` で戻す。
8. Macの役割表を確かめる。`ollama list` を見て、`qwen2.5-coder:7b` が無ければ `ollama pull qwen2.5-coder:7b`（約4.7GB。空き容量が15GBより少なければ `qwen2.5-coder:3b` にする）。続けて下を実行する。

```sh
C=qwen+code=ollama/qwen2.5-coder:7b
D="$(mktemp -d)/newyear"
node scripts/eve-amc.mjs crew "$C"
node scripts/eve-amc.mjs goal "$D" "今日から大晦日まであと何日かを表示するNode.jsの小さなコマンドを、標準機能だけで作る。" --crew "$C"
node scripts/eve-amc.mjs approve "$D" 0 synthetic-test
node scripts/eve-amc.mjs run "$D"
```

`qwen` が準備できていないと出たら、`+` でほかの仕事も入れてあるモデルに替える（例: `qwen+design=ollama/名前:版`）。無検閲モデル（`huihui`）の同意は、ノエル本人だけができる。代わりに同意しない。

## 終わりの条件

- [ ] 本番の役割表でQwenを選べる
- [ ] 本番で、設計・手順づくり・実行の3つがQwenで1回ずつ返った
- [ ] Macで、設計から本人確認待ち（`awaiting_owner_acceptance`）まで進んだ
- [ ] 実行器の版、Sitesの版、mainのSHA、かかった時間を `CHANGELOG.md` とこの票に書き、PRにした

確かめていない項目に印を付けない。
