# affectUI（Tool Call Card）の作り

- **元** https://github.com/flohoeller/affectui （作者: Florian Höller / adfects）。見本: https://www.affectui.com/components/tool-call-card
- **使った物** `components/tool-call-card-clean.tsx` の、動いている間の輪・できた時に自分で描かれる印・1 秒ごとに進む時計。commit `64f1fbe`（2026-12-26 時点の main）。
- **許諾** MIT License (c) 2026 Florian Höller (adfects)。全文はこのフォルダの `LICENSE`。
- **書き写した先** `components/noah-run-line.tsx` と `components/noah-run-line.module.css`（仕事の詳細の「頼んだ仕事の 1 行」）。
- **変えた所** 色・字・余白は Noah の物（`DESIGN.md`）。引数と結果の JSON の欄は、本人の入力を出してしまうので入れない。状態は 4 つ（動いている・確認待ち・できた・終わった）で、応答が届いた時だけ「できた」にする。時計は小数を出さず、`0:07` の形だけにした。
- **このフォルダのファイルは、ビルドにも実行にも使わない**（許諾の全文と出所の記録だけ）。
