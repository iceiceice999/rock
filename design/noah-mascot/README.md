# 白虎と Eve の絵柄

[見比べるページ](index.html) に白虎 20 案と Eve 3 案を並べています。画像を選ぶと個別の PNG が開きます。
[作業票 282](../../codex/tasks/282-byakko-20-styles.md) · [キャラクター設計](../../docs/noah/byakko-and-eve-character-20261213.md)

たまごと毎日のパズルで使う白虎の絵は `public/noah/characters/<データの id>.webp` にあります（`data/noah-characters.json` の `image`。512 × 512 の WebP。20 の文字の絵だけは 768 × 768 の可逆 WebP）。
元の絵はここ（`byakko/`）です。絵を直す時はここを直し、番号（01〜20）で合わせて `public/` の WebP を作り直します。

2026-12-13 のノエルの指示に合わせ、生成にはこのチャットの ImageGen を使いました。手作業で白虎の 01・04・12・20 と Eve の 02 を作りました。白虎 01 は 24 × 24 px、Eve 02 は 32 × 32 px、生成案は比較用の 640 × 640 px PNG です。

## 白虎の5つの印

○ は目視で確認できた印、△ は一部が曖昧な印、— は確認の対象となる画像がない場合を示します。オレンジの指定は `#f47b20` です。生成案の虹彩には、描画手法に応じたオレンジの濃淡があります。

