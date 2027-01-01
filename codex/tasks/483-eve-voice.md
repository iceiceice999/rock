# 483　Eveのボイスモードと並行作業

2027-01-01 に依頼、翌日に実装。[相談画面の設計](../../docs/structure/04-eve-noa-amc-sky.md#eve-live-voice)と[音声設計](../../docs/eve-voice-system-design.md)から再開する。

- 相談画面で波形を押すと、雲が動く青い丸と話し始める操作が見える。OSの動きを減らす指定では雲を止める。
- 確定文を既存の会話で処理し、端末内の日本語の声で読む。ミュート、割り込み、終了と画面を離れた時の停止を確認する。
- 担当と本文の確認後に2件を並行して開始する。仕事中に別の相談ができ、進捗を声で聞ける。片方を停止でき、音声終了後にもう片方の結果を受け取れる。再読込時は同じ仕事番号を照会する。
- 検査は `node --experimental-strip-types --test tests/eve-live-voice.test.mjs tests/eve-voice-work.test.mjs tests/eve-voice-conversation.test.mjs tests/noah-engineering-eve.test.mjs tests/eve-studio.test.mjs` と `npm run verify`。前者は37件成功。390pxと1280pxのChromiumで音声とクラウドの応答を試験用に置換し、端末の抽出処理を実行。送信前の確認、別の相談、個別停止、終了後の受領、再読込時の照会、入力途中の下書き保持を確認。実マイクの精度と有償の推論は未確認。

## 2027-01-02　公開確認とPC対応

[PR #642](https://github.com/iceiceice999/rock/pull/642) のmain `479580da086` とSitesの保存ソース `8b5603d59b1` のtree `7414908f96f611c66e1d039790c4ea609f59b1f2` が一致。第484版を公開し、3つのモデル差分の一致を確認。実際のChromeで以前から登録済みのPCが自動で選ばれると、音声の入口が無効になることが分かった。

PC指定時もボイスモードで既存の送信確認を行い、会話の下書きを残す。390pxと1280pxの独立したブラウザで模擬音声を使い、PCが切れている場合の未送信、再接続への移動、マイクの終了、端末の2件の並行抽出を確認。PCの実アカウントを使う推論は行っていない。

`f6c969bf1f1` の対象試験は上記に `tests/sky-domain-router.test.mjs` を加えた61件が成功。型検査、変更した画面と試験の静的検査、地図、設計台帳、画面の段も成功。

## 2027-01-02　会話から作成と変更まで

- 作成前の設計訂正、通常作成と例文の確認、一括作成時のサーバー照合、試験中の別件相談、合格後に担当を指定した依頼とその変更を扱う。受理中の編集は旧処理の結果で選択を上書きしない。停止と完了が重なれば新しい依頼を送らない。
- 検査は `node --experimental-strip-types --test tests/eve-live-voice.test.mjs tests/eve-live-online*.test.mjs tests/eve-voice-{build,conversation,designer,work}.test.mjs tests/noah-engineering-eve.test.mjs tests/eve-studio.test.mjs`、`npm run typecheck`、`npm run noah:design:check`。Chromium 390px・1280pxで音声認識とクラウド応答を試験用に差し替え、設計変更、試運転中の別件、依頼、停止後の変更、別件の相談と受領まで確認。各幅で相談4回、試験と仕事の開始は合計3回、停止1回、画面エラー0件。実マイクと課金を伴う推論は未確認。
- [PR #645](https://github.com/iceiceice999/rock/pull/645) でPCの確認送信を取り込んだ版 `9acb4f2d1d0` は対象60件、型検査、静的検査、設計、地図、年表、画面の検査に成功。全体検査の結果と公開状況はPRで確認する。
