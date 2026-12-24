# 194 — Eve を、どんな端末にもつなげる（2〜5 段目：端末の自己紹介・どの端末でも同期・端末に合う LLM・動かす場所）

設計は [Eveがどんな端末にもつながる](../../docs/services/eve-any-device.md)。決定は [07](../../docs/structure/07-decisions-from-minutes.md) の 2026-12-08、OS 側の約束は [02 の同日の節](../../docs/structure/02-rockstaros.md#2026-12-08--eveがどんな端末にもつながる)。この task は設計の「6 つの段」のうち、本人の決定を待たずに作れる 2〜5 段目を、下の A〜D の 4 つに分けて作る。1 段目（会話をアカウントに保存）と 6 段目（端末の道具）は作らない。どこでも進められる（実機は要らない）。

## 目的

今の Eve は、Pixel の文章仕事しか端末と同期できず、ビルドの LLM は設計案の文の言葉だけで選んでいる。これを、どの承認した端末とも同期でき、端末が報告した予算の中で例題に通る一番小さいモデルを選び、話しかけた端末で動かせない時は本人の別の端末かクラウドで動かす形にする。端末ごとの専用の実装は書かない。

## 今の状態（2026-12-08 に main `b5611bc` で確かめた）

- 端末の登録は端末を選ばない。8 文字のコードを本人がブラウザーで承認すると、端末に `rock_session_` で始まる鍵が渡る（`lib/rockstar-device-link.ts` の `begin`・`approve`・`poll`。`identity(token)` は `{ id, userId }` を返す）。この鍵は機種も本物さも証明しない（`docs/rockstar-device-link.md` の「Trust boundaries」）。
- 仕事の同期の窓口は `app/api/eve/device-sync/route.ts`。保存は `lib/eve-device-sync.ts` の `eveDeviceSyncStore`。
  - 端末の報告（`presence`、62〜67 行）は `{ name, phase, agents, models, preparedModels }` を暗号化して `eve_device_presence` に入れる。機種や能力の欄は無い。
  - 依頼（`enqueue`、69〜84 行）は `confirm: 'run-on-pixel'` だけを受ける（71 行）。断る時の文は「Pixelを接続して…」（78 行）。
  - 端末からの成果（`validate`、13〜28 行）は `templateId: 'sky-linux-private'` の文章仕事だけを受け、断る時の文は「対応するPixelの文章仕事だけを同期できます。」（26 行）。
  - route の 21 行は、鍵の無い PUT に「接続を承認したPixelからだけ仕事を同期できます。」と返す。
  - 画面は `components/eve-sync-workspace.tsx` の 554 行で `confirm: 'run-on-pixel'` を送る。
- ビルドの LLM の選び方は 3 か所。
  - `lib/eve-personal-build.ts` の `evePersonalBuildModel`（30〜34 行）: 本人の指定が無ければ、`eveChatWorkload` が `synthesize`・`plan` なら GPT-OSS 120B、それ以外は 20B。
  - 同じファイルの `eveDeviceBuildModels`（48〜53 行）: Mac の Qwen 2 つの試す順を、上と同じ判定で決める。
  - `lib/eve-agent-engineering.ts` の `recommendEngineeringModel`（55〜60 行）: 抽出・分類なら `qwen2.5:1.5b`、統合・計画なら `qwen3:4b`。「例題で未計測」と書いてある。
  - `eveChatWorkload`（`lib/eve-chat.ts` の 8〜14 行）は、`plan.workload` が無い時、文に「計画・提案・優先順位」「統合・比較」「分類」があるかだけで用途を決める。
- モデルの一覧（`lib/noah-model-catalog.mjs`）は 4 つで、どれも `bytes` と `digest` を持つ。`huihui-qwen3-4b-2507-abliterated…` は無検閲で、本人が名前で指定した時だけ使う（`lib/eve-agent-engineering.ts` の 13 行の注釈と `isNoahUnfilteredModelName`）。
- Pixel の予算の正本は Pixel 側の実装で、値は `docs/services/noah-mobile-variant.md` の「予算」の表（単一 GGUF・4GiB 以下、指示と依頼の合計 2KB、Tool は 1〜2 個、出力は最大 512 トークン、計画 180 秒）。

## 先に読むファイル（この順）

1. `docs/services/eve-any-device.md`（全部）。
2. `lib/eve-device-sync.ts`（全部）と `app/api/eve/device-sync/route.ts`（全部）。
3. `tests/eve-presence-coexistence.test.mjs` と `tests/helpers/eve-runtime-fixture.mjs`（端末の報告の見本の作り方）。
4. `lib/eve-personal-build.ts`（全部）、`lib/eve-chat.ts` の 1〜15 行、`lib/eve-agent-engineering.ts`（全部）、`lib/noah-model-catalog.mjs`（全部）。
5. `lib/noah-personal-agents.ts` の 100〜130 行（ビルドの呼び出し元）と `components/noah-engineering-eve.tsx` の 1〜60 行（画面の自動選択）。
6. `scripts/eve-device-build.mjs`（全部）。
7. `docs/services/noah-mobile-variant.md` の「予算」と、`docs/compute-placement.md` の 2 章。

## 触ってよい所・触らない所

- 触ってよい: 新しいファイル `lib/rockstar-device-profile.ts`・`lib/eve-build-model-select.ts`・`lib/eve-placement.ts`、`lib/eve-device-sync.ts`、`app/api/eve/device-sync/route.ts`、`lib/eve-personal-build.ts`、`lib/eve-agent-engineering.ts`、`lib/noah-personal-agents.ts`（選ぶ関数の呼び方だけ）、`components/noah-engineering-eve.tsx`（自動選択の表示だけ）、`components/eve-sync-workspace.tsx`（`confirm` の値と文だけ）、`scripts/eve-device-build.mjs`、試験（足す。今ある試験は消さない）、`docs/services/eve-any-device.md`（作った事を「6 つの段」の表に書く）、記録の 3 つ（`CHANGELOG.md` の先頭・`docs/products/eve.md` の「新しい記録」・この task の 00-index の行）。
- 触らない: D1 の表と移行（新しい表・列を作らない。自己紹介は `eve_device_presence` の暗号化した中身に入れる）。`noah-runner` の鍵の範囲（`rockstarDeviceLinkStore(db, 'noah-runner')`。Mac をこの task で `rock_session_` の窓口に通すなら、Mac も 8 文字のコードの登録を通す）。Eve の会話の保存先（ブラウザーの中のまま）。料金・Broker・Wallet・Jev の判定。Android と iPhone のアプリのコード（直す所があれば、PR 本文に書くだけ）。

## 手順

### A. 端末の自己紹介（設計の 2 段目）

1. `lib/rockstar-device-profile.ts` を作る。形は `rockstar-device-profile/1` で、鍵はこの 9 つだけ（余分な鍵があれば拒否する）。
   - `schema`: `'rockstar-device-profile/1'`
   - `connection`: `'browser' | 'app' | 'runner' | 'relay'`（設計の「つなぎ方」）
   - `os`: `'android' | 'ios' | 'macos' | 'windows' | 'linux' | 'web' | 'other'`
   - `hardwareProfile`: `systems/rock-star-os/targets/` のフォルダ名か `null`
   - `compute`: `{ memoryMiB: 整数 0〜1048576, accelerator: 'none' | 'gpu' | 'npu' | 'unknown', maxModelBytes: 整数 0 以上 }`
   - `io`: `{ screen: 'none' | 'small' | 'phone' | 'large' | 'spatial', microphone: 真偽, speaker: 真偽, camera: 真偽 }`
   - `power`: `'battery' | 'mains' | 'unknown'`
   - `background`: `'yes' | 'limited' | 'no'`（画面を閉じても動けるか）
   - `budget`: `{ promptBytes: 整数 0〜65536, outputTokens: 整数 0〜8192, planSeconds: 整数 0〜3600, maxTools: 整数 0〜8 }`
2. 同じファイルに `parseDeviceProfile(value)`（合わなければ `null`）と、既定の自己紹介 `LEGACY_PIXEL_PROFILE` を置く。既定の値は `docs/services/noah-mobile-variant.md` の予算の表から取る（`connection: 'app'`、`os: 'android'`、`hardwareProfile: null`、`maxModelBytes` は 4GiB、`promptBytes: 2048`、`outputTokens: 512`、`planSeconds: 180`、`maxTools: 2`）。`relay` の時は `budget` を全部 0 にしていないと拒否する（中継は自分で実行しない）。
3. `presence`（`lib/eve-device-sync.ts` の 60〜67 行）に、任意の欄 `profile` を足す。`parseDeviceProfile` を通った時だけ、今の暗号化した中身に一緒に入れる。`profile` が無い報告は、今の報告元が全部 Pixel なので、`LEGACY_PIXEL_PROFILE` を持つ物として扱う。`profile` があって形が合わない時は「端末の能力を確かめてください。」で拒否する（今の文と同じ）。`devices()` の返り値に `profile` を入れる。
4. 試験を足す（新しい `tests/rockstar-device-profile.test.mjs` と、`tests/eve-presence-coexistence.test.mjs` の隣に新しい試験ファイル）。見る事: 正しい形が通る。余分な鍵・範囲外の数・`relay` の予算が 0 でない形が落ちる。`profile` の無い報告が `LEGACY_PIXEL_PROFILE` で返る。`profile` 付きの報告が、暗号化した中身にだけ入り、D1 の平文の列に出ない。同じ入力から同じ結果。

### B. どの承認した端末とも同期する（設計の 3 段目）

5. 依頼（`enqueue`）の `confirm` に `'run-on-device'` を足す。`'run-on-pixel'` も今までどおり受ける（古い画面と Pixel のため。API の値は消さない）。
6. 断る時の文から「Pixel」を外し、端末を選ばない文にする。例: 78 行「端末を接続して、選んだ担当のAIを準備してください。」、26 行「対応する端末の文章仕事だけを同期できます。」、route の 21 行「接続を承認した端末からだけ仕事を同期できます。」。HTTP の状態の番号は変えない。
7. 依頼を受ける時、相手の端末の自己紹介が `relay` なら「この端末は中継なので、仕事を直接動かせません。」（409）で断る。`budget` を超える依頼（入力の UTF-8 の長さが `promptBytes` を超える）も 409 で断る。
8. `components/eve-sync-workspace.tsx` の 554 行の送る値を `'run-on-device'` にし、画面の文で「Pixel」と書いてある所を「端末」にする（機種の名前は、端末の報告の `name` を出す）。
9. 試験を足す。見る事: `profile` が `os: 'macos'` の端末（合成）でも、依頼・受け取り・成果の公開・受領が通る。`'run-on-pixel'` の古い依頼も通る。別の人の端末への依頼は今までどおり断る。`relay` の端末への依頼が 409。予算を超える入力が 409。今ある試験は、文の変更で落ちる物だけを新しい文に合わせて直し、直した行と理由を PR 本文に書く。

### C. 端末に合う LLM を選ぶ（設計の 5 段目）

10. `lib/eve-build-model-select.ts` を作り、次の 2 つの関数を置く。`orderEveBuildCandidates({ workload, place, profile, candidates, preferredModel })` は試す順の一覧（モデルの ID の配列）を返す。`selectEveBuildModel({ workload, place, profile, candidates, preferredModel, examples, measure })` は、その一覧から 1 つを選ぶ。下の決まりのうち、並べる所までが前者、測って選ぶ所が後者。
    - `place` は `'cloud' | 'device'`。`cloud` の候補は今の `eveCloudBuildModels`（GPT-OSS 20B・120B）。`device` の候補は、今の `eveLocalBuildModels`（`qwen2.5:1.5b`・`qwen3:4b`）のうち、`candidates`（端末に入っていて、`noahModel(id)?.digest` と digest が一致するモデル）にある物だけ。候補の一覧を広げるのは、この task ではしない。
    - 推論向けのモデルを、同じファイルの定数 `EVE_REASONING_MODELS = ['@cf/openai/gpt-oss-120b', 'qwen3:4b']` で決める。
    - 本人の指定（`preferredModel`）があれば、それが候補にある時はそれだけを返す（一覧ならその 1 つだけの配列）。無ければエラー（今と同じ「指定したモデルが利用できない場合はエラー」）。
    - 無検閲のモデル（`isNoahUnfilteredModelName`）は、本人が名前で指定した時だけ選ぶ。自動では候補から外す。
    - `device` の時、`bytes` が `profile.compute.maxModelBytes` を超えるモデルは外す。
    - 残った候補を `bytes` の小さい順に並べる（クラウドは 20B を 120B より小さいとみなす）。`workload` が `synthesize`・`plan` の時は、`EVE_REASONING_MODELS` に入っている候補を小さい順に先に並べ、その後に残りを小さい順に並べる。`extract`・`classify` の時は、全部を小さい順に並べる。こうすると、例題が無い時の結果は今の判定（計画・統合なら 120B か `qwen3:4b`、それ以外は 20B か `qwen2.5:1.5b`）と同じになる。
    - `examples` と `measure` がある時は、並べた順に `measure(model, examples)` を呼び、全例の条件を満たした最初のモデルを返す。全部落ちたら、落ちた理由と件数を返して止める（今の `eve-agent-engineering` の Mac での比較と同じ止まり方）。
    - `examples` が無い時は、並べた順の先頭を返し、理由に「例題で未計測」と書く。
    - 返す物は `{ model, reason, measured: 真偽 }`。同じ入力から同じ結果。
11. `evePersonalBuildModel`・`recommendEngineeringModel` の中身を `selectEveBuildModel` の呼び出しに、`eveDeviceBuildModels`（試す順の一覧を返す関数）の中身を `orderEveBuildCandidates` の呼び出しに置き換える。関数の名前・引数・返す形は変えない（呼び出し元を壊さないため）。今の振る舞い（指定が勝つ、計画・統合なら大きい方）は、上の決まりの中にそのまま残る。
12. `scripts/eve-device-build.mjs` の 11〜13 行は、`eveDeviceBuildModels` の結果をそのまま使う形なので、11 の置き換えで足りる事を確かめる。
13. 試験を足す（新しい `tests/eve-build-model-select.test.mjs`）。見る事: 指定が勝つ。候補に無い指定はエラー。無検閲は自動で選ばれず、名前の指定では選ばれる。`maxModelBytes` を 1GiB にした端末では `qwen3:4b` が外れる。計画の設計ではクラウドで 120B、端末で `qwen3:4b` が先に来る。例題が無い時の結果が、置き換える前の 3 つの関数の結果と全部の組み合わせ（用途 4 つ × 場所 2 つ × 指定の有無）で同じ。`measure` が 1 番目を落とし 2 番目を通すと 2 番目を返す。全部落ちると止まり、理由と件数を返す。`examples` が無い時は `measured: false`。同じ入力から同じ結果。今ある `tests/eve-chat.test.mjs` など、ビルドの選び方を見ている試験が全部通る事。

### D. 動かす場所を決める（設計の 4 段目）

14. `lib/eve-placement.ts` を作り、`chooseEvePlacement({ requesterDeviceId, devices, agent, allowCloud, now })` を置く。
    - `devices` は `eveDeviceSyncStore(...).devices()` の返り値（自己紹介付き）。`agent` は `{ id, sha256, modelId, keepOnDevice: 真偽 }`。
    - 順は、①話しかけた端末、②本人の別の端末、③クラウド。①と②で選べる端末は、報告が 30 秒以内（`now - updatedAt <= 30000`）、`phase === 'ready'`、`agents` にその `agent.id` と `sha256` があり、`preparedModels` にそのモデルが入っていて、自己紹介が `relay` でない物だけ。②が複数ある時は、`updatedAt` の新しい順、同じなら `deviceId` の順。
    - ③は、`allowCloud` が真で、`agent.keepOnDevice` が偽の時だけ。
    - 返す物は `{ place: 'device', deviceId } | { place: 'cloud' } | { place: 'none', reason }`。`none` の理由は、どの条件で落ちたかを 1 つ書く（例: 「端末の準備ができていません」「この担当は端末の外へ出さない設定です」）。
    - この関数は選ぶだけで、依頼を送らない・料金を確かめない。③を選んでも、実際にクラウドで動かすのは今の料金・承認の経路を通す。
15. この task では、`chooseEvePlacement` を画面と依頼の流れにつながない。つなぐ作業は、本人が設計の「まだ決めていない事」の問 2 に答えた後の別の task にする（今の既定案は「クラウドは最後」で、この関数はそのとおりに選ぶ）。
16. 試験を足す（新しい `tests/eve-placement.test.mjs`）。見る事: 話しかけた端末が準備済みならそこ。準備中なら別の準備済みの端末。報告が 31 秒前の端末は選ばない。版の hash が違う端末は選ばない。`relay` は選ばない。端末が全部だめで `allowCloud` が真ならクラウド。`keepOnDevice` が真ならクラウドを選ばず `none`。同じ入力から同じ結果。

## 終わったと確かめる方法

1. `npm run verify` が通る（通らない手順があれば、この変更と関係があるかを調べ、関係が無い事を PR 本文に書く）。
2. 上の A〜D の試験が全部通り、今ある試験を 1 本も消していない。
3. `git grep -n "Pixelを接続\|Pixelからだけ\|対応するPixel"` が 0 件（`'run-on-pixel'` の値は残っていてよい）。
4. 新しい D1 の移行ファイルが無い（`git diff --stat origin/main -- drizzle drizzle-main` が空）。
5. `docs/services/eve-any-device.md` の「6 つの段」の表に、2〜5 段目でこの task が作った物を 1 行ずつ書いた。

## 記録

- `CHANGELOG.md` の先頭の日付の下に 1 行（何を・どこを・PR 番号）。
- `docs/products/eve.md` の「新しい記録」の先頭に、日付付きで 1 行。
- `codex/tasks/00-index.md` の 194 の行に ✅ と PR 番号。
- commit の author は `noellesugar99 <noellesugar99@users.noreply.github.com>`。

## 2026-12-13 通常ビルドでの実測選定

クラウドとMacで、指定がないときは用途別の固定例題を小さい候補から試す。固定例題の出力項目と欠損時の表記を手順に残せた最初のモデルへ本人の設計を渡す。指定時は選んだモデルへ直接渡す。選定とAgentの成果検収は別の工程とする。

- 関連試験は `node --experimental-strip-types --test tests/{eve-chat-runtime,noah-model-manager,eve-build-model-select,eve-chat-ui,noah-cloud-api,eve-shelf-wiring}.test.mjs`。通過、次候補、全候補不合格、本人指定、同時実行、利用量、保存の扱いを確認した。
- Chromeの開発プレビューで、読み込んだ見本のモデル選択を390px・1280pxで確認。横方向のはみ出しは0、選択欄は44px。
- Macに導入済みで照合したQwen 2.5 1.5Bで、抽出の例題と架空の会議メモ整理Agentの手順生成を一周確認した。後続のMacモデルの通過と本番クラウドの実モデルは受入待ち。
