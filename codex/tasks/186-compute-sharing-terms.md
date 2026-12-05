# 186 — 規約に計算共有を入れる（規約のページ・登録の 1 行・別の同意のチェックを外す）

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。どこでも進められます（実機は不要）。

## 目的

計算共有への同意を、規約に含める。参加する時の、別の同意のチェックを外す。移行は足さない。

## 本人の言葉（2026-12-05 17:38）

「規約に含める、工数減らしたい」。15:00 の言葉は「ユーザ登録するときの一回だけの同意書にそれが規約として含まれててついでにインストールする形にしたい」。

## 今の状態（2026-12-05 に確かめた）

- Noah 全体の利用規約のページは、ありません。
- 参加の画面（`components/noah-compute-pool.tsx`）は、参加の前に、チェック「他の人の仕事を、この端末の電力と通信で計算することに同意します。」を求めます（変数 `hostOk`）。
- サーバーは、端末の登録（`enroll`）で `consentVersion` と `acceptThirdParty: true` を求めます（`lib/noah-compute-pool-api.ts` の `consent()`）。版は `lib/noah-compute-pool-store.ts` の `POOL_HOST_CONSENT = 'pool-participant-v1'`。版は、端末ごとに `noah_compute_devices.consent_version` に入ります。
- 端末の認証（`authenticateDevice`）は、端末の版が今の版と同じ時だけ通します。**版を変えると、今ある端末は全部、登録し直しになります。** 本番には、まだ端末がありません（0067 が当たっていないため）。
- 登録の画面は `components/rockstar-account.tsx`（`service="noah"` の時、変数 `noah` が真）。規約の文は、ありません。
- 規約の文の下書きは [docs/noah/terms-compute-sharing.md](../../docs/noah/terms-compute-sharing.md) にあります（Claude が書いた。弁護士の確認の前）。

## 先に読むファイル（この順）

1. `docs/noah/terms-compute-sharing.md`（全部）。
2. `lib/noah-compute-pool-store.ts` の 1〜60 行と、`enroll`・`authenticateDevice`。
3. `lib/noah-compute-pool-api.ts`（全部。356 行）。
4. `components/noah-compute-pool.tsx`（全部）。
5. `components/rockstar-account.tsx`（全部。172 行）。
6. `app/noah/help/page.tsx` と、そこが読む部品。
7. `design/references/README.md`（画面を変えるため。AGENTS §9）。
8. `docs/noah/legal-questions.md` の 0 章と、最後の 3 章（質問の足し方）。
9. `tests/noah-compute-pool.test.mjs`・`tests/noah-compute-pool-sim.test.mjs`・`tests/noah-shared-compute-queue.test.mjs`・`tests/eve-participant-run-ui.test.mjs`・`tests/fixtures/noah/compute-pool.mjs` のうち、`POOL_HOST_CONSENT`・`pool-participant-v1`・`acceptThirdParty` が出る所。

## 触ってよい所・触らない所

- 触ってよい: 上の 2〜6 のファイル、`app/noah/terms/`（新しく作る）、文言の訳の表（`lib/noah-i18n-*.ts`。足す時だけ）、上の 9 のテスト（下の手順 6 の範囲だけ）、`docs/noah/legal-questions.md`、`docs/noah/terms-compute-sharing.md`、記録の 3 つ。
- 触らない: 移行（`drizzle/`・`drizzle-main/`）。依頼する側の同意（`POOL_JOB_CONSENT` と、画面の `jobOk` のチェック）。**依頼する側の同意は、今のまま残します。** 自分の資料をほかの人の端末へ送る同意で、別の物だからです。

## 手順

1. **規約のページを作る。** `app/noah/terms/compute-sharing/page.tsx`。中身は `docs/noah/terms-compute-sharing.md` の「計算共有の規約」の下（線の下）を、そのまま出す。文を変えない。版（`2026-12-05`）を出す。`app/noah/terms/page.tsx` も作り、規約の一覧（今は 1 つ）を出す。今ある Noah のページの部品と値を使う。文は `t()` を通す。
   - 確かめ方: 手元の Worker で `/noah/terms` と `/noah/terms/compute-sharing` を開く。390px と 1280px。横のはみ出し 0。
2. **版を上げる。** `POOL_HOST_CONSENT` を `'pool-participant-v2'` にする。`consent()` の動き（版が違う・`acceptThirdParty` が真でない → 403）は、変えない。
   - 確かめ方: 古い版（`pool-participant-v1`）で `enroll` すると 403 になるテストを足す。
3. **参加の画面のチェックを外す。** `components/noah-compute-pool.tsx` の `hostOk` のチェックを消す。代わりに、参加のボタンのすぐ上に、次の 1 文とリンクを置く。「参加すると、[計算共有の規約](/noah/terms/compute-sharing)に沿って、この端末の計算を貸します。いつでも止められます。」ボタンは、チェックなしで押せるようにする。`enroll` に送る `consentVersion` と `acceptThirdParty: true` は、今のまま送る。
   - 依頼する側の `jobOk` のチェックは、消さない。
