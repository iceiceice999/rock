---
name: noah-earn-engine
description: Implement or change how Noah/Eve earns by itself - the 569 earning blueprints, the daily run engine, the earn button, the parts (SNS, articles, tools, proposals) and the "your turn" list. Use for tickets 122, 130, 369, 380, 412, 415 or any request about 稼ぐ・稼ぎ方・設計図・仕事を作る・AI インフルエンサー・ココナラ.
---

# 稼ぎ方の設計図を回す — どこを読み、何を真似して作るか

設計は、もう決まっている。新しく考えずに、下の「正本」を読んで実装する。食い違ったら、日付の新しい決定（`docs/structure/07-decisions-from-minutes.md`）、次に `AGENTS.md`、次に正本が勝つ。

## 言葉の読み方（まちがえやすい）

- 本人が「ココナラ」「稼ぐ」と言う時は、ココナラへの応募だけの事ではない。**自分で仕事を作り、ひとりでに稼ぐ物の全部**。AI のインフルエンサーは、例の 1 つ。
- 本命は「作る」（お金を生む物を立ち上げて育てる）。「取る」（募集に応募する）は入口。どちらも、同じ 1 つの運転で動かす。
- 手で使う下書きの道具を作って、「稼ぐ」ができたと言わない。

## 読む順（全部は読まない。書いてある所だけ）

1. 渡された作業票（今は `codex/tasks/415-earn-engine-daily-run.md`）。
2. `node scripts/map.mjs outline docs/noah/spec-122-business-blueprints.md` で範囲を見て、5〜7 章と 12 章。
3. `docs/noah/eve-company-roles-20261225.md` の 3〜6 章（モデルに持たせる物と、持たせない物）。
4. 触る束の行だけ、下の表から。

## 正本（決まりを知りたい時）

| 知りたい事 | 読む所 |
| --- | --- |
| 設計図の形・部品の確かめ方・回し方・お金・続けるか止めるか | `docs/noah/spec-122-business-blueprints.md` 3・5・6・7・12 章 |
| 何をモデルに、何をコードに持たせるか | `docs/noah/eve-company-roles-20261225.md` 3〜6 章 |
| 稼ぐボタンの押し方・紙・状態 | `docs/noah/earn-button-20261225.md` 4 章、`codex/tasks/412-earn-button-start.md`（PR #478）の D5〜D7 と束 3〜5 |
| 「仕事を作る」と AI のインフルエンサー、出す前の検査 | `docs/services/noah-create-influencer.md` |
| 組み合わせ・つなぎ目・試運転 | `docs/services/eve-si.md` |
| 小さな道具で稼ぐ | `docs/services/eve-small-tools.md` |
| SNS に出してよい条件 | `docs/services/noah-sns-extension.md`、`codex/tasks/363-eve-publicity-x.md` |
| 続けて任せる仕組み | `docs/services/noah-standing.md` |
| 手・委任状・売り場の決まり | `docs/services/noah-hands.md`、`docs/services/noah-dove.md`、`docs/services/noah-earn-venues.md` |
| もう決まった事 | `docs/timeline/earn.md`（本人に聞く前に読む） |

## コード（探すファイル）

| 役目 | ファイル | 見る所 |
| --- | --- | --- |
| 設計図 569 通りを作る・並べる | `lib/noah-business.ts` | `noahBlueprints`・`noahPlanBlueprints`・`noahEveBacklog` |
| 予算と、続けるか止めるか | 同上 | `noahBusinessAllowance`・`noahTrialDecision` |
| 今始められる工程 | `lib/noah-steps.ts` | `noahBlueprintReady`・`noahBlueprintLevels` |
| 設計図 → 回せる形 | `lib/eve-combination.ts` | `eveCombinationFromBlueprint`・`eveCheckAccept`・`eveStepIsOutward` |
| 工程を進める・本人が返した物を受ける | `lib/eve-combination-run.ts` | `eveAdvanceRun`・`eveSubmitOwner`・`eveRunSummary` |
| 工程の間の形の変換 | `lib/eve-glue.ts` | `runEveGlue` |
| できている部品と版 | `lib/eve-part-registry.ts`、`data/noah-business-capabilities.json` | `EVE_PART_FILES`・`evePartVersion` |
| 部品を呼ぶ・確かめる | `scripts/eve-parts.mjs`、`scripts/eve-verify-parts.mjs`、`lib/eve-part-llm.ts` | `evePartRunners`・`EveLlm` |
| 命令で回す今の形 | `scripts/eve-run.mjs`、`data/eve-runs/a8-20261125.json` | 本人の番で止まった本物の回 |
| 稼ぐ運転（1 人 1 つ） | `lib/eve-earn-agent.ts`、`lib/eve-earn-api.ts`、`lib/eve-earn-server.ts` | 印 `purpose = 'earn'` |
| 3 つに絞る答え・紙 | `lib/eve-earn-plan.ts`、`lib/eve-earn-button.ts`、`components/eve-earn-plan.tsx` | 画面はここへ足す |
| 毎分の合図 | `app/api/noah/automation/tick/route.ts`、`lib/noah-standing-engine.ts` | 2 つ目の合図を作らない |
| 仕事を作る（別に作った芯） | `lib/noah-create.ts`、`lib/noah-create-check.ts`、`lib/noah-create-official-rules.ts` | 検査と、決まりの門 |
| SNS の予約投稿 | `lib/noah-sns-posts.ts` | `createNoahSnsPosts` |
| 小さな道具を作る部品 | `lib/eve-part-extension.ts` | `eveBuildSmallTool`・`eveCheckToolBuild` |
| 応募・納品の手 | `lib/noah-hands.ts`、`lib/noah-hands-dispatch.ts`、`lib/noah-hands-after.ts` | 2 つ目の手を作らない |
| 運営の画面 | `app/noah/review/business/page.tsx` | 設計図の一覧 |

