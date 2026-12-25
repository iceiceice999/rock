# 383 — mii（Cardputer）に話した頼みを、近くの Mac の Eve が「分担して作る」で進める（中継の 1 段目）

作成: 2026-12-25（Fable の設計。本人の答え 17:25「はい」）。実装する人: Codex（本物の Mac と Cardputer ADV で確かめられる人）。先に要る物: [作業票 377](377-eve-rules-and-ready-check.md)（main に入っている事）。[作業票 378](378-eve-mac-team.md) は、無くても始められる（この票は、コマンドの道を使う）。設計: [設計して渡す Eve](../../docs/noah/eve-design-and-handoff-20261225.md) の 8 章、[どんな端末にもつながる](../../docs/services/eve-any-device.md) の 3 段目（`relay`）と 4 段目。

## なぜ

本人の言葉（2026-12-25 の音声メモ）:「オフラインの時でも設計して」「設計書通りに…AMC に。この作業はこれに任せて」。同じメモの最初の質問は、落とし物タグの場所が分かる仕組みだった。あれは衛星ではなく、**近くの端末が代わりに届ける**仕組みで、計算力の無い端末の頼みを、近くの親の端末が進める形の手本になる。

今の mii の試作（Cardputer ADV。[設計 30 章](../../docs/mii/design/30-cardputer.md)）は、USB でつないだ Mac に声を送り、Mac が 1 回の依頼（翻訳・回答・コード・絵）を作って返す。「調べて」は「道具が無い」で断る（`route.mjs` の `unsupported`）。Eve の Agent モード（設計 → 担当に分ける → 役割表のモデルに渡す → 検査）には、つながっていない。

だれの何が楽になるか: 本人は、Mac の前に座らなくても、mii に一言話して Enter を 2 回押せば、Mac の中の担当たちが調べて・書いて・まとめた成果を受け取れる。ネットが無くても、端末の中の席だけで進む。

## 今ある物（先に読む。この順）

1. `systems/rock-star-os/targets/avocado-mini/noah-lite/eve.py`（198 行。全部）。USB の言葉は `EVE PING`・`EVE READY`・`EVE START`・`EVE PCM`・`EVE END`・`EVE ASK <文>`・`EVE BUILD`・`EVE CANCEL`・`EVE SAVED`・`EVE FAIL`。
2. 同じフォルダの `route.mjs`（23 行）と `eve-code.mjs`（58 行）。
3. 同じフォルダの `README.md` の「Cardputer ADV で Eve に声で依頼する」。試験は `tests/voice.py`（模擬 USB）と `tests/route.mjs`。
4. `scripts/eve-amc.mjs` の `draft`・`status`・`runJobs`・`standingCrew`（304 行。`main` の `goal` の所）。`scripts/eve-team-design.mjs` の `designTeam`。
5. [Eve 言語の説明](../../docs/services/eve-language.md) の役割表の所。[決まりのファイル](../../docs/services/eve-rules.md)。

## 守る事

- **声は、実行の承認にしない。** 採用は、本体の Enter（物理のキー）だけ。認識した文の確定（1 回目の Enter）と、分担の採用（2 回目の Enter）を分ける。
- **外へ送る担当がある計画は、本体から採用しない。** 役割表に `codex` の席がある時は、下書きまで作り、本体には「Mac で確認」を出して止める。Mac の画面（378）か、コマンドで、本人が採用する。
- 断られた担当と、理由の分からない失敗を、別のモデルへ回さない（今のまま）。
- 依頼の文と成果の本文を、USB の記録（`print`）に出さない。出してよいのは、担当の数・役の名前・状態・ファイルの名前。
- 本体のファームウェア（`src/`）は、この票では変えない。今ある `EVE ASK`・`EVE BUILD`・`EVE CANCEL`・`EVE SAVED`・`EVE FAIL` だけで作る。
- 今ある試験を消さない。書き換えない。足すだけ。
- 新しい常駐（LaunchAgent など）を足さない。登録・公開・送信・支払いへ進まない。

## 手順（番号の順に。1 つ終えるごとにコミット）

### 1. 言葉の見分け（`route.mjs`）

`intent(text, previous)` の最初に 1 行足す。`分担`・`エージェント`・`agent`・`チームで` のどれかがあれば `'team'` を返す（NFKC と小文字にした後で見る）。ほかの見分けは変えない。`ranked` は `'team'` に空の配列を返す（今の作りのままで、そうなる）。

