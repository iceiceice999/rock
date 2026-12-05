# Noah — Agent のキャラクターと GIF（自動で属性を決め、軽い蒸留モデルで作る）

## 登録時の静止画表紙

新規Agentの登録フォームで JPEG・PNG・WebP の静止画を選ぶと、Web Worker が Depth Anything V2 Small で奥行きを推定します。奥行きに応じて画像を少しずつずらし、320×180、5.000秒、32コマの往復ループGIFを既存の表紙保存処理に渡します。動画・GIFと、表紙を後で設定する選択はそのまま保存します。モデルの取得先へ画像を送ることはありません。生成の失敗や12秒のタイムアウト時は選択された画像で登録します。

モデルは [ONNX Community の Apache-2.0 版](https://huggingface.co/onnx-community/depth-anything-v2-small/tree/34f40a4c93991327074907b51792dbc27e7d6f1c) を版とSHA-256で照合して使います。推定の入力は224×126です。Apple M2のChromeで、既存のChess画像をWorkerへ渡してからGIFを保存するまで初回7.82秒、再実行4.46秒・4.38秒でした。異なるコマは17枚あり、残りのコマが逆順に一致し、無限ループと5.000秒を確認しました。

- 本人が言う一言: 「エージェント一つ一つをキャラクターに見立てて、それぞれの価値を上げる」「こっちが…ランダムに属性与えてやってほしい」「お金に関するエージェントは黄色っぽい感じ…ブルがスーツ着とうみたいな…擬人化できてれば無機物とか、その動物でもいい」「エージェントビルドするときに…それも一緒に生成してほしい」「もっと軽いやつ…蒸留された…すごい軽いモデル」（2026-12-04）
- Goal（Eve が作る）: 目的＝どの Agent も、一目で分野と性格が伝わるキャラクターの動く絵を持ち、作者が育てたくなる / 入力＝Agent の id・名前・説明（分野は `noahPinTopic`）、組み合わせの親（あれば）/ 期待成果＝属性（色・かたち・持ち物・目印・体つき・しぐさ）、6 秒・16:9 のループの mp4・GIF・最初の絵、記録 `noah-character-clip/1` / 予算上限＝外部費用 0 円（本人の Mac で作る。1 本 約 60〜160 秒・配布元の計測）/ 要る権限＝本人の Mac の作業フォルダーの読み書き。
- Eve がつなぐもの: 属性の式 [lib/noah-agent-character.ts](../../lib/noah-agent-character.ts)、モデルの表と選ぶ式・測る式 [lib/noah-character-video.ts](../../lib/noah-character-video.ts)、作る道具 [scripts/noah-character-video.mjs](../../scripts/noah-character-video.mjs)、Mac に入れる道具 [scripts/noah-character-video-setup.mjs](../../scripts/noah-character-video-setup.mjs)、ループと GIF の変換 [scripts/noah-pin-video.mjs](../../scripts/noah-pin-video.mjs)、表紙の「おまかせ生成」（[lib/noah-card-video.ts](../../lib/noah-card-video.ts) → [本人の Mac の入口](../../scripts/noah-character-video-middleware.mjs)）、カードへの付け方 [lib/noah-character-videos.ts](../../lib/noah-character-videos.ts)。動画モデル: FastMetal-1.3B-QAD（Wan2.1 1.3B を 3 ステップに蒸留・8bit・Apple Silicon 専用・Apache-2.0）を FastVideo（Apache-2.0）で動かす。
- AMC の工程:
  1. 属性を決める（担当: 固定処理）— 合格条件: 同じ id は同じ属性。お金・税は黄色。かたちは人・ロボット・動物・物。相棒と同じ動物（虎・うさぎ・ふくろう）と、他社のキャラクターを思わせやすい動物を使わない。
  2. 文を作る（担当: 固定処理）— 合格条件: 表の言葉だけ。Agent の名前・説明・提供者の文が入らない。
  3. モデルを選ぶ（担当: 固定処理）— 合格条件: 入らない端末（Apple Silicon でない・macOS 14 未満・メモリ 16GB 未満）では選ばない。絵がいい作り方から、時間の予算に収まる物。試し作りの結果があれば、全部の条件に合った中で速い物。
  4. 作る（担当: 本人の Mac）— 合格条件: 版と sha256 を確かめた重みだけ。通信しない（HF_HUB_OFFLINE=1）。復号器の既定は safetensors（taehv の .pth は本人が選んだ時だけ）。
  5. 確かめる（担当: Jev）— 合格条件: 下の数。合わなければ seed を変えて 3 回まで。3 回とも合わなければ置かない。
  6. 出す（担当: Noah）— 合格条件: 作者の表紙、本人が配った動画の次。一覧の記録が形の確かめを通った物だけ。
- Jev の合格条件: 明るさの平均 30〜240。コマの間の差の平均 0.4 以上（止まった絵でない）。色の分野は、色の付いた画素 10% 以上で、その 50% 以上が分野の色にいちばん近い。白とグレーの分野は、色の付いた画素 35% 以下。576×324・5〜8 秒・音なし。版か sha256 が違う重みでの生成 0 件。文に Agent の名前・説明が入った数 0 件。リポジトリに置く動画の合計 40MB 以下。値は最初の案で、Mac で 20 本を見てから直す。
- 出力先: スマホ（390 px）と PC（1280 px）のカード（GIF）と詳細（mp4）。本人の Mac の登録画面の表紙。
- Wallet: 無料（本人の Mac で作る）。新しい課金型なし。
- hardware profile 依存: 作るのは Apple Silicon の Mac だけ。見るのは全部。
- 失敗時: 動画モデルが無い時・公開サイトでは、今までの絵の動画（canvas）にする。作るのに失敗した時は理由を出し、作り直すか自分の画像・動画を選べるようにする。
- 記録: `data/noah-characters/library.json` に 1 本ずつ（Agent の id、属性の並び、絵の作りの版、文の sha256、モデルと版、作り方、復号器、seed、試した回数、ファイルの名前と大きさ、測った値、作った時刻）。

## まだやっていない事（2026-12-04）

- 本物のモデルでの生成。クラウドの作業場所で FastVideo を動かそうとして、安全の検査に止められた。Mac への導入は本人の許可の後（[task 170](../../codex/tasks/170-noah-agent-characters.md) の 1 章と 6 章）。
- 絵の作りの文（3D のアニメ映画風・全身・無地の背景）を本物で見る事。測る値の調整。
- 約 2 万件に出すための R2 の置き場と、署名つきの置く入口（本番に秘密の鍵を足すので、本人の許可の後）。
- `scripts/noah-managed-installations.mjs` の入口の束は、main の `vite.config.ts` に入っていない（前から）。表紙の「おまかせ生成」がキャラクターの動画になるのは、この束を入れて動かしている Mac だけ。
