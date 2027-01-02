# Eve の端末表示

[使い方](../../docs/services/eve-language.md#kit) · [入口](../../scripts/eve-kit.mjs) · [検証](../../tests/eve-kit.test.mjs)

[Ben Gordon（@benjix）の CLI Kit 1.82.0](https://github.com/benjilx/cli-kit/tree/4063b9f82453a757fbd0d886d4b6ba2cf3c1e9ce) の Node 用描画部品を [MIT ライセンス](kit/LICENSE) で同梱。実行時のダウンロードはない。見本の画像・動画、他の言語の実装、配布用コマンドは含まない。

| X の実例 | Eve の入口 |
| --- | --- |
| [宇宙](https://x.com/benjix/status/2138686546173894884) | `kit space`、従来の `space` |
| [動物](https://x.com/benjix/status/2138880147969200166) | `kit animals`、`kit critters`、`kit safari`、`kit zoo` |
| [惑星](https://x.com/benjix/status/2139054960163815714) | `kit planets` |
| [ファイルの星図](https://x.com/benjix/status/2139075456179818797) | `kit stars --files a.js +b.js` |
| [錯視](https://x.com/benjix/status/2139134596797108591) | `kit illusions` |
| [作者が案内した全体の配布元](https://x.com/benjix/status/2139135398123065455) | `kit --json` で分類・ID・待ち表示・キー操作の可否を取得 |

`kit/` は描画用の派生版。コマンド実行、通信、履歴の探索、シェルの設定、ファイル移動などを含む関数は取り込み時に無効化し、描画の呼び出しだけを Eve 側で選ぶ。ブラウザ向けのグローバル変数は端末に公開しない。ドットを集めるバーは星の記号に変更。外部操作の結果を示す画面はオフラインの見本。Eve の仕事は元の実行経路で動き、表示の選択で権限や成否は変わらない。

## 更新方法

固定したコミットのクリーンなソースを別の場所に置き、リポジトリのルートから実行する。

```sh
node toolkits/eve-terminal/import.mjs /path/to/cli-kit
node --test tests/eve-kit.test.mjs tests/eve-space.test.mjs
```

更新時は上流の版、MIT 表示、取り込む関数、不要になったファイル、外部入出力が残っていないかを差分で点検する。取り込み用スクリプトは既知の版に合わせた加工用であり、未知のコードを隔離する機構ではない。
