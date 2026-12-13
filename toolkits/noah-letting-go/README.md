# Noah 手放す物を見分ける

本人のパソコンにあるファイルを読み、「今の人生にいらない物」を見分ける Agent です。たとえば、入らなかった大学のサークルのパンフレットを「手放す」に分け、理由を 1 文で書きます。Noah の詳細（`/noah/tools/noah-letting-go`）から、Sky MCP 接続を通して使います。

- 考え方の正本: [docs/noah/letting-go-philosophy.md](../../docs/noah/letting-go-philosophy.md)（8 つの問いと 4 つの分け方）
- 設計の 1 枚: [docs/services/noah-letting-go.md](../../docs/services/noah-letting-go.md)

## 分け方

| 分け | 意味 | Agent がする事 |
| --- | --- | --- |
| 手放す | 今のあなたがいない物（選ばなかった道の資料・過ぎた日の案内・また手に入る物・同じ物の写し） | 本人が選んで承認した物だけ「_手放す候補」へ移す |
| 迷う | 決めきれない物 | 1 つだけ質問する。移さない |
| 残す | あなたが書いた・写っている・今に仕える物 | 何もしない |
| 守る | 税・契約・身分・健康・他の人の物 | 何もしない。AI の答えでも変わらない |
| 未判定 | モデルが無い・中身が読めない | 何もしない |

## できる事

| 道具 | 何をするか | 書き換え |
| --- | --- | --- |
| `letting_go_places` | この PC にある書類・デスクトップ・ダウンロード・iCloud Drive・Google ドライブ・外付けドライブの場所を読む | なし |
| `letting_go_profile` | 判定の土台の「今のわたし」のカードを読む。`card` を渡した時だけ書く | このコンピューターの中のカードだけ |
| `letting_go_scan` | 選んだフォルダの見分けを裏で始める（Sky MCP 接続は 1 回の呼び出しを 60 秒で切るため） | なし |
| `letting_go_scan_status` | 見分けの進み具合を読む。終わっていれば、4 つに分けた一覧と理由を返す | なし |
| `letting_go_move` | 本人が選んだ「手放す」のファイルを、見たフォルダの中の `_手放す候補/<日時>/` へ移す | ファイルを移す（消さない） |
| `letting_go_list_moves` | 移したまとまりの一覧 | なし |
| `letting_go_restore` | 移したまとまりを元の場所へ戻す | ファイルを戻す |

## 守っている事

- **消さない。** 移すだけです。移した記録（`moves.json`）から、いつでも戻せます。30 日たったまとまりは、Noah が「消しますか」と本人に聞きます。消すのは本人です。
- **上書きしない。** 移す先や戻す先に同じ名前があれば、名前を変えるか、戻さずに知らせます。
- **別のディスクへは移さない。** 写してから消すのは「消す」と同じなので、外付けドライブの物はそのドライブの中の候補フォルダへ移します。
- **見た時から変わったファイルは移さない。** 判定の番号（`reportId`）と、大きさ・変えた日時が同じ時だけ移します。
- **雲の上だけにあるファイルは開かない。** iCloud Drive・Google ドライブの、まだ手元に落としていないファイルは、開くとダウンロードが始まるため読みません。名前だけでは手放す候補にしません。
- **中身は外へ出さない。** 判定の既定のモデルは、このコンピューターの中の Ollama（`127.0.0.1`）です。クラウドのモデルは、本人が `allowCloud` を選んだ時だけ使い、その時は抜き出した文（最大 3,000 字）とフォルダの中の場所を送ります。
- **見る場所は、ホームの中のフォルダか外付けドライブだけ。** ホームそのもの・ディスク全体・他の人のホームは見ません。アプリ・ライブラリ・隠しフォルダの中も見ません。

## 使い方

1. 判定のモデルを入れる（一度だけ）。[Ollama](https://ollama.com/) を入れて `ollama pull qwen2.5:7b-instruct`。入れない時は、同じ物の写しとインストーラーだけを見分けます。
2. 配布パック（`/toolkits/sky-mcp-connector.zip`）を開き、「Sky MCP 接続」と「手放す物を見分ける」を起動する（Mac は `.command` をダブルクリック）。
3. Noah の詳細で「このPCを接続」を押し、「今のわたし」を書き、見るフォルダを選ぶ。

端末だけで使う時:

```sh
node letting-go.mjs profile --set card.json          # 今のわたし（下の例）
node letting-go.mjs look ~/Documents ~/Downloads     # 見る（動かさない）
node letting-go.mjs move <判定の番号> <id,id,...>    # 手放す候補へ移す
node letting-go.mjs moves ~/Documents ~/Downloads    # 移したまとまり
node letting-go.mjs restore ~/Documents <まとまり>   # 元に戻す
```

`card.json` の例:

```json
{
  "name": "ノエル",
  "doingNow": ["iOS アプリ開発", "avokado の事業"],
  "livePlans": ["東大文学部の学士入学", "Princeton の M.Arch 出願"],
  "finished": ["慶應の修士（2026年3月修了）", "大学 1 年のサークル選び"],
  "letGoExamples": ["入らなかったサークルのパンフレット"],
  "keepExamples": ["研究のデータ", "家族の写真"]
}
```

## 読める中身

| 種類 | 読み方 | 確かめた所 |
| --- | --- | --- |
| 文字・Markdown・CSV・HTML・メールの保存 | 先頭 96 KB | Linux |
| Word・PowerPoint・Excel・OpenDocument | zip の中の XML | Linux |
| PDF | Mac は PDFKit（最初の 3 ページ）。Linux は `pdftotext` | Linux（Mac は未確認） |
| 画像（写真・スクリーンショット） | Mac の Vision の文字認識（日本語・英語） | 未確認 |
| Pages・Numbers・Keynote | 読まない（名前と日付だけ） | — |

Mac での受入（PDFKit・文字認識・Spotlight の「最後に開いた日」と「ダウンロード元」）はまだです。