`tests/route.mjs` に足す: 「QRコードを分担して調べて」→ `team`。「エージェントで説明を作って」→ `team`。「翻訳して」→ 今までどおり `translate`。「調べて」→ 今までどおり `unsupported`。

### 2. 分担の下書きを作る（新しいファイル `eve-team.mjs`。同じフォルダ）

標準入力から JSON を 1 つ読む。命令は 2 つ。

- `{ "do": "draft", "request": "<認識した文>", "folder": "<置き場>" }`
  1. `folder` の下に `jobs/<randomUUID()>` を決める（`folder` は `0o700` で作る。パスを依頼の文から作らない）。
  2. `scripts/eve-amc.mjs` の `standingCrew()` を呼ぶ。役割表があればそれ、無ければ `readCrew('qwen')`。
  3. `designTeam(request, undefined, { crew })` で設計し、`draft(job, { source, crew, designer })` で下書きを保存する。
  4. `status(job)` を読み、標準出力に `{ "job": "<uuid>", "revision": <数>, "agents": [{ "role": "<役>", "work": "<仕事の種類>" }], "outside": <外へ送る担当があるか> }` を 1 行で出す。`outside` は、`engine.seat` の席が外のモデル（`crewEngine(seat).external`）の担当が 1 人でもいれば `true`。
- `{ "do": "run", "job": "<uuid>", "folder": "<置き場>", "revision": <数> }`
  1. `job` は `/^[0-9a-f-]{36}$/` で確かめ、`folder/jobs/<job>` だけを開く。
  2. 計画に外へ送る担当があれば、`{ "phase": "needs-mac" }` を出して終わる（採用しない）。
  3. `approveGoalCycle({ directory, expectedRevision: revision, owner: 'mii' })` → `runJobs([directory])` → `status(directory)`。
  4. 標準出力に `{ "phase": "<状態>", "agents": [{ "role", "status" }], "output": "<成果。あれば>" }` を出す。

誤りの時は、終了値 2 で、標準エラーに決まった短い文だけを出す（依頼の文を入れない）。

### 3. Mac の橋（`eve.py`）

`generate(request, previous, folder)` の、`eve-code.mjs` を呼ぶ前に足す。

1. `node --experimental-strip-types route.mjs` を別に呼ばない。`eve-team.mjs` に `do: draft` を渡す前に、言葉の見分けを Python で繰り返さないため、`eve-code.mjs` の出力に `task: 'team'` を足す道を使う: `eve-code.mjs` は、`intent` が `team` の時、モデルを呼ばずに `{ "task": "team", "model": "", "content": "" }` を出して終わる。
2. `eve.py` は、`task` が `team` なら、`eve-team.mjs` に `do: draft` を渡す（待つ時間は 155 秒。今の `generate` と同じ）。返った `agents` から、本体に出す 48 文字までの文を作る。形: `担当N人 役A・役B・役C 進める?`（長い時は、役の名前を後ろから省き、最後に `ほか` を付ける）。`outside` が `true` の時は `外へ送る担当あり Macで確認` にする。
3. `generate` は、今の返す物（結果と、読み上げる文）とは別に、「2 回目の確認が要る」事を返せるようにする。形は実装者が決めてよいが、`session` の中で次の動きになる事。
   - 1 回目の `EVE BUILD`（認識した文の確定）→ 下書きを作る → `EVE ASK <上の文>` を送る。
   - `outside` が `true` の時は、`EVE ASK` を送った後、`EVE BUILD` が来ても採用しない。`EVE FAIL` を返し、Mac の端末に `Mac で採用してください: <job>` を出す。
   - 2 回目の `EVE BUILD`（60 秒の内。今の `expires` と同じ考え方）→ `eve-team.mjs` に `do: run` を渡す（待つ時間は 30 分。その間、`EVE PING` は今までどおり 1 秒ごとに送る。今の `pool`（スレッド 1 本）のままでよい）。
   - `EVE CANCEL`（Del）→ 下書きを残して、待ちをやめる。
   - 終わったら、成果を `folder` に `Eve-<日時>-<6 桁>.txt` で保存し（今の `generate` と同じ作り）、`EVE SAVED` を送り、読み上げる文は `outcome('answer', request, 成果)` と同じ作りにする。`phase` が `awaiting_owner_acceptance` でない時は `EVE FAIL` を送り、Mac の端末に、止まった担当の役と状態だけを出す。
