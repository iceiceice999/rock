# Noah 手放す物を見分ける（版 1.1）

本人のパソコンにあるファイルを読み、「今の人生にいらない物」を見分ける Agent です。たとえば、入らなかった大学のサークルのパンフレットを「手放す」に分け、理由を 1 文で書きます。Noah の詳細（`/noah/tools/noah-letting-go`）から、Sky MCP 接続を通して使います。**ファイルの中身は、この PC の外へ出ません。** 判定の AI は、この PC の中の Ollama（Gemma 4）だけです。

- 考え方の正本: [docs/noah/letting-go-philosophy.md](../../docs/noah/letting-go-philosophy.md)（8 つの問い・4 つの分け方・仏教で考え直す・部屋の物）
- 設計の 1 枚: [docs/services/noah-letting-go.md](../../docs/services/noah-letting-go.md)
- 作業票: [277（完成品にする）](../../codex/tasks/277-noah-letting-go-complete.md)、[278（Mac で確かめる）](../../codex/tasks/278-noah-letting-go-mac-acceptance.md)

## 使い方（1 回のダブルクリック）

1. Noah の詳細から配布パック（`/toolkits/sky-mcp-connector.zip`）を保存して開く。
2. 「Noah 手放す物を見分ける.command」をダブルクリックする。次を順に行い、1 行ずつ日本語で知らせます。
   - Node.js の版を見る（20 以上）。無ければ入れ方を出す。
   - Sky MCP 接続が動いていなければ、同じパックの物を起動する。
   - Ollama が止まっていれば起こす（Mac で入っている時）。入っていなければ入れ方を出す（勝手に入れない）。
   - この PC に合う判定の AI（下の表）が入っていなければ、「入れますか？ [Y/n]」と聞く。
   - Agent を起動し、ブラウザで Noah の詳細を開く。
3. ページで「このPCを接続」を押し、「今のわたし」を書いて、見る場所を選んで「見分ける」を押す。結果は来た順に増え、いつでも止められます。
4. 迷う物に答え（今もつながっている・役目は終わった・まだ決めない）、手放す物を選んで「移す」を承認する。移す前に、お別れのことばが出ます。

終わる時は、.command の窓で Ctrl+C を押します。止めるのは、この窓が起こした接続と Agent だけです（Ollama は止めません）。

| PC のメモリー | 判定の AI | 大きさ |
| --- | --- | --- |
| 30 GB 以上 | `gemma4:26b` | 約 18 GB |
| 15 GB 以上 | `gemma4:12b` | 約 8 GB |
| 7 GB 以上 | `gemma4:e4b` | 約 6.6 GB |
| それ未満 | `gemma4:e2b` | 約 4.6 GB |

入っている中で、この PC に合う一番上の物を使います。ページで、入っている別の AI を選ぶ事もできます。

## 分け方

| 分け | 意味 | Agent がする事 |
| --- | --- | --- |
| 手放す | 今のあなたがいない物（選ばなかった道の資料・過ぎた日の案内・また手に入る物・同じ物の写し） | 本人が選んで承認した物だけ「_手放す候補」へ移す |
| 迷う | 決めきれない物 | 1 つだけ質問する。本人が三択で決める。移さない |
| 残す | あなたが書いた・写っている・今に仕える物 | 何もしない（本人は「これは手放す」にできる） |
| 守る | 税・契約・身分・健康・他の人の物 | 何もしない。AI の答えでも、本人の決めでも、Agent は移さない |
| 未判定 | AI が無い・中身が読めない | 何もしない |

## できる事

