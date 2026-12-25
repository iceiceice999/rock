# Sky300

[原一覧の固定版](https://github.com/Moh4696/300-free-resource-websites/tree/aaf4073d79629be8f356879fcbfffde14ec34579)の19分類、300件を元の順序で[調査台帳](catalog.json)に記録した。2026年12月25日時点。サービス名、用途、提供方法、商用条件、自動操作の範囲、根拠のURLを照合できる。各社の契約条件やプランは変更されるため、導入前に対象の利用規約を再確認する。

## 使い方

1. Node.js 22.13以上で[PC用Connector](../README.md)を起動する。macOSでは配布パックの `Sky MCP接続.command` を開く。開発時はリポジトリのルートで `npm run mcp:connector` を使う。
2. Skyの「MCP → 導入・接続」から Sky300 を接続する。操作ごとに引数を確認して承認する。
3. `sky300_find` に `{"query":"アイコン","mode":"local"}` を渡す。サービス名、番号、用途でも検索できる。最大3件。続きは `next` を `offset` に指定する。既定の `local` はこのパックで使える24件、`api` は提供ありの調査結果、`review` は調査用。権利上の懸念で除いた2件はどの検索にも出さない。
4. [Eve用のプロンプトと例](eve-prompt.md)を参照。自分用Agentに依頼と `eveInput` を一緒に渡す。自分用Agentは台帳を自動取得しない。Eveとの相談では、依頼に「Sky300」と書いた時だけ、番号・サービス名・用途が合う候補を最大3件、サーバーが台帳から添える。サインインした人は `GET /api/sky/sky300?q=アイコン` でも同じ台帳を読める（`mode` と `offset` は `sky300_find` と同じ。既定は `review`）。どちらも読むだけで、上の操作は呼べない。クラウドに渡す場合は公開できる入力に限る。推奨だけでは実行されない。

## 判定の範囲

- API「あり」は公式の呼び出し手段があるもの。フィード、MCP、機能や契約先を限定した提供を含む。SDK・CLI、公開コード・データは別記。「公開提供なし」は対象用途に限定する。資料に記載が見つからない場合や裏付けが弱い場合は「未確認」とした。
- 商用は各行の用途を対象にした。成果物、再配布、画面、外部向けの代行サービスで条件が異なる。契約・許可を要するものは手続きなしで使わない。
- 自動操作「指定API内」は提供元の指定方法に限る。画面の自動操作やスクレイピングを含まない。「自前環境のみ」はダウンロード可能なデータや自前のソフトウェアなどの範囲。「禁止・非対応」には提供側がその手段に対応しない場合も含む。
- 調査は公開資料、提供元の案内、検索結果の記述による一次判定。各行のURLは判断材料で、すべての条件を証明するものではない。公式資料を取得できなかった例は257番。既存の候補経路は `existing`、このパックで使える機能は `tools` に記載。外部の認証や契約は行わない。

## 端末内でできること

検索を含め17操作。以下は収録したデータと公開仕様の範囲で動く。0円はこの端末内の処理に限る。入力を提供元へ転送しない。リンクを開く行為は別の操作となる。ファイル形式で渡す4操作は `output` をUTF-8で `filename` の名前で保存し、手元のアプリで読み込む。アプリの起動、保存、外部同期は行わない。

| 操作 | 入力例 | 収録範囲 |
|---|---|---|
| sky300_palette | `{"colors":"#18385A #ABCEFF"}` | GIMP、Inkscape用パレット（.gpl） |
| sky300_card | `{"front":"日本の首都","back":"東京"}` | Anki用のタブ区切りカード。取り込み前に重複を確認 |
| sky300_flow | `{"steps":"入力 > 確認 > 完了","format":"drawio"}` | draw.io用のXML。mermaid指定でMermaid形式 |
| sky300_report | `{"id":32,"format":"writer"}` | 利用条件の調査票。LibreOffice Writer（writer）、Pandoc（pandoc）、Obsidian（obsidian） |
| sky300_icon | `{"set":"heroicons","key":"heart"}` | Iconify経由のHeroicons、Lucide、Tabler、Phosphor各30図柄。SVGと許諾文 |
| sky300_gradient | `{"number":1}` | uiGradientsの配色からCSSを作成 |
| sky300_font | `{"family":"notosansjp"}` | Google Fontsの6書体の情報。フォント本体は含まない |
| sky300_books | `{"query":"design"}` | DOABの書誌3,000件から最大5件。書籍の本文は対象外 |
| sky300_opening | `{"eco":"B20"}` | Lichessの学習用定跡。対局への接続なし |
| sky300_population | `{"country":"JPN","year":2023}` | Our World in Dataの人口推計。2000〜2023年。欠損はnull |
| sky300_support | `{"feature":"webp"}` | Can I useの5ブラウザ対応状況。対象バージョンを併記 |
| sky300_badge | `{"label":"unit","message":"ok","color":"blue"}` | Shields.ioの静的バッジのURL案。外部表示なし |
| sky300_license | `{"license":"mit"}` | Choose a Licenseの6種の条件 |
| sky300_ignore | `{"template":"node"}` | gitignore.ioの12種から除外設定の草案 |
| sky300_manual | `{"topic":"pwd"}` | tldrの基本コマンド15件の冒頭。実行なし |
| sky300_2fa | `{"domain":"github.com"}` | 2FA Directoryの記載。個人の設定は調べない |

## 出典と更新

各機能の出力にある出典、改変表示、許諾文を保持する。[許諾文の原文](notices.json)を同梱。更新時は台帳と各ライセンスを再確認し、下記のファイル名に `sky300-` を付けて作業用ディレクトリに置く。リポジトリのルートで `node scripts/sky300-snapshot.cjs <ディレクトリ>` を実行する。日付と対象版も更新し、`node --test tests/sky-300.test.mjs tests/mcp-connector.test.mjs`、`npm run mcp:package`、`npm run mcp:package:check` を実行する。起動時のダウンロードは行わない。

- [Iconify](https://github.com/iconify/icon-sets/tree/master/json) の各セット名.json と各原作者のセット名-license。Lucideは依存パッケージのLICENSEを使用。[uiGradients](https://github.com/Ghosh/uiGradients) の gradients.json と gradient-license。MIT、LucideはISCとMIT。
- [Google Fonts](https://github.com/google/fonts/tree/main/ofl) の各 METADATA.pb を書体名.pb に保存。[DOAB](https://memo.doabooks.org/file/oapen/DOAB_KBART_books.tsv) の書誌を doab.tsv に保存した抜粋、[Lichess](https://github.com/lichess-org/chess-openings) の a.tsv〜e.tsv、[gitignore.io](https://www.toptal.com/developers/gitignore/api/node) のテンプレート名.ignore はCC0。
- [2FA Directory](https://api.2fa.directory/v3/all.json) の 2fa.json と 2fa-license はMIT。抽出項目は名前・ドメイン・方式・解説URL。
- [Can I use](https://caniuse.com/) の Alexis Deveria と貢献者によるデータを caniuse-lite から抽出。[tldr-pages](https://github.com/tldr-pages/tldr/tree/main/pages/common) の貢献者によるコマンド名.md を抜粋。ともに [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。GitHubの [Choose a License](https://github.com/github/choosealicense.com/tree/gh-pages/_licenses) の識別子.license の条件を抜粋、[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。
- [Our World in Data](https://ourworldindata.org/grapher/population.csv) の pop.csv と[出典情報](https://api.ourworldindata.org/v1/indicators/953903.metadata.json)の indicator.json。HYDE、Gapminder、UN World Population Prospectsのデータから国・年を抜粋、整形。[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)、[CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/)。