4. `--assistants` の道（Codex と Claude に声で質問する）は、変えない。

### 4. 試験

- `tests/voice.py` に足す（模擬 USB。`eve-team.mjs` は、偽の実行ファイルに差し替えられるようにする。例: 環境変数ではなく、`session` の引数で渡す）。見る事:
  1. 「分担」の文 → `EVE ASK`（認識文）→ `EVE BUILD` → `EVE ASK`（担当の文）→ `EVE BUILD` → `EVE SAVED`。TXT が 1 つできる。
  2. 2 回目の確認で Del → 何も動かない。下書きのフォルダは残る。
  3. 2 回目の確認が 60 秒を過ぎた後の `EVE BUILD` → `EVE FAIL`。
  4. `outside: true` → 採用しない。`EVE FAIL`。
  5. 動かした結果が `awaiting_owner_acceptance` でない → `EVE FAIL`。TXT は作らない。
  6. 「翻訳して」「絵を描いて」など、今ある道の試験が、今までどおり通る。
- 新しい `tests/team.mjs`（`eve-team.mjs` の試験。通信しない。`designTeam`・`draft`・`runJobs` に、`tests/eve-crew.test.mjs` と同じ偽の道具を渡せるよう、`eve-team.mjs` の中身を関数にして出す）。見る事: `draft` が下書きだけを作る（採用していない）。`job` の形が違う・置き場の外を指す → 断る。外へ送る担当がある計画の `run` → `needs-mac` で、採用していない。

### 5. 本物で確かめる（Mac と Cardputer ADV。本人か、本人に頼まれた人）

1. Mac を、Wi-Fi を切らずに、まず動かす。`python3 eve.py --serial '<SER>'`。本体で Enter を 5 秒押し、「QRコードを分担して説明を作って」と話す。認識文を見て Enter。担当の文を見て Enter。
2. 見る事: 本体に担当の文が出る。Mac の `~/Documents/Eve-Cardputer/` に TXT が 1 つ増える。読み上げが始まる。かかった時間（1 回目の Enter から `EVE SAVED` まで）を書く。
3. 調べ物の担当が無い目標（例: 「分担して自己紹介の文を作って」）で、Mac の Wi-Fi を切って、もう 1 回。ネットが無くても終わる事。
4. 決まりのファイルの役割表を `コード: codex` にして、「分担して小さいコマンドを作って」と話す。本体に `外へ送る担当あり Macで確認` が出て、採用されない事。終わったら、役割表を元に戻す。

### 6. 記録する

この票の一番下の「結果」に、手順 5 の時間と、違った所を書く。`README.md`（同じフォルダ）の「Cardputer ADV で Eve に声で依頼する」に、分担の使い方を 3 行足す。[設計 30 章](../../docs/mii/design/30-cardputer.md) の「Eve に話しかける」に 1 段落。`docs/products/` の該当の記録、`CHANGELOG.md` の先頭、`codex/tasks/00-index.md`、年表の点（`node scripts/spec-timeline.mjs`）。

## やらない事（次の段）

- Mac が近くに無い間、本体が頼みをためておき、つながった時に渡す「依頼の置き場」。ファームウェアを変えるので、別の票にする。
- USB の代わりに、Bluetooth や Wi-Fi で渡す道。ほかの人の端末を通す道（落とし物タグと同じ形）。
- 絵の担当の絵を、本体の画面に出す事（[作業票 382](382-eve-picture-work.md) の後）。
- 本体からの採用で、外のモデルへ送る事。
- 自動の採用（本人の答え 2026-12-25 17:25「しない」）。

## 合格の条件（Jev が判定できる形）

- 足した試験と、今ある試験（`python3 test.py`・`python3 tests/voice.py`・`node --experimental-strip-types tests/route.mjs`）が全部通る。
- 物理のキーを押していないのに採用した数 0。外へ送る担当がある計画を、本体から採用した数 0。
- USB の記録に、依頼の文と成果の本文が出た数 0。
- 手順 5 の 1〜4 が、書いたとおりになる。

## 結果

（実装した人が、ここに書く。）
