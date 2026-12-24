# 328 Eveの役割表を公開し、MacとWebで本物のQwenを確かめる

状態: Mac 実機確認済み。Sites の公開は本番 D1 の定義照合待ち。無料実行器と Web の Qwen は未確認。担当: Codex（ノエルのMac）。コードはmainに入っている。この票では、公開と確認だけをする。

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
- [x] Macで、設計から本人確認待ち（`awaiting_owner_acceptance`）まで進んだ
- [ ] 実行器の版、Sitesの版、mainのSHA、かかった時間を `CHANGELOG.md` とこの票に書き、PRにした

確かめていない項目に印を付けない。


## 2026-12-24｜Mac 実機確認と Sites 公開前確認

- 手順 1–2。最新 `origin/main` の `504115be9276e6e3a4887cd77a4094268e5e1332` から専用 worktree を作成。依存関係を入れて指定の 5 テストファイルを実行し、37 件合格、失敗 0 件。11.36 秒。
- 手順 4、保留。現行は Sites **v430**、ソース `d5130a7ff7025c4850d522c1de1f1d10b275082d`、tree `24f5abf0aaaeff8aa8050da56d6ce59895bfe09c`。最新 main の tree は `e5b6905af58ca9186d13afd5766bec6337ec2aad`。v430 の公開処理は終了済み。公開済みソースと比較すると、新しい配備には別件の `0094_noah_hands.sql` と `0095_noah_hand_dispatches.sql` が含まれる。両方とも空の SQLite で 2 回適用して定義が一致した。本番 D1 の既存定義を照合できるまで、AGENTS.md §6・§8 の公開条件が揃わない。新版の保存・公開は未実施。
- 手順 4 の現行本番確認。架空の読書会について、既定の自動選択で Eve に相談を 1 件送り、返答を確認した。v430 の相談画面には新しい役割表がなく、Qwen の「準備中」と選択不可は本番で未確認。公開前照合と現行画面の確認は約 5 分。
- 手順 8、合格。Ollama の `qwen2.5-coder:7b`（`sha256:dae161e27b0e90dd1856c8bb3209201fd6736d8eb66298e75ed87571486f4364`）を取得。既定の `qwen` 自動割り当てで未準備だったため、設計・コード・文章・調べ物・雑用をそのモデルに明示指定。架空の年末日数コマンドを題材に `crew → goal → approve → run` を 1 周し、`awaiting_owner_acceptance` に到達。モデル取得 70.66 秒、CLI 144.22 秒（設計 33.54 秒、実行 109.81 秒）。
- 残件。手順 3 の無料実行器 `noah-free-cloud-agents` の現行版取得は Cloudflare 本人ログイン待ち。配備前後の版は未取得。手順 4 の公開と公開後確認、手順 5–6 の Web での Qwen の選択・作成・実行、手順 7 の失敗時対応は未実施。
