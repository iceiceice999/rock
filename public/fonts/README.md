Noto Sans JP is distributed under the SIL Open Font License; see OFL-NotoSansJP.txt.
Source: https://github.com/google/fonts/tree/main/ofl/notosansjp
The supplied TTF is instantiated at weight 400 from NotoSansJP[wght].ttf using fontTools.varLib.instancer. It is used only to render public Agent sharing images.
`noah-noto-sans-jp-black.ttf` is the weight 900 instance of the same version (2.004) with the same 16,732 characters, taken unmodified from `@expo-google-fonts/noto-sans-jp` 0.4.4. It is used only for the headings of public Agent sharing images.

DotGothic16 is distributed under the SIL Open Font License; see OFL-DotGothic16.txt.
Source: https://github.com/google/fonts/tree/main/ofl/dotgothic16
noah-dotgothic16-subset.woff2 keeps only the glyphs the Noah loading game uses (kana, ASCII, Latin-1, the kanji in its messages), cut with fontTools pyftsubset. It is used by components/noah-tiger-game.module.css.

- `noah-mobile-labels.ttf` is the Japanese mobile navigation character subset of the same Noto Sans JP font. `OFL-NotoSansJP.txt` applies.

`eve-wordmark-v1.woff2` (Eve Pen, 600) is an original drawing of ė (U+0117) and ṿ (U+1E7F)
for the text logo ėṿė. The blank space (U+0020) keeps the browser's line metrics on this
font. On a 1000-unit em, the three dots have diameter 144, a vertical
gap of 88 from the letter bounds and a horizontal center spacing of 556. Leave tracking
at normal. To regenerate the bundled file, run `python scripts/build-eve-wordmark.py`
with fontTools 4.69.1 and Brotli 1.2.0 or later. The site build uses the bundled file.
