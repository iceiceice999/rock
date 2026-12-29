# 416 — 最新の main を本番へ出し、できている機能を、運営の本人だけに開ける

- 作成: 2026-12-28（Claude）。実装する人: Codex（Mac）。
- もとの指示: 本人（2026-12-28 01:32）。作ってあるのに閉じている機能を、今すぐ自分で使える状態にする。
- 先に読む物: この 1 枚 → [公開の手順 411](411-publish-main-to-production.md) の 3 章と 5 章 → [設定ごとの要る物](../../docs/release-20261227.md) の 7 章の表。

## 1. 守る線

1. 開ける値は、下の表のとおり。表に無い設定は開けない。
2. `operator` と書いた設定は、必ず `operator` にする。`on` にしない（ほかの人に開くため）。
3. 決済・書類の箱・給付・定期便・売り買い・公開データ・こどもの Ark は開けない（4 章）。
4. 鍵は Mac の上で `openssl rand -hex 32` で作り、本番の秘密の置き場所にだけ入れる。値を、チャット・ログ・PR・ファイルに書かない。前からある鍵は替えない（替えると、前の記録が読めなくなる）。
5. 外への応募・投稿・申込・送信をしない。同意の印と「始める」は、本人が押す。
6. 失敗したら、その設定だけを消して閉じ、理由を 6 章に書く。残りは続ける。

## 2. 順番

1. main の検査が全部成功した commit を選び、411 の手順で公開する。PR #478（0146・0147）を含む事。
2. 公開した版で `npm run noah:prod:check -- https://avoado.si --out=<Git の外の dir>` を実行する。
3. 本番の表の一覧を見る。`noah_hand_devices` と `noah_hand_dispatches` がある事を確かめる。無ければ `NOAH_HANDS`・`NOAH_DOVE`・`NOAH_DOVE_SCORING` は開けない。
4. 運営の一覧（`NOAH_REVIEWER_USER_IDS`・`NOAH_REVIEWER_OWNER_SCOPES`）に、本人だけが入っている事を、人数だけで確かめる。ほかの人が入っていたら、`operator` の代わりに本人の印（`owner-v1:…`）を使う。
5. 3 章の表を、上の行から 1 つずつ開ける。1 つごとに、下の 5 章の 2 つを確かめる。

## 3. 開ける設定

| 順 | 設定 | 値 | 鍵 | 本人にできるようになる事 |
| --- | --- | --- | --- | --- |
| 1 | `NOAH_WORK_SHARE_PUBLIC_READ` | `true` | — | 仕事の公開の読み口（本人が 2026-12-27 に承認） |
| 2 | `NOAH_LINK_USE_STATS` | `on` | — | リンクのページの「使われた数」 |
| 3 | `NOAH_DETAIL_EXPORT` | `on` | — | 自分のデータをファイルで保存 |
| 4 | `NOAH_REWARD_LENS` | `operator` | — | 稼ぎ方の「見方」を選ぶ |
| 5 | `NOAH_CHARACTERS` | `operator` | — | たまごと着せ替え。先に表 0082 がある事を見る |
| 6 | `EVE_MAKE_ONE_TAP` | `operator` | — | 探して無い時に、1 回押して作る |
| 7 | `NOAH_BUNSHIN` | `operator` | `NOAH_BUNSHIN_KEY` | 分身の 1 段目（予想だけ。代わりに答えない） |
| 8 | `NOAH_STANDING` | `operator` | `NOAH_STANDING_KEY` | 続けて任せる |
| 9 | `NOAH_HANDS`・`NOAH_DOVE` | `on` | `NOAH_HANDS_KEY` | 仕事を探す・応募の文を作る。8 の範囲の中だけで開く |
| 10 | `EVE_EARN_PHRASE` | `operator` | — | 「稼ぎたい」で、稼ぎ方が出る |
| 11 | `EVE_EARN_ENGINE`・`EVE_EARN_BUTTON` | `operator`・本人の印 1 つ | — | 稼ぐボタン。PR #487 の中身は、2026-12-28 に PR #495 で main に入った。**その版を公開した後だけ** |

`NOAH_CREATE`（仕事を作る Agent）は、計画と画像の口がまだ無い。開けても「準備中」になる。作業票 415 の束 4 の 7 番が入ってから開ける。

## 4. 今は開けない物と、理由

| 設定 | 理由 |
| --- | --- |
| `NOAH_TRUST` | 開けた時の最初の答えが「たずねる」になり、稼ぐ運転が 1 回ごとに止まる。稼ぐ運転が 1 周した後に開ける |
| `NOAH_ERA_SPLIT` | eSIM の無い人の画面が、全部昭和になる。本人が切り替えの時期を決める |
| `NOAH_GENE_MERGE`・`NOAH_AGENT_BIRTHS` | 生まれの記録は消せない。名義とお金の分け方を、本人が先に決める |
| `NOAH_AKIRA`・`NOAH_SUPPORT`・`NOAH_TEIKIBIN`・`NOAH_MARKET_PHASE`・`NOAH_FORECAST_PRIZES`・`NOAH_REFERRAL` | お金が動く。決済の会社・税理士・弁護士の答えが先 |
| `NOAH_IDENTITY_SEAL`・`NOAH_BENEFIT_FINDER`・`NOAH_OPEN_DATA`・`NOAH_ARK_CHILDREN` | 書類・給付・公開データ・こどもの情報。専門家の答えと、残りの作業が先 |
| `NOAH_SNS_POSTS` | 投稿の口を公式に確かめた SNS が 0。審査の申請は本人がする |

## 5. 1 つ開けるごとの確かめ

1. サインインなしで、その入口へ GET を送る。`operator` の設定は、今までどおり `{"open":false}` か 404 が返る。
2. 本人の Mac のサインインした画面で、その入口が開いて見える。誤りの表示が 0。

## 6. 結果（Codex が書く）

- 公開した版・main の SHA・時刻:
- 開けた設定と時刻（鍵の値は書かない）:
- 開けられなかった設定と理由:
- 本人が開く住所と、押す順番:
