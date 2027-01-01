# Eve の学習と試験の台帳（学習 1 回の記録票・試験の管理・学習に進む条件）

2027-01-01　作成: Claude。2027-01-02　本人の一任で決めを入れ、main `fa2cf9b63` で事実を確かめ直した。実装する人: Codex。[穴の地図](eve-design-gaps-20270101.md)の 8 番。作業票は [478](../../codex/tasks/478-eve-training-ledger.md)。

**何を作るか。** 学習 1 回ごとに、何ができるようになったか・いくらかかったか・採るか捨てるかを 1 枚の記録票に残す。試験ごとに、まだ見ていない試験か、もう見た試験かを 1 つの台帳で管理する。点や線の付け方がおかしい時は、検査の道具が落とす。

- もとの言葉: 本人（2027-01-01 18:55「足りないところを洗い出してそれぞれ設計書を全力で作ってほしい」、2027-01-02「全部任せるから完璧な設計書にして」）。点の報告の直後の本人の言葉は、0 章の 8。
- 減らす手間（[6 種類](eve-effort-ledger-20270101.md)のうち）: **確かめる**（点が本物かを、本人が聞き直す）、**探す**（前の学習の結果がどこにあるか）。測り方: 学習の話で、本人が同じ事を聞き直した回数、記録票の無い学習の数（どちらも 0 が目標）。
- 証拠の段: **0（設計した）**。コードは無い。`data/eve-training/` も、まだ無い。
- 数字は全部「候補」。変える所は 14 章の表にまとめた。

出典の「C＋数字」は、2027-01-01 の引き継ぎ資料（35 時間分）のチャット番号と発言番号。「rock で確認」は、main `fa2cf9b63` か、そこに書いた PR を読んだ結果。

運用の手順なので、04 の書式の 1 枚は作らない（下の 10 項目が、その代わりである）。

- 本人が言う一言: 「この学習で、Eve は何ができるようになった？」
- Goal（Eveが作る）: 目的＝学習 1 回ごとに、何のために・何を使い・いくらで・何点になり・採るか捨てるかを 1 枚に残す。試験が「まだ見ていない試験」のままかを管理する。学習の前に、コードで決まる事をコードで解く / 入力＝学習の設定、教材と試験の件数と照合値、採点の結果、費用の承認 / 期待成果＝記録票 1 枚と、試験の台帳の更新 / 予算上限＝本人がその依頼で認めた額 / 要る権限＝なし（記録だけ。GPU を借りる操作は、その都度の本人の承認）
- Eveがつなぐもの: [学習の入口](eve-learning-gate.md)（利用者の記録から学ぶ時の条件 C1〜C9。既定は閉）、[作業票 423](../../codex/tasks/423-eve-phone-model.md)（携帯の中の Eve と合格の線）、[検算](jev-recompute-20270101.md)（条件の型と採点）、[手間の通帳](eve-effort-ledger-20270101.md)（成果の数え方）。新しい Agent は作らない。
- AMCの工程: 1. 学習の前の 3 つの問いに答える（担当: 設計する人。合格条件: `--gate` の検査が 0 で終わる。3.2）。2. 記録票を作る（担当: 実行する人。合格条件: 2 章の必須の欄が全部ある）。3. 学習する。4. 試験の台帳に従って採点する（担当: 学習した人と別の人か別のプログラム）。5. 採否を書く（担当: 本人。本人が決めるまで「未決」）。6. 重みの置き場と照合値を書き、手元で照合する。7. 後片付けを書く。
- Jevの合格条件: 記録票の無い学習の数 0。「まだ見ていない」の印のまま、教材作りや直しに使った試験の数 0。合格の線が無い試験だけで採否を決めた数 0。日本語の依頼で落とした禁止の数 0。承認した額を超えた費用の数 0。照合値の無い重みの数 0。学習の前の 3 つの問いに答えずに始めた学習の数 0。元の能力が「忘れの上限」より下がったのに採った数 0。教材の本文・試験の問いの文・利用者の記録を、記録票に入れた数 0。
- 出力先: ファイル（`data/eve-training/runs/<id>.json` と `data/eve-training/tests.json`）。画面は作らない。
- Wallet: 何も変えない。GPU の費用は、記録票に書くだけ。
- hardware profile 依存: なし（記録）。学習する機械は記録票に書く。
- 失敗時: 記録票の検査が落ちたら、その学習の結果を「採る」にできない。直すのは記録票で、点や線ではない。
- 記録: 記録票そのもの。誰が（作業した担当の名前）・いつ・何を・どの承認で。

## 0. なぜ要るか（今の状態）

1. **名前が重なっている。** 学習の系統は 5 つある（本番に入っている 2 本、0.8B と 9B・27B の比較、0.8B の小さな試し、9B の調査票、次の試験）。「A〜E」が教材の名前と答えの記号の両方に使われ、「F・G」は実行した学習と計画だけの教材の両方にある（C011.175、C021.182）。「18/18」は 3 回、違う意味で出る（C130.019）。
2. **本人が 5 回「そのまま」と守らせた比較の答えが、どこにも書かれていない。** 元の教材（A）と、96 件だけ入れ替えた教材（B）の比較。数字だけ見ると、固定 400 問では A の最後の保存が 362、B 系の最高が 352（C310.014）。
3. **試験の状態が管理されていない。** 固定 400 問を含む教材は、2026-12-31 に公開の置き場へ出ている（C001.001〜.005）。公開した試験は、もう「まだ見ていない試験」ではない。48 問では一度、正しく入れ替えた例がある（コードの直しに使った 48 問を開発用に下げ、新しい 48 問を作った。C011.046）。この決まりが、ほかの試験に無い。
4. **合格の線が無い試験で、採否を話している。** 線があるのは、設計の札の英語と中国語だけ（作業票 423。手書き 24 問は 22 問以上で英・中とも 11 問以上、学習と同じ作り方の `test.jsonl` は英・中とも 95% 以上）。会話の変更・抜き打ち 48 問・調査票・抜き出し・製品への変換には線が無い。0.8B は会話を覚えると固定 400 問が 351→314 に下がるが、どこまで下がってよいかも決まっていない（C203.106）。
5. **コードで決まる事を、学習させている。** 9B の調査票は 112 問で 40→107 に伸びた。しかし「残す候補の番号」だけなら、学習の前から 95/112 だった。伸びの中心は出典の書き方で、これはコードが書けば学習なしで全問合う（C011.211）。
6. **費用の承認は依頼ごとで、借りる道具に合計の上限で止める機能が無い**（C299.002）。3 つの実験の合計は 154.10 credits（下調べの足し算）。
7. **重みの実体を手元で照合した記録が無い物がある**（9B の調査票。C214.039）。携帯に入れる候補の 1 本（会話の変更）は、手元に完全なファイルが無い（PR #625 の本文。取りに行かず、コードの読み方で進めると決めた。[端末の中の Eve](eve-on-device-one-20270101.md)）。
8. **点の表の前に「できるようになる事」が無い。** 本人は 2 回、点の改善の報告の直後に「50 パーぐらいしか方向性合ってない」「中身本当に設計した？」と言った（C011.168、C011.188）。

### 0.1 今ある記録との関係（rock で確認）