## 真似する見本（新しい作り方を考えない）

| 作る物 | 真似する所 |
| --- | --- |
| 合図 1 回で 1 段だけ進む・リース・暗号・無料のモデルを呼ぶ・途中で落ちても続く | `lib/noah-proposal-scoring-run.ts` と `lib/noah-proposal-scoring-store.ts`（**一番近い見本**）。試験は `tests/noah-dove-scoring.test.mjs` |
| 頼みを順番に作り、待ちと失敗を分ける | `lib/eve-need-builder.ts` |
| 設定を運営の人だけに開ける・閉じた時は 1 バイトも変わらない | `lib/eve-earn-api.ts` の `eveEarnOpen`、`lib/noah-setting-scope.ts`（PR #478） |
| 足すだけの表・書き換えられない守り | `drizzle/0145_noah_teikibin_send_claims.sql`。2 回流す試験は `tests/eve-earn-migrations.test.mjs`（PR #478） |
| 本人の番で止まり、返した中身で続く | `tests/eve-run.test.mjs` |
| 部品 1 つ | `lib/eve-part-article.ts`（LLM あり）、`lib/eve-part-lp.ts`（LLM なし）。試験は `tests/eve-combination-parts.test.mjs` |
| 止める・見送る理由を 1 行で出す画面 | `components/noah-create-start.tsx` |

## 越えない線

1. 運転・毎分の合図・手・委任状・SNS の門を、2 つ目に作らない。
2. モデルは「考える・書く・案を出す」だけ。起きる・数える・選ぶ・合否・お金はコードと Jev。
3. 決まりを読めていない所へ、自動で出さない。その工程は「あなたの番」にする。
4. 登録・ログイン・本人確認・CAPTCHA・規約への同意・申込は本人。パスワード・鍵・口座の番号を受け取らない。
5. 収益が確定するまで、使ってよい額は 0 円。有料の口を呼ばない。
6. 金額の見込みを、画面・知らせに出さない。
7. 通っていない部品を `verified` に入れない。「コードがある」「設定が開いている」「本番で確かめた」「稼いだ」を分けて書く。
8. 設定は、既定で閉じる。開けるのは本人。試験を消さない・弱めない。

## 数えて確かめる（終わりに、前と後の数を PR に書く）

```sh
cat > /tmp/earn-count.mjs <<'JS'
import { readFileSync } from 'node:fs';
const root = process.cwd();
const m = await import(root + '/lib/noah-business.ts');
const { verified } = JSON.parse(readFileSync(root + '/data/noah-business-capabilities.json', 'utf8'));
const plans = m.noahPlanBlueprints(verified);
console.log('設計図', plans.length, '部品がそろった', plans.filter((p) => !p.gaps.length).length);
console.table(m.noahEveBacklog(plans));
JS
node --experimental-strip-types /tmp/earn-count.mjs
```

2026-12-27 の値: 設計図 569、部品がそろった 58。

関係する試験: `node --experimental-strip-types --test tests/noah-business.test.mjs tests/eve-combination*.test.mjs tests/eve-run.test.mjs tests/eve-earn-*.test.mjs tests/noah-standing-*.test.mjs tests/noah-create*.test.mjs tests/noah-sns-posts.test.mjs`。最後に `npm run verify`。
