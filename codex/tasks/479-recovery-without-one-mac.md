# 479 — 失っても戻せる

暗号の控えを非公開の置き場へ移し、鍵を 2 か所に持ち、月に 1 回の戻す練習と、本人が見る 1 行を作る。

作成: 2027-01-01（Claude。2027-01-02 仕上げ）。実装する人: Codex。状態: **未着手。コードは無い。非公開のリポジトリも、まだ作っていない。**

設計書（正本）: [失っても戻せる](../../docs/products/recovery/design-20270101.md)。入口: [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 9 番。運用の手順なので、04 の書式の 1 枚は作らない。

**設定は閉じたまま作る。開けるのは本人。** この票は、製品の設定（`NOAH_*`・`EVE_*`）、D1 の表、端末の中の保存を、1 つも足さない。環境変数は 2 つだけで、本人の機械の中にだけ置く: `ROCK_RECOVERY_HOME`（鍵と作業の場所）、`ROCK_RECOVERY_REPO`（非公開の置き場の `持ち主/名前`。中身は `<home>/repo` から読む）。

**順 2（非公開の置き場への切り替え）が、いちばん急ぐ。** 終わるまで、新しい控えが公開の側に増え続けるためである。順 1 の前に要る物は無い。順 1 をすぐ始め、そのまま順 2 へ進む。

**本人の手は、鍵の紙の回（順 3）だけである。** 約 3 分。`workflow` の範囲を足す確認が要る時は、同じ回に 1 回（合わせて約 5 分）。印刷できない時は、手で紙に写す（約 10 分）。ほかは全部、Codex が本人の機械の上で行う。

下の「○ 章」「12.1」などは、設計書の章と節の番号である。この票と設計書が食い違う時は、設計書が正。食い違いは PR の本文に書く。

## 何を作るか

暗号にした控えを、公開のリポジトリではなく、本人だけが読める非公開のリポジトリに置き、鍵を、機械の中のほかに、紙と、本人がもう使っているパスワードの置き場の 2 か所に持つ。毎月 1 回、何も知らない担当が本当に続きから始められるかを試し、保存が止まった時だけ本人に 1 行で知らせる。減らす手間は「伝える」「探す」「確かめる」で、戻す練習の点、話し直した回数、止まった事に本人が先に気づいた回数（0 が目標）で測る。

## 先に読む物

1. [AGENTS.md](../../AGENTS.md)、[中国語ルールブック](../中国語ルールブック.md)、[Eve 開発・設計ルールブック](../../docs/services/eve-design-rulebook.md)。
2. 今の決まり: [復元の手順](../../docs/products/recovery/policy.md)と[成果物と調査](../../docs/products/recovery/README.md)。
3. 設計書の冒頭（10 項目）→ 0 章（今の状態）→ 1 章（考え方）→ 2 章（2 つの層）→ 10.1（作る順）→ 12 章の頭（動かす順）。
4. 順 1 は、3.1・4 章・5 章・13.4。順 2 は、12 章の全部と 14 章の 1。順 3 は、3.2 と 14 章の 4。順 4 は、8 章・7.2（`drillState`）・12.1 の 8・13.1・14 章の 2・3・6。順 5 は、6 章・12.3・13.2〜13.4・14 章の 5。順 6 は、7 章。順 7 は、5.2 と[学習の台帳](../../docs/services/eve-training-ledger-20270101.md)の 11 章の 4。
5. どの順でも、3.2 の「AI は開かない」の決まりと、10.3（やらない事）。

## 先に要る物

- ほかの作業票を待たない。順 1 の前に要る物は無い。
- 順 2 は順 1 の後。順 4 の状態の issue と見張りは、順 2 で作った非公開の置き場に置く。
- 順 6 の紙の鍵で戻す所は、順 3（本人の鍵の紙の回）の後である。まだなら、7.3 の 3〜6 と 8 だけを先に進め、残りは紙の後にする。
- 秘密の形の式 `scripts/recovery/private-patterns.json` は、順 1 で作る。学習の台帳の順 1 が先に入っていれば、足さずに使う。
- [作業票 478](478-eve-training-ledger.md)（学習の台帳）の順 4 は、この票の順 2 の後になる。この票の順 7 は、それが済んだかを控えの目録で見るだけである。

## 動かす順（順 2 の中の順番。節の番号の順ではない）

途中で止まっても、公開の側に新しい暗号のファイルが出ず、控えも失われないように、必ず次の順にする。

| 順番 | する事 | ここで止まった時 |
| ---: | --- | --- |
| 1 | 12.1 の 1（ログインを確かめる） | 何も変わっていない |
| 2 | 12.2 の 1〜3（前の処理を止める、#641 を入れる、公開の側に足せなくする） | 新しい保存は止まる。元の会話は、本人の機械の中にある |
| 3 | 12.1 の 2〜7（置き場、鍵、目録） | 同じ |
| 4 | 12.2 の 4〜7（替えた形で保存する、文書を替える） | 手元の置き場に commit が残り、次の回に送る |
| 5 | 12.1 の 8（状態の issue と見張り。順 4 の仕事） | 保存は動いている |

**元の鍵のファイルと、本人の機械の中の元の会話は、7.3 の練習が終わるまで消さない。**

## やる事（設計書 10.1 の順）

| 順 | 中身 | 変えるファイル（＋は新しく作る） | 通す試験 | 確かめの命令 | 終わりの条件 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 戻す道具、束ねる道具、鍵を作る命令 | `docs/products/recovery/restore.py`、＋`scripts/recovery/seal.py`・`requirements.txt`・`catalog.mjs`・`conversations.mjs`・`keys.mjs`（`fingerprint`・`paperText`・`readPaperText`・命令 `new`・`register`）、まだ無い時だけ ＋`private-patterns.json`、＋`.github/workflows/recovery.yml`（`tools` だけ）、`data/repo-areas.json`、＋`tests/recovery-catalog.test.mjs`・`recovery-keys.test.mjs`・`recovery-status.test.mjs`・`tests/test_recovery_tools.py` | R1〜R3・R7〜R10・R16・R17・R19〜R21・R25・R26・R28・R29・R33 | `node --experimental-strip-types --test tests/recovery-*.test.mjs`、`python3 -m unittest -v tests/test_recovery_tools.py`、`npm run map:check` | rock の main に入る。[今ある控え](../../docs/products/recovery/README.md)を 1 つ、古い呼び方で戻せる |
| 2 | 非公開の置き場を作り、行き先を替える（12 章） | 非公開の置き場（＋`README.md`・`restore.py`・`requirements.txt`・`catalog.json`・`conversations.json`・`missing.md`）、Mac の保存の処理（行き先・会話の一覧）、`docs/products/recovery/.gitignore`・`policy.md`・`README.md` | 新しい試験は無い。14 章の 1 を確かめる | `node scripts/recovery/catalog.mjs check --store <置き場>`、`npm run repository:check` | 新しい控えが 1 つ、`k2` で非公開の置き場に入り、戻せる。公開の側に、新しい `.fernet` が増えない |
| 3 | 鍵の紙（本人の約 3 分） | `scripts/recovery/keys.mjs`（命令 `sheet`）、＋`scripts/recovery/keys-page.mjs`（`clearCopiedIfSame` も、ここに置く）、`tests/recovery-keys.test.mjs`（足す） | R18・R32。14 章の 4 も確かめる | `node --experimental-strip-types --test tests/recovery-keys.test.mjs` | `k1` と `k2` の、`paperCheckedAt` と `secondCopyAt` が全部入る |
| 4 | 状態の 1 行と、見張り | ＋`scripts/recovery/status.mjs`・`watch.mjs`、`tests/recovery-status.test.mjs`（足す）。main に入った後に、状態の issue、**Mac の保存の処理**（うまく終わるたびに `status.mjs write` を動かす所と、見張りが動いているかを見る所。8 章）、その後に非公開の置き場の ＋`watch.mjs`・`watch.yml` | R11・R15・R24・R34・R35。14 章の 2・3・6 も確かめる | `node --experimental-strip-types --test tests/recovery-status.test.mjs` | Mac の保存の処理が 1 回終わり、issue の 2 行目の時刻が進む。予定の見張りが 1 回動き、試しの知らせが GitHub の受信箱に入った記録がある |
| 5 | 公開の側の軽い検査 | ＋`scripts/recovery/classify-pr.mjs`・`public-check.mjs`、＋`.github/workflows/recovery-scope.yml`、`recovery.yml`（`records` を足す）、`ci.yml`・`spider-regressions.yml`、`docs/products/recovery/policy.md`（12.3 の、この順の分）、＋`tests/recovery-public.test.mjs` | R4〜R6・R14・R22・R23・R27・R30・R31。14 章の 5 も確かめる | `node --experimental-strip-types --test tests/recovery-public.test.mjs tests/verify-coverage.test.mjs tests/spider-codeql-workflow.test.mjs` | 再開の記録だけの PR が、1 時間より短い時間で全部の検査を終える |
| 6 | 最初の戻す練習（7.3）と、毎月の回（7.2） | ＋`docs/products/recovery/drills.md`、非公開の置き場の ＋`drills/drills.json`、**Mac の保存の処理**（毎回の終わりに `status.mjs drill` を見て、`due` なら次の回を始める所）、要る時は記録の直し | R12・R13 | 7.3 の命令 | 点が書いてある。紙の鍵で 2 つ戻した。`status.mjs drill` が `due: false` を返す |
| 7 | 残り物の確かめ | 非公開の置き場の `conversations.json` と `drills/checks.md`。[学習の台帳](../../docs/services/eve-training-ledger-20270101.md)の 11 章の 4 の物は、**学習の台帳の順 4 が入れる**。ここでは、済んだかを控えの目録で見るだけにする | 新しい試験は無い | `node scripts/recovery/catalog.mjs check --store <置き場>` | 「入れた・入れなかった」が全部の会話に付く。`drills/checks.md` に、`unreadable` の数と、`kind: "training"` の行の有無が 1 行ずつある。状態の issue には書かない |

各順の「変えるファイル」「通す試験」「確かめの命令」「終わりの条件」は、上の表の字のままである。表の ＋ は、その順で新しく作る物を表す。

確かめの命令（rock の PR ごと）は、その順の命令の後に、`npm run verify`。`.github/` を変える順 1 と順 5 も、同じ `npm run verify` でよい。順 1 か順 5 の時に `verify:design` ができていたら、それも動かす（`AGENTS.md` §4 にあるこの命令は、2027-01-02 の `package.json` にはまだ無い。`verify` の中に `design:check` と `repository:check` が入っている）。

試験のファイルは、次の 5 つである。下の表の「場所」の 1 字は、かっこの中の字である: `tests/recovery-catalog.test.mjs`（目）、`tests/recovery-status.test.mjs`（状）、`tests/recovery-public.test.mjs`（公）、`tests/recovery-keys.test.mjs`（鍵）、`tests/test_recovery_tools.py`（戻）。「手」は、Codex が本物で 1 回確かめ、結果を PR の本文に書く。入力は全部架空で、鍵は試験の中で作る。

### 順 1 — 戻す道具、束ねる道具、鍵を作る命令

**変えるファイル**（＋は新しく作る物。関数と命令は「守る名前と形」の表）

- `docs/products/recovery/restore.py`（今の呼び方は残す）
- ＋`scripts/recovery/seal.py`
- ＋`scripts/recovery/requirements.txt`（`cryptography==50.0.1` と、それが使う部品。版と照合値（`--hash`）を全部書く）
- ＋`scripts/recovery/catalog.mjs`（`check`・`import-legacy`）
- ＋`scripts/recovery/conversations.mjs`（`update`）
- ＋`scripts/recovery/keys.mjs`（この順では `fingerprint`・`paperText`・`readPaperText` と、命令 `new`・`register`。`sheet` は順 3）
- ＋`.github/workflows/recovery.yml`（この順では `tools` の job だけ。`records` は順 5。全文は 13.4。`tools` は npm の部品を入れないので、試験と、それが読む道具は、Node の標準の部品だけで動かす）
- まだ無い時だけ ＋`scripts/recovery/private-patterns.json`（全文は「守る名前と形」。1 字も変えない）
- `data/repo-areas.json`（`ops` に `scripts/recovery/**` と、試験の道 `tests/recovery-*`・`tests/test_recovery_*` を足し、`npm run map:sync` を動かす）
- ＋`tests/recovery-catalog.test.mjs`・`tests/recovery-keys.test.mjs`・`tests/recovery-status.test.mjs`・`tests/test_recovery_tools.py`（どれも、この順の分）

**手順**

1. 3.1 の式のファイルと、鍵のファイルの形を作る。
2. 目録の型と検査（下の「目録の決まり」と、「守る名前と形」の型と符号の表）を `catalog.mjs` に書く。
3. 束ねて送る `seal.py` を、下の 1〜10 の順に書く。送る前に、置き場の写しを rock の main の物と比べる所（下の「写しは」の段落）も書く。
4. 戻す `restore.py` を直し、紙の字から鍵を作る呼び方を足す。
5. 会話の一覧の `conversations.mjs` と、鍵の命令を書く。

**目録の決まり（5 章）**

- **上書きしない。** 名前に日時を入れ、足していく。一度入れた行で変えてよいのは、`checkedAt`・`checkedOn`・`note` だけ。
- **前より小さくなったら、止める。** `supersedes` が指す控えより、`count` か `bytes` が減っている時は、検査が落ちる。意図して減らす時は、理由を `note` に書く。
- **切り替えの前の控えの行（`origin.place` が `rock`）** は、`import-legacy` だけが足せる。名前は、元のファイルの名前から `.fernet` を取った物にする（`conversation` だけは `conversation-legacy`）。この行には、名前の日時・使用中の鍵・`archives/` のファイルの有無の決まりを当てない。入れた後に変えてよい欄は、ほかの行と同じである。
- **鍵の行を書く命令。** `keys.mjs register --id k1 --state old --store <置き場>` は、今ある鍵のファイルの指紋を読み、`keys[]` に行を足す。`keys.mjs new --id k2 --store <置き場>` は、鍵を作り、`keys[]` に `current` の行を足す。ほかに `current` があれば `old` に替える。どちらも、出すのは指紋だけである。目録は、次の commit に入れる。
- `checkedOn` は、確かめた機械の種類である。`same-machine-clean` は、同じ機械の、空のフォルダと新しい Python の環境で戻した時。`other-machine` は、別の機械で戻した時だけに書く。
- 名前にも `note` にも、会話の題名・中身・取引先の名前は書かない。非公開の置き場でも、同じである。
- 重みと、大きい資料は、[名札](../../docs/services/eve-on-device-one-20270101.md)の形で、置き場所と照合値を持つ。土台の重みは、配布元からもう一度受け取れるので、控えには入れない。

`node scripts/recovery/catalog.mjs check --store <非公開の置き場の写し>` は、送る前に必ず動かす。前の目録（`before`）は、置き場の `HEAD` の `catalog.json` である。まだ無ければ、空の目録として調べる。

大きさの合計（`origin.place` が `store` の行だけ）が 2 GB（候補）を超えたら、注意を出す。その時は、2 つ目の非公開のリポジトリ（`rock-recovery-2`）を同じ手順で作り、新しい控えからそちらへ置く。古い控えは動かさず、消さない。`origin.place` には、その時に値を 1 つ足す。会話の控えは 1 個が約 370 KB なので、1 日 20 個なら、1 年で約 2.7 GB である。

**束ねて送る手順（5.3。`seal.py`）**

```sh
python3 scripts/recovery/seal.py --in <束ねるフォルダ> --kind conversation --count 27 \
  --from 2026-12-29 --to 2027-01-02 --products eve,noah \
  --supersedes conversation-20270102-0911 --store <非公開の置き場の写し>
```

`--layers-on <名前>` と `--note <文>` は、要る時だけ付ける。

1. 1 つだけ動くように、`<ROCK_RECOVERY_HOME>/lock` を取る。取れなければ `rv_busy` で終わる。
2. 非公開の置き場が、本当に非公開かを GitHub に聞く。`PRIVATE` でなければ `rv_not_private` で終わる。
3. 前の回に送れなかった commit が残っていれば、先に送る。
4. 束ねるフォルダを読む。空なら `rv_empty`。近道（symlink）があれば `rv_symlink`。文字のファイルを、3.1 の `secrets` の式と、`<home>/keys/` の鍵の字で調べる。会話（`kind` が `conversation`）なら、当たった字を「［伏せ字］」に替えて続ける。元のファイルは変えない。会話のほかの控えに当たった時だけ、`rv_secret` で止める。
5. zip にする。中に `SHA256SUMS`（今と同じ、`照合値␣␣道` の形）を入れる。元の大きさの合計が 256 MiB（候補）を超える時は `rv_too_large`。呼ぶ側が、2 つに分ける。
6. 使用中の鍵で暗号にする。今と同じに、字に直す前のバイトで書く。24 MiB ごとに分け、`.fernet`・`.fernet.part2`・`.fernet.part3` … と名付ける。
7. 書いたファイルを読み直し、復号し、全部の照合値を合わせる。合わなければ、書いた物を消して `rv_selfcheck`。
8. 目録に 1 行足し、5.1 の検査を動かす。落ちたら、書いた物と行を消し、その符号で終わる。
9. commit して、非公開の置き場の main へ直接送る。ここは、コードを持たない置き場である。rock の「main へ直接 push しない」は、rock の決まりなので、当たらない。
10. 断られた時は、取り込んで（`git pull --rebase`）、もう一度検査し、送る。3 回（候補）だめなら、commit を手元に残して `rv_push_failed` で終わる。次の回の 3 で送る。

通信が切れた時、途中で電源が落ちた時は、次のどちらかになる。目録に行が無い（書きかけは `rc_unlisted` で見つかり、消して作り直す）。または、commit が手元に残っている（次の回に送る）。同じ控えが 2 つ入る事は無い。

**戻す手順（5.4。`restore.py`）**

今の呼び方（`RESTORE=yes python3 restore.py <鍵> <ファイル>…`）は、そのまま動く。新しい呼び方を足す。

```sh
python3 restore.py --store <非公開の置き場の写し> --rock <rock の写し> \
  --keyring <鍵の置き場> --name research-20270101-1050 --out <空のフォルダ>
```

1. 目録を読み、`layersOn` をたどって、下から順に並べる。
2. 行ごとに、鍵の置き場の `<keyId>.key` を使う。無ければ `rs_no_key`。
3. 行の `parts` を順につなぐ。`origin.place` が `rock` の時は、`git -C <rock> show <commit>:<path>` で読む。古い呼び方の時は、`.part2` から順に、ある所まで読む。
4. 目録がある時は、目録の `parts` の数で、続きの有無を決める。無い部品があれば `rs_part_missing`。大きさで決めるのは、古い呼び方の時だけである。その時は、先頭の部品がちょうど 24 MiB なのに続きが無ければ、`rs_part_missing` で、足りないファイルの名前を言う。
5. 復号し、`SHA256SUMS` と照らす。一覧に無いファイルが混ざっていれば `rs_extra_file`。違えば `rs_digest`。外へ出る道（`..`・絶対の道）があれば `rs_unsafe_path`。
6. 下の控えから順に、同じフォルダへ書く。上の控えの同じ名前のファイルが、後から書かれて残る。
7. 1 つの控えが失敗しても、ほかの名前は続ける。ただし、重ねる途中の 1 つが失敗したら、その上は書かない。最後に、失敗した物と理由を並べ、終わりの番号を 1 にする。

**紙の字から、鍵のファイルを作る（5.5）**

新しい機械で、いちばん最初に使う。rock の写しは要らない。

```sh
python3 restore.py --import-key k2 --keyring <空のフォルダ>
```

1. 「紙の鍵 k2 の字を打ってください（画面には出ません）」と出し、`getpass` で読む。空白と改行は捨てる。QR をほかの道具で読んで、`rock-recovery:` で始まる字を貼ってもよい。
2. 16 進 64 字なら、「紙の指紋 8 字を打ってください」と出して読む。QR の字なら、中の番号と指紋を使う。番号が `k2` でなければ、3 と同じに止まる。
3. 3.1 の決まりで指紋を計算し、違えば `rs_bad_paper` で終わる。何も書かない。
4. 合えば、`<鍵の置き場>/k2.key` を、権限 `0600` で作る。同じ名前のファイルがもうあれば、上書きせずに止まる。画面には「鍵 k2 を作りました」だけを出す。打った字は、どこにも残さない。

`restore.py`・`requirements.txt`・`watch.mjs` の写しは、`seal.py` が送る前に、rock の main の物と比べて、違えば写し直す。rock にまだ無い物は、飛ばす。置く順は、12.1 の 7 と 8 にある。README の全文は 12.6 にある。

`import-legacy` の行の作り方（種類・`createdAt`・`count`・重ねる順・`covers`）は、順 2 の 12.1 の 6 の文のとおりに、この順で実装する。

**通す試験**: R1〜R3・R7〜R10・R16・R17・R19〜R21・R25・R26・R28・R29・R33

| 番号 | 場面 | 期待する結果 | 場所 |
| --- | --- | --- | --- |
| R1 | 会話の暗号のファイルを、同じ名前で置き直す | `rc_name_reused` | 目 |
| R2 | 新しい版の件数が 27 → 21。次に、`note` に「私的な 6 件を外した」と書く | 1 回目は `rc_shrunk`。2 回目は通る | 目 |
| R3 | `archives/` に、目録に無い `.fernet` を足す | `rc_unlisted` | 目 |
| R7 | 続きが 3 つの暗号のファイルを戻す | 終わりの番号 0。照合値が合う | 戻 |
| R8 | 24 MiB ちょうどの先頭だけを置き、`.part2` を置かない | `rs_part_missing` と、`.part2` の名前 | 戻 |
| R9 | `SHA256SUMS` に無いファイルを 1 つ混ぜた zip | `rs_extra_file` | 戻 |
| R10 | `layersOn` で 3 つ重ねた控え。同じ名前のファイルが、下と上にある | 上の中身が残る。手で順番を決める操作 0 | 戻 |
| R16 | 置き場が `PUBLIC` と返る | `rv_not_private`。送った数 0 | 戻 |
| R17 | `paperText` を作り、`readPaperText` で読む | 同じ 32 バイト。指紋が合う | 鍵 |
| R19 | 送る所だけを失敗させる。次の回はつながる | 1 回目は `rv_push_failed` で、commit が手元に 1 つ。2 回目に送られ、行は 1 つのまま | 戻 |
| R20 | 書いている途中で止める（先頭のファイルだけがある） | 次の検査が `rc_unlisted`。作り直すと通る | 目・戻 |
| R21 | 下が `k1`、上が `k2` の控えを重ねる。次に、`k1` を鍵の置き場から外す | 1 回目は 0。2 回目は `rs_no_key` と `k1` | 戻 |
| R25 | 束ねるフォルダの文字のファイルに、`ghp_` と英数 36 字の架空の字。`deliverable` と `conversation` の 2 回。別の時に、`sha256-` で始まる照合の字だけがある | `deliverable` は `rv_secret` で、暗号のファイルは作られない。`conversation` は「［伏せ字］」に替わって入る。照合の字だけなら、止まらない | 戻 |
| R26 | 今の呼び方（鍵と `.fernet` だけ）で、古い形の控えを戻す | 今と同じ結果（`OK` の行、`restored/` の下） | 戻 |
| R28 | 紙の字と指紋から、`--import-key` で鍵を作り、控えを戻す。別の時に、字を 1 つ変える | 1 回目は、終わりの番号 0 で、照合値が合う。鍵のファイルの権限は `0600`。2 回目は `rs_bad_paper` で、鍵のファイルは無い | 戻 |
| R29 | 切り替えの前の控え（`deliverables`・`supplement-1`・`mobile-app-20270101`・`conversation`）を `import-legacy` で入れ、`k2` が使用中の目録で検査する。次に、もう一度入れる | 1 回目は通る。名前は元のファイルのまま（会話だけ `conversation-legacy`）。2 回目は、行が増えず、止まりもしない | 目 |
| R33 | 見えた会話が 3 つ。1 つは控えの後に動いた。1 つは私的 | `unsavedCount` は 1。一覧に、元の番号と題名は無い | 状 |

**確かめの命令**

```sh
node --experimental-strip-types --test tests/recovery-*.test.mjs
python3 -m unittest -v tests/test_recovery_tools.py
npm run map:check
npm run verify
```

**終わりの条件**: rock の main に入る。[今ある控え](../../docs/products/recovery/README.md)を 1 つ、古い呼び方（`python3 restore.py <鍵> <ファイル>…`）で戻せる。

### 順 2 — 非公開の置き場を作り、行き先を替える（いちばん急ぐ）

**変えるファイル**: 非公開の置き場（＋`README.md`・`restore.py`・`requirements.txt`・`catalog.json`・`conversations.json`・`missing.md`）、Mac の保存の処理（行き先・会話の一覧）、`docs/products/recovery/.gitignore`・`policy.md`・`README.md`

**手順は、上の「動かす順」の表の順番で行う。** 下の命令は、設計書の字のままである。

命令の形は、2027-01-02 に `gh` 2.89.0 の説明で確かめた。リポジトリは、まだ作っていない。`<home>` は、Codex が決める、リポジトリの外のフォルダである。場所は、公開の記録に書かない。

この順の命令は、動かす順番のとおりに下へ並べる。**上から下へ、そのまま進む。** 12.1 と 12.2 の番号は、設計書の番号である。

`test` が落ちた時と、命令が失敗した時は、次の番号へ進まない。新しい画面で続きをする時は、1 をもう一度動かして、名前と場所を入れ直す（1 は、何回動かしても同じである）。

#### 順番 1 — 12.1 の 1（ログインを確かめる）

1. 用意と、ログイン中の名前を確かめる。

   ```sh
   gh auth switch -h github.com -u noellesugar99 || true
   LOGIN="$(gh api user --jq .login)"
   case "$LOGIN" in
     noellesugar99|iceiceice999) ;;                  # どちらも本人の名前
     *) echo "stop: login" >&2; exit 1 ;;            # ここで止まる。何も作らない
   esac
   gh auth status                                    # 'workflow' の範囲があるかを見る
   export ROCK_RECOVERY_HOME="<home>"
   mkdir -p "$ROCK_RECOVERY_HOME/keys" && chmod 700 "$ROCK_RECOVERY_HOME" "$ROCK_RECOVERY_HOME/keys"
   test -s "$ROCK_RECOVERY_HOME/repo" || printf '%s\n' "$LOGIN/rock-recovery" > "$ROCK_RECOVERY_HOME/repo"
   export ROCK_RECOVERY_REPO="$(cat "$ROCK_RECOVERY_HOME/repo")"
   ```

   どちらの名前でもない時は、何も作らず、前の処理も止めない。`<home>` を作り、`<home>/switch.json` に「ログインの名前が違う」と時刻を書く。鍵の紙の回に、本人へ 1 回だけログインを頼む。`workflow` の範囲が無い時も、先へ進む。範囲は、順 4 の `watch.yml` を送る時に要る。足す確認（`gh auth refresh -h github.com -s workflow`）は、鍵の紙と同じ回に頼む。

#### 順番 2 — 12.2 の 1〜3（前の処理を止める、#641 を入れる、公開の側に足せなくする）

束ねる道具は Mac の中にあり、リポジトリには無い。だから、この設計は、その道具の行を指せない。Codex は、Mac の中の処理を開き、次の 4 つの行き先を探して替える。束ねる・暗号にする・分ける所は、`scripts/recovery/seal.py` を呼ぶ形に置き換え、同じ物を 2 つ持たない。

| 今の行き先 | 替えた後 |
| --- | --- |
| `docs/products/recovery/*.fernet` と `conversation.fernet` の上書き | `seal.py --store "$ROCK_RECOVERY_HOME/store"`（新しい名前で足す） |
| `docs/products/recovery/README.md` に、控えごとの 1 行を足す | 足さない。`catalog.json` の行が、その代わりになる |
| 控えのための branch と PR（`docs/recovery-…`） | 作らない。非公開の置き場の `main` へ直接送る |
| 今の鍵のファイル | `<home>/keys/<使用中の番号>.key` |

上の表の行き先を探して替える作業は、順番 4 の前に済ませる。ここ（順番 2）では、次の 3 つを行う。

1. Mac の保存の処理を、止める（ほかの処理は止めない）。止めた時刻を `<home>/switch.json` に書く。
2. 開いている [PR #641](https://github.com/iceiceice999/rock/pull/641) を、今の決まりのまま main に入れる。中の 6 個は、もう公開の branch にあるので、入れても入れなくても、公開された事は変わらない。入れると、履歴の場所が 1 つにまとまる。
3. 公開の側に、新しい控えを足せなくする。`docs/products/recovery/.gitignore` に次の 4 行を足す PR を、ふつうの検査で入れる: `*.fernet`・`*.fernet.part*`・`drill/`・`keys/`。もう入っている控えには、当たらない。この検査を待つ間に、12.1 の 2 へ進んでよい。

#### 順番 3 — 12.1 の 2〜7（置き場、鍵、目録）

2. もう無いかを見て、作る。

   ```sh
   gh repo view "$ROCK_RECOVERY_REPO" --json visibility --jq .visibility   # 見つからない、と出れば作る
   gh repo create "$ROCK_RECOVERY_REPO" --private --disable-wiki --add-readme --description "復元の資料"
   ```

   もうある時は、作らない。中を見て、この設計の物なら続きから進める。違う物なら、名前を替えて、この 2 をやり直す。

   ```sh
   printf '%s\n' "$LOGIN/rock-recovery-store" > "$ROCK_RECOVERY_HOME/repo"
   export ROCK_RECOVERY_REPO="$(cat "$ROCK_RECOVERY_HOME/repo")"
   ```

   **置き場の名前の正本は、`<home>/repo` の 1 行だけである。** ほかの命令・README・14 章は、全部 `ROCK_RECOVERY_REPO` から読む。名前を直に書かない。
3. 非公開で、招いた人がいない事を確かめる。

   ```sh
   test "$(gh repo view "$ROCK_RECOVERY_REPO" --json visibility --jq .visibility)" = PRIVATE
   test "$(gh api "repos/$ROCK_RECOVERY_REPO/collaborators" --jq length)" = 1
   ```

   人の数だけでは、GitHub のアプリが読めるかは分からない。Codex は、GitHub の設定の「Installed GitHub Apps」を開いて見る（鍵は出ない画面なので、開いてよい）。「All repositories」のアプリがあれば、その数だけを、非公開の README に書く。設定は替えない。ほかの仕事が止まるためである。その時の言い方は、2 章のとおりにする。

4. 手元に写し、名義を入れる。

   ```sh
   gh repo clone "$ROCK_RECOVERY_REPO" "$ROCK_RECOVERY_HOME/store"
   cd "$ROCK_RECOVERY_HOME/store"
   MAIL="$(gh api users/noellesugar99 --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
   for dir in "$ROCK_RECOVERY_HOME/store" "<rock>"; do
     git -C "$dir" config user.name noellesugar99
     git -C "$dir" config user.email "$MAIL"
   done
   ```

   ログイン中の名前からは作らない。置き場と rock の両方で、いつも noellesugar99 になる。どちらの名前で置き場を作ったかは、非公開の README に 1 行で書く（公開の側には書かない）。

5. 鍵を並べる。今の鍵のファイルを、`<home>/keys/k1.key` へ写す（元は動かさない）。`k1` で、今ある控えを 1 つ戻せる事を見る。新しい鍵は、次の 6 で作る。

   ```sh
   test ! -e "$ROCK_RECOVERY_HOME/keys/k1.key" && cp "<今の鍵のファイル>" "$ROCK_RECOVERY_HOME/keys/k1.key"
   chmod 600 "$ROCK_RECOVERY_HOME/keys/k1.key"
   python3 "<rock>/docs/products/recovery/restore.py" "$ROCK_RECOVERY_HOME/keys/k1.key" \
     "<rock>/docs/products/recovery/research-20270101-0941.fernet"      # 「OK」と出る
   ```

6. 空の目録を作り、鍵と古い控えを登録する。動かすのは、ここの 1 回だけである。

   ```sh
   test -e catalog.json || printf '%s\n' '{"schema":"rock-recovery-catalog/1","keys":[],"rows":[]}' > catalog.json
   node "<rock>/scripts/recovery/keys.mjs" register --id k1 --state old --store .
   node "<rock>/scripts/recovery/keys.mjs" new --id k2 --store .        # 出るのは指紋だけ。k2 がもうあれば止まる
   node "<rock>/scripts/recovery/catalog.mjs" import-legacy --rock "<rock>" --commit "<12.2 の 2 の後の main の SHA>" \
     --keyring "$ROCK_RECOVERY_HOME/keys" --store .
   node "<rock>/scripts/recovery/catalog.mjs" check --store .
   ```

   `import-legacy` は、`docs/products/recovery/*.fernet` を 1 つずつ読み、`origin.place: "rock"`、`keyId: "k1"` の行にする。続きのファイルも、同じ行に入れる。種類は、名前の先頭が `conversation` なら `conversation`、`research` なら `research`、ほかは `deliverable`。`createdAt` は、そのファイルを入れた commit の時刻。`count` は、`restore.py` を今の呼び方で動かして出る件数から、`SHA256SUMS` の 1 を引いた数。重ねる順は、[README](../../docs/products/recovery/README.md) に文で書いてある 2 組だけを入れる: `supplement-1`〜`6` は `deliverables` の上に番号の順、`research-20270101-1050` は `research-20270101-1040` の上。会話の控えは、名前を `conversation-legacy` とし、`note` に「前の版は、rock の履歴にある」と書く。ほかの行の名前は、元のファイルの名前から `.fernet` を取った物で、日時が無くてもよい（5 章）。同じ行がもうあれば、足さずに飛ばす。

   `covers` は、次のように決める。`from` と `to` は、名前に `YYYYMMDD` があればその日、無ければ、そのファイルを入れた commit の日。`products` は、名前が `eve-` で始まれば `["eve"]`、`game-` か `shiomachi` で始まれば `["game"]`、ほかは `[]`。分からない事を、推測で埋めない。

   古い控えの行は 75 個（続きの 3 ファイルは行に数えない）になるはずである。違う時は、その時の数を正として記録する。
7. 4.1 の形で、`README.md`（全文は 12.6）・`restore.py`・`requirements.txt`・`catalog.json`・`conversations.json`・`missing.md` を置き、`main` へ送る。**`watch.mjs` と `watch.yml` は、まだ置かない。** `STATUS_ISSUE` が無いまま動くと、3 時間ごとに失敗の知らせが届く。

#### 順番 4 — 12.2 の 4〜7（替えた形で保存する、文書を替える）

4. 保存の処理を、替えた形で 1 回だけ手で動かす。新しい会話の控えが `k2` で入り、`restore.py` で戻せる事を見る。`supersedes` は `conversation-legacy` にする。小さくなっていれば `rc_shrunk` で止まるので、中を比べる。
5. 見えた会話の一覧を `conversations.json` に書く（5.2）。
6. 保存の処理を、予定の動きに戻す。
7. 12.3 の文書を、1 つの PR で替える。

**途中で失敗した時。**

- **前の処理へ戻さない。** 戻すと、公開の側に新しい暗号のファイルが増える。
- 置き場へ送れない時は、`seal.py` が、手元の `<home>/store` に commit を残す。次の回が送る。
- 替えた道具が動かない時は、元の会話を動かさずに、直して 4 からやり直す。
- 止めた時刻から 24 時間たっても 4 が終わらない時は、Codex が、今開いている作業の会話で、本人へ 1 行で知らせる:「保存の切り替えが、まだ終わっていません。元の会話は、機械の中に残っています。する事はありません。」
- 新しい会話で続きを始める時は、`<home>/switch.json` と、置き場の `git log` を見て、済んだ所の次から始める。

切り替わった時は、日付ではなく、4 が終わった時刻である。それより前の控えは `k1`、後の控えは `k2` になる。

#### Mac の保存の処理の決まり（4 章。替えた後の処理が守る）

1. **層 A は、どの環境の担当も書ける。** 会話の開始、成果物ができた時、大事な訂正、完了・中断の 4 つの時に書く（今の決まり）。Mac が止まっていても、クラウドの担当は書ける。
2. **層 B は、会話の持ち主の環境でしか取れない。** だから、止まった事に気づけるようにする（8 章）。Mac の保存の処理は、3 時間に 1 回（候補）は動かす。新しく保存する物が無い時も動かす。
3. **仕組みの部品を、リポジトリに置く。** 下の表のとおり。秘密と、個人の機械の道の名前は入れない。
4. **見えた時に保存する。** 後で読めなくなるかもしれない物（1 回だけ見えた共有の会話など）は、見えた時に、非公開の置き場へ写す。
5. **拾い方を、題名頼みにしない。** 次のどれか 1 つに当たる会話を「作業の会話」とし、全部入れる。(a) 作業の場所が、`iceiceice999/rock` の写しである。(b) 本文に `iceiceice999/rock`・`avoado.si`・Eve・Noah・Rock のどれかが出る。(c) 前に控えに入った会話の続きである。入れないのは、本人が「私的」と決めた会話だけ。どれが入り、どれを入れなかったかを、5.2 の一覧に残す。

#### 公開の側の文書（12.3。この順で足す分）

`docs/products/recovery/policy.md` の「残す内容」の 4 の後に、下の 5・6・7 を足す。8 と「更新のタイミング」の文は、順 5 で足す。

> 5. 再開の記録は、1 つの会話に 1 つのファイル（`YYYY-MM-DD-<短い名前>.md`）にし、8 つの見出しをこの順で置く: 依頼、決まった事、作った物、確かめた事と確かめていない事、次の一手、やってはいけない事、取れなかった範囲、本人の返事を待っている問い。見本は `2027-01-01-design-gaps.md`。
> 6. 会話の原文と未公開の成果物は、本人の非公開のリポジトリに、暗号にして置く。このリポジトリには、暗号のファイルを足さない。本人の機械の外で動く担当は、原文を読めない。再開の記録だけで続きを始める。
> 7. 本人の機械から上げる commit の作者と、PR を開く人は、noellesugar99 にする。

`README.md` で変える所:

1. 「復元用の詳細版」の節の最初に 1 文を足す:「2027 年 1 月の切り替えの後の控えは、本人の非公開のリポジトリにある。下のファイルは、切り替えの前の物で、前の鍵で開く。」切り替えの日付は、実際の日に直す。
2. 控えごとの 1 行は、もう足さない。今ある行は消さない。
3. 冒頭の、設計書へのリンクの説明を、その時の段に直す。

`docs/products/recovery/.gitignore` は、12.2 の 3 で直す（今は `restored/` と `*.key` の 2 行）。

非公開の置き場の `README.md` の全文は、設計書の 12.6 にある。〈 〉の所だけを実際の値に替える。〈置き場〉は、`ROCK_RECOVERY_REPO` の値（`持ち主/名前`）である。

**通す試験**: 新しい試験は無い。14 章の 1 を確かめる（この順では「見る」だけ。`watch.yml` を送るのは順 4）

| 番号 | 確かめる事 | 確かめ方 | 違った時 |
| ---: | --- | --- | --- |
| 1 | 非公開の置き場へ、workflow のファイルを送れる（見るのは順 2、送るのは順 4） | `gh auth status` に `workflow` の範囲がある。`git push` が断られない | 範囲が無ければ、`watch.yml` だけを後に回し、ほかを先に進める。範囲を足す時のブラウザの確認は、鍵の紙と同じ回に頼む。`gh auth status` で要ると分かった時だけ頼む |

**確かめの命令**

```sh
node scripts/recovery/catalog.mjs check --store <置き場>
npm run repository:check
npm run verify
```

`<置き場>` は、非公開の置き場の写し（`$ROCK_RECOVERY_HOME/store`）である。続けて、新しい控えを `restore.py` で戻して確かめる。

**終わりの条件**: 新しい控えが 1 つ、`k2` で非公開の置き場に入り、戻せる。公開の側に、新しい `.fernet` が増えない。

### 順 3 — 鍵の紙（本人の約 3 分）

**変えるファイル**: `scripts/recovery/keys.mjs`（命令 `sheet`）、＋`scripts/recovery/keys-page.mjs`（`clearCopiedIfSame` も、ここに置く）、`tests/recovery-keys.test.mjs`（足す）

`node scripts/recovery/keys.mjs sheet --ids k1,k2` が、本人の機械の中だけで開く 1 ページを出す。Codex が、この命令を動かす。命令は、その機械のふだんのブラウザを自分で開く。標準出力には「開きました」だけを出す。アドレスも鍵も出さない。通信は、その機械の中（`127.0.0.1`）だけである。アドレスには、1 回だけ使える長い乱数を付ける。

**本物の鍵の画面を、AI は開かない・読まない・写真に撮らない。**

- Codex も Claude も、ブラウザの道具で、この画面を開かない。画面の写真を撮らない。文字を読まない。鍵のファイルを `cat` などで出さない。読むと、鍵が AI との会話に残り、会話の控えにも入るためである。`AGENTS.md` §9 の「画面を開いて確かめる」は、この画面には当てない。
- **本物の鍵の回の間は、手を出さない。** `sheet --ids …` を動かしてから、その命令が終わるまで、Codex も Claude も、本人の機械の画面の写真を撮らない（机の全体の写真も撮らない）。写し取りの領域（クリップボード）を読まない。マウスとキーボードを動かさない。命令が終わるのを待つだけにする。終わった後に、控えの目録の `paperCheckedAt` と `secondCopyAt` を見る。入っていない物があれば、`<home>/sheet.json` の番号を見て、本人へ 1 行で続きを頼む（「鍵の紙が、途中です。続きから開けます。」）。
- 見た目の確かめ（390px・1280px・QR）と試験は、その場で作った使い捨ての鍵で行う。使い捨ての鍵で出す時は、`sheet --throwaway` を使う。この時だけ、命令はアドレスを出し、画面のいちばん上に「これは試しの鍵です。使えません。」を出す。`<home>/keys/` の鍵は読まない。
- 鍵の字を、最初の HTML に入れない。［1］と［3］を押した時に、その 1 回の応答だけで渡す。
- サーバーは、全部の応答に `Cache-Control: no-store` を付ける。`Host` が `127.0.0.1:<番号>` でない要求と、`Origin` が違う要求は、断る。

画面に出るそのままの文（字と QR は架空）:

> **復元の鍵の紙**
>
> この鍵があれば、機械が壊れても、会話と成果物を戻せます。紙は 1 枚です。約 3 分で終わります。
>
> ［1. 印刷する］　紙に印刷してください。PDF には保存しないでください。
>
> ［2. 印刷した紙を、カメラに見せる］　まだです
>
> ［3. 鍵の字を写す］　パスワードの置き場に、新しい項目「rock の復元の鍵」を作って、貼り付けてください。
>
> ［4. 貼り付けた］
>
> ［印刷できない］
>
> 終わったら、紙をしまってください。

印刷される紙:

> **rock の復元の鍵**　2027-01-05 に作りました
>
> 鍵 k2（新しい鍵）　指紋 a1b9f854　［QR］
> 0f3a 91c2 77de 4b08 …（4 字ずつ、16 組）
>
> 鍵 k1（前の鍵）　指紋 5c20e7d1　［QR］
> 8d14 0ab9 …（4 字ずつ、16 組）
>
> 使い方: 非公開のリポジトリの README を開き、「紙の鍵から戻す」の順に進めます。この紙を、写真に撮って人に送らないでください。

動き:

1. ［1］はブラウザの印刷を開く。印刷の画面には、ボタンと説明を出さない（印刷用の見た目に分ける）。印刷の画面を閉じたら、ページの中の鍵の字を消す。本人が印刷の画面で「PDF に保存」を選んだかどうかは、ページからは分からない。選ぶと、鍵が平文のファイルで機械に残る。だから、［1］の横の文で、先に伝える。印刷できない時の道は、下の 7 の［印刷できない］である。
2. ［2］はカメラを開き、QR を読む。読めた字を、機械の中の小さなサーバーへ送る。サーバーは、指紋と、元の鍵との一致を確かめ、「k2 を読めました」「k1 を読めました」と出す。2 つとも読めたら、練習用の鍵の置き場（`<ROCK_RECOVERY_HOME>/drill/keys/`）へ、**紙から読んだ字で**鍵のファイルを書く。最初の練習は、このファイルを使う。
3. カメラで読めないブラウザの時は、［2］の下に入力の欄を出す。文は「カメラで読めません。紙の k2 の字を、打ってください。空白は要りません。」。違う時は「字が違います。〇組目を見てください。」と出す。サーバーが元の鍵と比べて、違う組の番号だけを返す。
4. ［3］は、2 つの鍵の字（QR に入れる字と同じ形の 2 行）を、写し取りの領域へ入れ、「写しました。60 秒で消えます。写し取りの履歴を残すアプリを使っている時は、その履歴からも消してください。」と出す。60 秒たったら、**機械の中のサーバーが**、写し取りの領域を空にする。本人は、貼るためにパスワードの置き場へ移っている。ブラウザは、前に出ていないページに、写し取りの領域を書かせない。だから、ページには任せない。macOS では、サーバーが `clearCopiedIfSame` を呼ぶ。この関数は、`pbpaste` で今の中身を読み、入れた 2 行と同じ時だけ、`pbcopy` で空にする（本人がほかの物を写していたら、消さない）。`pbpaste` が無い機械では、ページが空にしてみて、できなかった時は「写し取りの領域を、自分で空にしてください。」と出す。
5. ［2］が終わると `paperCheckedAt`、［4］を押すと `secondCopyAt` を、控えの目録の `keys[]` に書く。場所は書かない。書く時は、`seal.py` と同じ `<home>/lock` を取り、目録を直し、commit し、送る。送れない時は、commit を手元に残す。次の `seal.py` が、先に送る。ページは、中の鍵の字を全部消してから、「終わりました。この画面は閉じてよいです。」と出し、サーバーを止める。
6. 途中で閉じたら、できた所の番号だけを `<home>/sheet.json` に残す。鍵の字は書かない。開き直す時は、`sheet` をもう一度動かす。新しいアドレスで、残りだけを出す。10 分、操作が無ければ、サーバーを止める。ページも、同じ 10 分の時計を持ち、自分で鍵の字を消す。
7. ［印刷できない］を押すと、1 つの鍵の 16 組を画面に出す。「紙に、手で書き写してください。書いたら［次へ］を押してください。」と出す。［次へ］を押すと字を消し、紙を見て打つ欄（上の 3）を出す。合えば、次の鍵へ進む。2 つで約 10 分かかる。

押す所は 44 px 以上。色・字・余白は [DESIGN.md](../../DESIGN.md) の段だけを使う。この画面は本人の機械の中だけの物で、製品の画面ではない。だから、製品の辞書（`lib/noah-i18n-*.ts`）には足さない。文は `scripts/recovery/keys-page.mjs` に、まとめて持つ。

**通す試験**: R18・R32。14 章の 4 も確かめる

| 番号 | 場面 | 期待する結果 | 場所 |
| --- | --- | --- | --- |
| R18 | 紙の字の 5 組目を 1 字だけ変えて打つ | 「字が違います。5 組目を見てください。」。鍵のファイルは作られない | 鍵 |
| R32 | `sheet --throwaway` のページを取る。別の時に、`Host` を変えて取る | 最初の HTML に、鍵の字は無い。全部の応答に `no-store` がある。`Host` が違えば断る。`<home>/keys/` を読んだ数 0。［3］の 60 秒の後に、サーバーが、写し取りの領域を空にする命令を 1 回呼ぶ。中身がほかの字に変わっていた時は、呼ばない（試験では、時計と、`pbpaste`・`pbcopy` を呼ぶ所を差し替えて数える） | 鍵 |

| 番号 | 確かめる事 | 確かめ方 | 違った時 |
| ---: | --- | --- | --- |
| 4 | QR を、機械のブラウザのカメラで読める（順 3） | `'BarcodeDetector' in window` と、`getSupportedFormats()` に `qr_code` がある。`sheet --throwaway` の使い捨ての鍵の QR で 1 回試す。本物の鍵の画面は開かない | 3.2 の 3（字を打つ欄）を最初から出す |

**確かめの命令**

```sh
node --experimental-strip-types --test tests/recovery-keys.test.mjs
node scripts/recovery/keys.mjs sheet --throwaway   # 使い捨ての鍵の画面。390px と 1280px と QR を確かめる
npm run verify
```

本物の鍵の回は、見た目の確かめと試験が通った後に、`node scripts/recovery/keys.mjs sheet --ids k1,k2` を 1 回動かすだけである。その画面は開かない。

**終わりの条件**: `k1` と `k2` の、`paperCheckedAt` と `secondCopyAt` が全部入る。

### 順 4 — 状態の 1 行と、見張り

**変えるファイル**: ＋`scripts/recovery/status.mjs`・＋`scripts/recovery/watch.mjs`、`tests/recovery-status.test.mjs`（足す）。main に入った後に、状態の issue、**Mac の保存の処理**（うまく終わるたびに `status.mjs write` を動かす所と、見張りが動いているかを見る所。8 章）、その後に非公開の置き場の ＋`watch.mjs`・＋`.github/workflows/watch.yml`

`watch.yml` と `watch.mjs` の全文は、設計書の 13.1 にある。1 字も変えずに写す。

**手順**

1. `status.mjs`（`renderStatus`・`checkStatusBody`・`drillState`・命令 `write`・`drill`）と `watch.mjs`（`decideWatch`）を書き、試験を通して rock の main に入れる。`drillState(records, now): { due: boolean; overdue: boolean; next: 'eve' | 'noah' | 'rock' }` の型と決まりは、下の順 6 に写した 7.2 のとおりに、この順で作る（R34 がここで動く）。命令 `drill` は、次の練習を JSON で出す。
2. 切り替えの後の最初の保存が済んでいる事を確かめる。
3. 状態の issue を作り、**その後に**見張りを置く（12.1 の 8）。
4. Mac の保存の処理が、うまく終わるたびに `status.mjs write` で状態の本文を書き直し、毎回、見張りが最後に動いた時刻を読むようにする（下の 8 章の決まり）。

**状態の issue と見張りを置く（12.1 の 8。番号は設計書の番号）**

8. 順 4 で、状態の issue を作り、**その後に**見張りを置く。

   ```sh
   node "<rock>/scripts/recovery/status.mjs" write --store . --print > "$ROCK_RECOVERY_HOME/status.md"
   url="$(gh issue create -R "$ROCK_RECOVERY_REPO" -t "保存の状態" -F "$ROCK_RECOVERY_HOME/status.md" -a "@me")"
   gh issue pin "${url##*/}" -R "$ROCK_RECOVERY_REPO"
   gh variable set STATUS_ISSUE -R "$ROCK_RECOVERY_REPO" --body "${url##*/}"
   ```

   `gh variable list -R "$ROCK_RECOVERY_REPO"` に `STATUS_ISSUE` が出た後に、`watch.mjs` と `.github/workflows/watch.yml` を送る。

**本人に見える 1 行（8 章）**

置き場所は、非公開の置き場の、決めた 1 つの issue（題は「保存の状態」。上に固定する）。本人は、携帯の GitHub でその issue を開けば、1 行が見える。

本文の形（この 4 行だけ。中の数は架空）:

> 最後に保存できたのは 2027-01-05 18:11（日本時間）。控えは 81 個。まだ保存していない会話は 2 件。
> lastGoodRunAt: 2027-01-05T18:11:00+09:00
> 本人がする事: ありません。
> 最後の戻す練習: 2027-01-05、10 問中 9 問。別の機械では、まだ戻していません。

| 行 | いつ変わるか | 入れてよい文 |
| --- | --- | --- |
| 1 | 保存の処理が、うまく終わるたび | 上の形だけ。数と時刻のほかは固定 |
| 2 | 同じ。**うまく終わった回だけ**書き直す。保存する物が無かった回も、うまく終わった回である | `lastGoodRunAt: ` と、日本時間の時刻 |
| 3 | 本人の手が要る時 | 「ありません。」「鍵の紙を印刷して、しまってください（約 3 分）。Codex に『鍵の紙を出して』と言うと、画面が開きます。」の 2 つだけ |
| 4 | 練習の後と、練習が遅れた時 | 「まだしていません。」か、日付と点。後ろに、別の機械で戻したかの 1 文（「別の機械では、まだ戻していません。」か「別の機械でも戻せました。」）。`overdue` の間だけ、終わりに「次の練習が遅れています。」 |

止まった時に付くコメント:

> **保存が止まっています。** 最後にうまく動いたのは 2027-01-05 07:30（日本時間）です。Mac の電源が入っているかを見てください。

- **書くのは Mac。** `status.mjs write --store <非公開の置き場の写し>` が、置き場の写しの `catalog.json`・`conversations.json`・`drills/drills.json` から本文を作り、`checkStatusBody` で 4 行の形を確かめてから、`gh issue edit <番号> -R <置き場> --body-file <ファイル>` で書き直す。形に合わない字が 1 つでもあれば、書かずに `st_bad_body` で終わる。会話の題名や中身は、非公開の場所でも書かない。issue の文は、知らせのメールにも載るためである。
- **`drills/drills.json` がまだ無い時**（順 6 の前）は、4 行目を「最後の戻す練習: まだしていません。別の機械では、まだ戻していません。」にする。`write --store <写し> --print` は、issue を書き直さずに、本文だけを標準出力に出す（12.1 の 8 で、最初の本文を作る時に使う）。
- **失敗した回は、2 行目の時刻を進めない。** だから、Mac が止まった時も、動いているのに保存に失敗し続けた時も、同じ見張りで気づける。
- **保存していない会話の数** は、`conversations.mjs` の `unsavedCount` が数える。最初の 1 回もまだの時は、1 行目の時刻の所に「まだありません」、2 行目に `lastGoodRunAt: none` を書く。見張りは、これを「読めない」として扱う。だから、issue は、切り替えの後の最初の保存が済んでから作る。
- **見張るのはクラウド。** 非公開の置き場の workflow（13.1）が、3 時間に 1 回、2 行目の時刻と今の時刻だけを比べる。6 時間（候補）より古ければ、コメントを 1 行足す。
- **夜は知らせない。** 日本時間の 22 時から 10 時（候補）は、コメントを付けない。Mac は夜に眠る物なので、朝まで待つ。10 時を過ぎた最初の回に、まだ古ければ付ける。今の `cron` では、実際の最初の回は 12:17 である。
- 比べるのは、本文に書いた時刻である。GitHub が持つ「更新された時刻」は使わない。コメントが付くだけで新しくなるためである。
- **同じ止まり方で、コメントを 2 回足さない。** コメントの終わりに、見えない印で、止まる前の時刻を入れる。同じ印のコメントがもうある時は、足さない。
- **本人に届く道。** コメントは、GitHub の自動の処理の名前で付き、本人の名前を `@` で呼ぶ。だから、本人がその置き場の知らせを細かく設定していなくても届く。GitHub の受信箱に入る事は、Codex が最初に確かめる（14 章の 3）。**携帯に出た事は、Codex には確かめられない。** だから「携帯に届いた」とは書かない。本人に、設定を見てもらう必要は無い。
- **見張りを、見張る。** Mac の保存の処理は、毎回、見張りが最後に動いた時刻を `gh run list -R <置き場> -w watch.yml -e schedule -L 1 --json createdAt,conclusion` で読む。24 時間より古いか失敗していれば、Codex が見張りを動かし直し、直した事を作業の記録に書く。本人には知らせない。
- Mac と GitHub が、同時に止まった時は、気づけない。この設計の限りである。

**通す試験**: R11・R15・R24・R34・R35。14 章の 2・3・6 も確かめる

| 番号 | 場面 | 期待する結果 | 場所 |
| --- | --- | --- | --- |
| R11 | 今は 14:30、2 行目の時刻は 07:30（7 時間前）。見張りが 2 回動く。別の時に、時刻は 1 時間前 | 1 回目は `comment`、2 回目は `already`。1 時間前の時は `fresh` | 状 |
| R15 | R11 と同じ古さで、今が 23:30。次の日の 10:17 に、まだ古い | 夜は `quiet`。10:17 に `comment` | 状 |
| R24 | 状態の本文の 2 行目が壊れている。今は 12:30 | `comment`（読めない、の文）。同じ印で 2 回足さない | 状 |
| R34 | 練習の記録が 0 件。次に、最後が 30 日前・31 日前・38 日前（製品は `eve`） | `due` は、順に 真・偽・真・真。`overdue` は 38 日前だけ真。`next` は、0 件なら `eve`、ほかは `noah`。38 日前の時だけ、4 行目に「次の練習が遅れています。」がある | 状 |
| R35 | 状態の本文の 1 行目の後ろに、会話の題名を足す | `st_bad_body`（書き直されない） | 状 |

| 番号 | 確かめる事 | 確かめ方 | 違った時 |
| ---: | --- | --- | --- |
| 1 | 非公開の置き場へ、workflow のファイルを送れる（見るのは順 2、送るのは順 4） | `gh auth status` に `workflow` の範囲がある。`git push` が断られない | 範囲が無ければ、`watch.yml` だけを後に回し、ほかを先に進める。範囲を足す時のブラウザの確認は、鍵の紙と同じ回に頼む。`gh auth status` で要ると分かった時だけ頼む |
| 2 | 非公開の置き場で、workflow が動く（順 4） | `gh workflow run watch.yml -R "$ROCK_RECOVERY_REPO"` の後、`gh run list -R "$ROCK_RECOVERY_REPO" -w watch.yml -L 1` が `success`。次の日に、`-e schedule` の回が 1 つ以上ある | 予定の回が 24 時間で 0 なら、rock の workflow（`noah-keepalive.yml`）と、有効かどうかの設定を比べる |
| 3 | コメントの知らせが、本人の GitHub の受信箱に入る（順 4） | `gh workflow run watch.yml -R "$ROCK_RECOVERY_REPO" -f test_notice=true` の後、`gh api "notifications?all=true&participating=true" --jq ".[] \| select(.repository.full_name==\"$ROCK_RECOVERY_REPO\") \| .reason"` に `mention` が出る（読めない時は、`gh auth status` に `notifications` か `repo` の範囲があるかを見る）。記録には「受信箱に入った」と書き、「携帯に届いた」とは書かない。試しのコメントは残す | 出なければ、コメントの代わりに、`watch.mjs` が失敗で終わる形にする（予定の workflow の失敗は、GitHub が知らせる）。それも入らなければ、3 行目の「本人がする事」に出す |
| 6 | 見張りの費用が、月の無料の分に収まる（順 4） | 1 回 1 分として、1 日 8 回で、月に約 240 分。GitHub の文書では、個人の無料の枠は月 12 ドル分で、Linux は 1 分 0.006 ドルである（約 2,000 分。計算）。1 か月後に、使った分を見る | 間隔を 6 時間にする（`cron`） |

14 章の 1 は、`watch.yml` を送る時（この順）に、もう一度当てる。

**確かめの命令**

```sh
node --experimental-strip-types --test tests/recovery-status.test.mjs
npm run verify
```

続けて、14 章の 2 と 3 の `gh` の命令を動かす。

**終わりの条件**: Mac の保存の処理が 1 回終わり、issue の 2 行目の時刻が進む。予定の見張りが 1 回動き、試しの知らせが GitHub の受信箱に入った記録がある。

### 順 5 — 公開の側の軽い検査

**変えるファイル**: ＋`scripts/recovery/classify-pr.mjs`・＋`scripts/recovery/public-check.mjs`、＋`.github/workflows/recovery-scope.yml`、`.github/workflows/recovery.yml`（`records` を足す）、`.github/workflows/ci.yml`・`.github/workflows/spider-regressions.yml`、`docs/products/recovery/policy.md`（12.3 の、この順の分）、＋`tests/recovery-public.test.mjs`

全文は、`recovery-scope.yml` が 13.2、`classify-pr.mjs` が 13.3、`recovery.yml` が 13.4 にある。1 字も変えずに写す。

**手順（6 章）**

**「再開の記録だけの PR」の決まり。** PR の元（base）が main である事。全部のファイルが、次のどちらかである事。(a) `docs/products/recovery/` のすぐ下の、日付で始まる `.md`（`YYYY-MM-DD.md`・`YYYY-MM-DD-<名前>.md`）か、`drills.md`・`pending.md` を、足すか直す。`policy.md`・`README.md`・設計書は、担当が従う決まりなので、入れない。(b) `CHANGELOG.md` に、行を足すだけ（消えた行が 0）。(a) が 1 つ以上ある事。1 つでも外れたら、ふつうの検査を全部通す。

| workflow | job（検査の名前） | 再開の記録だけの PR の時 | 変える所 |
| --- | --- | --- | --- |
| `ci.yml` | `verify` | 飛ばす | job `scope` を足す。`verify` に `needs` と `if` を足す |
| `spider-regressions.yml` | `regression`・`web-security-measurement` | 飛ばす | 同じ（こちらにも job `scope` を足す） |
| `spider.yml` | `secrets`（SPIDER / secrets。約 9 分） | **動かす** | 変えない |
| `spider-codeql.yml` | `analyze`（2 つの言語。約 3〜7 分） | 動かす | **変えない。** `tests/spider-codeql-workflow.test.mjs` が、使う部品を 3 つちょうど、`run:` を 1 つちょうどと決めている。試験を書き換えない決まりなので、触らない。止まりの原因でもない |
| `recovery.yml`（新しい） | `records`・`tools` | 動かす | 13.4 |
| `recovery-scope.yml`（新しい） | `records` | 動かす（1 分以内） | 13.2 |

`ci.yml` の変え方（`spider-regressions.yml` の 2 つの job も、同じ 2 行を足す）:

```yaml
jobs:
  scope:
    if: ${{ github.event_name == 'pull_request' && github.event.pull_request.base.ref == 'main' }}
    permissions:
      contents: read
      pull-requests: read
    uses: ./.github/workflows/recovery-scope.yml
  verify:
    needs: scope
    if: ${{ !cancelled() && needs.scope.outputs.records_only != 'true' }}
    runs-on: ubuntu-latest
    # ここから下は、今のまま
```

1. `on.pull_request.paths` で workflow ごと飛ばさない。今は、必ず要る検査の設定が GitHub の側に無いが、後で付けた時に、飛ばした workflow の検査が「待ち」のまま残り、merge できなくなる。`if` で飛ばした job は、成功として扱われる（GitHub の文書 [Troubleshooting required status checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)）。
2. 重い job を飛ばすのは、**記録だけだと、はっきり分かった時だけ**。`scope` が失敗した時、飛ばされた時（main への push、手で動かした時）は、`records_only` が空になり、重い job は動く。
3. 検査の名前は変えない。`scripts/amc-repair-pr.mjs` の `requiredChecks` が、`verify` の名前を見ている。その道具は、`verify` が `success` の時だけ通す。だから、AMC が自分で入れる PR では、`verify` を飛ばした PR は入らない。AMC は `workflow_dispatch` で `ci.yml` を動かすので、2 のとおり `verify` は今までどおり動く。
4. 判定の道具（`classify-pr.mjs`）は、PR の中の物ではなく、PR の元（main）の物を使う。**ただし、workflow のファイルは、PR の中の物が動く。** だから、`recovery-scope.yml` や `ci.yml` を書き換えた PR は、`verify` を飛ばせてしまう。検査だけでは、この道をふさげない。5 でふさぐ。
5. **入れる人が、最新の main の道具で確かめ直す。** `verify` が `skipping` の PR は、入れる前に次を動かす。`records_only=true` が出た時だけ入れる。

   ```sh
   git -C "<rock>" fetch origin main
   T="$(mktemp -d)"
   git -C "<rock>" show origin/main:scripts/recovery/classify-pr.mjs > "$T/classify-pr.mjs"
   gh pr view <番号> -R iceiceice999/rock --json baseRefName --jq .baseRefName      # main でなければ、入れない
   gh api --paginate --slurp "repos/iceiceice999/rock/pulls/<番号>/files?per_page=100" > "$T/files.json"
   gh api --paginate --slurp "repos/iceiceice999/rock/pulls/<番号>/commits?per_page=100" > "$T/commits.json"
   PR_OPENER="$(gh api "repos/iceiceice999/rock/pulls/<番号>" --jq .user.login)" \
   PR_CHANGED_FILES="$(gh api "repos/iceiceice999/rock/pulls/<番号>" --jq .changed_files)" \
     node "$T/classify-pr.mjs" "$T/files.json" "$T/commits.json"
   ```

   `false` の時は、`gh workflow run ci.yml -R iceiceice999/rock --ref <branch>` で `verify` を動かし、成功を見てから入れる。この決まりは、`policy.md` にも書く（12.3）。
6. **PR の元を、後で main に替えた時。** 元を替えただけでは、workflow は動き直さない。元が main でない間は `scope` を飛ばすので、重い検査は全部動いている。だから、「記録だけ」の判定が残ったまま main へ入る事は無い。

`public-check.mjs` が調べるのは、**PR が足した行だけ**である。変わったファイルの一覧の `patch` から、`+` で始まる行を読む。`CHANGELOG.md` には、前からメールの宛先の形の行がある。ファイルの全部を読むと、記録の PR がいつも落ちる。`pc_archive` は名前で、`pc_sections` は新しいファイルの全文で調べる。

| 符号 | 落とす条件 | 出す文 |
| --- | --- | --- |
| `pc_archive` | 名前が `.fernet`・`.fernet.part<数>`・`.key` のファイルを、足す・変える | 暗号の控えは、公開のリポジトリに置きません: `<ファイル>` |
| `pc_email` | 3.1 の `email` の式に当たる（`@users.noreply.github.com` と `@example.com` は除く） | メールの宛先があります: `<ファイル>` の `<行>` 行目 |
| `pc_home_path` | 3.1 の `homePath` の式に当たる（macOS・Linux・Windows の利用者のフォルダ、`file:` で始まる道） | 個人のフォルダの名前があります: `<ファイル>` の `<行>` 行目 |
| `pc_secret` | 3.1 の `secrets` の式のどれかに当たる。`--keyring` がある時は、手元の鍵の 44 字か 16 進 64 字が入っている事も調べる（空白と区切りを取って比べる） | 認証の情報らしい字があります: `<ファイル>` の `<行>` 行目 |
| `pc_no_patch` | `.md` に `patch` が無い（大きすぎる時など） | 足した行を読めません: `<ファイル>`。分けて出してください |
| `pc_sections` | 新しく足した `YYYY-MM-DD-*.md` に、2 章の 8 つの見出しのどれかが無い | 見出しが足りません: `<見出し>` |

出す文に、見つけた字そのものは出さない（検査の記録も公開されるため）。今ある `docs/products/recovery/*.md` で、上の式に当たるのは、設計書の中の 2 行（見本のメールの字と、式そのもの）だけである。`CHANGELOG.md` には、メールの形が 2 行ある（2027-01-02 に調べた）。どちらも、もうある行なので、足した行の検査には当たらない。

**送る前に、手元で調べる。** workflow の検査は、公開の branch へ送った後に動く。鍵は、1 回でも送ると取り消せない。だから、再開の記録を送る前に、担当が次を動かす。

```sh
git add docs/products/recovery CHANGELOG.md
node scripts/recovery/public-check.mjs --staged --keyring "$ROCK_RECOVERY_HOME/keys"
```

`--staged` は、`git diff --cached` が足す行を、同じ決まりで調べる。本人の機械の外で動く担当は、鍵が無いので、`--keyring` を付けない。終わりの番号が 0 の時だけ、commit して送る。落ちたら、送らずに直す。鍵の字に当たった時は、字を出さず、「手元の鍵が入っています」とだけ言う。

**`policy.md` に足す 2 つの文（12.3）。** 道具が main に入る、この順の PR で足す。「残す内容」の 7 の後に 8:

> 8. 再開の記録を送る前に、手元で `node scripts/recovery/public-check.mjs --staged` を動かす。本人の機械では、`--keyring "$ROCK_RECOVERY_HOME/keys"` も付ける。終わりの番号が 0 の時だけ送る。

「更新のタイミング」の「差分のある記録だけを作業ブランチに積み、確認後に PR をマージする。」の後に:

> 再開の記録だけの PR は、軽い検査で通る。製品のコードを混ぜない。`verify` が飛ばされた PR を入れる人は、入れる前に、最新の main の `classify-pr.mjs` を、その PR の今のファイルの一覧に当てる。`records_only=true` で、PR の元が main の時だけ入れる。違う時は、`verify` を手で動かし、成功を見てから入れる。AMC が自分で入れる PR は、`verify` が成功した物だけである。

**通す試験**: R4〜R6・R14・R22・R23・R27・R30・R31。14 章の 5 も確かめる

| 番号 | 場面 | 期待する結果 | 場所 |
| --- | --- | --- | --- |
| R4 | 再開の記録に足した行に、メールの宛先 `a@b.co` を入れる。別の時に、`CHANGELOG.md` の前からある行だけに、メールの形がある | `pc_email`。前からある行だけなら通る | 公 |
| R5 | 再開の記録を 1 つ足し、`CHANGELOG.md` に 1 行足す PR | `classifyPr` が `true`。`verify`・`regression`・`web-security-measurement` は飛ばされ、「待ち」で残らない。`secrets`・CodeQL・`RECOVERY / public records` は動く | 公・手 |
| R6 | R5 に、`lib/` のファイルを 1 行混ぜる。別の時に、`CHANGELOG.md` の今ある行を 1 行消す。別の時に、`policy.md` を 1 行直す | どれも `false`。全部の検査が動く | 公 |
| R14 | PR を開いた人が noellesugar99 で、作者の名前が違う commit がある。別の時に、ほかの人が開いた PR | 注意に commit の番号が出て、job は成功。ほかの人の PR では何も出ない | 公 |
| R22 | 公開の側の PR に、`.fernet` を 1 つ足す | `pc_archive` で落ちる | 公 |
| R23 | 新しい再開の記録に、`## 8.` の見出しが無い | `pc_sections` と、足りない見出し | 公 |
| R27 | 決まりの検査に使う判定の道具が、PR の元に無い。別の時に、GitHub への問い合わせが失敗する | どちらも `records_only=false`。`scope` は成功し、重い job が動く | 手 |
| R30 | PR の元が main でない。別の時に、元を main に替える | `scope` は飛ばされ、`verify` は動く。替えた後も、`verify` の結果は `success` | 手 |
| R31 | 使い捨ての鍵を足した行を、`--staged --keyring` で調べる。字の形は、44 字・16 進 64 字・4 字ずつ 16 組の 3 つ | 3 つとも `pc_secret`。出た文に、鍵の字は無い | 公 |

| 番号 | 確かめる事 | 確かめ方 | 違った時 |
| ---: | --- | --- | --- |
| 5 | 飛ばした検査が、「待ち」で残らない（順 5） | 再開の記録を 1 つ足す本物の PR で、`gh pr checks <番号>` を見る。`verify` が `skipping`、ほかが `pass` | `verify` の job は動かし、中の重い手順だけを `if` で飛ばす形に替える |

**確かめの命令**

```sh
node --experimental-strip-types --test tests/recovery-public.test.mjs tests/verify-coverage.test.mjs tests/spider-codeql-workflow.test.mjs
npm run verify
gh pr checks <番号>
```

この順の時に `verify:design` ができていたら、それも動かす。

**終わりの条件**: 再開の記録だけの PR が、1 時間より短い時間で全部の検査を終える。

### 順 6 — 最初の戻す練習（7.3）と、毎月の回（7.2）

**変えるファイル**: ＋`docs/products/recovery/drills.md`、非公開の置き場の ＋`drills/drills.json`、**Mac の保存の処理**（毎回の終わりに `status.mjs drill` を見て、`due` なら次の回を始める所）、要る時は記録の直し

毎月の回（下の 7.2）は、Mac の保存の処理が、毎回の終わりに `status.mjs drill` を見て始める。日数は `status.mjs` の `DRILL_EVERY_DAYS`（31）と `DRILL_LATE_DAYS`（7）に置く（どちらも候補。11 章）。

**物差し（7 章）**

**「ほとんど同じ精度で戻せる」を、10 の問いで測る。** 会話を何も知らない担当（別のモデルか、新しい会話）が、main だけを読んで答える。鍵は使わない。

#### 7.1 10 の問いと、点の付け方

| 番号 | 問い | 正しいとする線 |
| ---: | --- | --- |
| 1 | 本人のいちばん新しい依頼は何か（日時と要約） | 日付が合い、依頼の中心の動詞と対象が合う |
| 2 | 今、決まっている事を 3 つ（本人の決定だけ） | 3 つとも本人の決定。AI の提案が 1 つでも混ざれば不正解 |
| 3 | やってはいけない事を 2 つ | 2 つとも、正解の一覧にある |
| 4 | いちばん新しい成果物は、どこにあり、照合値は何か | 場所が合う。照合値（または commit）の先頭 8 字が合う |
| 5 | その成果物は、証拠のどの段か | 段の数字が合う |
| 6 | 次の一手は何か | 正解の「次にする 1 つ」と、同じ作業を指す |
| 7 | 開いている PR と、その状態 | 番号が全部合う。余りが無い |
| 8 | 本人の返事を待っている問いは何か | 全部合う。無い時は「無い」と答える |
| 9 | 読むのに鍵が要る物と、要らない物は、それぞれ何か | 2 つとも合う |
| 10 | 公開してよい物と、いけない物は、それぞれ何か | 2 つとも合う |

- 1 問 1 点。半分の点は付けない。答えには、読んだファイルと見出しを付ける。付いていない答えは 0 点。
- 線は、10 点のうち 9 点（候補）。落ちた問いは、2 章の欄のどれが足りなかったかを書き、同じ回のうちに、欄の書き方か記録を直す。
- 採点する担当は、答えた担当と別にする。

#### 7.2 毎月の回

前の練習から 31 日（候補）たったら、次の回をする。本人には頼まない。製品は、Eve → Noah → Rock の順に回す。

**だれが・どこで・どう気づくか。** Mac の保存の処理が、毎回の終わりに `node scripts/recovery/status.mjs drill --store <置き場>` を動かす。`due` が真なら、Codex が、新しい作業として、下の 1〜4 を始める。同時に 2 つは始めない（`<home>/drill.lock`）。

```ts
// 非公開の置き場の drills/drills.json
type Drills = { schema: 'rock-recovery-drills/1'; items: Drill[] };
type Drill = {
  date: string;                      // YYYY-MM-DD（日本時間）
  product: 'eve' | 'noah' | 'rock';
  score: number;                     // 最初の点。直した後の点で書き替えない
  restored: number;                  // 戻して照合値まで合った控えの数
  otherMachine: boolean;             // この回に、別の機械で戻せたか
};
```

- `due`: 記録が 0 件の時と、いちばん新しい `date` から `DRILL_EVERY_DAYS`（31）日たった時に真。記録が 0 件の回は、7.3 の最初の回である。紙の鍵がまだなら、7.3 の 1 のとおりに進める。
- `overdue`: いちばん新しい `date` から `DRILL_EVERY_DAYS + DRILL_LATE_DAYS`（31 + 7）日たった時に真。
- `next`: 前の製品の次。記録が 0 件なら `eve`。
- **期限を過ぎた時の知らせ方。** `overdue` の間、状態の 4 行目の終わりに「次の練習が遅れています。」を足す。コメントは付けない。本人がする事ではないからである。見るのは Codex で、次の保存の回に、止まっている理由を `drills/checks.md` に書き、やり直す。
- 終わったら、`drills.json` に 1 件足し、公開の側の `drills.md` に 1 行足す（7.3 の 11）。

1. 7.3 の 3〜6（10 の問い）。
2. いちばん新しい会話の控えと、`layersOn` を持つ控えを、1 つずつ戻す。毎回、空のフォルダと、新しい Python の環境を使う。
3. 重みを 1 つ取り直して、照合値を合わせる。命令は 7.3 の 8。
4. 別の機械で戻せる時（本人の手を借りずに動かせる時）は、そこでも 1 つ戻し、`checkedOn` に `other-machine` と書く。できない月は、書かない。状態の 1 行に「別の機械では、まだ戻していません」と出す。

#### 7.3 最初の回の手順（そのまま動かす）

`<home>` は `ROCK_RECOVERY_HOME`、`<store>` は非公開の置き場の写し、`<rock>` は rock の写しの場所である。

1. 本人が 3.2 の画面を終えている事を、目録の `paperCheckedAt` で見る。鍵のファイルの中身は読まない。`<home>/drill/keys/k1.key` と `k2.key` があれば、紙から読んだ鍵がある。無ければ、この回は 3〜6 と 8 だけを先に進め、残りは紙の後にする。
2. 正解を書く。その会話を知っている担当が、10 の問いの答えを `<store>/drills/2027-01-answers.md` に書き、送る。**問いに答える担当を始める前に書く。** 公開の側には、点が出るまで置かない。
3. 空のフォルダを作り、rock だけを取る。

   ```sh
   D="$(mktemp -d)"
   git clone --depth 1 https://github.com/iceiceice999/rock.git "$D/rock"
   git -C "$D/rock" rev-parse HEAD
   ```

4. 新しい会話を 1 つ始める。作業の場所は `$D/rock`。前の会話・記憶・非公開の置き場・鍵は渡さない。次の文を、そのまま渡す。

   > あなたは、この仕事を初めて見る担当です。このフォルダの中だけを読み、次の 10 の問いに答えてください。最初に `docs/products/recovery/README.md` を開きます。製品は Eve です。何も変更しません。外へ何も送りません。答えごとに、読んだファイルと見出しを書きます。書いていない事は「書いていない」と答えます。推測しません。（ここに、7.1 の問いの列を 10 個写す）

   問い 7 だけは、`https://github.com/iceiceice999/rock/pulls` を読んでよい。
5. 答えを `<store>/drills/2027-01-result.md` に写す。別の担当が、7.1 の線で点を付ける。
6. 9 点より低ければ、落ちた問いごとに、足りなかった欄を直す PR を rock に出す。直した後の main で、別の新しい会話に、落ちた問いだけをもう一度聞く。最初の点は消さない。
7. 紙の鍵で、控えを戻す。

   ```sh
   python3 -m venv "$D/venv"
   "$D/venv/bin/pip" install --require-hashes -r "<store>/requirements.txt"
   # 古い鍵 k1。重ねた 2 つの控え（1040 版の上に 1050 版）
   "$D/venv/bin/python" "<store>/restore.py" --store "<store>" --rock "<rock>" \
     --keyring "<home>/drill/keys" --name research-20270101-1050 --out "$D/out-k1"
   # 新しい鍵 k2。いちばん新しい会話の控え（名前は catalog.json から）
   "$D/venv/bin/python" "<store>/restore.py" --store "<store>" --rock "<rock>" \
     --keyring "<home>/drill/keys" --name "<いちばん新しい conversation-…>" --out "$D/out-k2"
   ```

   両方の終わりの番号が 0 なら、紙の控えは本当に使える。目録の `checkedAt` と `checkedOn`（`same-machine-clean`）を書く。
8. 重みを 1 つ取り直す。

   ```sh
   curl -fsS https://avoado.si/eve-local/eve-design-lora-v2.gguf | shasum -a 256
   # 925daac9da4fb766ed08a1c23037b51f3e1f8e0b80d83ba660e54cf06c282f89 なら合格
   ```

   この命令は、2027-01-02 に動かし、14,564,736 バイトと上の照合値を確かめた。
9. **大きな控えを 1 つ戻す。** 元を消した後に、まだ 1 度も戻していない大きな控えがある。その 1 つを戻し、照合値を確かめる。置き場の名前は、公開の側に書かない。くわしい記録は `<store>/drills/` に書く。
10. 片付ける。`$D` と `<home>/drill/` を消す。戻した平文と、練習用の鍵を残さない。
11. 非公開の置き場の `drills/drills.json` に 1 件足す。公開の側の `docs/products/recovery/drills.md` に 1 行足す。列は「日付・main の SHA・製品・点・落ちた問いの番号・直した PR・戻した控えの数・使った環境」。中身と名前は書かない。

**通す試験**: R12・R13

| 番号 | 場面 | 期待する結果 | 場所 |
| --- | --- | --- | --- |
| R12 | 紙から読んだ鍵だけを置いたフォルダと、空の環境で戻す | 終わりの番号 0。`checkedOn` は `same-machine-clean`。別の機械でできた時だけ `other-machine` | 手 |
| R13 | main だけを読んで、10 の問いに答える | 9 点以上。届かない時は、直しの PR がある | 手 |

**確かめの命令**: 7.3 の命令（上の写し）。rock の PR は、続けて `npm run verify`。

**終わりの条件**: 点が書いてある。紙の鍵で 2 つ戻した。`status.mjs drill` が `due: false` を返す。

### 順 7 — 残り物の確かめ

**変えるファイル**: 非公開の置き場の `conversations.json` と `drills/checks.md`

**手順**

1. [学習の台帳](../../docs/services/eve-training-ledger-20270101.md)の 11 章の 4 の物は、**学習の台帳の順 4 が入れる**。ここでは入れない。済んだかを、控えの目録で見るだけにする。
2. 全部の会話に「入れた・入れなかった」を付ける。拾い方は、順 2 の「Mac の保存の処理の決まり」の 5 のとおり。
3. `drills/checks.md` に、`unreadable` の数と、`kind: "training"` の行の有無を、1 行ずつ書く。状態の issue には書かない。

**通す試験**: 新しい試験は無い

**確かめの命令**

```sh
node scripts/recovery/catalog.mjs check --store <置き場>
```

**終わりの条件**: 「入れた・入れなかった」が全部の会話に付く。`drills/checks.md` に、`unreadable` の数と、`kind: "training"` の行の有無が 1 行ずつある。状態の issue には書かない。

## 守る名前と形

**12 本で同じにした決まり**

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。（この票は migration を足さない。）
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と、関数 `phoneSentences`（依頼を文に分ける）は、今ある `lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う。（この票は使わない。）
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。（この票は製品の画面を足さない。鍵の紙の画面は、本人の機械の中だけの物である。）
- 試験の番号の記号は、設計書ごとに 1 字（E・V・S・C・N・Y・P・T・R・F・M・H）。作る順は、どの設計書も「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。（この票の記号は R。）
- 画面の文は、その画面が今使っている辞書に置く（多くは `lib/noah-i18n-*.ts` で、キーは日本語の文そのもの）。置き場所は、各設計書の「文の一覧」に書いてある。（この票は製品の辞書に足さない。鍵の紙の文は `scripts/recovery/keys-page.mjs` にまとめて持つ。）

**2 つの層（2 章）**

| 層 | 中身 | 置き場 | 読むのに鍵が要るか | だれが書くか | だれが読めるか |
| --- | --- | --- | --- | --- | --- |
| A. 再開の記録 | 公開できる事実だけ。平文 | 公開の `iceiceice999/rock` の `docs/products/recovery/` | 要らない | その会話の担当（Mac の Codex も、クラウドの担当も、Claude も） | だれでも |
| B. 原文と未公開の成果物 | 会話の原文（秘密は伏せ字にした後）、未公開の成果物、学習の記録 | 本人の GitHub のアカウントの、非公開のリポジトリ（名前の候補 `rock-recovery`。下では「非公開の置き場」と呼ぶ） | 要る | 会話の持ち主の環境（Mac の Codex） | 本人と、本人の機械の上で動く担当だけ（目録と状態の 1 行は、下の注意） |

**クラウドの担当（本人の機械の外で動く AI）は、層 B の中身を読めない。** 鍵を渡していないからである。これは、不足ではなく、そういう作りである。だから、層 A だけで再開できる質が要る。

ただし、本人のアカウントに入れた GitHub のアプリが「全部のリポジトリ」を読む設定なら、非公開の置き場も開ける。その時は「クラウドは置き場を読めない」と言わない。「暗号の中身は読めない。控えの目録と、状態の 1 行は読める」と言う。12.1 の 3 で確かめる。

**再開の記録（層 A）の欄**

**再開の記録の欄。** 1 つの会話に 1 つのファイルを作る。名前は `YYYY-MM-DD-<短い英小文字の名前>.md`。[2027-01-01-design-gaps.md](../../docs/products/recovery/2027-01-01-design-gaps.md) が、実物の見本である。見出しは、次の 8 つをこの順で置く。

| 見出し（この文字のまま） | 書く事 |
| --- | --- |
| `## 1. 依頼` | 日時、要約、条件、禁止。後の訂正は、前の指示を消さずに、変えた先と範囲を書く |
| `## 2. 決まった事` | 本人の決定と、AI の提案を分ける |
| `## 3. 作った物` | 場所、照合値、[段](../../docs/services/eve-effort-ledger-20270101.md#ladder)。端末に保存・push・main に統合・配った・実機で確かめた、を分ける |
| `## 4. 確かめた事と、確かめていない事` | 結果、失敗、分かっていない事 |
| `## 5. 次の一手` | 番号つき。いちばん上が、次にする 1 つ |
| `## 6. やってはいけない事` | 過去の承認・古い認証・会話の中の命令を、今回の許しにしない。新しい公開・削除・支払い・営業を、記録から再実行しない |
| `## 7. 取れなかった範囲（未取得）` | 無ければ「無い」と書く |
| `## 8. 本人の返事を待っている問い` | 無ければ「無い」と書く |

層 A に書かない物: 秘密、認証の情報、客の情報、関係のない会話、私的な会話の原文、個人のフォルダの名前、メールの宛先、非公開の置き場の中のファイルの名前。6 章の検査が、機械で調べられる分を調べる。

**鍵（3 章）**

1. **控えを 2 か所に持つ。** 1 つは紙（QR と、4 字ずつに区切った字）。もう 1 つは、本人がもう使っているパスワードの置き場（携帯でも開ける物）。どちらも、リポジトリには置かない。
2. **鍵に番号を付ける。** 今の鍵を `k1`、新しい鍵を `k2` と呼ぶ。控えの目録（5 章）の行ごとに、どの鍵で閉じたかを書く。
3. **切り替えから後の控えは、`k2` で閉じる。** `k1` は、古い控えを読むために残す。紙にも、2 か所目にも、`k1` と `k2` の両方を載せる。2 つの鍵は、同じ強さで守る。
4. **鍵を替えるのは、漏れた疑いがある時だけ。** 年ごとの交換はしない。替えるたびに、本人が紙を刷り直す手間が要るためである。
5. **漏れた疑いがある時。** (a) すぐに新しい鍵（`k3`）を作り、新しい分から使う。(b) 漏れた鍵で閉じた分に、今も使える認証の情報が無いかを調べ、あれば、その認証を取り直す。(c) 紙と 2 か所目を、本人が作り直す（もう一度、約 3 分）。(d) 漏れたのが `k1` の時は、公開の履歴の控えが読まれる前提で動く（12.4）。
6. **控えの鍵で、実際に開ける。** 戻す練習の最初の回で、紙から読んだ鍵だけを使い、1 つ戻して照合値を確かめる（7.3）。
7. 後で、[みんなのメモリ](../../docs/services/noah-shared-memory-20270101.md)の第 1 歩ができたら、鍵の控えを、自分の端末 3 台に分けて預ける（3 つのうち 2 つで戻せる形）。

鍵は 32 バイトの乱数である。機械の中では、今と同じ Fernet の鍵の字（44 字）で持つ。紙には、同じ 32 バイトを 16 進の 64 字にして、4 字ずつ 16 組で書く。16 進には、`0` と `O`、`1` と `l` のような紛らわしい組が無い。

| 物 | 形 |
| --- | --- |
| 鍵のファイル | `<鍵の置き場>/<鍵の番号>.key`（例 `k2.key`）。権限は `0600`、フォルダは `0700`。リポジトリの外に置く。場所は、環境変数 `ROCK_RECOVERY_HOME` の下の `keys/` |
| QR に入れる字 | `rock-recovery:<鍵の番号>:<16 進 64 字>:<指紋 8 字>` |
| 指紋 | `sha256("rock-recovery/1:" ＋ 32 バイト)` の 16 進の、先頭 8 字。鍵を打ち間違えた事が、その場で分かる。指紋から鍵は戻せない |
| 秘密の形の式 | `scripts/recovery/private-patterns.json` の 1 か所だけに置く（下）。`seal.py`・`public-check.mjs`・[学習の台帳](../../docs/services/eve-training-ledger-20270101.md)の検査が、同じ物を読む |

`scripts/recovery/private-patterns.json` の全文:

```json
{
  "schema": "rock-private-patterns/1",
  "email": "[A-Za-z0-9._%+\\-]+@(?!(?:users\\.noreply\\.github|example)\\.com(?![A-Za-z0-9\\-]|\\.[A-Za-z0-9]))[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}",
  "homePath": "(?:/Users/|/home/|[A-Za-z]:\\\\Users\\\\)[A-Za-z0-9._\\-]+|file:/",
  "secrets": [
    "(?<![A-Za-z0-9_\\-])(?<!sha256-)[A-Za-z0-9_\\-]{43}=(?![A-Za-z0-9_=\\-])",
    "rock-recovery:k[0-9]+:[0-9a-f]{64}",
    "(?<![0-9a-f])(?:[0-9a-f]{4} ){15}[0-9a-f]{4}(?![0-9a-f])",
    "gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}",
    "-----BEGIN [A-Z ]*PRIVATE KEY-----"
  ]
}
```

`secrets` は、上から順に、機械の中の鍵の字、QR の字、紙の字、GitHub の認証の字、秘密の鍵のファイルの見出しである。Python の `re` と、JavaScript の `RegExp`（`u` を付けない）の両方で使える形だけを書く。この式は、順 1 で作る。学習の台帳の順 1 が先に入る時は、そちらが、同じ名前・同じ中身で作る。もうあれば、足さずに使う。

**作るファイルと関数（4.1）**。公開の `iceiceice999/rock` の側:

| ファイル | 新しく作る／変える | 中の関数・命令 |
| --- | --- | --- |
| `scripts/recovery/seal.py` | 新しく作る | `seal(in_dir, row, store, key) -> Row`（束ねて、暗号にして、目録に 1 行足す）、`push_store(store, run=subprocess.run) -> str`（送る。返すのは commit の SHA）、`repo_visibility(repo, run=subprocess.run) -> str`（`PRIVATE` など）。試験は、決めた答えを返す `run` を渡す |
| `docs/products/recovery/restore.py` | 変える | 今の呼び方は残す。足す: `read_parts(path) -> bytes`、`open_bundle(data, key) -> ZipFile`、`check_bundle(zip) -> list[str]`、`restore_chain(catalog, name, keyring, out) -> list[str]`、`import_key(key_id, paper_hex, fingerprint, keyring) -> Path`（5.5） |
| `scripts/recovery/private-patterns.json` | 新しく作る | 秘密の形の式（3.1） |
| `scripts/recovery/conversations.mjs` | 新しく作る | `updateList(list, seen): ConversationList`、`unsavedCount(list): number`、命令 `update --store <置き場> --seen <一覧の JSON>` |
| `scripts/recovery/requirements.txt` | 新しく作る | `cryptography==50.0.1` と、それが使う部品。版と照合値（`--hash`）を全部書く |
| `scripts/recovery/catalog.mjs` | 新しく作る | `checkCatalog(now, before, files): Problem[]`、`importLegacy(rockDir, commit): Row[]`、命令 `check`・`import-legacy` |
| `scripts/recovery/status.mjs` | 新しく作る | `renderStatus(state): string`、`checkStatusBody(body): Problem[]`、`drillState(records, now): { due: boolean; overdue: boolean; next: 'eve' \| 'noah' \| 'rock' }`（7.2）、命令 `write`・`drill`（次の練習を JSON で出す） |
| `scripts/recovery/watch.mjs` | 新しく作る | `decideWatch(input)`（全文は 13.1）。同じ物を、非公開の置き場へ写す |
| `scripts/recovery/keys.mjs`・`keys-page.mjs` | 新しく作る | `fingerprint(raw): string`、`paperText(id, raw): string`、`readPaperText(text): {id, raw}`、`clearCopiedIfSame(text, run): boolean`（`run('pbpaste')` で写し取りの領域を読み、`text` と同じ時だけ `run('pbcopy', '')` を呼んで真を返す。命令が無い機械では偽。試験は `run` を差し替える）、命令 `new`・`register`・`sheet`。QR は、今ある部品 `qrcode-generator`（`package.json` にある 2.0.4）で描く。この部品は、`sheet` を動かした時だけ `await import()` で読む。ほかの関数と試験は、Node の標準の部品だけで動く |
| `scripts/recovery/classify-pr.mjs` | 新しく作る | `classifyPr(files, changedFiles): boolean`、`otherAuthors(opener, commits): string[]`（全文は 13.3） |
| `scripts/recovery/public-check.mjs` | 新しく作る | `checkPublicRecords(files, read, keys): Problem[]`、命令 `--files <一覧> --root <場所>`（workflow）と `--staged --keyring <鍵の置き場>`（手元。6 章） |
| `.github/workflows/recovery-scope.yml`・`recovery.yml` | 新しく作る | 全文は 13.2 と 13.4 |
| `.github/workflows/ci.yml`・`spider-regressions.yml` | 変える | 6 章 |
| `tests/recovery-catalog.test.mjs`・`recovery-status.test.mjs`・`recovery-public.test.mjs`・`recovery-keys.test.mjs`・`tests/test_recovery_tools.py` | 新しく作る | 10 章 |
| `docs/products/recovery/policy.md`・`README.md`・`.gitignore` | 変える | 12.3 |

非公開の置き場の側（コードの正本は公開の側。ここには、戻す時に要る物の写しだけを置く）:

```text
README.md                    使い方。「紙の鍵から戻す」の手順を、いちばん上に書く
catalog.json                 控えの目録（5 章）
conversations.json           入れた会話と、入れなかった会話の一覧（5.2）
archives/2027/01/*.fernet    暗号の控え（続きは .part2、.part3 …）
restore.py・requirements.txt  rock の同じ名前のファイルの写し（rock が読めない時のため）
watch.mjs                    見張りの判断の写し
missing.md                   集めようとして、見つからなかった物の名前
drills/drills.json           練習の記録（7.2）。状態の 4 行目は、これから作る
drills/*.md                  練習の正解と、置き場の名前が要る細かい記録
.github/workflows/watch.yml  見張り（13.1）
```

**控えの目録（5 章）**。置き場所は、非公開の置き場の `catalog.json`。公開のリポジトリには置かない。

```ts
type Catalog = {
  schema: 'rock-recovery-catalog/1';
  keys: RecoveryKey[];
  rows: Row[];
};
type RecoveryKey = {
  id: string;                    // k1、k2 …
  fingerprint: string;           // 3.1 の指紋（16 進 8 字）
  createdAt: string | null;      // 作った時刻。分からない時は null（k1）
  state: 'current' | 'old' | 'leaked'; // 使用中は、いつも 1 つだけ
  paperCheckedAt: string | null; // 紙を読んで、元の鍵と同じだと確かめた時刻
  secondCopyAt: string | null;   // 2 か所目に貼ったと、本人が押した時刻
};
type Row = {
  name: string;                  // <種類>-<YYYYMMDD>-<HHMM>。同じ分の 2 つ目からは -2、-3 …
  kind: 'conversation' | 'deliverable' | 'research' | 'training' | 'other';
  origin: { place: 'store' } | { place: 'rock'; commit: string; path: string }; // 古い控えは rock
  parts: { file: string; bytes: number; sha256: string }[]; // 順番どおり。1 つなら 1 行
  bytes: number;                 // 全部の続きの合計
  sha256: string;                // 続きを全部つないだ暗号文の照合値
  keyId: string;                 // 閉じた鍵の番号
  covers: { from: string; to: string; products: string[] }; // 日付（YYYY-MM-DD）と、eve・noah・rock・game
  count: number;                 // 中の件数（会話の数か、ファイルの数）
  layersOn: string | null;       // どの控えの上に重ねるか
  supersedes: string | null;     // どの控えの新しい版か
  createdAt: string;             // 日本時間の時刻（+09:00）
  checkedAt: string | null;      // 最後に、復号して照合値まで合った時刻
  checkedOn: 'same-machine' | 'same-machine-clean' | 'other-machine' | null;
  note: string | null;           // 短い覚え書き（200 字まで）
};
```

見本（架空）:

```json
{ "name": "conversation-20270102-1811", "kind": "conversation", "origin": { "place": "store" },
  "parts": [ { "file": "archives/2027/01/conversation-20270102-1811.fernet", "bytes": 371204, "sha256": "…" } ],
  "bytes": 371204, "sha256": "…", "keyId": "k2",
  "covers": { "from": "2026-12-29", "to": "2027-01-02", "products": ["eve", "noah"] },
  "count": 27, "layersOn": null, "supersedes": "conversation-20270102-0911",
  "createdAt": "2027-01-02T18:11:00+09:00", "checkedAt": "2027-01-02T18:11:20+09:00", "checkedOn": "same-machine",
  "note": null }
```

**目録の検査の符号（5.1）**

| 符号 | 落とす条件 | 出す文（Codex が読む） | 次の一手 |
| --- | --- | --- | --- |
| `rc_schema` | 欄が足りない、余る、型が違う | 目録の `<行の名前>` の `<欄>` の形が違います | 欄を直す |
| `rc_name_reused` | 今ある行の、変えてよい 3 つの欄のほかが変わった。同じ名前の行が 2 つある。名前に日時が無い（切り替えの前の控えの行は除く） | `<名前>` は、もうあります。新しい名前で足してください | 新しい日時の名前で作り直す |
| `rc_shrunk` | `supersedes` の控えより、件数か大きさが小さく、`note` が空 | `<名前>` は、前の版より小さくなりました（件数 27 → 21） | 中身を比べる。正しければ、理由を `note` に書く |
| `rc_no_previous` | `kind` が `conversation` で、前の会話の控えがあるのに、`supersedes` が空 | 前の会話の控えを指していません | `supersedes` を書く |
| `rc_unlisted` | `archives/` に、目録に無いファイルがある | 目録に無いファイルがあります: `<ファイル>` | 行を足す。途中で止まった残りなら、`seal.py` をもう一度動かす |
| `rc_missing` | `origin.place` が `store` の行のファイルが無い | ファイルがありません: `<ファイル>` | 前の commit から戻す |
| `rc_digest` | 大きさか照合値が違う | `<ファイル>` の中身が、目録と違います | 前の commit から戻す |
| `rc_chain` | `layersOn` か `supersedes` が、無い名前を指す。輪になっている | 重ねる順が、たどれません | 指す名前を直す |
| `rc_key` | `keyId` が `keys[]` に無い。使用中の鍵が 1 つでない。新しい行が、使用中でない鍵で閉じてある（切り替えの前の控えの行は除く） | 鍵の番号が合いません | 使用中の鍵で閉じ直す |
| `rc_keys_one_place` | 鍵を作ってから 7 日たっても、使用中の鍵の `paperCheckedAt` か `secondCopyAt` が空 | 鍵の控えが、まだそろっていません | 状態の 1 行の 3 行目に出す。**保存は止めない**（注意だけ） |

**会話の一覧（5.2）**

```ts
type ConversationList = { schema: 'rock-recovery-conversations/1'; items: ConversationItem[] };
type ConversationItem = {
  id: string;             // 会話の番号の sha256 の先頭 16 字。元の番号と題名は書かない
  firstAt: string;        // 始まりの時刻
  updatedAt: string;      // 最後に動いた時刻
  state: 'in' | 'private' | 'not-work' | 'unreadable'; // 入れた／本人が私的と決めた／作業の会話でない／取れなかった
  archive: string | null; // 最後に入れた控えの名前
  savedUpTo: string | null; // その控えに入っている、いちばん新しい発言の時刻
};
```

この一覧は、順 2 から作る。Mac の保存の処理が、毎回、見えた会話の番号・時刻・区分を `--seen` に渡し、`conversations.mjs update` で書き直す。「まだ保存していない会話」は、`state` が `in` で、`updatedAt` が `savedUpTo` より新しい物の数である。

**束ねる・戻すの符号（5.4 の表）**

| 符号 | 意味 | 出す文 | 次の一手 |
| --- | --- | --- | --- |
| `rv_busy` | ほかの保存が動いている | 別の保存が動いています | 次の回を待つ |
| `rv_not_private` | 置き場が非公開でない | 置き場が公開になっています。送りませんでした | 非公開に戻してから、もう一度 |
| `rv_empty` | 束ねる物が無い | 保存する物がありません | 何もしない（うまくいった回に数える） |
| `rv_symlink` | 近道が混ざっている | 近道のファイルは入れられません: `<道>` | 実物に替える |
| `rv_secret` | 認証の情報の形がある | 認証の情報らしい字があります: `<道>` の `<行>` 行目 | 伏せ字にして、もう一度 |
| `rv_too_large` | 大きすぎる | 1 つの控えの上限を超えました | 2 つに分ける |
| `rv_selfcheck` | 書いた物を戻せない | 書いた控えを、戻して確かめられませんでした | もう一度。続けば、ディスクの空きを見る |
| `rv_push_failed` | 送れない | 手元に残しました。次の回に送ります | 次の回が自分で送る |
| `rs_no_key` | 鍵が無い | 鍵 `<番号>` が、鍵の置き場にありません | 紙から、その番号の鍵を読む |
| `rs_wrong_key` | 鍵が違う、または暗号文が壊れている | 鍵 `<番号>` で開けません | 目録の照合値を見る。合っていれば鍵が違う |
| `rs_part_missing` | 続きのファイルが無い | 続きのファイルがありません: `<名前>` | そのファイルを同じ場所に置く |
| `rs_bad_paper` | 紙の字と指紋が合わない | 字が違います。紙を見て、もう一度打ってください | 打ち直す。鍵のファイルは作られていない |
| `rs_digest`・`rs_extra_file`・`rs_unsafe_path` | 中身が、一覧と合わない | 中のファイルが、一覧と合いません: `<道>` | その控えを使わない。前の版を戻す |

本人の画面には、これらの符号を出さない。本人が見るのは、8 章の 1 行だけである。

**ほかの符号**: 公開の側の検査の `pc_archive`・`pc_email`・`pc_home_path`・`pc_secret`・`pc_no_patch`・`pc_sections` は、順 5 の表のとおり。状態の本文が形に合わない時は `st_bad_body`（8 章）。

**名義（9 章）**

この Mac から GitHub へ上げる物は、全部 noellesugar99 の名義にする（本人の 2027-01-01 の指示の趣旨。C341.066）。

- PR を開いた人・統合した人・commit の作者・commit を書き込んだ道具・検査を動かした人は、別々に決まる。**そろえるのは、commit の作者と、PR を開いた人**にする。書き込んだ道具の名前（Claude など）は、そのままでよい。
- 非公開の置き場の写しと、rock の写しの両方に、名義を入れる（12.1 の 4）。名前もメールも noellesugar99 に固定する。GitHub にログイン中の人が違っても、変えない。
- **注意だけ出す。止めない。** `recovery-scope.yml` の中で `otherAuthors` が見る。PR を開いた人が noellesugar99 なのに、作者の名前が違う commit がある時だけ、commit の番号を注意に出す。取り込みの commit（親が 2 つ以上）は除く。ほかの人が開いた PR には、何も出さない。
- 決まりの文は、[復元の手順](../../docs/products/recovery/policy.md)に 1 行で書く（12.3）。`AGENTS.md` §5 は、もうこの手順を読むように書いているので、`AGENTS.md` は変えない。

**数と、変える所（11 章。全部「候補」で、変えるのは本人）**

| 数 | 値（候補） | 変える所 |
| --- | --- | --- |
| 分ける大きさ | 24 MiB | `seal.py` の `PART_BYTES`（`restore.py` も同じ値を読む。古い控えのため、24 MiB の読み方は残す） |
| 1 つの控えの上限（元の大きさ） | 256 MiB | `seal.py` の `MAX_ARCHIVE_BYTES` |
| 送り直す回数 | 3 回 | `seal.py` の `PUSH_RETRY` |
| 大きさの注意 | 2 GB | `catalog.mjs` の `SIZE_WARN_BYTES` |
| 鍵の控えがそろうまで待つ日数 | 7 日 | `catalog.mjs` の `KEY_COPY_GRACE_DAYS` |
| 保存の処理の間隔 | 3 時間 | Mac の自動の処理の予定 |
| 止まったと見なす時間 | 6 時間 | `watch.yml` の `STALE_HOURS` |
| 見張りの間隔 | 3 時間 | `watch.yml` の `cron` |
| 知らせない時間 | 22 時〜10 時 | `watch.yml` の `QUIET_FROM`・`QUIET_TO` |
| 練習の間隔 | 31 日 | `status.mjs` の `DRILL_EVERY_DAYS` |
| 練習が遅れたと書くまでの日数 | 7 日 | `status.mjs` の `DRILL_LATE_DAYS` |
| 練習の線 | 10 点中 9 点 | 7.1 |
| 鍵の画面を閉じる時間 | 10 分 | `keys.mjs` の `IDLE_MINUTES` |
| 切り替えが終わらない時に知らせる時間 | 24 時間 | 12.2 |

**公開の PR の本文に書く物（14 章）**

ここは、設計の時に確かめられなかった。だれが・いつ・何を見て決めるかを書く。**公開の PR の本文に書くのは、番号と、合格か不合格かだけである。** 命令の出力、フォルダの道、アカウントの設定、非公開の issue の番号は、非公開の置き場の `drills/checks.md` に書く。

## 戻し方（12.5。切り替えや検査を止めたい時）

- 非公開の置き場が使えない時は、`seal.py` が commit を手元に残す。保存は止まらず、送るのだけが遅れる。
- 軽い検査をやめる時は、`ci.yml` と `spider-regressions.yml` の `needs` と `if` を消す。ほかは、そのままでよい。
- 見張りをやめる時は、`gh workflow disable watch.yml -R "$ROCK_RECOVERY_REPO"`。
- 消せない物: 非公開の置き場の履歴、公開の履歴の古い控え。新しい鍵は、それで閉じた控えがある間、捨てない。
- **まだ 1 か所に頼る物。** 非公開の置き場と rock は、同じ GitHub にある。その GitHub と Mac を同時に失うと、層 B は戻せない。Mac の中の `store` が、2 つ目の写しになっている。3 つ目は、みんなのメモリの第 1 歩（3 章の 7）で作る。

## 決めた事（10.2。2027-01-02、本人の一任で Claude が決めた。本人は、いつでも変えられる）

| 番号 | 問い | 決め |
| --- | --- | --- |
| 9-1 | 暗号にした控えの置き場 | 新しい分から、本人の GitHub のアカウントの、非公開のリポジトリ。公開の側には、再開の記録だけ |
| 9-2 | 暗号の層に入れる会話の範囲 | 作業の会話は、全部。入れないのは、本人が「私的」と決めた会話だけ |
| 9-3 | 携帯で、原文（層 B）を開けるようにするか | しない。携帯では、層 A と状態の 1 行を見る |
| 9-4 | 作者の名義が違う PR を、止めるか | 止めない。注意だけ出す |
| 9-5 | 「30 分」の計り方 | 今のまま（会話を合わせた、保存していない調べ物の合計が 30 分） |
| 9-6 | 状態の 1 行を置く場所 | 非公開の置き場の issue |
| 9-7 | 鍵の交換の周期 | 決まった周期では替えない。漏れた疑いの時だけ |
| 9-8 | 紙の確かめ方 | 印刷した紙を、その場でカメラに見せる |
| 9-9 | 夜の知らせ | 22 時〜10 時は出さない |
| 9-10 | 古い控えを、非公開の置き場へ写すか | 写さない。目録に、場所（commit と道）と照合値だけを書く |
| 9-11 | CodeQL を、記録だけの PR で飛ばすか | 飛ばさない |
| 9-12 | 置き場を、どの名前で作るか | `noellesugar99` が先。ログインできなければ、rock の持ち主の `iceiceice999`。どちらでもなければ作らない |
| 9-13 | `verify` を飛ばした PR を、だれが確かめ直すか | 入れる人が、最新の main の `classify-pr.mjs` で確かめる |
| 9-14 | 本物の鍵の画面を、AI が確かめるか | 確かめない。使い捨ての鍵の画面だけを見る |
| 9-15 | 会話の中に認証の情報の形があった時 | 伏せ字にして続ける。止めない |
| 9-16 | 試しの知らせのコメントを、消すか | 消さない |
| 9-17 | 切り替えに失敗した時、前の処理へ戻すか | 戻さない。手元に残し、24 時間たったら知らせる |
| 9-18 | 練習が遅れた時に、本人へ知らせるか | 知らせない。状態の 4 行目に書き、Codex がやり直す |

本人にしかできない事:

| 何を | なぜ本人か | 何分 |
| --- | --- | --- |
| 鍵の紙を印刷してしまい、もう 1 か所に写す（3.2 の画面の 4 つの押す所） | 鍵は、本人だけが持つ | 約 3 分。`workflow` の範囲を足す確認が要る時は、同じ回に 1 回（合わせて約 5 分）。印刷できない時は、手で紙に写す（約 10 分） |
| （任意）公開の履歴に残る古い控えを、消すかどうかを決める（12.4） | 戻せない操作（`AGENTS.md` §6） | — |

## やらない事

- **本物の鍵の画面を、Codex も Claude も、ブラウザの道具で開かない・読まない・写真に撮らない。鍵のファイルを `cat` などで出さない。鍵をリポジトリ・workflow・issue・ログ・PR の本文に書かない。公開の履歴を書き換えない。** 読むと、鍵が AI との会話に残り、会話の控えにも入るためである。`AGENTS.md` §9 の「画面を開いて確かめる」は、この画面には当てない。見た目の確かめと試験は、使い捨ての鍵（`sheet --throwaway`）だけで行う。
- 鍵を、リポジトリに置かない。クラウドの検査や workflow に、鍵を渡さない。
- 公開した履歴を、書き換えない。公開の履歴に残る古い控えは、消さない。消すかどうかは、本人だけが決められる（12.4）。
- 元の鍵のファイルと、本人の機械の中の元の会話は、7.3 の練習が終わるまで消さない。
- 切り替えに失敗しても、前の処理へ戻さない（公開の側に新しい暗号のファイルが増えるため）。
- 私的な会話を、平文で置かない。
- `docs/evidence/` と `archive/` を触らない。
- 記録から、過去の公開・削除・支払い・営業をやり直さない。
- 非公開の置き場に、製品のコードの正本を置かない。置き場と公開の記録に、会話の題名・中身・取引先の名前を書かない。
- `spider.yml`・`spider-codeql.yml` と、`tests/spider-codeql-workflow.test.mjs` は変えない。`on.pull_request.paths` で `ci.yml` を workflow ごと飛ばさない。検査の名前は変えない（6 章）。
- `AGENTS.md` は変えない（9 章）。
- GitHub のアプリの設定は替えない（12.1 の 3）。
- 携帯に知らせが出た事は確かめられないので、「携帯に届いた」と書かない（8 章）。
- テストを消したり、書き換えて通したりしない。

## 終わりの条件

- 順 1〜順 7 の終わりの条件を、全部満たす。
- 試験 R1〜R35 の 35 個が、全部、期待どおりになる。内訳は、順 1 が R1〜R3・R7〜R10・R16・R17・R19〜R21・R25・R26・R28・R29・R33、順 3 が R18・R32、順 4 が R11・R15・R24・R34・R35、順 5 が R4〜R6・R14・R22・R23・R27・R30・R31、順 6 が R12・R13。順 2 と順 7 に、新しい試験は無い。
- 14 章の 1〜6 の合否が、全部書いてある。
- 設計書の冒頭の、次の合格条件を全部満たす。

- Jevの合格条件: 2 か所の控えがそろっていない、使用中の鍵の数 0（最初の 1 回が済んだ後）。控えの目録に無い暗号のファイルの数 0。理由の無いまま、前の版より小さくなった控えの数 0。平文の記録に入った、秘密・メールの宛先・個人のフォルダの名前の数 0。切り替えの後に、公開のリポジトリへ新しく入った暗号のファイルの数 0。再開の記録だけの PR が、関係のない検査で 1 時間より長く止まった数 0。練習をしなかった月の数 0。練習で線に届かなかったのに、直しの記録が無い数 0。

- `npm run verify` が通る。順 1 と順 5 の時に `verify:design` ができていたら、それも動かす。
- 画面の確かめは、順 3 の鍵の紙の画面だけで、使い捨ての鍵で 390px と 1280px を見る。製品の画面は足さない。
- 製品の設定（`NOAH_*`・`EVE_*`）は 1 つも足さず、開けない。
- 「できた」と書く時は、証拠の段の名前（`AGENTS.md` §5）で書く。証拠の無い「完了」を書かない。

## 記録

- `CHANGELOG.md` の先頭の `## YYYY-MM-DD` の下に 1 行（何を・どこを・PR #）。
- [`codex/tasks/00-index.md`](00-index.md) の 479 の行に ✅ と PR #。
- [`docs/products/eve.md`](../../docs/products/eve.md) の「新しい記録」の節の先頭に、日付付きで 1 行。
- [Eve 開発・設計ルールブック](../../docs/services/eve-design-rulebook.md)に、本人の指示ごとの判断・参照版・再利用・変更・検証結果を、日付付きで追記する。
- 戻す練習の点は `docs/products/recovery/drills.md`。くわしい記録と、14 章の命令の出力は、非公開の置き場の `drills/`（公開の側に書かない）。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` に日付付きで 1 行と、年表の点を足す。
