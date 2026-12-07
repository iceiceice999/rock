# README の図の元（2026年12月）

README の図のうち、画面の写真ではない物の元です。HTML を直して `render.py` で書き出すと、1 つ上のフォルダの画像が新しくなります。

| 元 | 出来る画像 | README のどこ |
| --- | --- | --- |
| `figure-compute.html` | `../figure-compute.webp` | みんなの計算の仕組みの図 |
| `figure-sharing.html` | `../figure-sharing.webp` | 稼ぎを分け合う流れの図 |
| `figure-architecture.html` | `../figure-architecture.webp` | 全体のつながりの図 |
| `tile-compute.html` | `../tile-compute.webp` | 冒頭の 4 枚のうち、みんなの計算 |

```sh
python3 docs/assets/readme/2026-12/src/render.py figure-compute 1.25
python3 docs/assets/readme/2026-12/src/render.py figure-sharing 1.25
python3 docs/assets/readme/2026-12/src/render.py figure-architecture 1.25
python3 docs/assets/readme/2026-12/src/render.py tile-compute 1
```

色は公開サイトに合わせています（地 `#080808`、カード `#171719`、輪 `#ffb779`）。字は Inter と Noto Sans JP です。「稼ぎを分け合う」の図には、金額と割合を書きません（確定前のため。根拠は `docs/noah/eve-distribution-and-rewards.md`）。

札（`../badge-live.svg`・`../badge-trial.svg`・`../badge-design.svg`）は、そのまま直せる SVG です。画面の写真の撮り方は [task 193](../../../../../codex/tasks/193-readme-front.md) にあります。
