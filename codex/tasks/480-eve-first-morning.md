# 480 — 初めての 1 回と、次の朝

見本から入った人が、最初の成果を受け取り、次の日に開くと、きのうの続きが 1 枚だけ出るようにする。

作成: 2027-01-01（Claude）。2027-01-02 仕上げ。実装する人: Codex。状態: **未着手。設計は仕上げ済み。この票の「足す物」のコードは無い。** 固定の見本（`/eve/try`）は、main にある。

設計の正本: [初めての 1 回と、次の朝 — Eve から入った人が、成果を受け取り、戻って来るまで](../../docs/services/eve-first-morning-20270101.md)。下の「○ 章」は、この設計書の章の番号である。短い版は[04 の書式の 1 枚](../../docs/services/eve-first-morning.md)。入口は[穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 10 番。

**設定は閉じたまま作る。開けるのは本人。** 数字は全部「候補」で、変えるのは本人。この票と設計書が食い違う時は、設計書が正である。

## 1. 何を作るか

固定の見本（`/eve/try`）から入った人が、通常の Eve の画面で最初の成果を受け取り、次の日に開くと、きのうの続きが 1 枚だけ出るようにする。見本から成果までの道の、どこで人が離れたかを、中身を集めずに数える。見本の入口と通常の画面は、今ある物をそのまま使う。

減らす手間は、伝える（何を書けばよいか分からない）と、探す（きのうの続きを探す）である。

## 2. 先に読む物

この順で読む。

1. ルートの `AGENTS.md`。
2. 設計書の冒頭（04 の書式の 10 項目）、0 章（今の状態。見本から成果までの押す所の表）、1 章（考え方）。
3. 10 章（受入 F1〜F32 と、作る順）、12 章（決めた事）、13 章（やらない事・戻し方・ほかの設計書との関係）。
4. 順 1 の前に 5 章（到達の印。5.1〜5.4）と 2.1、4.1（一手の取り出し方）。
5. 順 2 の前に 2 章と 2.2（中国語の文の全部）、2.3（足さない物）。
6. 順 3 の前に 3 章と 4 章（4.1・4.2）、8 章（置き場所と文の一覧。8.1 の失敗の符号）。
7. 順 4 の前に 6 章と 7 章（7.1〜7.7）。
8. 順 5 の前に、[検算](../../docs/services/jev-recompute-20270101.md)の 8 章と[保存した手順](../../docs/services/eve-saved-steps-20270101.md)の 2 章。
9. 順 6 の前に、3.2 と、[勝手に気づく](../../docs/services/eve-quiet-notice-20270101.md)の 6.3。
10. 11 章（数字と、変える所）。

## 3. 先に要る物

- 順 1〜4 は、ほかの設計書を待たない。順 5 と順 6 だけが待つ。
- 順 5 は、順 3 と、[作業票 472（検算）](472-jev-recompute.md)の順 5・[作業票 473（保存した手順）](473-eve-saved-steps.md)の順 3 が main に入った後に作る。
- 順 6 は、順 3 と、[勝手に気づく](../../docs/services/eve-quiet-notice-20270101.md)の 6.3 の道（`source: 'morning'` を受ける所まで）が main に入った後に作る。それまでは、この押す所を作らない。
- 4.2 の順 1（ゲーム制作の作品を開く）は、[ゲーム制作](../../docs/services/eve-game-heart-20270101.md)（[作業票 482](482-eve-game-heart.md)）も main にある時だけつなぐ。つなぐのは、2 つのうち後から main に入る PR である。

## 4. やる事（この順。番号は設計書の 10.2 の「順」と同じ）

**1 つが 1 つの PR である。設定は 2 つとも閉じたまま入れる。** 全部の PR で、入れる前に `npm run verify` を通す。入れた後に、本番で、見本から返事までを 1 回通す（送る文は、固定の見本のまま）。 下の「変えるファイル」「通す試験」「確かめの命令」「終わりの条件」は、設計書の 10.2 の表の字を、そのまま写した。

### 順 1 — 到達の印（5 章）と、選んだ条件の引き渡し（2.1）

- 変えるファイル: ＋`lib/eve-first-marks.ts`、＋`tests/eve-first-marks.test.mjs`、＋`tests/eve-first-try.test.mjs`、`components/eve-public-try.tsx`、`components/noah-engineering-eve.tsx`、`components/eve-browser-work.tsx`、`components/eve-sourced-draft.tsx`、`components/eve-game.tsx`、`tests/fixtures/noah/screen.mjs`（新しい lib を一覧に足すだけ）
- 足す型と関数: `EveFirstMark`・`EveFirstEntry`・`EveFirstEvent`・`EveFirstRow`・`EveKept`（下の 5 章の型）、`localDay`・`daysBetween`・`nextMarks`・`firstStepOf`・`morningOf`、`eveFirst`・`eveFirstBefore`・`eveFirstChoice`・`eveFirstKeep`・`eveFirstMorning`・`eveFirstClose`・`eveFirstUnsent`・`eveFirstShare`。DB `eve-first-marks-v1`。どこで呼ぶかは、下の「どこで付けるか」の表のとおり（検算と保存した手順の行は順 5）。見本の頁は、印の番号と条件の印だけを端末に残す。通信しない。
- 通す試験: F1〜F3・F7〜F10・F17・F19・F20（F1 は今ある `tests/eve-public-try.test.mjs`（変えない）、F2・F3・F17 は `tests/eve-first-try.test.mjs`、F7〜F10・F19・F20 は `tests/eve-first-marks.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-first-marks.test.mjs tests/eve-first-try.test.mjs tests/eve-public-try.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 手元のブラウザで、見本から返事まで進み、印 1〜3 が端末の中にある

### 順 2 — 中国語の見本（2.2）

- 変えるファイル: `lib/eve-public-try.ts`、`components/eve-public-try.tsx`、`app/eve/try/page.tsx`、`components/noah-engineering-eve.tsx`（見本の枠に `locale` を渡す）、`tests/eve-first-try.test.mjs`
- 足す型と関数: `evePublicTrySpec`・`evePublicTryChoice`・`evePublicTryDraft`・`evePublicTryHref` の終わりの引数 `locale: 'ja' | 'zh-CN' = 'ja'`（何も渡さない時の答えは、今と同じ）。`TRY_TEXT: Record<'ja' | 'zh-CN', …>`（日本語は今の文を 1 字も変えずに移す）。`generateMetadata`。通常の画面の見本の枠に `locale` を渡す。中国語の全文は、設計書の 2.2 の 3 つの表を 1 字も変えずに写す。`aria-label` の文も同じ表に入れる。中国語の文は、公開の前に、中国語が読める人か、別の担当が 1 回読んで直す（直したら、設計書の表も直す）。
- 通す試験: F18 と、今ある `tests/eve-public-try.test.mjs` の全部（F18 は `tests/eve-first-try.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-first-try.test.mjs tests/eve-public-try.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 1 の後。390px と 1280px で、はみ出し 0

### 順 3 — 返事の下の 2 つと、次の日の 1 枚（3・4 章）

- 変えるファイル: ＋`components/eve-first-result.tsx`、＋`components/eve-first-result.module.css`、＋`components/eve-morning-card.tsx`、＋`components/eve-morning-card.module.css`、＋`tests/eve-morning-card.test.mjs`、`components/noah-engineering-eve.tsx`、`components/eve-game.tsx`（`restored`）、`lib/eve-chat-api.ts`・`app/api/noah/eve-chat/route.ts`（`first.morning`）、`lib/noah-i18n-engineering-eve.ts`、`.env.example`、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時）
- 足す型と関数: `EveFirstResult`（返事の下の［写す］［これでよい］。設計案には出さない）、次の日の 1 枚の部品（`NoahEngineeringEve` の、`publicTry` の枠と同じ並びで、その上）、`EveGameEntry` と `EveGameStudio` の、あっても無くてもよい `restored?: { target: Target; genre: Genre; spec: GameSpec }`、`GET /api/noah/eve-chat` の返事の `first: { morning?: true }`（開いている時だけ。閉じている時の返事は、今と 1 字も変わらない）。1 枚を出さない時は、4 章の決まりの 1〜10。韓国語・スペイン語・アラビア語の文は、この PR で同じキーに足す。［あしたの朝に知らせる］は、順 6 まで作らない。
- 通す試験: F4〜F6・F14〜F16・F22・F25〜F28・F30（`tests/eve-morning-card.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-morning-card.test.mjs tests/eve-first-marks.test.mjs tests/eve-chat.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 1 の後。端末の日付を 1 日進めて、1 枚が出る

### 順 4 — 数え方と、運営の画面（6・7 章）

- 変えるファイル: ＋`lib/eve-first-count.ts`、＋`lib/eve-first-count-server.ts`、＋`app/api/noah/eve-first/route.ts`、＋`components/eve-first-share.tsx`、＋`tests/eve-first-count.test.mjs`、`app/eve/try/page.tsx`、`components/noah-engineering-eve.tsx`（7.5 の 1 行と、「履歴と設定」の切り替え）、`lib/eve-chat-api.ts`・`app/api/noah/eve-chat/route.ts`（`first.count`）、`lib/noah-i18n-engineering-eve.ts`、`lib/noah-trial-api.ts`、`lib/noah-trial-server.ts`、`components/noah-trial-review.tsx`、`lib/noah-data-inventory.ts`、`.env.example`、`docs/noah/trial-300.md`（7 章に「Eve の数は別」の 1 行）、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時）
- 足す型と関数: 下の「サーバーの側」の表のとおり。`first.count`、7.5 の 1 行（`components/eve-first-share.tsx`）、「履歴と設定」の切り替え。D1 は使わない。migration は無い。韓国語・スペイン語・アラビア語の文は、この PR で同じキーに足す。
- 通す試験: F11〜F13・F21・F23・F24・F31 と、今ある `tests/noah-trial.test.mjs`・`tests/noah-data-inventory.test.mjs` の全部（F11〜F13・F21・F23・F24・F31 は `tests/eve-first-count.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-first-count.test.mjs tests/noah-trial.test.mjs tests/noah-data-inventory.test.mjs tests/eve-chat.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 3 の後。設定を閉じた本番で、口が 404

### 順 5 — 表の人の 1 枚（4 章の 4 つ目）と、検算の結果の印

- 変えるファイル: `components/eve-morning-card.tsx`、`components/noah-engineering-eve.tsx`（［表を置く］で、表を置く所へ移る）、`tests/eve-morning-card.test.mjs`、`components/eve-table-work.tsx`（結果が `pass` で `eveFirst('result')`。［これでよい］［今回だけ］で `eveFirst('adopt')`。［これでよい。次も同じやり方で］で、さらに `eveFirstKeep({ kind: 'table', stepsId, … })`）
- 足す型と関数: `components/eve-table-work.tsx` で、変えるファイルの括弧のとおりに、`eveFirst` と `eveFirstKeep` を呼ぶ。表の人の 1 枚は、`stepsId` の手順が `listSteps` にある時だけ出す。消した手順なら、`eveFirstClose` を呼び、出さない。［表を置く］で、表を置く所へ移る。
- 通す試験: F29（`tests/eve-morning-card.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-morning-card.test.mjs tests/eve-table-work.test.mjs tests/eve-saved-steps-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 3 と、[検算](../../docs/services/jev-recompute-20270101.md)の順 5・[保存した手順](../../docs/services/eve-saved-steps-20270101.md)の順 3 が main に入った後

### 順 6 — ［あしたの朝に知らせる］（3.2）

- 変えるファイル: `components/eve-first-result.tsx`、`lib/eve-first-marks.ts`（定数 `EVE_MORNING_RING_HOUR` を足す）、`tests/eve-morning-card.test.mjs`、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時）
- 足す型と関数: ［あしたの朝に知らせる］を、`EveFirstResult` に足す。`EVE_NOTICE` が開いていて、知らせの道を本人がもう選んでいる時だけ出し、押した時だけ予約する（`EVE_NOTICE` が閉じている時と、道を選んでいない時は、この押す所を出さない。受入 F30）。予約は `source: 'morning'`。鳴らす時刻 `ringAt` は、端末の時刻で次の日の 9:00（`EVE_MORNING_RING_HOUR`）。`expiresAt` は、その 12 時間後。知らせの文（「きのうの続きが、Eve にあります。」）と行き先（`/noah/engineering`）は、[勝手に気づく](../../docs/services/eve-quiet-notice-20270101.md)の 6.3 の表が正である。成果の文は送らない。差し出しの枠には数えない。夜の決まりは守る。
- 通す試験: F32（`tests/eve-morning-card.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-morning-card.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 3 と、[勝手に気づく](../../docs/services/eve-quiet-notice-20270101.md)の 6.3 の道（`source: 'morning'` を受ける所まで）が main に入った後。それまでは、この押す所を作らない

### 全部の順で守る事

- `components/eve-public-try.tsx` が新しい lib を読むので、画面の試験の台に対応を足す。保存が無い試験では、印の関数は何もせずに終わる。今ある試験は書き換えない。

## 5. 守る名前と形

### 12 本で同じにした決まり

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と関数 `phoneSentences` は、`lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う（無ければ、その PR で足す）。
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（この票は F）。作る順は「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。
- 画面の文は、その画面が今使っている辞書に置く。この票は、`lib/noah-i18n-engineering-eve.ts` と、見本の文の `TRY_TEXT`（`components/eve-public-try.tsx`）。

この票に migration は無い。D1 の表は足さない。

### 到達の印（5 章）

| 印 | 印が付く時 |
| --- | --- |
| 1 開いた | 見本の頁か、通常の画面が出た |
| 2 始めた | 見本の条件を選んだ・写した・引き継いだ。または、自分で頼んだ |
| 3 最初の成果 | 成果が出た（Eve の返事、端末の中のファイル、ゲームの自動の試験の合格、検算の合格） |
| 4 採用した | 「これでよい」、写す、保存する、もう一度遊ぶ、のどれか |
| 5 次の日に開いた | 印 4 の次の日（端末の日付）から後に、通常の画面を開いた |
| 6 2 回目の成果 | 印 4 の次の日から後に、もう一度、採用した |
| 7 7 日後も | 印 4 から 7 日以上たって、採用した |
| 8 30 日後も | 印 4 から 30 日以上たって、採用した |

これは、証拠の段（「できた」と言う段）とは別の物である。

### 端末の中の保存と型（5.1）

IndexedDB の新しい DB `eve-first-marks-v1`、版 1。手間の通帳の設定が閉じていても、印は付く。

| store | 鍵 | 中身 |
| --- | --- | --- |
| `marks` | `mark` | `EveFirstRow`（8 行まで） |
| `kept` | `['owner', 'id']` | `EveKept`（次の日の 1 枚のもと。本人ごとに 20 まで。超えたら古い順に消す） |
| `state` | `key` | `{ key: 'entry', value }`・`{ key: 'try-choice', value }`・`{ key: 'before', value: true }`・`{ key: 'share', value: 'seen' \| 'stop' }` |

```ts
export type EveFirstMark = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type EveFirstEntry = 'try-work-note' | 'try-game-idea' | 'game' | 'direct';   // この端末が、最初に入った所。後から変えない
export type EveFirstEvent = 'open-try' | 'open-eve' | 'start' | 'result' | 'adopt';
export type EveFirstRow = {
  mark: EveFirstMark;
  day: string;            // 端末の日付 YYYY-MM-DD
  at: number;             // 時刻（ms）
  sent: boolean;          // 運営へ送る番に入れたか（7 章）。設定が閉じていれば false のまま
};
export type EveKept = {
  owner: string;          // 持ち主の印（ownerScope）
  id: string;             // 返事の番号、ゲームは作った番号、手順は手順の番号
  kind: 'note' | 'reply' | 'game' | 'table';
  title: string;          // 会話・ゲーム・手順の名前。40 字まで
  chatId: string | null;  // もとの会話。ゲームと表は null
  firstStep: string | null;   // 4.1 で取り出した一手
  game: string | null;    // ゲームの設定（4.2 の形の JSON。16,384 字まで）。ゲームなら、いつも書く
  workId: string | null;  // ゲーム制作の GameWork の id。まだ無い時と、EVE_GAME_HEART が閉の時は null
  stepsId: string | null; // 保存した手順の番号
  day: string; at: number;
  shownDays: string[];    // 見せた日。4 つ目からは足さない
  closed: 'pressed' | 'closed' | null;
};
```

`kept` には、本人の仕事の見出しと一手が入る。端末の外へは出さない。

### 計算の関数（5.2）

下は、設計書の写しである。1 字も変えない。

```ts
export const localDay = (now: Date): string =>
  [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
export function daysBetween(from: string, to: string): number {
  const at = (day: string) => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((at(to) - at(from)) / 86_400_000);
}
/** 今ある印と、起きた事から、新しく付ける印を返す。後の印が付く時は、前の印も一緒に付ける。 */
export function nextMarks(have: ReadonlyMap<EveFirstMark, { day: string }>, event: EveFirstEvent, today: string): EveFirstMark[] {
  const add: EveFirstMark[] = [], need = (mark: EveFirstMark) => { if (!have.has(mark) && !add.includes(mark)) add.push(mark); };
  const adopted = have.get(4)?.day, days = adopted ? daysBetween(adopted, today) : 0;
  need(1);
  if (event === 'start' || event === 'result' || event === 'adopt') need(2);
  if (event === 'result' || event === 'adopt') need(3);
  if (event === 'adopt') need(4);
  if (days >= 1 && event !== 'open-try') need(5);
  if (days >= 1 && event === 'adopt') need(6);
  if (days >= 7 && event === 'adopt') need(7);
  if (days >= 30 && event === 'adopt') need(8);
  return add.sort((a, b) => a - b);
}
export function firstStepOf(text: string): string | null;                       // 4.1
/** 次の日の 1 枚。無ければ null。 */
export function morningOf(items: readonly EveKept[], owner: string, today: string): EveKept | null;
```

`morningOf` は、`owner` が同じ・`closed` が `null`・`day` が今日より前・`shownDays` から今日を除いた数が 3 より少ない物の中で、`at` がいちばん新しい物を返す。

### 「最初の一手」の取り出し方（4.1。モデルを呼ばない）

`firstStepOf(text): string | null`（`lib/eve-first-marks.ts`）。上から順に見て、最初に当たった物を使う。

1. 「最初の一手」「第一步」「first step」のどれかがある行で、`：` か `:` の後ろに文があれば、その文。無ければ、次の、空でない行。
2. 行の頭が `1.`・`1)`・`1、`・`①`・`-`・`・`・`•` の、最初の行。
3. 無ければ `null`。

取り出した文は、先頭の印・`**`・`「」` を外し、60 字で切る。`null` の時は、「メモの人」の 1 枚ではなく、「ふつうに相談した人」の 1 枚を出す。分からない物を、一手だと言わない。

### 保存を使う関数（5.2。どれも投げない）

| 関数 | する事 |
| --- | --- |
| `eveFirst(event, entry?)` | 1 つの取引の中で、今の印を読み、`nextMarks` の印を足す。`entry` は、まだ無い時だけ残す |
| `eveFirstBefore(oldestChatAt)` | 印 1 より前の会話があれば `before` を残す（前から使っている端末の印） |
| `eveFirstChoice(value?)` | 2.1 の条件を、書く・読んで消す |
| `eveFirstKeep(item): Promise<boolean>` | `kept` に残す。同じ `id` は置き換える。残せなければ `false`（画面は「この端末には残せません。写して持ち帰ってください」と出す） |
| `eveFirstMorning(owner, now): Promise<EveKept \| null>` | `morningOf` の答えを返し、今日を `shownDays` に足す。1 枚を出せる時だけ呼ぶ（4 章の決まりの 9） |
| `eveFirstClose(owner, id, how)` | もう出さない印を付ける |
| `eveFirstUnsent(): Promise<{ mark, entry }[]>` | 送っていない印を返し、同じ取引で `sent` を真にする（7 章） |
| `eveFirstShare(value?)` | 「見た」「送らない」を、書く・読む |

2 つの画面が同時に開いていても、印は 1 つしか付かない（読む事と書く事を、1 つの取引でするため）。時計が戻っていて `days` が負の時は、印 5〜8 を付けない。

### どこで付けるか（5.3）

| 出来事 | 付ける所 | 呼ぶ物 |
| --- | --- | --- |
| 見本の頁が出た | `EvePublicTry` の最初の `useEffect`。`entryHref` がある時（見本の頁） | `eveFirst('open-try', 'try-' + tryKey)` |
| 見本の条件を選んだ | 同、条件の押す所の `onClick` | `eveFirst('start', …)`、`eveFirstChoice({ try, choice })` |
| 見本の文を変えた・写した | 同、`editedFieldChanged`、`copyText` の成功（依頼文の時だけ） | `eveFirst('start', …)` |
| 通常の画面が出た | `NoahEngineeringEve` の、会話を読み終えた所（`setChat(initial)` の直後）。`buildHome` の時だけ | `eveFirst('open-eve', 入口)`、`eveFirstBefore(いちばん古い会話の時刻)` |
| 引き継いだ | `EvePublicTry` の `handoff` が成功した時 | `eveFirst('start')` |
| 相談例を押した | `examples` の押す所 | `eveFirst('start')` |
| 自分で頼んだ | `send`（発言を保存した後。`auto` の時も）・`sendInside`・`sendToPc` の、保存の後 | `eveFirst('start')` |
| Eve の返事が来た | `send` が `{ message }` を返す所（つないだほかのモデルの返事も）・`sendInside` の返事の保存の後・`sendToPc` の保存の後 | `eveFirst('result')` |
| 端末の中のファイルができた | `EveBrowserWork` の `execute`。`output.files` に、実行記録のほかの物がある時だけ | `eveFirst('result')` |
| ゲームができた | `EveGameStudio` の `build`。`setTrials(result)` の後 | 始めに `eveFirst('start')`、できた時に `eveFirst('result')` |
| 検算に通った | [検算](../../docs/services/jev-recompute-20270101.md)の結果の画面 `components/eve-table-work.tsx`（入った後。作る順の 5） | `eveFirst('result')` |
| 検算の結果を採用した | 同じ部品の［これでよい］［今回だけ］（入った後。作る順の 5） | `eveFirst('adopt')` |
| 返事を写した・これでよい | `EveFirstResult`（3.1）、`EveSourcedDraftView` の［写す］ | `eveFirst('adopt')`、`eveFirstKeep(…)`（`EveFirstResult` だけ） |
| ファイルを保存した | `EveBrowserWork` の `Results` の［保存する］ | `eveFirst('adopt')` |
| 設計案を下書きに保存した | `savePlan` の成功 | `eveFirst('adopt')` |
| ゲームを受け取った | `EveGameStudio` の `download` の成功、［もう一度遊ぶ］（`built` がある時） | `eveFirst('adopt')`、`eveFirstKeep({ kind: 'game', … })` |
| 手順を覚えた | [保存した手順](../../docs/services/eve-saved-steps-20270101.md)の［これでよい。次も同じやり方で］（入った後） | `eveFirst('adopt')`、`eveFirstKeep({ kind: 'table', … })` |

- 通常の画面の入口の決め方: URL に見本のキーがあれば `try-…`、`game=1` があれば `game`、どちらも無ければ `direct`。見本の頁で先に付いた入口は、変えない。
- `EvePublicTry` は通常の画面にも出る。その時は `open-try` を呼ばない（通常の画面が `open-eve` を呼ぶため）。
- 印は、設定に関係なく、いつも端末の中に付ける。画面には何も出ない。

### 残すゲームの形（4.2）

```ts
JSON.stringify({ format: 'eve-game/1', target, genre, title: spec.title, spec })   // target と genre は、作った時に選んでいた物
```

［遊ぶ］の順: ① `EVE_GAME_HEART` が開いていて、`kept.workId` の作品が `eve-game-works-v1` にあれば、それを開く（ゲーム制作の `openKeptGame(owner, kept, heart)`。main に入る前は ② だけ）。② 無ければ `kept.game` を読み、`genre` と `target` が `genreKeys`・`targetKeys` にあるかを見て、`restoreEveSpec` で `spec` を戻し、`restored` で開く。③ 読めなければ `first-game-broken`。作り直しも、モデルの呼び出しもしない。

### サーバーの側（7.6）

| ファイル | 足す物 |
| --- | --- |
| `lib/eve-first-count.ts`（新） | 型と計算だけ。`parseEveFirstSignal(body)`（鍵が `mark`・`entry` の 2 つだけで、`mark` が 1〜8、`entry` が 4 つのどれかの時だけ通す。0 は断る）、`emptyEveFirstDay(date)`、`readEveFirstDay(text, date)`、`addEveFirst(day, signal)`、`eveFirstReport(days, total)`、`biggestDrop(row)` |
| `lib/eve-first-count-server.ts`（新） | `recordEveFirst(bucket, signal, now)`（日の JSON と、合計の JSON の 2 つに足す。ぶつかったら 3 回まで読み直す）、`recordEveTryOpen(key)`、`createEveFirstApi({ bucket, open, now, waitUntil })`、`loadEveFirstReport(bucket, now)` |
| `app/api/noah/eve-first/route.ts`（新） | `POST` だけ。設定が閉じていれば 404。本文は 200 バイトまで。同じサイトからだけ（`sec-fetch-site` か `origin`）。返事は 204 |
| `lib/noah-trial-api.ts` | `GET ?state=1` の返事に、設定が開いている時だけ `eve` を足す。閉じている時の返事は、今と同じ |
| `lib/noah-data-inventory.ts` | 集めているデータの台帳に 1 行。`source` は今ある「ホームの数」、`id` は `eve-first`、項目は「Eve から入った端末の、到達の印の数」、`consent` は偽、置き場所は下の鍵の頭、消える日は「消す日は、まだ決まっていません（1 日ごとの数が残ります）」 |

```ts
// R2 の鍵: eve/first-counts/v1/<日本時間の YYYY-MM-DD>.json と eve/first-counts/v1/total.json
export type EveFirstDay = {
  version: 1;
  date: string;                                                          // total.json は 'total'
  marks: Record<EveFirstEntry, Record<'0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8', number>>;
};
```

送る中身は `{ "mark": 4, "entry": "try-work-note" }` の 2 つの鍵だけ。`credentials: 'omit'`。同じ印は 2 回送らない。送り直さない。前から使っている端末（`before`）は送らない。見本の頁からは何も送らない。見本の頁を返した回数は、`app/eve/try/page.tsx` の `recordEveTryOpen(tryKey)`（`waitUntil` の中。印の番号は 0。`EVE_FIRST_COUNT` が閉の時は数えない）。1 行が画面に出てから 10 秒たつまでは、何も送らない。

### 設定（7.7）

| 名前 | 既定 | 開ける人 | 開けると変わる事 |
| --- | --- | --- | --- |
| `EVE_FIRST_MORNING` | 閉 | 本人 | 3 章の 2 つの押す所と、4 章の次の日の 1 枚が出る。値は `on`（全員）・`operator`・`owner-v1:…`（今ある `readNoahSetting` の形） |
| `EVE_FIRST_COUNT` | 閉 | 本人 | 7.5 の 1 行が出て、数を送る。見本の頁の回数を数える。運営の画面に表が出る。値は `on` だけ |

### 失敗の符号（8.1）

| 符号 | 意味 | 本人に見せる文 | 次の一手 |
| --- | --- | --- | --- |
| `first-no-store` | 端末の保存が使えない | この端末には残せません。写して持ち帰ってください。 | 写す |
| `first-chat-gone` | もとの会話が無い | （出さない） | 新しい相談に、同じ文を入れる |
| `first-draft-kept` | 入力欄に文があった | 入力欄に文があるので、そのまま残しました。 | 自分で送るか、消してから押す |
| `first-game-broken` | 残したゲームの設定が読めない | このゲームは開けませんでした。新しく作れます。 | その 1 枚を閉じ、ゲーム制作の最初を開く |
| `first-count-closed` | 設定が閉じている（404） | （出さない） | 何もしない |
| `first-count-failed` | 送れなかった | （出さない） | 送り直さない |
| `first-share-off` | 共有の窓が無い | リンクを写しました。 | 自分で貼る |

### 画面の文のキー（8 章）

足す先は `lib/noah-i18n-engineering-eve.ts`（キーは日本語。英語・中国語・韓国語・スペイン語・アラビア語の順）。英語と中国語は、次の表のとおりに入れる。韓国語・スペイン語・アラビア語は、Codex が順 3 と順 4 の PR の中で、同じキーに足す。`写す`・`閉じる` のように、ほかの辞書にもうあるキーは、足さずに使う。運営の画面は日本語だけ。

| キー（日本語） | 英語 | 中国語 |
| --- | --- | --- |
| 写す | Copy | 复制 |
| これでよい | This works | 就这样 |
| この端末に残しました。あした開くと、続きから始められます。 | Saved on this device. Open Eve tomorrow to continue. | 已保存在本机。明天打开就能继续。 |
| この端末には残せません。写して持ち帰ってください。 | This device cannot save it. Copy it to keep it. | 本机无法保存。请复制后带走。 |
| 自分に送る | Send to myself | 发送给自己 |
| Eve の続き | Continue with Eve | 继续使用 Eve |
| あしたの朝に知らせる | Tell me tomorrow morning | 明天早上提醒我 |
| リンクを写しました。 | Link copied. | 已复制链接。 |
| ブラウザのメニューから「ホーム画面に追加」を選びます。 | In the browser menu, choose “Add to Home screen”. | 在浏览器菜单中选择“添加到主屏幕”。 |
| きのうの続き | Continue from last time | 接着上次继续 |
| きのうの最初の一手は「{step}」でした。できましたか？ | Your first step was “{step}”. Did you do it? | 上次的第一步是“{step}”。完成了吗？ |
| 前の続き | Continue from last time | 接着上次继续 |
| 前の最初の一手は「{step}」でした。できましたか？ | Your first step was “{step}”. Did you do it? | 上次的第一步是“{step}”。完成了吗？ |
| 「{title}」の続きから話せます。 | You can continue “{title}”. | 可以从“{title}”继续。 |
| 「{title}」を、もう一回遊べます。 | You can play “{title}” again. | 可以再玩一次“{title}”。 |
| このゲームは開けませんでした。新しく作れます。 | This game could not be opened. You can make a new one. | 无法打开这个游戏。可以重新制作。 |
| 「{title}」を覚えています。同じ形の表を置けば、頼まなくても出します。 | Eve remembers “{title}”. Drop a table of the same shape to get the result. | Eve 记住了“{title}”。放入同样格式的表格就会直接给出结果。 |
| できた | Done | 完成了 |
| まだ | Not yet | 还没有 |
| 続きから話す | Continue | 继续对话 |
| 遊ぶ | Play | 开始玩 |
| 表を置く | Add a table | 放入表格 |
| 閉じる | Close | 关闭 |
| 「{step}」ができました。次の一手を、1 つだけ決めてください。 | I finished “{step}”. Decide just one next step. | 我完成了“{step}”。请只决定一个下一步。 |
| 「{step}」は、まだできていません。同じ目的のまま、5 分でできる小さい形にしてください。 | I have not done “{step}” yet. Make it a smaller step that takes 5 minutes, with the same goal. | 我还没有完成“{step}”。请保持同样的目的，改成5分钟能完成的小步骤。 |
| 入力欄に文があるので、そのまま残しました。 | Your text is still there, so nothing was added. | 输入框中已有内容，因此保持不变。 |
| この端末でどこまで進んだかの数だけを、運営に送ります（書いた中身は送りません）。 | Only how far this device got is counted and sent. Nothing you write is sent. | 只会发送本机进行到哪一步的计数，不会发送你写的内容。 |
| 送らない | Do not send | 不发送 |
| 送りません。 | Nothing will be sent. | 不会发送。 |

「きのう」は、見出しの呼び名である。1 日前だけ「きのうの続き」「きのうの最初の一手は」。2 日より前は「前の続き」「前の最初の一手は」。見本の中国語の文（`TRY_TEXT` と見本の中身）は、設計書の 2.2 の表が正である。

### 数字（11 章。全部、候補）

| 数字 | 値（候補） | 変える所 |
| --- | --- | --- |
| 見せて押されなければ、もう出さない日数 | 3 | `EVE_MORNING_DAYS`（`lib/eve-first-marks.ts`） |
| 朝の知らせを鳴らす時刻 | 次の日の 9:00（端末の時刻） | `EVE_MORNING_RING_HOUR`（同） |
| 残す成果の数 | 本人ごとに 20 | `EVE_KEPT_MAX`（同） |
| 一手の長さ・題の長さ | 60 字・40 字 | `firstStepOf`・`eveFirstKeep`（同） |
| 7 日後・30 日後 | 7・30 | `nextMarks`（同） |
| 送り始めるまでの秒 | 10 | `EVE_FIRST_SHARE_WAIT_MS`（`components/eve-first-share.tsx`） |
| 少ない数を隠す線 | 5 より少ない | `NOAH_TRIAL_MIN_PEOPLE`（`lib/noah-trial.ts`。今ある） |
| 「いちばん離れた所」を出す分母 | 30 | `EVE_FIRST_DROP_MIN`（`lib/eve-first-count.ts`） |
| 運営の画面の日数 | 直近 14 日と、合計 | `loadEveFirstReport` |
| 目安（つなぐ 9 割・成果 5 割・次の日 2 割） | 今のまま | `NOAH_TRIAL`（`lib/noah-shelf.ts`。今ある） |

## 6. 決めた事

設計書の 12 章の表の番号と同じである。2027-01-02、本人の一任で、Claude が決めた。本人は、いつでも変えられる。

1. 到達の印の数の送りは、閉じたまま作る。開けるのは本人。
2. 「次の日」は、端末の日付で数える。
3. Eve から入った人は、300 人に足さない。並べて出す。
4. 最初の見本は、今ある 2 つ（仕事のメモ・小さなゲーム）を正とする。表は、今は足さない。
5. 登録なしの 1 分で渡すのは、見本まで。本当の成果は、通常の画面で。
6. 2 つの入口は、配るリンクで分けて比べる。くじと組の番号は使わない。
7. iPhone では「ホーム画面に置く」を出さない。［自分に送る］だけ。
8. ［できた］を押しても、自動で送らない。入力欄に入れるまで。
9. 見本の頁からは、数を送らない。頁を返した回数を、サーバーが数える。
10. 数の置き場は、R2 の JSON。D1 の表は足さない。
11. 中国語の文は、2 つの見本だけに足す。
12. 次の日の 1 枚は、本人が［写す］か［これでよい］を押した物だけに出す。
13. 残したゲームは、いつも自分の `kept.game` を書く。ゲーム制作の作品（`workId`）があれば、そちらを先に開く。
14. 朝の知らせは、知らせの道を本人がもう選んでいる時だけ差し出す。押した時だけ予約する。

本人にしかできない事は、無い。設定を開けるかどうかは、作った後に、本人がいつでも決められる。

## 7. やらない事

- 登録なしで実行する新しい道を作らない。見本の頁で、送信・実行・外部の操作をしない。
- 最初の成果の前に、登録・モデルの受け取り・説明を求めない。
- 表の見本を、今は足さない。見本のキーは 2 つのまま（`EVE_PUBLIC_TRY_KEYS`）。
- 外の計測の道具を入れない。中身を集めない。端末に番号を付けない。
- 見本から、課金や登録へ勝手に進めない。
- 知らせで、初めての人を呼び戻さない。
- 300 人の数え方と、到達の確定を変えない。
- R2 の数を消すのは、本人の許しを得てから。
- 今ある試験を書き換えない。消さない。

## 8. 終わりの条件

- 受入 F1〜F32 の全部が、期待どおりになる（場面と期待の値は、設計書の 10.1 の表）。
- 今ある試験（`tests/eve-public-try.test.mjs`・`tests/noah-trial.test.mjs`・`tests/noah-data-inventory.test.mjs` を含む）が、変えずに全部通る。
- `npm run verify`・`npm run typecheck`・`npm run noah:design:check` が通る。
- 390px と 1280px で、はみ出し 0。押す所は 44px 以上。強い色の押す所は 1 画面に 1 つ。
- 設定 `EVE_FIRST_MORNING` と `EVE_FIRST_COUNT` が閉じている。閉の時は、返事の下の 2 つも、次の日の 1 枚も出ず、送った数 0、口は 404。
- 冒頭の「Jevの合格条件」の 0 が、全部守られている: 見本の入口から、依頼の送信・実行・外部の操作をした数 0。見本を見るだけの人に、登録・ログイン・モデルの受け取りを求めた数 0。本人の操作なしに、依頼を送った数 0、課金・登録へ進めた数 0。数える知らせに、依頼の文・名前・端末の番号が入った数 0。同じ端末の同じ到達の印を 2 回送った数 0。設定が閉じている時に送った数 0。「送らない」を押した後に送った数 0。きのうの成果が端末にあるのに、次の日に出なかった数 0。書きかけの文を上書きした数 0。
- この票の終わりは、コードが main にある、まで。本番で本人が見た時に「できた」と言う。

## 9. 記録

- `CHANGELOG.md` の先頭に、`## YYYY-MM-DD` の下へ 1 行。
- `codex/tasks/00-index.md` の 480 の行に、✅ と PR の番号。
- `docs/products/eve.md` の「新しい記録」の節の先頭に、日付付きで 1 行。300 人の表に列を足す順 4 は、`docs/noah/trial-300.md` の 7 章にも 1 行（順 4 の変えるファイル）。
- 実装で中身が変わった時は、[04 の書式の 1 枚](../../docs/services/eve-first-morning.md)も、同じ PR で直す。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` に 1 行を足し、`node scripts/spec-timeline.mjs add` で点を足して `npm run timeline:sync`。
- 画面や流れを変える PR は、本文に「本人の手間の前と後」を書く（[理念の物差し](../../docs/services/eve-effort-ledger-20270101.md)の 2.7）。
- 証拠のない「完了」「公開」は書かない。「できた」「使える」は、証拠の段の名前で書く。
