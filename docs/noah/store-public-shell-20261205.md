# Noah公開ストアの共通殻とURL（2026-12-05）

## 決定

Nöah のロゴから、困りごとから選ぶ、カテゴリ、Agentのピンがあるホームを開く。PCでは縦長カードを列ごとに詰めて並べる。Noahの各画面の上部ナビは「Nöah」「学ぶ」に揃える。特集、料金、使い方のガイドは「学ぶ」から開く。Community、Blog、Contestsは共通の本人メニューに置く。既存の言語、テーマ、プロフィール画像、利用枠リングを再利用する。

検索は右上の虫眼鏡に統一する。カーソルを重ねるかキーボードで選ぶと「検索」を表示し、押すと幅のある入力欄が開く。欄の下から最近の検索、おすすめ、Noahで人気の候補を選べる。新しい検索は一覧全体を対象とする。スマホ下部の検索も同じ入力欄を開く。

## 正規URL

| 種類 | URL |
| --- | --- |
| ホームのAgent一覧 | `/noah`（既存の `/noah?view=discover` からも開ける） |
| 学ぶ | `/noah/learn` |
| Communityハブ | `/noah/community` |
| Community一覧 | `/noah/community/feed`、`projects`、`shots`、`creators`、`rooms`、`blogs`、`originals` |
| 公開Room | `/noah/community/rooms/<slug>` |
| Blog | `/noah/blog`、`/noah/blog/creatorstories`、`/noah/blog/<slug>` |
| Contests | `/noah/contests`、`/noah/contests/<slug>` |
| 4ガイド | `/noah/guides/eve-workshop`、`claude-mcp`、`agent-gif`、`how-to-use-noah` |

動的URLのedge方針は名前空間を限定し、Roomは実データと同じUUID v4、記事と企画は安全なslug形だけを許可する。公開レコードの有無と状態は各ページのサーバー読取が決め、未知、非公開、予約、取り下げは404にする。旧CowAgentガイドは410を維持する。公開作者は表示名からURLを作らず、既存の公開UUIDによる `/noah/u/<uuid>` だけを使う。

edgeが返すサイトマップには、ハブ、4ガイド、その時点で`published`になっている記事だけを明示する。公開記事の一覧は`data/noah-editorial/articles.json`との一致を試験し、下書き・取り下げ・未来日を載せない。

## ホスト境界

この方針は `avoado.si` と同じ公開文書を配る生成サイトにだけ適用する。API、`/_next`、静的メディア、Mini、Pro、MATOU、campus、localhostのローカル専用機能、認証・成果・課金の境界は変えない。既存の短縮URLと旧URL転送は `services/sky-web/noah-page-routes.mjs` を正本とする。

## 検査

- ルート単体: `tests/noah-public-editorial-routes.test.mjs`
- 既存回帰: `tests/main-page-policy.test.mjs`、`tests/noah-route-unification.test.mjs`、`tests/noah-menu-served.test.mjs`
- 操作一周: `node scripts/noah-store-flow-check.mjs <preview-origin>`
- 公開担当の最終受入: `npm run noah:prod:check -- https://avoado.si --out=<Git外のdir>` と上の操作一周

操作一周は閲覧だけを行い、応募、接続、購入、依頼、保存を作らない。本番公開を行った証拠にはしない。