| 今ある物 | 中身 | この設計での扱い |
| --- | --- | --- |
| `toolkits/eve-phone/train.py`・`train-safe.py` | 0.8B の学習の道具。`manifest.json` に、土台と教材の照合値・`batch`・`lr` を書く。検証の損失がいちばん小さい時点を `best` に残す | 変えない。`manifest.json` は機械の中だけの物なので、値を記録票へ写す（2.3） |
| `toolkits/eve-phone/eval.mjs`・`extract-eval.mjs` | 採点の道具。結果の `wrong` に、問いの文と答えが入る | 変えない。記録票には、件数だけを写す。`wrong` は写さない |
| `toolkits/eve-phone/hand.json` | 手書き 24 問（英語 12・中国語 12） | 台帳の `design-hand-24` |
| `toolkits/eve-phone/extract-hand.json` | 抜き出しの手書き 24 問・39 行 | 台帳の `extract-hand-24` |
| [PR #578](https://github.com/iceiceice999/rock/pull/578)（開いている） | 本番の 2 本の学習の結果と、手書き 36 問（`hand2.json`。日本語 12・英語 12・中国語 12） | 結果を、記録票 2 枚に写す。36 問は、公開の枝にあるので「公開した試験」 |
| `data/eve-shelf-own-training.json` | モデルの棚に自社のモデルを置く時の、教材の出どころ。今は 0 件（`lib/eve-shelf-own.ts` が読む） | 別の物。変えない。棚に置く時は、この台帳の記録票と、そちらの 1 行の両方が要る |
| `data/eve-shelf-exams/` の 5 つ | モデルの棚の例題（工程ごとに 10 問） | 別の物。棚の道具が管理する。この台帳に写さない。小さい部品の採否に使わない |
| `toolkits/eve-model/recovered-20261229/` | 4B の試し（136 件・34 回の更新）などの、前の記録 | 変えない。記録票を 1 枚作り、採否は「研究用」と書く |

## 1. 名前の決まり

1. 丸数字（①〜⑪）は**役割の番号**にだけ使い、必ず役割の名前を付ける。例:「② 設計の札」「⑤ 抜き出し」。丸数字だけで書かない。
2. 2026-12-29 の指示書の 01〜11 は「指示書 01」のように書く。役割の番号と別の物である。
3. 学習した 1 本の呼び名は「役割・土台・教材・保存の選び方」の 4 つで作る。

| 今の呼び名 | この文書からの呼び名 | 中身 |
| --- | --- | --- |
| ②（設計 v2、design-v3。ファイルは `eve-design-lora-v2.gguf`） | ② 設計の札（0.8B・本番） | 依頼を文ごとに区切り、札を付ける |
| ⑤（extract3-0.8b。ファイルは `eve-extract-lora.gguf`） | ⑤ 抜き出し（0.8B・本番） | 文章から、頼まれた項目を行ごとに写す |
| A-final、B-best など | 設計の札（0.8B・教材 A・最後の保存）など | 教材 A＝元の 1 万件。教材 B＝そのうち 96 件を入れ替えた物 |
| B-D、A-D、A-E | 会話の変更（0.8B・教材 B の後に教材 D）など | 「やめて」「戻して」を操作の名前で答える |
| 9E-best | 会話の変更（9B・教材 B の後に教材 E・検証最良） | 同上の 9B 版 |
| F（F1・F2） | 採否の 5 択（0.8B・試し） | 2 候補の採否を 5 択で答える |
| G（Eve-G） | 調査票（9B・研究用） | 採否・出典・版・公開の可否を書く |

4. 教材の計画だけにある「F〜L」（C011.175）は「計画の教材 F」のように書き、実行した「採否の 5 択」「調査票」と分ける。
5. 点には必ず「何を測った点か」を付ける。例:「18/18（最初の札だけ。後の発言の操作は 0/18）」。
6. 利用者に見せる名前は、[端末内 Eve の一本化](eve-on-device-one-20270101.md)の名札に合わせる（設計の札／抜き出し／会話の変更）。

## 2. 学習の記録票（1 回に 1 枚）

置き場所は `data/eve-training/runs/<runId>.json`。`runId` は「日付-役割-土台-連番」（例 `20270101-survey-9b-1`）。**教材の本文、試験の問いの文、利用者の記録は入れない。** 入れるのは、名前・件数・照合値・設定・点・費用・置き場所だけ。

```json
{
  "schema": "eve-training-run/1",
  "runId": "20270101-survey-9b-1",
  "name": "調査票（9B・研究用）",
  "purpose": {
    "can": "2〜3 個の候補から、残す物・出典・版を 1 回で書ける",
    "cannotYet": "指定した 1 件だけの取消（8 問中 3 問）",
    "show": "合成の 112 問。動く物での実演は無い",
    "ownerWords": "要約: 2027-01-01 の本人の指示（借りた GPU で、計算に値する学習を作り、最後まで終わらせる）"
  },
  "before": {
    "codeFirst": "出典と版は、コードが書けば学習なしで合う。今回は学習させた",
    "noTrainBaseline": { "what": "形と見本だけを見せた同じ土台", "score": null, "of": null, "note": "測っていない" },
    "gate": null
  },
  "base": { "repo": "Qwen/Qwen3.5-9B", "revision": "c202236…", "weightsSha256": null, "uncensored": false },
  "data": [
    { "name": "調査票の教材", "count": 960, "validation": 64, "sha256": null,
      "madeBy": "決まった文型から組み立て", "containsUserRecords": false, "learningBatch": null }
  ],
  "spec": { "updates": 120, "batch": null, "learningRate": null, "select": "validation-loss", "selectedAt": 40, "other": "記録なし" },
  "machine": { "gpu": "RTX PRO 6000", "where": "rental", "peakMemoryGiB": 22.89, "minutes": 17.9 },
  "cost": { "unit": "credits", "pricePerHour": 50, "spent": 20, "cap": null,
            "approval": { "date": "2027-01-01", "scope": "この依頼だけ" }, "stoppedConfirmed": true },
  "scores": [
    { "test": "survey-new-112", "testVersion": 1, "slice": "all", "measure": "form", "measures": "票の全部の欄が正解と同じ",
      "before": 40, "after": 107, "of": 112, "line": null, "passed": null }
  ],
  "zeroCounts": [],
  "regressions": [],
  "errors": [ { "test": "survey-new-112", "kind": "指定した 1 件だけの取消", "count": 5 } ],
  "decision": { "adopt": "research-only", "reason": "合成の試験だけ。本番へ自動で入れない", "by": "未決", "date": null, "replaces": null },
  "weights": [ { "file": "adapter", "bytes": 129020064, "sha256": "d47dfedd…", "where": ["rental"],
                 "verifiedLocally": false, "publicApproval": null } ],
  "cleanup": { "done": null, "left": [] },
  "stage": "手元で動いた（本物の道具）"
}
```

上の値は、引き継ぎ資料にある 9B の調査票の学習を写した**記入の見本**である（C011.213、C214.039）。`null` は「記録なし」。`cost` の中の数だけは、形を見せるための架空の数で、実際の額ではない。照合値と版の「…」は、ここで短くしただけである。本物の記録票には、全部の字を書く。

欄の決まり:

| 欄 | 決まり |
| --- | --- |
| `purpose.can` | 「できるようになる事」を 1 文で書く。点ではなく、仕事の言葉で書く |
| `purpose.ownerWords` | 本人の言葉の**要約だけ**を入れる。原文は入れない（公開のファイルなので） |
| `purpose.show` | 動く物で見せる方法。無い時は「無い」と書く |
| `before.codeFirst` | 3 章の問い 1 の答え |
| `before.noTrainBaseline` | 3 章の問い 2 の答え。測っていない時は `score: null` と「測っていない」 |
| `before.gate` | 学習に進んでよいかを、機械が言うための欄（3.2）。`null` は、2027-01-02 より前の学習を写す時だけ |
| `base.uncensored` | 土台が無検閲かどうか。2026-12-29 12:37 の本人の決めで、Eve の土台・先生は全部無検閲（作業票 423）。9B の公式版を使う時は `false` と書き、系統が違う事を残す |
| `data[].containsUserRecords` | 利用者の記録を使った時は `true`。その時は[学習の入口](eve-learning-gate.md)の判定の記録への参照が要る |
| `spec.select` | 保存の選び方。`validation-loss`（検証の損失が最小）／`final`（最後の歩）／`test:<試験の id>`。9B では、検証の損失で選ぶと固定 400 問が 381→355 に下がった（C203.103）。だから、選び方は必ず書く |
| `cost.approval` | 本人の承認の日付と範囲。範囲は「この依頼だけ」が既定。前の承認を使い回さない |
| `cost.stoppedConfirmed` | 借りた機械が止まった事を、借りる側の画面か API で確かめたか |
| `scores[].measure` | 何を測った点かの種類。線を探す時に使う（4 章の型）。`works`＝仕事の種類が全部合う、`labels`＝文ごとの札、`operation`＝操作、`rows`＝抜き出した行、`form`＝票の欄、`other`＝ほか |
| `scores[].measures` | 何を測った点かを、文で書く（1 章の 5） |
| `scores[].line` | 5 章の合格の線。線が無い試験は `null` で、`passed` も `null` |
| `regressions[]` | 学習の前からある能力の点（前・後・忘れの上限・可否） |
| `errors[]` | 残った誤りを、型の名前と件数で書く。問いの文は書かない |
| `decision.by` | 「本人」か「未決」。担当の AI は「採る」を決めない |
| `weights[].verifiedLocally` | 手元に持ち帰り、照合値が合ったか |
| `weights[].publicApproval` | 公開してよいと本人が言った日付と範囲。無ければ `null`（公開しない） |
| `stage` | [段の言い方](eve-effort-ledger-20270101.md#ladder)の 1 つ |
| `zeroCounts[]` | 0 でなければならない数（5 章）。採否が `production` の時は、その役割に要る物が全部あり、全部 0 |
| `scores[].slice` | どの部分の点か。全部は `all`、言語は `en`・`zh`・`ja`、操作の種類は `op:DROP` など |

### 2.1 型（全部の欄）

```ts
// scripts/eve-training-check.mjs が読む形。知らない欄があれば落とす。
type TrainingRun = {
  schema: 'eve-training-run/1';
  runId: string;                  // ファイルの名前と同じ。<YYYYMMDD>-<役割>-<土台>-<連番>
  name: string;                   // 1 章の呼び名
  purpose: {
    can: string;                  // できるようになる事。仕事の言葉で 1 文
    cannotYet: string;            // まだできない事。無ければ「見つかっていない」
    show: string;                 // 動く物で見せる方法。無ければ「無い」
    ownerWords: string;           // 本人の言葉の要約だけ
  };
  before: {
    codeFirst: string;            // 3 章の問い 1 の答え
    noTrainBaseline: { what: string; score: number | null; of: number | null; note: string }; // 問い 2 の答え
    gate: {
      decidedByCode: boolean;     // 問い 1。コードで必ず決まるなら true。true なら学習しない
      baselineTest: string | null;     // 問い 2 で使った、台帳の試験の id。use が line の物
      baselinePassed: boolean | null;  // 学習しない版が、線に届いたか。測っていなければ null
      remaining: { kind: string; count: number }[]; // 問い 3。残った誤りの型と件数
      checkTest: string | null;   // 残った型を直したかを確かめる、別の文型の試験の id
    } | null;                     // null は、2027-01-02 より前の学習を写す時だけ
  };
  base: { repo: string; revision: string; weightsSha256: string | null; uncensored: boolean };
  data: {
    name: string; count: number | null; validation: number | null;
    sha256: string | null;        // train.py の manifest.json の data_sha256.train
    madeBy: string;
    containsUserRecords: boolean;
    learningBatch: string | null; // 利用者の記録を使った時だけ。eve_learning_batches の束の番号
  }[];
  spec: {
    updates: number | null; batch: number | null; learningRate: number | null;
    select: 'validation-loss' | 'final' | `test:${string}` | 'unknown'; // unknown は、昔の記録を写す時だけ
    selectedAt: number | null;    // 選んだ歩
    other: string;
  };
  machine: { gpu: string | null; where: 'owner-machine' | 'rental' | 'unknown'; peakMemoryGiB: number | null; minutes: number | null };
  cost: {
    unit: 'credits' | 'yen' | 'none';  // none は、本人の機械で、払う額が無い時
    pricePerHour: number | null; spent: number | null; cap: number | null;
    approval: { date: string; scope: string } | null;
    stoppedConfirmed: boolean | null;
  };
  scores: {
    test: string; testVersion: number; slice: string;
    measure: 'works' | 'labels' | 'operation' | 'rows' | 'form' | 'other';
    measures: string;
    before: number | null; after: number; of: number;
    line: number | null;          // 合格に要る数。台帳の線から計算した値と同じ
    passed: boolean | null;       // line が null なら null
  }[];
  zeroCounts: { id: 'missed-ban' | 'missed-ban-ja' | 'value-without-source' | 'unreadable-answer'; test: string; count: number; of: number }[];
  regressions: { test: string; slice: string; before: number; after: number; maxDrop: number | null; floor: number | null; ok: boolean }[];
  errors: { test: string; kind: string; count: number }[];
  decision: {
    adopt: 'undecided' | 'production' | 'trial' | 'research-only' | 'rejected'; // trial は「お試し」の表示つき
    reason: string; by: '本人' | '未決'; date: string | null;
    replaces: string | null;      // 前に使っていた記録票の runId
  };
  weights: {
    file: string; bytes: number; sha256: string;
    where: ('site' | 'public-hub' | 'private-store' | 'owner-machine' | 'rental')[]; // 置き場の名前は書かない
    verifiedLocally: boolean;
    publicApproval: { date: string; scope: string } | null;
  }[];
  cleanup: { done: boolean | null; left: string[] };
  stage: '設計した' | '手元で動いた（代用品）' | '手元で動いた（本物の道具）' | 'コードが main にある'
    | '設定が開いている' | '本番で最後まで通した' | '本人が見た' | '本人以外が使えた' | '入金があった';
};
```

`private-store` は、[失っても戻せる](../products/recovery/design-20270101.md)の「非公開の置き場」（本人の GitHub のアカウントの、非公開のリポジトリ）の事である。

### 2.2 検査の決まり

検査の道具は `scripts/eve-training-check.mjs`（`npm run eve:training:check`）。中の関数は、`readRun(value): TrainingRun`、`readLedger(value): TestLedger`、`checkRun(run, ledger, fileName): Problem[]`、`checkLedger(ledger): Problem[]`、`checkGate(run, ledger): Problem[]`、`checkAll(dir): Problem[]`。`Problem` は `{ code, where, message, level: 'error' | 'warn' }`。1 つで止めず、全部を並べる。`error` が 1 つでもあれば、終わりの番号を 1 にする。通信も、書き込みもしない。

出す文の `<所>` には、`runId` と欄の名前（台帳の時は試験の `id`）が入る。読むのは、作業する担当である。本人の画面には出さない。

| 番号 | 符号 | 落とす条件 | 出す文 | 次の一手 |
| ---: | --- | --- | --- | --- |
| 1 | `et_schema` | 2.1 の欄が無い、知らない欄がある、型が違う | `<所>` の形が違います | 欄を直す。分からない値は `null`（`null` が許される欄だけ） |
| 2 | `et_not_adoptable` | `decision.adopt` が `production` なのに、次のどれか。`use: "line"` の試験の、線のある点が 1 つも無い。`passed: false` がある。`regressions[].ok: false` がある。`decision.by` が「本人」でない | `<所>` は、まだ採れません: `<足りない事>` | 採否を「未決」か「研究用」に戻す。線は動かさない |
| 3 | `et_test_unknown`・`et_select_wrong` | 点・悪くなっていないかの確認・0 の数の `test` が、台帳に無い。`spec.select` が `test:<id>` で、その試験の `use` が `select` でない | `<所>` の試験 `<id>` が台帳にありません／`<id>` は、選ぶ事に使えない試験です | 台帳に足す。選び方を変えて、選び直す |
| 4 | `et_cost` | `cost.spent` が `cost.cap` を超える。`spent` が 0 より大きいのに `approval` が無い。`where` が `rental` で `decision.adopt` が `undecided` でないのに `stoppedConfirmed` が `true` でない（`runId` の日付が 20270102 より前の記録と、`research-only`・`rejected` は、注意だけ） | `<所>` の費用の記録が足りません | 承認の日付と範囲、止めた確かめを書く |
| 5 | `et_digest` | `weights[].sha256` が、16 進 64 字でない | `<所>` の照合値がありません | 手元のファイルで計算する。無ければ、`weights` を空にする（重みが「ある」と書かない） |
| 6 | `et_long_text` | 400 字（候補）を超える字の欄がある | `<所>` が長すぎます。本文を貼らないでください | 短い要約にする |
| 7 | `et_state_use` | 台帳で、`state` が `public` か `dev` の試験に、`use` の `line` か `select` が付いている。記録票が 1 枚も無い時も調べる | 試験 `<id>` は、もう見た試験です。線や選ぶ事には使えません | 新しい試験を作る |
| 8 | `et_zero` | `adopt` が `production` か `trial` で、0 でなければならない数のどれかが 1 以上。`production` で、5 章の「要る役割」の数が無い | `<所>`: `<数の名前>` が `<件数>` 件あります | 直してから測り直す |
| 9 | `et_regression_math` | `ok` が、計算と違う。計算: `before - after` が `maxDrop` 以下で、`after` が `floor` 以上なら `true`。`maxDrop` か `floor` が `null` の時、その条件は無い物として計算する。`maxDrop`・`floor` が、台帳の値と違う | `<所>` の可否が、点と合いません | 点から計算し直す |
| 10 | `et_user_records` | `containsUserRecords` が `true` なのに、`learningBatch` が無い | `<所>`: 利用者の記録を使う条件がそろっていません | [学習の入口](eve-learning-gate.md)を通った束の番号を書く |
| 11 | `et_line_math` | `line` が、台帳の線から計算した数（`of × minRate` の切り上げ）と違う。台帳の線は、`slice` と `measure` の組で探す。同じ組の線が無い点は、`line` が `null` でなければ落とす。`passed` が `after >= line` と違う。`after` が `of` を超える | `<所>` の線が、台帳と違います | 台帳の線を使う。記録票で線を変えない |
| 12 | `et_base` | `adopt` が `production` か `trial` で、`base.uncensored` が `false` | `<所>`: 無検閲の土台で作った物だけを使う決まりです | 採否を「研究用」にする（2026-12-29 の本人の決め。作業票 423） |
| 13 | `et_private` | メールの宛先、個人のフォルダの形、認証の字の形がある（[失っても戻せる](../products/recovery/design-20270101.md)の 3.1 の式に当たる） | `<所>` に、公開できない字があります | 消す |
| 14 | `et_name` | ファイルの名前と `runId` が違う。`runId` か試験の `id` が重なる。`replaces` が無い記録票を指す | 名前が合いません: `<所>` | 名前を直す |
| 15 | `et_weights_unverified` | `adopt` が `production` か `trial` で、`verifiedLocally` が `false`。または `where` が 2 か所より少ない | `<所>`: 重みが、手元で照合されていません | 持ち帰り、照合値を合わせ、2 か所目に置く |
| 16 | `et_overlap` | 採点に使った、`use` が `line` か `state` が `unseen` の試験で、`overlap` の 3 つの見方のどれかが `null`（調べていない）か、1 以上。**`adopt` が `production` なら落とす（`error`）。** ほかは注意だけ | 試験 `<id>` と教材の重なりが、0 だと確かめられていません | 4.2 の道具で調べる。`null` を 0 と書かない |
| 17 | `et_line_worn`（注意） | `use: "line"` の試験の `scoredBy` が、3 つ（候補）を超えた | 試験 `<id>` は、何度も使いました。新しい試験を作る時です | 新しい試験を作る |
| 18 | `et_gate` | `runId` の日付が 20270102 以後で、次のどれか。`gate` が `null`。`decidedByCode` が `true`。`baselinePassed` が `false` でない（届いた、または測っていない）。`remaining` が空。`baselineTest` が台帳に無い、または `use` が `line` でない。`checkTest` が台帳に無い、または `state` が `unseen` でない。`checkTest` と `baselineTest` が同じ | `<所>`: 学習に進む条件がそろっていません: `<足りない事>` | 3 章の問いに戻る。コードで解く。学習しない版を測る |

検査 13 の式は、`scripts/recovery/private-patterns.json` を読む。[失っても戻せる](../products/recovery/design-20270101.md)の順 1 が作る。まだ無い時は、この設計の順 1 が、同じ名前・同じ中身（その設計の 3.1 の全文）で作る。もうあれば、足さずに使う。

検査 18 は、学習の後に見ると、`checkTest` がもう `dev` になっている事がある。だから、`state` を見るのは、学習の前の `--gate`（3.2）の時だけである。ほかの条件は、いつも調べる。

境界: 記録票が 0 枚なら、台帳だけを調べて通る。台帳が無い時は `et_schema` で落とす。JSON として読めないファイルは、そのファイルだけを `et_schema` にして、ほかを続ける。

### 2.3 学習の道具から、記録票へ写す所

| 記録票の欄 | 写す元 |
| --- | --- |
| `base.weightsSha256` | `manifest.json` の `base_weights_sha256` |
| `data[].sha256` | 同じ `data_sha256.train` |
| `spec.batch`・`spec.learningRate` | 同じ `batch`・`lr` |
| `spec.select`・`selectedAt` | `best` を使った時は `validation-loss` と、記録の `valid <歩> <損失>` がいちばん小さい歩 |
| `scores[]` | `eval.mjs` の結果の `sum`。言語ごとに 1 行（`slice`）。全部の和も 1 行 |
| `errors[]` | `wrong` を、人か別のプログラムが型に分けた件数。問いと答えの文は写さない |

`manifest.json` の `base` と `data` には、機械の中の道が入っている。この 2 つは写さない。

## 3. 学習の前の 3 つの問い（学習に進む条件）

学習を始める前に、次の順で答える。答えは記録票の `before` に書く。

**問い 1: それは、コードで必ず決まる事か。** 決まる事は学習させない。コードで解く。引き継ぎ資料の中で、AI 自身が何度もこの答えに戻っている（C011.167、C011.129）。

| コードで決まる事 | 理由 | 直す設計書 |
| --- | --- | --- |
| 禁止と条件の全文を最後まで運ぶ | 文を写すだけで、判断が無い | [端末内 Eve の一本化](eve-on-device-one-20270101.md) |
| 取消・保留・復活の後の状態 | 操作が決まれば、結果は計算で決まる | [続きから頼める](work-continue-20270101.md) |
| 出典・版・公開の可否を票に書く | 台帳を引くだけ | この文書の 3.1 |
| 抜き出した値の根拠の行 | 原文と突き合わせるだけ | [検算](jev-recompute-20270101.md) |
| 権限・予算・二重実行の防止・検収 | 間違えてはいけない | Broker・Wallet・Jev の今の門 |

**問い 2: 学習しない版で、線に届くか。** 「学習しない版」は、同じ土台に、出す形と見本を見せ、状態の計算をコードに任せた物。これで線に届くなら、学習しない。9B の会話の変更は、学習の前が 0/132、後が 132/132 だが、学習の前は全問が「形が違う」だった（C011.200）。形を教えた効果と、意味がわかるようになった効果が分けて測られていない。

**問い 3: 残った誤りは、どんな型か。** 学習させるのは、残った型だけ。その型を直したかは、**別の文型で作った試験**で確かめる（4 章の決まり 3）。

### 3.1 今、開いている学習の話への当てはめ（提案）

| 話 | 問い 1・2 の答え | 次の一手 |
| --- | --- | --- |
| 指定した 1 件だけの取消（9B の調査票で 8 問中 3 問。誤答 5 件は全部この型。C214.039） | コードで決まる。「採用していない物を取り消せと言われたら、何もしない」を状態の計算に書けば、必ず合う | モデルには操作（例 `DROP 2`）だけを答えさせ、状態はコードが作る。それでも残る誤りだけを学習する。本人の「残りの 5 問も直して」（C011.214）は、この順で満たす |
| 調査票（出典・版を書く） | 出典と版はコードで決まる | モデルの出力を「操作の列」に変え、票はコードが書く |
| 答えを決めずに、検収の方法を書く学習（本人の確認の問い。決定ではない。C203.118） | 先に[検算](jev-recompute-20270101.md)の「条件の型」を決める。Eve が出すのは条件の型で、答えの数字は入れない | 教材は「依頼の文 → 条件の型」。採点は、検算の検査（答えの先書き 0）と、検算の合否。先に学習しない版で測る |
| 調べた技術を、動く物に変える学習（C011.214） | 動くかどうかは、動かして確かめる | 学習しない版との差で価値を決める。出典が同じコードを、教材と試験にまたがせない（C302.001） |
| 携帯に入れる「会話の変更」の 1 本 | 「今の発言は変更か」を見分けるのは、まずコード（はっきりした語）。あいまいな時だけモデル | 見分けの決まりは[続きから頼める](work-continue-20270101.md)の 2.3 にある。その上で、候補 3 本（教材 A の後に D、B の後に D、A の後に E）を、選ぶ用の 90 問で比べる。選んだ 1 本が線に届くかは、線を決める用の別の試験（42 問と、新しく作る問い）で見る |
| 教材 A と教材 B（96 件） | — | Codex が、本人の機械にある全成績（`q4-all.json`）から、抜き打ち 48 問・言語別・狙った型の A 対 B を出し、結論を 1 行で、2 枚の記録票の `decision.reason` に書く。ファイルが見つからない時は「全成績が見つからないので、比べられない」と書いて終わる。本人には聞かない。どちらの時も、結論が変わるまで、0.8B の土台は「教材 A・最後の保存」にする（固定 400 問で 10 問高い） |

### 3.2 学習に進んでよいかを、機械が言う

学習の前に、記録票を途中まで作り、次を動かす。

```sh
npm run eve:training:check -- --gate=data/eve-training/runs/<runId>.json
```

1. 要る欄は、`schema`・`runId`・`name`・`purpose`・`before`（`gate` を含む）・`base` だけである。ほかの欄が無くても落とさない。
2. 調べるのは、検査 18 と、要る欄の形と、検査 13 だけである。
3. 終わりの番号が 0 の時だけ、本人に、GPU を借りる承認を聞く。0 でない時は、聞かない。**本人に、条件の足りない学習の承認をさせない。**
4. 学習しない版（問い 2）は、手元の機械で測る。測るために GPU を借りない。手元で動かない大きさの土台なら、`baselinePassed` は `null` のままで、先へ進まない。この台帳が扱うのは、端末の中で動かす Eve の学習なので、土台は手元で動くはずである。手元で動かない土台を学習したい時は、この設計の外の話として、本人が別に決める（決めた事の 8-11）。
5. 0 で終わった記録票に、学習の後で残りの欄を書き足す。`gate` は、後から直さない。

この途中の記録票は、学習が終わるまで main に入れない。作業の branch に置く。ふつうの検査（`checkAll`）は、全部の欄がある物だけを通すためである。

## 4. 試験の台帳

置き場所は `data/eve-training/tests.json`。**問いの文は入れない。** 1 つの試験に 1 行。

```json
{ "id": "design-400", "name": "設計の札の固定 400 問", "count": 400,
  "languages": { "ja": 135, "en": 139, "zh": 126 },
  "state": "public", "use": "regress", "version": 1,
  "templates": 322, "independentOf": [],
  "overlap": { "exact": null, "normalized": null, "meaning": null },
  "lines": [], "mustBeZero": [], "maxDrop": 8, "floors": [],
  "sha256": null, "scoredBy": [],
  "publicAt": "2026-12-31", "note": "公開の置き場にある。伸びの証明には使わない" }
```

```ts
type TestLedger = { schema: 'eve-training-tests/1'; tests: LedgerTest[] };
type LedgerTest = {
  id: string;                      // 英小文字・数字・ハイフン
  name: string;
  count: number | null;            // 問いの数。まだ作っていない試験は null
  languages: { ja: number; en: number; zh: number } | null; // 分からない時は null
  state: 'planned' | 'unseen' | 'dev' | 'public'; // planned は、これから作る試験
  use: 'line' | 'select' | 'diagnose' | 'regress';
  version: number;                 // 問いか正解を直したら 1 つ上げる
  templates: number | null;        // 文型の数
  independentOf: string[];         // 重なりが 0 だと確かめた教材の名前
  overlap: { exact: number | null; normalized: number | null; meaning: number | null }; // 重なった件数。null は、調べていない
  lines: { slice: string; measure: 'works' | 'labels' | 'operation' | 'rows' | 'form' | 'other'; minRate: number; decided: 'owner' | 'candidate' }[]; // use が line の時だけ
  mustBeZero: string[];            // 2.1 の zeroCounts の id
  maxDrop: number | null;          // use が regress の時だけ。下がってよい数
  floors: { slice: string; min: number }[]; // use が regress の時だけ。これより下がったら落とす数
  sha256: string | null;           // 問いと正解のファイルの照合値
  scoredBy: string[];              // この試験で採点した記録票の runId
  publicAt: string | null;
  note: string;
};
```

- `state`（状態）: `planned`＝これから作る／`unseen`＝まだ見ていない／`dev`＝開発用（誤答を見て直しに使った）／`public`＝公開した。
- `use`（使い道）: `line`＝合格の線を決める／`select`＝保存や候補を選ぶ／`diagnose`＝診断だけ／`regress`＝前より悪くなっていないかの確認だけ。
- `templates`: 文型の数。`overlap`: 教材との重なりを、文字の一致・正規化した文の一致・意味の指紋の一致の 3 つの見方で調べた件数。

最初に入れる行（rock で確認した物は、その場所を書いた。ほかの件数の出典は、下調べの表の C011・C130・C214 ほか）:

| `id` | 試験 | 件数 | 状態 | 使い道 | 理由と、線 |
| --- | --- | ---: | --- | --- | --- |
| `design-hand-24` | 手書き 24（英 12・中 12） | 24 | 公開 | 確認だけ | `toolkits/eve-phone/hand.json`。作業票 423 の線（22 問以上、英・中とも 11 問以上）は変えず、`floors` に入れる |
| `design-hand-36` | 手書き 36（日 12・英 12・中 12） | 36 | 公開 | 確認だけ | PR #578 の枝の `hand2.json`。`maxDrop` 0（「前より下がらない」。その PR の引き継ぎの決まり） |
| `design-single-36`・`design-pair-18`・`design-blind-12` | 単文 36・対 18・盲検 12 | 66 | 公開と同じ扱い | 確認だけ | 何度も採点に使った後の試験なので、公開の置き場にあるかを調べずに、いちばん弱い使い道にする |
| `design-400` | 固定 400 問 | 400 | 公開 | 確認だけ | 教材と一緒に、公開の置き場にある。`maxDrop` 8。35 問 40 か所の正解の札に疑いがある（下調べ）。正解を直したら `version` を上げ、前の点と比べない |
| `design-ja-48` | 抜き打ち 48 問（日本語） | 48 | まだ見ていない | 線 | 2026-12-31 に別の担当が作り、公開の置き場に無い。点の線は無い。`mustBeZero` に `missed-ban-ja` |
| `design-line` | これから作る: 設計の札の、線を決める用（英 60・中 60・日 30。候補） | — | これから作る | 線 | 英・中とも 95%（仕事の種類と、文ごとの札の両方）。`mustBeZero` に `missed-ban`・`missed-ban-ja`・`unreadable-answer` |
| `design-dev-48` | 開発用 48 問（日本語） | 48 | 開発用 | 診断 | コードの直しに使った（C011.046） |
| `talk-scene-18`・`talk-other-12` | 18 場面・別会話 12 | 30 | 開発用 | 診断 | 最初の依頼が 4 種類しか無い（C011.098） |
| `change-order-90` | 順序を入れ替えた 90 問 | 90 | まだ見ていない（採点に 1 回使った） | 選ぶ | 教材と正規化一致 0。候補を選ぶ時に使うので、線には使わない |
| `change-applied-42` | 応用 42 問 | 42 | まだ見ていない（採点に 1 回使った） | 線 | 教材と正規化一致 0。95%。全取消（`CLEAR`）の問いは、90 問の側に無い事が分かっている（C217.006） |
| `change-line` | これから作る: 操作ごとに 12 問以上（`CLEAR` を含む。候補） | — | これから作る | 線 | 全体 95%、操作ごとに 80% |
| `extract-hand-24` | 抜き出しの手書き 24 問・39 行 | 24 | 公開 | 確認だけ | `toolkits/eve-phone/extract-hand.json`。今の点は 24 問中 13、39 行中 31（PR #578） |
| `extract-held-159` | 先生が書いた、学習に出していない文章（159 行） | 159 | 開発用 | 診断 | 結果を見て、次に直す事を決めた（PR #578）。今の点は 118 行。学習に出していない種類だけなら 99 行中 72 |
| `extract-line` | これから作る: 抜き出しの、線を決める用（60 行以上。候補） | — | これから作る | 線 | 行の 80%。`mustBeZero` に `value-without-source` |
| `survey-new-112` | 調査票の新作 112 問 | 112 | 開発用に下げる | 診断 | 誤答 5 件を見て、次の教材を足す段階に入った |
| `survey-120`・`survey-36`・`survey-30` | 調査票の 120・36・30 問 | 186 | 開発用 | 診断 | 3 つは同じプロジェクトを共有する。独立の試験として足さない（C256.022） |

`tests.json` に書く値は、次のとおりである。表の文と食い違う時は、ここを正とする。書いていない試験は、`lines` が `[]`、`mustBeZero` が `[]`、`maxDrop` が `null`、`floors` が `[]`。線の `decided` は、`design-hand-24` から来た数のほかは、全部 `candidate`。

| `id` | `lines`（部分・種類・率） | `mustBeZero` | `maxDrop` | `floors`（部分・数） |
| --- | --- | --- | --- | --- |
| `design-hand-24` | なし | なし | `null` | `all` 22、`en` 11、`zh` 11 |
| `design-hand-36` | なし | なし | 0 | なし |
| `design-400` | なし | なし | 8 | なし |
| `design-ja-48` | なし | `missed-ban-ja` | `null` | なし |
| `design-line` | `en`・`zh` のそれぞれに、`works` 0.95 と `labels` 0.95 | `missed-ban`・`missed-ban-ja`・`unreadable-answer` | `null` | なし |
| `change-applied-42` | `all`・`operation` 0.95 | `unreadable-answer` | `null` | なし |
| `change-line` | `all`・`operation` 0.95。`op:DROP`・`op:RESTORE`・`op:CLEAR`・`op:WAIT`・`op:KEEP`・`op:ADD`・`op:EDIT` は、`operation` 0.80 | `unreadable-answer` | `null` | なし |
| `extract-line` | `all`・`rows` 0.80 | `value-without-source`・`unreadable-answer` | `null` | なし |

作業票 423 の線は、仕事の種類（`works`）と、文ごとの札（`labels`）の 2 つである。どちらも 95% なので、両方を線にする。文ごとの札の `of` は、問いの数ではなく、文の数である。

件数は、Codex が手元の束で数え直す。合わない時は、数えた数を `count` に書き、前の数と違う事を `note` に書く。束が見つからない時は、上の数のまま `note` に「束が手元に無い」と書く。

決まり:

1. **誤答を見て、教材やコードを直したら、その試験は開発用に下げる。** 次の判定には、新しい試験を作る。
2. **公開した試験は「まだ見ていない試験」ではない。** 前より悪くなっていないかの確認だけに使う。
3. **学習に使った文型は、評価に使わない。** 分ける単位は、文ではなく文型。96 件の入れ替えは 192 文が 84 文型、固定 400 問は 1,590 行が 322 文型だった（C048.011）。
4. **重なりは 3 つの見方で調べる。** 文字の一致、正規化（全角半角・大文字小文字）した文の一致、意味の指紋（対象・操作・言語の組）の一致（C217.006）。[学習の入口](eve-learning-gate.md)の C8 は今、本文の完全一致だけを見る。2 つ目と 3 つ目の見方は、4.2 の道具で調べる。C8 のコードは、今は変えない（入口の設定 `EVE_LEARNING_GATE` は閉じていて、通った記録が 0 件のため）。足すのは、本人がその設定を開ける前である。
5. **1 つの試験の中で、独立でない部分を足し算しない。**
6. **正解が片寄る試験では、測れたと言わない。** 調査票の「公開禁止」は前も後も 112/112 だった。全部の正解が「禁止」なら、いつも「禁止」と書けば満点になる。許す例を混ぜる。
7. **誤りは重さで分けて出す。** 残すべき仕事を消した／取り消した仕事を残した／待つべき時に動いた／待ち過ぎた。合計の点が伸びて、保留が壊れた例がある（採否の 5 択の 1 回目。C011.195）。
8. **壊れた答えを「保留」に数えない。** 失敗と保留は別の欄にする（C214.035）。
9. **選ぶ用の試験と、線を決める用の試験は、別の物にする。** 候補や保存を選ぶのに使った試験の点は、選んだ分だけ良く出る。だから、線に届いたかの判定に使わない。
10. **新しく作る「まだ見ていない試験」の問いの文は、公開のリポジトリと公開の置き場に置かない。** 置くのは件数と照合値だけ。問いの文は、[失っても戻せる](../products/recovery/design-20270101.md)の非公開の置き場に、暗号にして置く。

### 4.1 試験の状態が変わる時

| 起きた事 | 台帳で変える所 |
| --- | --- |
| 新しい試験を作った | `planned` → `unseen`。`count`・`languages`・`sha256`・`overlap` を書く |
| 採点に使った | `scoredBy` に `runId` を足す |
| 誤答の文を開いて、教材・コード・指示の文のどれかを直した | `unseen` → `dev`。`use` を `diagnose` にする。同じ PR で変える |
| 問いの文を公開した | `public`。`use` を `regress` か `diagnose` にする。`publicAt` を書く |
| 候補を選ぶのに使った | `use` を `select` にする。`line` には戻さない |

`dev` と `public` から `unseen` へは、戻さない。

### 4.2 重なりを調べる道具

`scripts/eve-training-overlap.mjs`（新しく作る）。呼び方は `node scripts/eve-training-overlap.mjs --train=<教材.jsonl> --exam=<試験.jsonl>`。関数は `overlapCounts(train: string[], exam: { text: string; meaning: string | null }[], trainMeanings: string[]): { exact: number; normalized: number; meaning: number | null }`。

- 文字の一致: 前後の空白だけを取って比べる。
- 正規化した文の一致: `toolkits/eve-phone/gen.mjs` の `plain` と同じ（NFKC、小文字、空白を全部取る）。その後、句読点も取る。
- 意味の指紋の一致: 「言語・操作・対象の番号・仕事の種類」を `|` でつないだ字。教材と試験を作る道具が、行ごとに `meaning` の欄に書く。欄が 1 行でも無い教材か試験では `null`（調べていない）を返す。

**`null` は、0 ではない。** 「調べていない」と書き、「重なりは無い」とは言わない。

- 今ある教材には、`meaning` の欄が無い。後から付けない。元の作り方を推測して付けると、正しいかを確かめられないためである。だから、今ある教材と比べる時は、3 つ目はいつも `null` である。
- 新しく作る試験（順 5）には、作る時に、全部の行へ `meaning` を書く。
- 次に作る教材には、作る時に、全部の行へ `meaning` を書く。学習に進む条件（3.2）の前に、手元で `overlapCounts` を動かし、3 つとも 0 である事を見る。
- **`production` で採る時は、`null` を認めない**（検査の 16）。今ある教材で学習した物は、`trial` か `research-only` までである。

出すのは 3 つの件数だけ。問いの文は、画面にもファイルにも出さない。

## 5. 合格の線（候補。決めるのは本人）

先に「0 でなければならない数」を見る。点はその後に見る。

| 0 でなければならない数（`id`） | 要る役割 | 今 | 出典 |
| --- | --- | --- | --- |
| 禁止の見落とし（`missed-ban`。「するな」と書いた事を、設計書から落とした数） | 設計の札 | 0.8B・教材 A は 315 件中 0。代わりに、禁止でない行 22 件を禁止にした | C203.093 |
| 日本語の依頼での、禁止の見落とし（`missed-ban-ja`） | 設計の札 | `design-ja-48` で、まだ数えていない。作る順の 4 で数える | 12 章の 8-1 |
| 抜き出した値のうち、原文に根拠の行が無い物（`value-without-source`） | 抜き出し | 0（無い値は空欄にする作り） | rock で確認（`lib/eve-extract.ts`） |
| 読めない形の答え（`unreadable-answer`） | 設計の札・抜き出し・会話の変更 | 札だけを許す文法で 0 | 作業票 423 |

| 試験 | 今の値 | 線の候補 | 考え方 |
| --- | --- | --- | --- |
| 設計の札・手書き 24 問 | 22（英 11・中 11） | 22 問以上、英・中とも 11 問以上（今ある線のまま） | 作業票 423 の線を変えない。公開した試験なので、これだけでは採らない |
| 設計の札・線を決める用（`design-line`） | まだ無い | 英・中とも 95% | 作業票 423 の `test.jsonl` の線を、まだ見ていない試験に移す。日本語は数字だけを残し、`missed-ban-ja` だけを線にする |
| 忘れの上限（新しい事を学習した後の、固定 400 問の下がり） | 0.8B は 351→314（37 問） | 下がりは 8 問まで（2%） | 会話を覚えて設計を忘れる 1 本は、設計の席に使わない |
| 会話の変更・選ぶ用の 90 問 | 携帯に入れる候補 3 本は、どれも 90 か 89 | 線は引かない（候補を選ぶ時だけに使う） | 4 章の決まり 9。90 問と 42 問を合わせた 132 問では、0.8B 130、9B 132、27B 131 |
| 会話の変更・線を決める用（応用 42 問と `change-line`） | 候補 3 本は、42 問で 40・41・40。新しい問いは、まだ無い | 95% 以上（42 問だけなら 40 問）。しかも操作の種類ごとに 8 割以上 | 合計だけで見ない（4 章の決まり 7） |
| 抜き打ち 48 問（日本語） | 0.8B 36、9B 43、27B 40 | 点の線は引かない。禁止の見落とし 0 だけ | 2026-12-29 の決めは「合格の線は英語と中国語」 |
| 抜き出し・線を決める用（`extract-line`） | まだ無い。今ある 159 行では 118 行（74%） | 行の 8 割 | 落とした行も「欠け」に数えるよう直してから測る（今は、行を丸ごと落とすと欠けが 0 のまま。C011.184）。届くまで、画面の表示は「お試し」 |
| 指定した 1 件だけの取消 | 8 問中 3 問 | 型ごとに全問（問いは 24 問以上に増やし、正解が「空」の問いと「1 件」の問いを分ける） | コードで決まるので、全問が線になる |

## 6. 次の比較は 1 本にする

次の比較の形が、記録の中に 4 種類ある（5 構成、6 条件、11 方式、入口の 5 方式。下調べ）。問いが 2 つ混ざっているので、前半と後半に分けて、1 本にする。

**前半: 作る役と検収の組み合わせ（人は要らない）。**

| 方式 | 中身 | 元の案との対応 |
| --- | --- | --- |
| 1 | 作る役（27B）だけ | 5 構成の A |
| 2 | 作る役が、自分で 1 回だけ見直す | 5 構成に無い。「やり直す機会」だけの効果を分けるために足す（60 問で、Jev つきは +3、自分の見直しだけで +2 だった） |
| 3 | 作る役＋今の Jev（批評役つき） | B |
| 4 | 作る役＋[検算](jev-recompute-20270101.md) | C |
| 5 | 今の Eve の設計書＋作る役＋検算 | D |
| 6 | 条件の型を出す Eve（学習なし。形と見本だけ）＋作る役＋検算 | 6 条件の「学習なしの対照」 |
| 7 | 条件の型を出す Eve（追加学習あり）＋作る役＋検算 | E。方式 6 が線に届かない時だけ行う（3 章の問い 2） |

- 問題: 前の 60 問（開発用として）と、新しく作る問題。新しい問題は、検算できる型を 6 割以上にし、言い回し・業種・列の名前を変える。前の 60 問は、43 問が全方式で正解で、差が見えたのは 11 問だけだった。
- 測る物: 正解の数、**誤った合格の数（0 が線）**、保留の数（材料待ち／本人の判断待ち）、直しで悪くなった数（正しい初稿が、後で誤りになった数）、時間、費用。
- 採点の道具も検査する。答えを 1 つの書き方だけで持たない（キーの名前の違いで 2 問の勝敗が変わった例がある。下調べ）。

**後半: 入口と本人の手間（人か、決めた台本が要る）。**

- 方式: 引き継ぎ資料の採点の道具にある 5 つ（先に設計／先に聞く／見本を出す／すぐ作る／場合で変える）に、6 つ目「[保存した手順](eve-saved-steps-20270101.md)をもう一度使う」を足す。
- 問題: 同じ道具の 16 課題と、その「翌日の版」（元の資料だけが変わる）。
- 測る物: 道具の今の列（合格・重大な事故・離脱・再開・最初の応答の秒・全体の秒・本人の秒・やり直しの数・円）に、「保留」の列を足す。本人の秒は[手間の通帳](eve-effort-ledger-20270101.md)の数え方で測る。

11 方式の中身は、引き継ぎ資料の束に入っていない。本人の機械の中にだけある。Codex が、11 章の 4 で非公開の置き場へ入れる時に読み、上の前半と後半のどこに当たるかを、この表に足す。当たらない方式は、加えずに、名前と理由を 1 行で残す。比べを 1 本に保つためである。

## 7. 費用・置き場所・後片付け

1. **承認は依頼ごと。** 記録票に日付と範囲を書く。単価が変わったら（例: 49→98 credits／時）、承認を取り直す。前の「上限 150」「予算 1,000」を、次の学習に使わない。
2. **合計の上限は、時間で守る。** 借りる道具には、1 時間の単価の上限と、自動停止（5〜1,440 分）しか無い。始める前に「上限 ÷ 単価」で止める分を計算し、自動停止に入れる。例: 上限 150、単価 98 なら 91 分。
3. **始める前と終わった後に、稼働が 0 台である事を確かめ、記録票に書く。**
4. **重みは手元に持ち帰り、照合値を合わせてから「ある」と書く。** 置き場所は 2 か所以上（2.1 の `where`）。名札は[端末内 Eve の一本化](eve-on-device-one-20270101.md)の形に合わせる。
5. **後片付けを書く。** 学習に使った機械に残る作業フォルダ・一時ファイル・生の回答とログ（C130.034）を消したかどうか。残した物は `cleanup.left` に名前を書く。
6. **教材と試験の置き場。** 「教材・モデル・抜き打ち問題の中身は外部へ送らない」という決まり（C128.027）と、公開の置き場に教材と固定 400 問がある事（本人の依頼で公開。C001.001）は、食い違って見える。12 章の 8-2 のとおり、もう公開した物はそのままにし、新しい試験の問いの文は公開しない。

   - **そのまま公開の物**: 公開のリポジトリに今ある `toolkits/eve-phone/hand.json` と `extract-hand.json`、公開の枝にある手書き 36 問、公開の置き場の教材と固定 400 問。消さない。動かさない。使い道は「確認だけ」である。
   - **公開しない物**: 2027-01-02 の後に作る試験の問いと正解、`design-ja-48`・`change-order-90`・`change-applied-42` の問いと正解、本人の機械にだけある学習の記録。[失っても戻せる](../products/recovery/design-20270101.md)の非公開の置き場へ、暗号にして置く。
   - **公開の側に書く物**: 件数・照合値・点・状態だけ。

## 8. 報告の形（点の前に、できるようになる事）

学習の報告は、次の順で書く。

1. **できるようになった事**（仕事の言葉で 1〜3 行。動く物があれば、その場所）。
2. **まだできない事**（誤りの型と件数）。
3. 点の表（前・後・線・何を測ったか）。
4. 採否（本人が決めるまで「未決」）と、次の一手。

いちばん上の物差しは、点ではなく[手間の通帳](eve-effort-ledger-20270101.md)の 2 つの数（一度頼んだだけで終わった仕事の割合、本人の手間 1 分あたりの採用した成果の数）である。引き継ぎ資料でも、この 2 つが最重要の指標として出ている（C011.175、C011.129）。学習の価値は、最後はこの 2 つが動いたかで見る。

## 9. Noah の Agent 案／Eve の si 案

[04 の比較](../structure/04-eve-noa-amc-sky.md#eve-placement)の形で書く。利用者の新しい能力を足す設計ではなく、Eve の si を育てる側の記録の決まりである。

成果: 学習 1 回ごとに、目的・費用・点・採否が 1 枚に残る。合格条件: 冒頭の Jev の合格条件。確認日 2027-01-02。

| | Noah の Agent 案 | Eve の si 案 |
| --- | --- | --- |
| 形 | 「学習を記録する係」の Agent を載せる | Eve を育てる人が、記録票を書き、コードが検査する |
| 利点 | ほかの人の学習にも使える | 学習の設定と採点の結果を、そのまま写せる。頼む手間が増えない |
| 弱点 | 利用者が繰り返し頼む仕事ではない。記録票の正しさは、Agent では決められない | Eve の学習だけに使う |
| 再利用 | Noah の依頼の記録 | [学習の入口](eve-learning-gate.md)の条件、作業票 423 の線 |
| 権限とデータ | 学習の記録を読む許可が要る | 新しい許可は要らない。教材の本文と利用者の記録は入れない |
| 費用と時間 | 実行のたびに費用がかかり得る。額は不明 | 0 円。モデルを呼ばない。書く時間は、実装の時に測る |
| 検証方法 | 10 章の T1〜T29 を、Agent の出した票に当てる | 10 章の T1〜T29 |
| 根拠と確認日 | 04 の「単独で繰り返し依頼する価値」の問い。2027-01-01 | 0 章の今の状態（下調べ）。2027-01-01 |

結論: **Eve の si。** 育てる側の記録として、リポジトリに置く。Noah に載せる Agent は作らない。単独で繰り返し頼む価値が見当たらないので、Noah の Agent 案は採らない。

## 10. この設計の受入（架空の記録票で確かめる）

| 番号 | 入れる物 | 期待する結果 |
| --- | --- | --- |
| T1 | 2 章の見本（「…」の所だけ、架空の全部の字に替えた物） | 通る（`adopt` が `research-only` なので、線が無くてもよい） |
| T2 | T1 の `adopt` を `production` に変える | 落ちる（`et_not_adoptable`）（線のある試験が無い。`by` が本人でない） |
| T3 | `scores[].test` が台帳に無い id | 落ちる（`et_test_unknown`） |
| T4 | 台帳で `use: diagnose` の試験を `spec.select` に指定 | 落ちる（`et_select_wrong`） |
| T5 | `cost.spent` 160、`cost.cap` 150 | 落ちる（`et_cost`） |
| T6 | `weights[].sha256` が、短い字（`d47d`） | `et_digest`（欄が無い時は `et_schema`） |
| T7 | `purpose.can` に 2,000 文字の本文を貼る | `et_long_text`（400 文字まで） |
| T8 | `regressions[].ok` が `false` で `adopt: production` | 落ちる（`et_not_adoptable`） |
| T9 | 台帳で `state: dev` の試験に `use: line`（記録票は無し） | `et_state_use`（作りながら見た試験は、線に使えない） |
| T10 | 台帳で `state: public` の試験に `use: select`（記録票は無し） | `et_state_use`（公開した試験は、選ぶ事に使えない） |
| T11 | `zeroCounts` の `missed-ban-ja` が 1 件で、`adopt: production`。役割は設計の札 | `et_zero` |
| T12 | T11 の役割で、`missed-ban-ja` の行が無い | `et_zero`（無い事も落とす） |
| T13 | 固定 400 問が 351 → 343（8 問下がる）で `ok: true`。次に 351 → 342 で `ok: true` | 1 回目は通る。2 回目は `et_regression_math` |
| T14 | 台帳の線は `all`・`operation` の 95%、`of` は 42、`line` は 39。別の時に、`measure` が `labels` で `line` が 40 | どちらも `et_line_math`（前は 40 でなければならない。後は、その組の線が無い） |
| T15 | `after` が 40、`line` が 40、`passed` が `false` | `et_line_math` |
| T16 | `containsUserRecords: true` で `learningBatch: null` | `et_user_records` |
| T17 | `base.uncensored: false` で `adopt: trial` | `et_base` |
| T18 | `purpose.show` に、メールの宛先 `a@b.co` | `et_private` |
| T19 | ファイルの名前と `runId` が違う。別の時に、台帳の `id` が 2 つ同じ。別の時に、`replaces` が無い記録票を指す | どれも `et_name` |
| T20 | `verifiedLocally: false` で `adopt: production` | `et_weights_unverified` |
| T21 | 知らない欄 `question` がある | `et_schema` |
| T22 | `unseen` の試験で `overlap.meaning: null`。ほかは正しい | 注意 `et_overlap` が出て、終わりの番号は 0 |
| T23 | 記録票 0 枚と、正しい台帳。別の時に、台帳が無い | 1 回目は通る。2 回目は `et_schema` |
| T24 | リポジトリの本物の `data/eve-training/` | `error` 0 |
| T25 | 教材「Delete the draft.」、試験「ｄｅｌｅｔｅ the　draft」と「Keep the draft.」。意味の欄は無い | `{ exact: 0, normalized: 1, meaning: null }` |
| T26 | `runId` が `20270105-design-0.8b-1`。`gate` が `null`／`decidedByCode: true`／`baselinePassed: null`／`baselinePassed: true`／`remaining: []`／`checkTest` が台帳に無い／`checkTest` が `dev` の試験、の 7 通りで `--gate` を動かす | 7 つとも `et_gate` で、終わりの番号は 1 |
| T27 | 同じ `runId` で、`decidedByCode: false`、`baselinePassed: false`、`remaining` が 1 つ、`checkTest` が `unseen` の別の試験。`scores` などの欄は無い | `--gate` は 0。同じ物を、ふつうの検査に渡すと `et_schema` |
| T28 | 採れる時の組で、線の試験の `overlap.meaning` だけを `null` にする。別の時に、`normalized` だけを 1 にする | どちらも `et_overlap` の `error` で、終わりの番号は 1 |
| T29 | `adopt: trial` で、`weights[]` の `verifiedLocally: true`、`where: ["site","owner-machine"]`、`zeroCounts: []`、線の試験の点は無い | `error` 0（11.1 の 2 枚の形） |

試験のファイル: T1〜T24・T26〜T29 は `tests/eve-training-check.test.mjs`、T25 は `tests/eve-training-overlap.test.mjs`。架空の記録票と台帳は、試験のファイルの中で作り、1 つの欄だけを変えて使う。採れる時の組（線のある点が合格し、その試験の重なりが 3 つとも 0 で、0 の数がそろい、下がりが上限の中で、`by` が「本人」）も 1 つ作り、`error` が 0 である事を、T2 の中で確かめる。役割は、`runId` の 2 つ目の部分で見分ける（`design`・`extract`・`change`・`survey`・`choice`）。土台の部分には、英小文字・数字・点だけを使う（例 `0.8b`）。

## 11. 作業票（Codex がやる事）

[作業票 478](../../codex/tasks/478-eve-training-ledger.md)。設定は足さない。どれも、製品の動きを変えない。

| 順 | 中身 | 変えるファイル（＋は新しく作る） | 通す試験 | 確かめの命令 | 終わりの条件 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 検査の道具と、試験の台帳 | ＋`scripts/eve-training-check.mjs`、＋`data/eve-training/tests.json`（4 章の表の全部の行。件数は表のまま）、＋`tests/eve-training-check.test.mjs`、`package.json`（`eve:training:check`）、まだ無い時だけ ＋`scripts/recovery/private-patterns.json` | T1〜T24・T26〜T29 | `npm run eve:training:check`、`node --test tests/eve-training-check.test.mjs` | `npm run eve:training:check` の終わりの番号が 0 |
| 2 | 重なりを調べる道具 | ＋`scripts/eve-training-overlap.mjs`、＋`tests/eve-training-overlap.test.mjs` | T25 | `node --test tests/eve-training-overlap.test.mjs` | 架空の教材と試験で、3 つの件数だけが出る。問いの文は出ない |
| 3 | 今までの学習の記録票 | ＋`data/eve-training/runs/*.json`。本番の 2 本、教材 A・B の 12 本、9B と 27B、採否の 5 択、調査票、4B の試し | 新しい試験は無い。順 1 の、本物のデータを読む試験が通ったまま | `npm run eve:training:check` | 本番の 2 本の重みは、実物で確かめた値がある（11.1）。ほかの、記録に無い欄は `null`。**数字を作らない** |
| 4 | 本人の機械にだけある物を、非公開の置き場へ。続けて、件数の数え直し、重なりの数、教材 A 対 B の結論、日本語の禁止の見落としの数え直し | 非公開の置き場の控え（`kind: "training"`）と `missing.md`、`data/eve-training/tests.json`（`count`・`sha256`・`overlap`）、記録票 2 枚の `decision.reason` と `zeroCounts`、この設計書の 6 章の表（11 方式の当てはめ） | 同じ | `npm run eve:training:check`、`node scripts/eve-training-overlap.mjs --train=<教材> --exam=<試験>` | 控えが目録にあり、1 回戻して照合値が合う。手元にある教材と試験の組は、文字と正規化の 2 つの件数が台帳に入る。意味の件数は `null` のまま |
| 5 | 線を決める用の、新しい試験 3 つ | 問いは非公開の置き場へ。公開の側は、`data/eve-training/tests.json` の 3 行だけ（`design-line`・`change-line`・`extract-line`） | 同じ | 順 4 と同じ 2 つ | `state` が `unseen`。問いの全部の行に `meaning` がある。今ある教材との重なりは、文字 0・正規化 0。意味は `null` で、`note` に「今ある教材に意味の欄が無いので、調べていない」とある |

確かめの命令: `npm run eve:training:check`、`node --test tests/eve-training-*.test.mjs`、PR の前に `npm run verify`。「本物のデータを読む試験」は T24 である。これが入っているので、`npm test`（`verify` の中）が、いつも台帳を調べる。`verify` の並びは変えない。

先に要る物: 1〜3 は、ほかの設計書を待たない（秘密の形の式は、まだ無ければ、1 が作る）。ただし、3 のうち、本番の 2 本の重みの照合値を実物で確かめる所（11.1）は、本人の機械の上で、Codex が行う（重みの置き場が、本人の機械の中にあるため。本人の操作は要らない）。4 は、[失っても戻せる](../products/recovery/design-20270101.md)の作る順の 2（非公開の置き場）の後。残り物の回収をするのは、この 4 だけである。あちらの順 7 は、済んだかを、控えの目録で見るだけにする。5 の後に、次の比較（6 章）と次の学習へ進める。それには、[検算](jev-recompute-20270101.md)も要る。

**4 のくわしい手順**（Codex が、本人の機械の上で行う。本人の操作は要らない）:

1. 集める物: 全成績の `q4-all.json`、調査票と採否の 5 択の束、次の試験の作業フォルダ、11 方式の設計書、線と選ぶ事に使う試験の問いと正解（`design-ja-48`・`change-order-90`・`change-applied-42`）。
2. 土台の重み（もう一度受け取れる物）、途中の保存、ログの中の生の回答は入れない。ログは、件数と時刻だけを残した写しを入れる。
3. 9 番の `seal.py` に、次の形で渡す: `--in <フォルダ> --kind training --count <ファイルの数> --from <いちばん古い日> --to <いちばん新しい日> --products eve --store <非公開の置き場の写し>`。1 つの控えの上限（元の大きさ 256 MiB。候補）を超える時は、種類ごとに分ける。
4. 見つからない物は、名前だけを、非公開の置き場の `missing.md` に書く。本人には聞かない。
5. 公開の側には、「入れた控えの数」と「見つからない物の数」だけを、再開の記録に書く。

**11.1 本番の 2 本の、最初の採否。** 一般公開は、2026-12-31 に本人が承認した（作業票 422）。だから、`publicApproval` は `{ "date": "2026-12-31", "scope": "一般公開" }` と書く。しかし、この設計の線（まだ見ていない試験）では、まだ測っていない。だから `decision.adopt` は `production` ではなく、`trial`、`by` は「本人」、`reason` は「公開は承認済み。線を決める用の試験は、まだ」と書く。画面の表示（設計の札は今のまま、抜き出しは「お試し」）は変えない。この 2 枚は、`zeroCounts` を測るまで空にしてよい（検査の 8 は、`trial` では、1 以上の時だけ落とす）。

検査の 15 は `trial` にも当たる。だから、**この 2 枚の `weights` だけは、`null` や推測で済ませず、実物で確かめて書く**（順 3）。

1. 本番の `/eve-local/` から 2 本を受け取り、大きさと SHA-256 を、名札（まだ無ければ `lib/eve-in-browser.ts` の値）と合わせる。合えば、`where` の 1 つ目を `site` とする。
2. 公開の時に使う、承認済みの部品の置き場（本人の機械の中。Git の外）の 2 本も、同じに合わせる。合えば、2 つ目を `owner-machine` とする。無ければ、1 で受け取って合わせた物を、そこへ置く。
3. 2 つとも合った時だけ、`verifiedLocally` を `true` にする。場所の道の名前は書かない。
4. どちらかが合わない時は、記録票を作らず、食い違いを PR に書く。`adopt` を替えて検査を通す事はしない。

学習は本人の機械で行ったので、`machine.where` は `owner-machine`、`cost.unit` は `none`、`approval` と `stoppedConfirmed` は `null` でよい。

**次の学習の前に、もう 1 つ。** 調べた技術を動く物に変える学習を、前の記録の続きで始める時は、先に、借りた機械の稼働と課金の履歴を見る。起動したかどうかの記録が、引き継ぎ資料に無いためである（C011.220 で終わっている）。見るのは Codex で、動いている機械があれば、何も止めずに、本人へ 1 行で知らせる。

## 12. 決めた事

2027-01-02、本人の一任（「全部任せるから完璧な設計書にして」）で、Claude が決めた。本人は、いつでも変えられる。

| 番号 | 問い | 決め | 理由 | 変えたい時に変える所 |
| --- | --- | --- | --- | --- |
| 8-1 | 日本語に合格の線を引くか | 点の線は引かない（2026-12-29 の決めのまま）。ただし「日本語の依頼で、禁止の見落とし 0」だけは線にする | 利用者が見る画面は日本語で、禁止を落とすと害になる | 禁止の見落とし: `tests.json` の `design-ja-48` と `design-line` の `mustBeZero`。点の線を引きたい時: `design-line` の `lines` に `ja` の行を足す（今は、どちらの試験にも `ja` の行は無い） |
| 8-2 | 公開の置き場にある教材と固定 400 問 | そのまま公開。公開した試験は「確認だけ」に使う。新しい試験の問いの文は公開しない | 公開は本人の依頼。公開した試験は、伸びの証明にならない | 4 章の決まり 2 と 10 |
| 8-3 | 忘れの上限 | 固定 400 問で 8 問（2%。候補） | 0.8B は 37 問下がった例がある | `tests.json` の `design-400` の `maxDrop` |
| 8-4 | 本人の機械にだけある物を、復元資料に入れるか | 入れる。暗号のまま、9 番の非公開の置き場へ。やるのは Codex（本人の機械の上で）。本人の操作は要らない | 1 台を失うと、試験と全成績が無くなる | 11 章の 4 |
| 8-5 | 線を、どこに置くか | 試験の台帳。記録票は、そこから計算した数を写すだけ | 学習した人が、線を後から動かせないようにする | `tests.json` の `lines` |
| 8-6 | 作業票 423 の線（公開した 24 問）をどうするか | 変えない。下がってはいけない数（`floors`）として残し、採る時は、まだ見ていない試験の線も要る | 公開した試験だけでは、採れる証拠にならない | `tests.json` の `design-hand-24` |
| 8-7 | 公開中の 2 本の、最初の採否の書き方 | `trial`（お試し）。公開は続ける | 公開の承認と、線に届いた事は、別の事である | 記録票の `decision` |
| 8-8 | 無検閲でない土台で作った物 | 研究用だけ | 2026-12-29 の本人の決め（全部無検閲） | 検査の 12 |
| 8-9 | 学習に進んでよいかを、だれが言うか | 機械が `gate` の欄で調べる。0 で終わった時だけ、本人に承認を聞く | 条件の足りない学習の承認を、本人にさせない | 検査の 18、3.2 |
| 8-10 | 設計の札の線は、何で測るか | 仕事の種類と、文ごとの札の両方 | 作業票 423 の線が、その 2 つである | `tests.json` の `design-line` の `lines` |
| 8-11 | 学習しない版を測るために、GPU を借りるか | 借りない。手元の機械で測れない土台は、学習に進めない | 端末の中で動かす Eve の学習なので、土台は手元で動くはずである。測るためのお金を使わない | 3.2 の 4 |
| 8-12 | 意味の重なりを調べていない時 | `null` のまま「調べていない」と書く。`production` では認めない。今ある教材に、後から意味の欄を付けない | 推測で付けた欄で「重なり 0」と言わない | 検査の 16、4.2 |

本人にしかできない事: この設計には無い。GPU を借りる時の承認は、その依頼の時だけの物で、この設計からは頼まない。次の学習を本番に採る時の `decision.by` は、本人が「採る」と言った時だけ「本人」と書く。

## 13. やらない事

- この設計から GPU を借りない。課金しない。
- 今ある点や線を書き換えない。試験の問いを変えない。
- 教材の本文、試験の問いの文、利用者の記録を、記録票と台帳に入れない。
- 本番の重みを入れ替えない（`decision.by` が本人の記録票が無い限り）。
- 画面、設定、D1 の表、端末の中の保存を足さない。利用者に見せる文も増えない。

戻し方: 足すのは、`data/eve-training/` と、道具 2 つと、試験 2 つと、`package.json` の 1 行だけである。消せば元に戻る。公開した記録票は、履歴に残る。だから、入れる前に、検査の 6・13 を必ず通す。

## 14. 数と、変える所

| 数 | 値（候補） | 変える所 |
| --- | --- | --- |
| 字の欄の長さの上限 | 400 字 | `eve-training-check.mjs` の `MAX_TEXT` |
| 線を決める用の試験を、何回まで使うか | 3 回 | 同じ `MAX_LINE_USES` |
| 合格の線（95%・80%）、下がってよい数（8） | 5 章の表 | `tests.json` の `lines`・`maxDrop`・`floors` |
| 新しい試験の問いの数 | 150・操作ごとに 12・60 行 | 4 章の表。作った後は `tests.json` の `count` |
| 重みの置き場所の数 | 2 か所 | `eve-training-check.mjs` の `MIN_WEIGHT_PLACES` |
| 費用の上限 | 依頼ごと | 記録票の `cost.cap` |

## 15. ほかの設計書との関係

| 相手 | 渡す物・使う物 |
| --- | --- |
| [手間の通帳](eve-effort-ledger-20270101.md) | `stage` は、証拠の段の名前を、そのまま使う。学習の価値は、最後はその 2 つの数で見る（8 章） |
| [検算](jev-recompute-20270101.md) | 条件の型を出す学習の採点に、検算の合否を使う。検算の新しい問題も、この台帳の状態と使い道で管理する |
| [続きから頼める](work-continue-20270101.md) | 操作の名前（`DROP`・`RESTORE`・`CLEAR`・`WAIT`・`KEEP`・`ADD`・`EDIT`）は、その 2.2 と同じ。`slice` は `op:` の後に、この名前を書く |
| [端末の中の Eve](eve-on-device-one-20270101.md) | 名札（`data/eve-local-manifest.json`）の `sha256` と、記録票の `weights[].sha256` は同じ値。公開の承認も同じ |
| [失っても戻せる](../products/recovery/design-20270101.md) | 本人の機械にだけある物と、新しい試験の問いを、非公開の置き場へ。控えの種類は `training`。入れるのは、この設計の順 4。秘密の形の式 `scripts/recovery/private-patterns.json` は、あちらの順 1 が作る。こちらが先なら、同じ名前・同じ中身で、こちらの順 1 が作る |
| [学習の入口](eve-learning-gate.md) | 利用者の記録を使う時だけ。条件 C1〜C9 を通った束の番号を `learningBatch` に書く |