4. **登録の画面に 1 行足す。** `components/rockstar-account.tsx` で、`noah` が真で、新しく登録する時（`mode === 'signup'`。「パスキーで新しく始める」のボタンが出ている最初の画面も含む）に、ボタンの上に次の 1 文を出す。「登録すると、[計算共有の規約](/noah/terms/compute-sharing)に同意した事になります。計算共有は、あなたがオンにした端末だけで動きます。」ログイン・復旧・ログイン方法の追加の時は、出さない。`noah` が偽の時（Noah 以外の入口）は、出さない。
5. **よくある質問を足す。** Noah のヘルプに、節「計算共有」を足す。問いは 6 つ。答えは、規約と設計書に書いてある事だけで書く（数を作らない）。
   1. 何を計算しているのですか。→ 規約の 1 と 7。
   2. 自分のファイルや画面は見られますか。→ 規約の 6。
   3. 電気代はかかりますか。→ 規約の 4。目安の金額は、測るまで書かない。
   4. 熱くなりませんか。→ 規約の 3 の 4 と 9。
   5. どうやって止めますか。→ 規約の 10。
   6. 何がもらえますか。→ 規約の 5。
6. **テストを合わせる。** 版の文字列を直に書いているテストは、`POOL_HOST_CONSENT` を読む形か、新しい版に直す。チェック（`hostOk`）がある事を見ているテストがあれば、その行だけを、手順 3 の文とリンクがある事を見る形に直す。直した行と理由（指示書の D6）を、報告に書く。**テストを消さない。**
7. **弁護士への質問を足す。** `docs/noah/legal-questions.md` に、今の質問と同じ 4 項目の形で、3 つ足す。最後の章の対応の表にも、行を足す。
   - 計算共有への同意を、登録の時の規約に含める形で足りるか。端末のスイッチをオンにする動作を、同意の印として扱えるか。
   - パソコンで「電源につないでいる間は、蓋を閉じても眠らない」設定を、規約とスイッチだけで入れてよいか。
   - 充電中のおさそいの通知（販促に当たるか。止め方があれば足りるか）。
   - 「分かっている事実と出どころ」には、[第 2 段の設計書 13 章](../../docs/noah/compute-pool-always-on-20261205.md) の Coinhive 事件の行と、Apple の審査基準 4.5.4（[iPhone の設計書 15 章](../../docs/noah/compute-pool-iphone-app-20261205.md)）だけを書く。出どころの無い事は「出どころなし」と書く。
8. 検査を全部動かす（指示書の 7 章）。記録を直す（指示書の 9 章の 8）。`docs/services/noah-compute-pool.md` に、同意の形が変わった事を 1 行足す。

## 受け入れ条件

- `/noah/terms/compute-sharing` が開き、文が `docs/noah/terms-compute-sharing.md` と一致する（一致を見るテストを 1 本足す）。
- 新しい版で `enroll` が通り、古い版で 403 になる。
- 参加の画面で、チェックなしで参加が始まる。依頼の画面のチェック（`jobOk`）は残っている。
- 登録の画面の 1 行は、Noah の新しい登録の時だけ出る（ログインの時と、Noah 以外の入口では出ない）。
- 移行の数が増えていない（`drizzle/meta/_journal.json` の本数が同じ）。
- 390px と 1280px で、横のはみ出し 0、44px より小さい押す所 0。

## 止まって報告する時

- 同意を記録するために、新しい表や列が要ると分かった時（指示書の G5）。今の作りは、端末ごとの `consent_version` で足ります。
- 登録の画面の文を足すと、ほかの入口（Noah 以外）のテストが落ちる時。

## やらない事

- 規約の文を、自分で書き足す事・言い換える事。文を変えたい時は、報告に書く。
- スイッチの「はじめの値」を決める事（アプリの作業票の範囲）。
- 弁護士・外の窓口へ、問い合わせを送る事（AGENTS §6）。
- 登録が終わった画面に、参加アプリの入れ方を出す事。アプリを配り始めた後に、別の作業票で足す。

## 2026-12-05 夜に変わった前提と、Fable の検証

記録は [みんなの計算の検証の記録](../../docs/noah/compute-pool-verification-20261205.md)。

- **前提が変わった。** 同じ日に、Noah の利用者向けのログインと新規登録の入口が無くなった（本人の確認は Noah 用 eSIM の利用権。[07](../../docs/structure/07-decisions-from-minutes.md)）。だから、手順 4 の「登録の画面の 1 行」は、作る所が無い。代わりに、本人の指示（07 の 2026-12-05、task 186）で、同意は「同意して参加する」を押した時に成り立つ形になった。規約の 2 の 1 の文も、その形に変わった。
- **できている事。** 規約のページは、正本と 1 行ずつ一致する。版は `pool-participant-v2`。古い版の登録は 403。古い版の端末は、持ち主が登録し直すまで止まり、枠を空ける。参加の画面のチェックは無くなり、1 文と規約へのリンクと「同意して参加する」になった。依頼する側のチェックは残っている。よくある質問は 6 つ。弁護士への質問は Q30〜Q32。移行は増えていない。390px と 1280px で、はみ出し 0、44px より小さい押す所 0。
- **見つけて直した事。** 規約のページで、条の中の番号（1.・2.・3.）が出ていなかった（全体の決まりが、番号を消していた）。規約は番号で引くので、出るようにした。参加の画面で、文の途中の「計算共有の規約」が、ボタンの形で出ていた。文の中のリンクの形にした（押す所の高さは 44px のまま）。
- **残り。** 規約の文は、弁護士の確認の前（H7）。規約の文は日本語だけ（訳していない）。アプリのはじめの画面のボタンも「同意して参加する」にそろえる（各アプリの作業票に書いた）。