| 道具 | 何をするか | 書き換え |
| --- | --- | --- |
| `letting_go_doctor` | この PC でできる事（Ollama・選ばれる AI・文字と絵の読み取り・Spotlight・AI への 1 問）を、小さい見本で調べる | なし |
| `letting_go_places` | 書類・デスクトップ・ダウンロード・iCloud Drive・Google ドライブ・外付けドライブの場所を読む | なし |
| `letting_go_profile` | 「今のわたし」のカードを読む。`card` を渡した時だけ書く | この PC の中のカードだけ |
| `letting_go_scan` | 見分けを裏で始める（`model`: `auto`・`ollama:<名前>`・`none`）。合う AI が無ければ始めずに知らせる | なし |
| `letting_go_scan_status` | 進み具合と、`since` 番目から後の結果（100 件まで・400,000 バイト未満） | なし |
| `letting_go_scan_cancel` | 見分けを止め、見終えた分で判定を保存する | なし |
| `letting_go_report` | 保存した判定を 100 件ずつ読む | なし |
| `letting_go_decide` | 1 件を残す・手放す・まだ決めないに決める。新しい判定の番号を返す | 判定と、本人の決めの記録 |
| `letting_go_preview` | 1 ページ目の小さい絵（360 px・60,000 バイトまで） | なし |
| `letting_go_reveal` | 判定にある 1 件、または移したまとまりを Finder で開く | なし |
| `letting_go_move` | 手放すのファイルを `_手放す候補/<日付_時刻>/` へ移す。お別れのことばを `moves.json` に残す | ファイルを移す（消さない） |
| `letting_go_list_moves` | 移したまとまりの一覧 | なし |
| `letting_go_restore` | 移したまとまりを元の場所へ戻す | ファイルを戻す |
| `letting_go_thing_look` | 部屋の物の写真を、PC の中の AI に見せ、1 つ質問する | なし（守る物はメモに残す） |
| `letting_go_thing_answer` | 質問への答えから分け、「手放す物のメモ」に残す | メモ |
| `letting_go_thing_decide`・`letting_go_things`・`letting_go_thing_done` | 迷う物を決める・メモを読む・済みの印を付ける | メモ |

## 守っている事

- **中身は外へ出さない。** 判定の AI は、この PC の中の Ollama（`127.0.0.1`）だけです。クラウドの AI を選ぶ道はありません。これは設定ではなく、この Agent の約束です。Ollama には、手元から Ollama の会社の計算機へ中継する「クラウドのモデル」（名前の終わりが `cloud` の物など）もあります。この Agent は、それを AI の一覧に出さず、名前で選ばれても断ります。Ollama が、その AI について答えない時も、この PC の中の物と確かめられないので、ファイルを送りません。試験が、要求の行き先と、`fetch` を呼ぶファイル（`model.mjs` と `start.mjs` だけ）を確かめます。
- **消さない。** 移すだけです。移した記録（`moves.json`）から、いつでも戻せます。30 日たったまとまりは、Noah が「消しますか」と本人に聞きます。消すのは本人です。Agent が消すのは、自分の作業フォルダ（`~/.noah-letting-go/tmp/`）の中で自分が作った絵だけです。
- **上書きしない。別のディスクへは移さない。見た時から変わったファイルは移さない。**
- **雲の上だけにあるファイルは開かない。** 名前だけでは手放す候補にしません。件数を画面で知らせます。
- **まとまりの中へ入らない。** git・Xcode・Obsidian・Node などのプロジェクトや保管庫は 1 つの物として残し、中を見ません。
- **理由の文とお別れのことばは、決まった型から作る。** AI に書かせません。AI の抜き書きは、中身に本当にある時だけ見せます。
- **見る場所は、ホームの中のフォルダか外付けドライブだけ。**

## 端末だけで使う時

```sh
node start.mjs                                       # .command と同じ（接続・Ollama・Agent・ブラウザ）
node letting-go.mjs doctor                           # この PC でできる事
node letting-go.mjs profile --set card.json          # 今のわたし
node letting-go.mjs look ~/Documents ~/Downloads     # 見る（動かさない。--model auto|ollama:<名前>|none）
node letting-go.mjs look ~/Downloads --counts        # 件数だけ（名前・理由・決め手・問いを出さない。手伝う人が使う）
node letting-go.mjs move <判定の番号> <id,id,...>    # 手放す候補へ移す
node letting-go.mjs moves ~/Documents ~/Downloads    # 移したまとまり
node letting-go.mjs restore ~/Documents <まとまり>   # 元に戻す
node letting-go.mjs bench [--model gemma4:12b]       # 評価の組（eval/cases.json の 40 件）で AI を測る
```

## 読める中身

| 種類 | 文字 | 1 ページ目の絵（画像を読める AI に添える） | 確かめた所 |
| --- | --- | --- | --- |
| 文字・Markdown・CSV・HTML・メールの保存 | 先頭 96 KB | Mac の Quick Look | 文字は Linux。絵は Mac 未確認 |
| Word・PowerPoint・Excel・OpenDocument | zip の中の XML | Mac の Quick Look | 文字は Linux。絵は Mac 未確認 |
| PDF | Mac は PDFKit（最初の 3 ページ）。Linux は `pdftotext` | Mac は Quick Look、Linux は `pdftoppm` | Linux。Mac 未確認 |
| 画像（写真・スクリーンショット） | 画像を読めない AI の時だけ、Mac の文字認識 | 画像そのもの（Mac は Quick Look で縮める） | Linux（jpg・png）。Mac 未確認 |
| Pages・Numbers・Keynote | 読まない | Mac の Quick Look | 未確認 |

Mac での受入（作業票 278）はまだです。
