# Noah公開ストアの共通殻とURL（2026-12-05）

## 決定

ロゴから使い方のガイド、特集、コミュニティがある公開ストアのホームを開く。「なにが ほしい？」は一覧の手前にある。「探す」は「困りごとから選ぶ」で始まり、カテゴリ、街角アンケート、Agent一覧を表示する。PCでは縦長カードを列ごとに詰めて並べる。ホーム・プロフィールを含む公開ページからCommunity、Blog、Contestsへは共通の本人メニューから移動できる。PCとスマホで項目と順序を揃える。PCではホームと「探す」のナビにも3項目を置く。スマホのホーム下部にはホーム／検索／保存済みを置く。「探す」の下部は探す／検索／保存済みを60px・8px間隔で表示する。ヘッダーは既存の言語、テーマ、プロフィール画像、利用枠リングを再利用する。

## 正規URL

| 種類 | URL |
| --- | --- |
| ホーム・探す | `/noah`、`/noah?view=discover` |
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