| 絵柄 | 道具 | 作成日 | 白い体・黒いしま | 額の横三本 | オレンジの目 | 先が上を向く波尾 | 丸耳・閉じた口・牙なし | 補足 |
| --- | --- | --- | :---: | :---: | :---: | :---: | :---: | --- |
| [01 ドット絵](byakko/01-pixel.png) | Python / Pillow · [原図](byakko/01-pixel.txt) | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [02 木版画](byakko/02-woodblock.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [03 水墨画](byakko/03-ink-wash.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [04 家紋](byakko/04-kamon.png) | 手描き SVG / librsvg · [原図](byakko/04-kamon.svg) | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [05 スケートステッカー](byakko/05-skate-sticker.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [06 ソフビ](byakko/06-sofubi.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [07 低ポリゴン 3D](byakko/07-low-poly.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [08 アメリカの漫画](byakko/08-halftone-comic.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [09 少年漫画の線画](byakko/09-manga.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [10 80年代のエアブラシ](byakko/10-airbrush.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [11 ネオン看板](byakko/11-neon.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [12 幾何学](byakko/12-geometry.png) | 手描き SVG / librsvg · [原図](byakko/12-geometry.svg) | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [13 折り紙](byakko/13-origami.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [14 切り絵](byakko/14-papercut.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [15 スカジャン刺しゅう](byakko/15-sukajan.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [16 粘土こま撮り](byakko/16-clay.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [17 機械の白虎](byakko/17-mechanical.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [18 クレヨンの絵本](byakko/18-crayon.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [19 アール・デコ](byakko/19-art-deco.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |
| [20 昭和の文字絵](byakko/20-terminal.png) | 文字配列 / Python / Pillow · [原図](byakko/20-terminal.txt) | 2026-12-13 | ○ | ○ | ○ | ○ | ○ | — |

## Eve

| 絵柄 | 道具 | 作成日 | 20代の大人 | 肩までの白金の髪 | 作業着 | 両手の朱色のあやとり | 補足 |
| --- | --- | --- | :---: | :---: | :---: | :---: | --- |
| [01 線画](eve/01-line.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | — |
| [02 ドット絵](eve/02-pixel.png) | Python / Pillow | 2026-12-13 | ○ | ○ | ○ | ○ | — |
| [03 平らな色のイラスト](eve/03-flat.png) | ChatGPT の ImageGen | 2026-12-13 | ○ | ○ | ○ | ○ | — |

## 白虎に使った指示文

### 01 ドット絵

作画指示

> 24 by 24 hand-placed retro console sprite with a determined face, two orange eye pixels, a low four-legged body and a stepped cresting tail, using white fill and black ink. One original white tiger mascot, square 1:1, shown in full. White body and black stripes. Exactly three black horizontal forehead marks, orange eyes #f47b20, a wave-shaped tail with its tip up, round ears, a slight closed-mouth smile and no fangs. Plain or transparent background. No words, logo, signature or watermark.

### 02 木版画

生成に使った指示文

> Edo-period woodblock print with fierce carved outlines, restrained ink grain and flat white and deep black ink on a single light paper ground. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes. Use bold Japanese woodcut design with wide quiet areas and a strong flat silhouette. Tail geometry: a single normal unbranched tiger tail, tracing a gentle S and then ending in one short upward-pointing hook. Exactly one tail endpoint. Keep the head clean above the three bars.

### 03 水墨画

生成に使った指示文

> East Asian ink-wash painting with dry-brush stripes, softly feathered black ink and the white of the paper defining the body, abundant negative space. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes.

### 04 家紋

作画指示

> Japanese circular family crest made from bold white masses and black cutouts, front-facing seated pose with the cresting tail rising at one side, mirrored face and body, black disk and a fine concentric ring on a transparent ground. One original white tiger mascot, square 1:1, shown in full. White body and black stripes. Exactly three black horizontal forehead marks, orange eyes #f47b20, a wave-shaped tail with its tip up, round ears, a slight closed-mouth smile and no fangs. Plain or transparent background. No words, logo, signature or watermark.

### 05 スケートステッカー

生成に使った指示文

> Street-skate sticker illustration with chunky contour lines, custom hand-cut white sticker edge, sharp gestural black stripe shapes and bold compact posture on a flat charcoal ground. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes. Use an audacious original skate sticker: broad compact crouch, raw hand-cut edges, strong black ground, hard left-to-right energy. The tail must be a single unbranched S-curve with one upturned endpoint. Every section of the tail must join end to end.

### 06 ソフビ

生成に使った指示文

> Japanese soft-vinyl designer toy photographed in a studio, matte white molded plastic, ink-black tampo stripes, rounded molded proportions and subtle product lighting on a flat neutral ground. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes. Lean into collectible sofubi sculpting with smoothly molded vinyl, compact forepaws and tactile gloss, a richer charcoal backdrop. Exactly three bars between the ears. The white space above the three bars stays blank all the way to the crown.

### 07 低ポリゴン 3D

生成に使った指示文

> First-generation console low-poly 3D game asset with broad flat-shaded white facets, angular black stripe patches and a low-sided curling tail, three-quarter orthographic view on a single light gray ground. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes. A genuinely low polygon-count game asset with 1990s polygon budget and balanced proportions. The one tail must be an unbranched S-shaped tube made from simple polygon rings with a final short segment pointing upward; no second point or spur.

### 08 アメリカの漫画

生成に使った指示文

> American newsprint comic illustration with black spot shadows, visible Benday halftone dots in the shadows and a strong forward-striding pose on a flat white ground. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes.

### 09 少年漫画の線画

生成に使った指示文

> Japanese action manga in black nib ink and hard white negative space, sharp black comic hatching, strongly foreshortened decisive forward spring with all four paws fully visible. Clearly separate the silhouette of the tail high in unused space. Geometric tail direction instruction: the tail travels out from the rump, forms an S-shaped wave below, and at the end rises straight vertically for a short solid unambiguous final segment. A little point at the very highest tip. No downward arc after that upturn. Original iconic full-body white tiger mascot, exactly one tiger. White body with black stripes. On the entire pure white area between both round ears, there are exactly three distinct black horizontal forehead strokes and no other crown or scalp marks. Both eyes orange #f47b20. Continuous wave-curled tail with its final tip pointing straight up. All four feet, two circular ears and tail completely visible. Slight confident smile, mouth completely closed, no fangs. Square 1:1, plain single neutral-color background, ample margins. No letters, logos, text, signature, or watermark.

### 10 80年代のエアブラシ

生成に使った指示文

> 1980s airbrushed album-cover illustration, bold sharp simple spray-painted design, a poised dramatic high-front crouch already in horizontal motion, solid saturated midnight-violet backdrop and blue highlight along one contour. Soft airbrush lo-fi poster rendering across large white planes. The whole top of its head in the area between its ears is smooth pale white from the crown to the eyebrows, interrupted by EXACTLY THREE black parallel horizontal strokes above the orange eyes and zero other dark marks in that entire pale region. No markings at all on the white crown. Cheek stripes beneath the eyes. The tail is one unbranched S that ends in one upward-pointing tip. An original formidable white tiger mascot. Single clean full-body subject with all paws and entire tail visible. White body with black stripes. Orange #f47b20 eyes; exactly three horizontal black bars on the forehead; round ears; self-assured slight smile with a sealed mouth and no visible teeth. Square 1:1, plain single-color background. No text, lettering, logo, signature, border or watermark.

### 11 ネオン看板

生成に使った指示文

> Hand-bent neon sign made of contour tubes, white neon body contours, opaque black stripe inserts separated by bright white edging, orange eye tubes, no fill texture, a single flat charcoal ground. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes. Show true neon-sign craftsmanship using individual luminous narrow bent glass tubes and dark open negative spaces. A white luminous outline and a few wider white luminous tubes define the body, black gaps clearly depict the stripes, and two orange iris tubes appear in the face. Do not paint a filled vector silhouette or add gradients inside the tiger. Only one unbranched tail shaped like an S with the final tip pointing up. Plain solid jet-black backdrop.

### 12 幾何学

作画指示

> Minimalist geometric construction using circles, triangles and straight lines, walking tiger in left-facing profile with its face rotated toward the viewer, angular rounded-joint tail, flat neutral ground. One original white tiger mascot, square 1:1, shown in full. White body and black stripes. Exactly three black horizontal forehead marks, orange eyes #f47b20, a wave-shaped tail with its tip up, round ears, a slight closed-mouth smile and no fangs. Plain or transparent background. No words, logo, signature or watermark.

### 13 折り紙

生成に使った指示文

> Photograph of a real hand-folded compact origami white-tiger model on a plain charcoal tabletop. It is plainly paper, with crisp folds with folded-over corners, layered overlapping flaps, thin white sheet edges and hard fold creases, paper fibers on bright white paper. Small stylized flattened nose, rounded paper-loop ears. Black stripes printed on the paper. Elegant profile with the face turned to camera, short folded legs and a long narrow continuous paper ribbon tail folded into an S ending in an upturned tip. A handmade physical folded-paper sculpture. An original formidable white tiger mascot. Single clean full-body subject with all paws and entire tail visible. White body with black stripes. Orange #f47b20 eyes; exactly three horizontal black bars on the forehead; round ears; self-assured slight smile with a sealed mouth and no visible teeth. Square 1:1, plain single-color background. No text, lettering, logo, signature, border or watermark.

### 14 切り絵

生成に使った指示文

> Layered hand-cut black and white paper shadow art, punch-cut openings for stripes and a wave-shaped tail, crisp paper edges and just enough relief shadow to show the layers on a flat pale ground. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes. Use a silhouette approach with physically layered matte paper, strong parallel layers visible in edge relief and ample margins. Shape one continuous unbranched paper-strip S tail with precisely one terminal tip aimed up; no spurs. Only three forehead bars and no mark above them.

### 15 スカジャン刺しゅう

生成に使った指示文

> Sukajan jacket-back embroidery motif, dense white satin-stitch fur shapes, black thread stripes and orange eye stitches, stylized prowling pose on single-color black satin, no other motif. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes. A striking back-jacket embroidery motif on plain black fabric, visible white and black satin stitches, ambitious diagonal posture, stylized face and no secondary ornamental patches. A single narrow S-shaped tail of satin stitches finishes in one true tip that points upward, no branching or spur.

### 16 粘土こま撮り

生成に使った指示文

> Practical stop-motion plasticine model on a plain charcoal studio floor, white matte clay with explicit visible rolling, kneading marks and slight fingerprints, black clay strips seated into the white surface. Compact side-stepping pose with gigantic soft squat paws, rotated broad adult tiger face and calm smile. The single tail emerges from the rump, traces a low S-wave and clearly ends in a short nearly vertical segment aiming toward the top edge of frame. One tail endpoint, at the highest point of the tail. Original iconic full-body white tiger mascot, exactly one tiger. White body with black stripes. On the entire pure white area between both round ears, there are exactly three distinct black horizontal forehead strokes and no other crown or scalp marks. Both eyes orange #f47b20. Continuous wave-curled tail with its final tip pointing straight up. All four feet, two circular ears and tail completely visible. Slight confident smile, mouth completely closed, no fangs. Square 1:1, plain single neutral-color background, ample margins. No letters, logos, text, signature, or watermark.

### 17 機械の白虎

生成に使った指示文

> Futurist mechanical tiger made of streamlined white ceramic armor, matte black stripe-shaped panel seams and accents, segmented upturned wave tail, rounded sensor ears, closed sculptural mouth, plain charcoal ground. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes. Heroic squat robot with smoothly formed white armor and matte black joint panels. Its tail is a single fully articulated continuous robotic arm, shaped in an S-curve and visibly ending in one terminal segment that points straight up. No forks, ornaments, or fins on the tail, and exactly three black forehead bars on a flat unmarked white faceplate.

### 18 クレヨンの絵本

生成に使った指示文

> Hand-drawn picture-book crayon illustration, broad waxy white strokes, scribbled black stripes and grainy orange eyes, warm energetic posture on a single-tone light paper ground. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Keep the artwork white, black and neutral grayscale except for the orange eyes. The wax crayon marks and pressure changes must be unmistakable with stylized bold storybook shapes and clean space around the figure. Exactly three black bars, clear white space from those bars to the peak of the head. An unbranched single narrow S-curve tail with a terminal tip pointing upward, no spur.

### 19 アール・デコ

生成に使った指示文

> Symmetric Art Deco black enamel poster motif, front-facing ivory-white full-body tiger with geometric black stripes, spare muted gold accents, side wave tail inside the composition, no ornaments beyond the tiger on a flat black ground. An original, formidable white tiger mascot, one tiger only, full body from both round ears to all paws and the complete tail, centered in a square with breathable margins on a plain single-color background. Its body is white with sharply legible black tiger stripes. Above both eyes the forehead has exactly three distinct, evenly spaced, horizontal black bars stacked like the three tiers of an ark, with no other forehead markings. Both irises are vivid orange #f47b20. Its fully visible striped tail curls like a breaking wave crest, with its very tip pointing up. Both ears have round outer edges. Slight, self-assured smile with lips completely closed, no visible teeth or fangs. Simple iconic silhouette. No letters, numbers, text, labels, logo, signature, border or watermark. Square 1:1. Use the extra accent hues only as described above.

### 20 昭和の文字絵

作画指示

> Compact retro Japanese computer terminal character art in at most 40 columns and 20 rows, near-white shaded glyphs with black reverse-video stripes, orange eye glyphs and an upturned cresting tail on a plain near-black screen. One original white tiger mascot, square 1:1, shown in full. White body and black stripes. Exactly three black horizontal forehead marks, orange eyes #f47b20, a wave-shaped tail with its tip up, round ears, a slight closed-mouth smile and no fangs. Plain or transparent background. No words, logo, signature or watermark.

## Eve に使った指示文

### 01 線画

生成に使った指示文

> Precise black and white brush-pen line illustration with soft platinum hair conveyed by sparse tonal hatching, upper-body portrait at a slight angle, the vermilion cat's cradle thread as the only saturated color. Original Eve character, a definitively adult woman aged 27 with mature natural face proportions and narrow calm eyes. Shoulder-length platinum hair between pale silver and blonde, black mechanic's work coveralls with a collar. She holds exactly one continuous loop of vermilion thread stretched between her two hands into a clearly readable cat's-cradle diamond at chest level. Both hands and all the visible thread are comfortably within the picture. Calm composure and iconic silhouette. Palette limited to platinum, vermilion and black, on a plain backdrop. No text, logo, signature or watermark. Square 1:1.

### 02 ドット絵

作画指示

> 32 by 32 hand-placed pixel portrait with angular platinum bob and workwear collar, narrow adult features and an isolated, high-contrast vermilion cat's-cradle diamond at chest level, one flat pale-platinum ground. Adult woman in her late twenties with a calm look and shoulder-length platinum hair between gold and silver, wearing black work coveralls. Both hands hold the same loop of vermilion thread in a cat's-cradle diamond in front of her chest. Square 1:1 and platinum, vermilion and black only. No words, logo, signature or watermark.

### 03 平らな色のイラスト

生成に使った指示文

> Flat editorial illustration composed of strong planar shapes in platinum, vermilion and near-black, upper-body portrait with matching work coveralls and both hands in view, crisp vermilion cat's cradle against the black chest, one solid pale ground. Original Eve character, a definitively adult woman aged 27 with mature natural face proportions and narrow calm eyes. Shoulder-length platinum hair between pale silver and blonde, black mechanic's work coveralls with a collar. She holds exactly one continuous loop of vermilion thread stretched between her two hands into a clearly readable cat's-cradle diamond at chest level. Both hands and all the visible thread are comfortably within the picture. Calm composure and iconic silhouette. Palette limited to platinum, vermilion and black, on a plain backdrop. No text, logo, signature or watermark. Square 1:1. Show adult anatomy and a visibly mature face with long narrow eyelids, angular defined jaw and restrained expression, hands proportioned to an adult. Minimalist color-block design without grain, photo effects, embroidery or any insignia. The continuous red thread must form a clear diamond shape between the two hands. Keep comfortable space above the hair.
