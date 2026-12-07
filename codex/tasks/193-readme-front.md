# 193 README を入口に作り直す（撮影・画像選び・記録の移動）

2026-12-08。設計と本文は Fable、撮影・画像選び・記録の移動は Opus。この文書は、Opus に渡した指示書です。実行の結果は 12 章にあります。README の画像を次に撮り直す時は、3〜6 章の手順をそのまま使います（4・5 章は、実行の後で決まった基準に直してあります）。

## 0. この task で出来上がる物

README を、初めて読む人と投資家・提携先のための入口にします。各節は「見出し → 3 行以内の説明 → 画像 1 枚 → 1 行の説明とリンク」の型です。画像は、公開サイト（avoado.si）の今の実画面です。README にあった検証記録の長い段落（約 50 本）は消さずに、`docs/products/` の製品ごとの詳細ページへ原文のまま移します。

| 担当 | やる事 | 状態 |
| --- | --- | --- |
| Fable | 新しい `README.md` の本文（画像の置き場所と alt を含む） | 済み |
| Fable | 札 3 つ（`badge-*.svg`）、図 2 つ（`figure-compute.webp`・`figure-sharing.webp`）、タイル 1 つ（`tile-compute.webp`） | 済み |
| Fable | `AGENTS.md` §5・§8、`docs/structure/00`・`07`、`CHANGELOG.md`、`docs/README.md`、`docs/products/` の 10 ファイルの枠 | 済み |
| **Opus** | **作業 A: 画面を撮り、選び、整えて、11 個の画像を作る（3〜6 章）** | 済み |
| **Opus** | **作業 B: 旧 README の本文を `docs/products/` へ移す（7 章）** | 済み |
| **Opus** | **作業 C: 自己点検をして、結果を報告する（8〜9 章）** | 済み |
| Fable | 出来上がりの確認、commit、push、PR | 済み（12 章） |

作業する場所は `/home/claude/rock`、ブランチは `claude/readme-front-20261208`（作成済み）です。最初に `pwd` と `git status -sb` で確かめます。**commit と push はしません。** 作業ツリーに変更を置いたまま、9 章の形で報告します。

## 1. 決まっている事（本人の回答。変えない）

| 問い | 本人の回答（2026-12-07〜08） |
| --- | --- |
| README の一番上は、どの製品を主役にするか | 全部を同格で並べる（Noah・Eve・みんなの計算・mii の 4 枚を横に並べ、どれも主役にしない） |
| 一番読んでほしい人 | 投資家・提携先と、はじめて知る人 |
| README にあった検証記録の長い段落 | 製品ごとの詳細ページへ、原文のまま移す |
| まだ準備中の機能 | 札を付けて載せる（公開中／試行中／設計中） |
| 作業規則 | 規則だけ変える（自動検査は足さない） |
| 言語 | 日本語だけ |
| 実行の仕方 | Fable が指示書を書き、Opus が実行し、Fable が確認して PR を出す |

次の 4 つは本人の回答がありません。Fable の判断で、README の本文には出さず、詳細ページにだけ残します（後から本文に足せます）。**画像にも写しません。**

- 「成人向け」「顔の差し替え」のカテゴリ
- Princeton 向けガイド
- 自分の Mac で動かす方法（「もっと詳しく」の表に、リンクを 1 行だけ置いた）
- 収益の割合や金額の数字（公開サイトが出している「月800円（予定）」は載せる）

## 2. 触ってよい物・いけない物

**作ってよい・変えてよい物**

- `docs/assets/readme/2026-12/` の中に、4 章の表にある 11 個の画像を新しく作る。
- `docs/products/*.md` の `<!-- moved-from-readme:…:start -->` と `<!-- …:end -->` の間に、旧 README の本文を入れる（7 章）。
- `README.md` は、次の 2 つだけ変えてよい。それ以外に直したい所は、変えずに 9 章の報告に書く。
  1. `<img>` の `alt` の文。写っている物と違う時に、写っている物に合わせる。
  2. 動く画像 `noah-home.webp` を作れなかった時だけ、その `<picture>` を、`noah-home-still.webp` を指す 1 つの `<img>` に替える。

**変えない物**

- `README.md` の本文・見出し・リンク・並び順。
- Fable が作った物: `badge-*.svg`、`figure-*.webp`、`tile-compute.webp`、`src/` の中、`AGENTS.md`、`CHANGELOG.md`、`docs/structure/`、`docs/README.md`、`docs/products/` の各ファイルの枠（目印の外側）。
- 今ある画像（`docs/assets/readme/` 直下など）。**消さない。** ほかの文書や画面が使っている。
- `archive/`、`docs/evidence/`（`AGENTS.md` §6）。

**公開サイトでやってよい操作（これだけ）**

- ページを開く、スクロールする、タブやカテゴリを押して表示を切り替える、メニューを開く。
- `/noah/pain` で、例の文を押して「道を出す」を押す（この計算は端末の中だけで行われる）。
- `/noah/engineering` の入力欄に字を打つ（**送信はしない。Enter も押さない**）。

**公開サイトでやらない操作**

- サインイン、登録、購入、「接続」「頼む」「使う」「送信」など、Agent を動かす・外へ送る操作。
- フォームの送信、プロフィールの編集、保存、コメント、投稿。
- 撮影のたびに新しい匿名のブラウザを使う。本人や誰かの account の情報が写る状態で撮らない。

## 3. 撮影の準備

### 3.1 フォント（必ず最初に確かめる）

公開サイトは、日本語を端末の標準の字で表示します。Linux の標準は IPA ゴシックで、実際のスマホや Mac の見た目と違います。**Noto Sans JP で表示される状態にしてから撮ります。**

この環境には、2026-12-08 に入れてあります。次のコマンドの結果が `Noto Sans JP` なら、そのまま進みます。

```sh
fc-match "sans-serif:lang=ja"
```

違う時は、次の手順で入れます。

```sh
mkdir -p /tmp/fontpkg && cd /tmp/fontpkg && npm init -y >/dev/null && npm install --no-audit --no-fund @expo-google-fonts/noto-sans-jp
mkdir -p ~/.local/share/fonts/noto-sans-jp ~/.config/fontconfig
cp node_modules/@expo-google-fonts/noto-sans-jp/*/NotoSansJP_*.ttf ~/.local/share/fonts/noto-sans-jp/
```

`~/.config/fontconfig/fonts.conf` に、次の内容を書いて `fc-cache -f` を実行します。

```xml
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <alias binding="strong"><family>sans-serif</family><prefer><family>Noto Sans JP</family></prefer></alias>
  <alias binding="strong"><family>system-ui</family><prefer><family>Inter</family><family>Noto Sans JP</family></prefer></alias>
  <alias binding="strong"><family>ui-sans-serif</family><prefer><family>Inter</family><family>Noto Sans JP</family></prefer></alias>
  <match target="pattern"><test name="lang" compare="contains"><string>ja</string></test><edit name="family" mode="prepend" binding="strong"><string>Noto Sans JP</string></edit></match>
  <selectfont><rejectfont><pattern><patelt name="family"><string>IPAGothic</string></patelt></pattern><pattern><patelt name="family"><string>IPAPGothic</string></patelt></pattern></rejectfont></selectfont>
</fontconfig>
```

### 3.2 ブラウザの設定

Python の Playwright を使います（この環境に入っています。`ffmpeg` と Pillow もあります）。

| 項目 | PC | スマホ |
| --- | --- | --- |
| 起動 | `chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])` | 同じ |
| 画面の大きさ | 1280 × 800 | 390 × 844 |
| 倍率（`device_scale_factor`） | 2 | 3 |
| そのほか | `locale="ja-JP"`、`timezone_id="Asia/Tokyo"`、`color_scheme="dark"` | 左に加えて `is_mobile=True`、`has_touch=True`、Android の Chrome の user agent |

- 撮る物ごとに `new_context()` で新しい匿名のブラウザを作ります。保存した状態は持ち越しません。
- ページは、ブラウザの中で描かれます。開いた直後は「保存先を準備しています…」だけが出ます。`goto(…, wait_until="domcontentloaded")` → `wait_for_load_state("networkidle", timeout=15000)`（時間切れは無視）→ 4 秒待つ、の順で待ちます。その後、「保存先を準備しています」の字が消えている事と、画面の中の `<img>` が読み込まれている事（`naturalWidth > 0`）を確かめてから撮ります。
- 撮った元の画像と途中の物は、リポジトリの外の作業フォルダに置きます（場所は、実行する時に渡されます。以下「作業フォルダ」）。リポジトリに入れるのは、4 章の 11 個の仕上がりだけです。
- サンドボックスから `https://avoado.si` と `https://avocadomini.si` へは、直接届きます（2026-12-08 に確認）。届かなくなった時は、ほかの入口を探さずに、その事を報告します。

## 4. 作る画像の一覧（11 個）

置き場所は、全部 `docs/assets/readme/2026-12/` です。形式は WebP です。角を丸くする物は、角の外側を透明にします（GitHub の明るい画面でも暗い画面でも、黒いカードに見せるため）。

| # | ファイル名 | 何を撮るか | 仕上がり |
| --- | --- | --- | --- |
| 1 | `noah-home-still.webp` | PC。`https://avoado.si/noah` を開いたままの最初の画面（「すべて」のまま。スクロールしない）。ヘッダー、カテゴリの行、動く表紙の 5 列が入る。表紙は動くので、8〜10 枚撮って、絵が一番はっきりした瞬間を選ぶ | 1600 × 1000。角丸 24px、外枠 1px `#2a2a2e`。450KB 以内 |
| 2 | `noah-home.webp` | 1 と同じ画面の、動く画像（表紙が動いている 5 秒ほど）。画面は動かさない（スクロールしない） | 幅 880〜960。8fps ほど、5〜6 秒、無限ループ。**3MB 以内**。角丸は付けられたら付ける（付けられなければ四角のままでよい） |
| 3 | `tile-noah.webp` | Noah のホームの、表紙が並ぶ所だけ（ヘッダーや字の行を入れない）。スマホ幅の 2 列でも、PC の 3 列分でもよい。小さく表示しても絵がわかる方を選ぶ | **800 × 1000**（4:5）。角丸 44px。200KB 以内 |
| 4 | `tile-eve.webp` | スマホ。`https://avoado.si/noah/engineering`。ドット絵のトラ、「what do u want？」、その下の 1 行、入力欄が入る範囲（ヘッダーは入れない） | 800 × 1000。角丸 44px。150KB 以内 |
| 5 | `tile-mii.webp` | 撮らない。今ある `docs/assets/readme/mii-tower-on-dock.webp`（1672 × 941）から、本体が中央に来るように 4:5 で切り出す | 800 × 1000。角丸 44px。150KB 以内 |
| 6 | `noah-phone-3up.webp` | スマホの 3 画面を横に並べた 1 枚。左から (a) カテゴリで絞った一覧、(b) 困りごとから選ぶ、(c) Agent の詳細。くわしくは 4.1 | **1600 × 1039**。それぞれの画面は 480 × 1039、角丸 36px、外枠 2px `#2a2a2e`、間は 60px、背景は透明。450KB 以内 |
| 7 | `noah-portfolio.webp` | PC。`https://avoado.si/noah/profile`（`/noah/manage/cloud?view=profile` へ移る）。ヘッダーから、PORTFOLIO の大きな字と人物の影、「Agentの仕事場」の見出しまで | 1280 × 720。角丸 20px、外枠 1px。300KB 以内 |
| 8 | `noah-usage.webp` | PC。`https://avoado.si/noah/usage`。ヘッダーから、残りの枠の 2 つの円、「誰が、何を、どのくらい使ったか。」の見出しまで | 1280 × 720。角丸 20px、外枠 1px。250KB 以内 |
| 9 | `eve-ask.webp` | PC。`https://avoado.si/noah/engineering`。入力欄に「会議メモから担当者別のタスクを作りたい」と打った状態（**送信しない**）。トラ、見出し、入力欄、相談の例の行が入る | 1600 × 900。角丸 24px、外枠 1px。300KB 以内 |
| 10 | `eve-lineage.webp` | PC。組み合わせ例の 1 つを開き、ページの下の方の「家系図」の節だけ（「家系図」の見出し、親のカードの並び、「この Agent」と版の流れ、子、孫）。くわしくは 4.2 | 幅 1600、高さは成り行き（切らない）。角丸 24px、外枠 1px。350KB 以内 |
| 11 | `esim-plan.webp` | PC。`https://avoado.si/noah/learn` の中の、eSIM の案内のカード（「提供準備中」「継続利用のeSIM 月800円（予定）」と 2 つのボタン）。カードの外に 24px の余白を付けて切り出す | 幅 1600、高さは成り行き。角丸 24px。200KB 以内 |

11 個の合計は 6MB 以内にします。1〜2、6、9〜11 の画像は、README では本文の幅いっぱいに表示されます。本文の幅は、PC の GitHub で 680〜830px ほどです（ブラウザの幅で変わる）。7 と 8 は、横に 2 つ並べて半分の幅で表示されます。3〜5 は、4 つ横に並べて、145〜180px ほどの幅で表示されます。**その大きさに縮めて見て、何の絵かわかる事**を確かめます。

### 4.1 `noah-phone-3up.webp` の 3 画面

- **(a) カテゴリで絞った一覧**: `https://avoado.si/noah`。上のヘッダー（Nöah のロゴ）と、2 列のカードが見える状態。スマホのヘッダーは、ページと一緒に流れて消えます。そのため、スクロールせずに、ヘッダーの「一覧の表示設定」からカテゴリ（2026-12-08 は「開発」）を選び、設定を閉じてから撮ります。動く表紙のホームは、1 と 2 の画像で見せます。
- **(b) 困りごとから選ぶ**: `https://avoado.si/noah/pain`。入力欄の下に、例の文が 3 つあります。1 つを押して「道を出す」を押すと、下に「道」のカード（使う道具、入れる物、確かめられる点）が出ます。3 つの例を全部試して、結果が日本語だけで読みやすい物を選びます（1 つ目の例は、結果に「（スペイン語）」と出るので、ほかの 2 つを先に見ます）。打った文と、「道」のカードの上の方が、同じ画面に入るようにスクロールして撮ります。
- **(c) Agent の詳細**: ホームのカードから 1 つ開きます。表紙、名前、主なボタン、「こんな用途に使えます」が見える最初の画面。どの Agent にするかは、5 章の基準で選びます。候補の例: `LTX-2.5 Motion and Sound`（手と稲妻の表紙）。

### 4.2 `eve-lineage.webp`

`https://avoado.si/noah/engineering/combinations` に、組み合わせ例が 3 つ並びます。それぞれを開いて、一番下の「家系図」を見比べます。「元にした組み合わせ」の親と、版の流れ（版 1 → 版 2）の両方が写る物を選びます（2026-12-08 の時点では、3 つ目の例。親が 5 個）。親が多すぎる例は、縦に長くなりすぎるので選びません（1 つ目の例は親が 10 個で、高さが 1771px になりました）。画面の高さを 1300 にして、節の全体を一度に入れて撮ります。ページの上の方の札（作った人の名前など）は入れず、「家系図」の節だけを切り出します。

## 5. 画像の選び方（どれを写すか）

README は、投資家・提携先と、初めての人が読みます。写す表紙とカードは、次の基準で選びます。

**写す物**

- 絵が強くて、小さくしても何かわかる表紙。
- 名前と説明が最後まで読めるカード。

**どの画像にも写さない物**

- 性的な絵、血や傷が写る絵、成人向け、顔の差し替えのカテゴリ。
- 金融（FX・証券）の紹介の Agent、Princeton 向けの案内、Mac 専用の画面。
- 読み込みの途中（灰色の枠、スピナー）、エラーの表示、空の一覧。

**ホームの最初の画面（1 と 2）だけの決まり**

1 と 2 は、「本番のホームは今こう見える」を見せる画像です。本人が公開のホームに置いている物を、そのまま写します。

- 左上の「文字整形Agent（購入テスト）」のように、名前に「テスト」と付いたカードも、そのまま写す。
- 表紙の生成映像に写る人（スケートボードの人、空を飛ぶ人、床に手をつく人など）も、そのまま写す。
- 上の「どの画像にも写さない物」が最初の画面に入った時は、撮らずに報告する。

**そのほかの画像（3〜11）の決まり**

- 名前に「テスト」「購入テスト」と付いた物は写さない。
- 人の顔が大きく写る瞬間は避け、別の瞬間か別の Agent を選ぶ（小さく表示する画像では、顔が主役に見えてしまうため）。

表紙は、時間で動き、日によって並びも変わります。基準に合わない物が入る時は、撮る瞬間・スクロールの位置・カテゴリを変えて、合う画面を探します。**画像を塗りつぶしたり、ぼかしたり、表紙を差し替えたりはしません。** 実画面のまま、写す範囲と時だけで選びます。

候補を 2〜3 枚撮って見比べ、選んだ理由を 9 章の報告に 1 行ずつ書きます。

## 6. 画像の作り方

- **縮小**: 倍率 2〜3 で撮った元の画像を、Pillow の `LANCZOS` で仕上がりの大きさに縮めます。引き伸ばしは 1.1 倍までにします。
- **角丸**: 仕上がりの大きさにしてから、角丸の長方形のマスクを 4 倍の大きさで描いて縮め（ぎざぎざを消すため）、透明度に使います。外枠は、同じ角丸で 1px（3up の各画面は 2px）の線を上に描きます。
- **保存**: `image.save(path, "WEBP", quality=86, method=6)`。上限を超えたら、品質を 80 まで下げます。それでも超えたら報告します。
- **3up の並べ方**: 1600 × 1039 の透明な画像に、左端 20px から、480 × 1039 の 3 画面を 60px の間で置きます。
- **動く画像**: 画面を 8fps ほどで 40〜48 枚撮り（`page.screenshot` を続けて呼ぶ。倍率は 1 でよい）、`ffmpeg` の `libwebp_anim` でつなぎます。例:

  ```sh
  ffmpeg -y -framerate 8 -i frame-%03d.png -vf "scale=920:-2:flags=lanczos" -c:v libwebp_anim -lossless 0 -q:v 58 -compression_level 6 -loop 0 noah-home.webp
  ```

  3MB を超えたら、`-q:v` を 50 まで下げる → 幅を 880 にする → 枚数を 40 にする、の順で下げます。出来たら、こま数（`n_frames`）と大きさを確かめます。動いて見える事（1 枚目と 20 枚目が違う事）も確かめます。作れなかった時は、2 章の「`README.md` で変えてよい 2 つ」の 2 の通りにして、報告します。
- **確かめ**: 出来た画像を 1 つずつ開いて見ます。README での表示の幅（4 章）に縮めた物も見ます。字が読める事、端が切れていない事、5 章の「写さない物」が入っていない事を確かめます。

## 7. 作業 B: 旧 README の本文を移す

### 7.1 元と行き先

元は、作り直す前の README（631 行）です。次のコマンドで読めます（作業フォルダにも、同じ内容の写しが渡されます）。

```sh
git show 8aaf59ab3117545e317607977ec62c7a6dfae861:README.md
```

下の表の行番号は、この 631 行の物です。範囲は、両端を含みます。**文は 1 字も変えません。** 変えるのは、7.2 のリンクの行き先と、7.3 の見出しの段だけです。入れる場所は、各ファイルの `<!-- moved-from-readme:start -->` と `<!-- moved-from-readme:end -->` の間です（`docs/products/README.md` だけは、目印が 2 組あります）。

| 行き先 | 入れる順 | 旧 README の行 |
| --- | --- | --- |
| `docs/products/noah.md` | ① 小見出し `### READMEの冒頭にあった案内` を付けて | 8、10、14 |
| | ② そのまま | 105〜301 |
| | ③ 小見出し `### READMEの末尾にあった追記` を付けて | 581〜585、605〜613、631 |
| `docs/products/noah-public-launch.md` | そのまま | 377〜450 |
| `docs/products/eve.md` | ① そのまま | 58〜103 |
| | ② 小見出し `### READMEの末尾にあった追記` を付けて | 615、623 |
| `docs/products/compute.md` | 小見出し `### READMEの末尾にあった記録` を付けて | 617〜621、625〜629 |
| `docs/products/esim.md` | そのまま | 476〜505 |
| `docs/products/rockstaros.md` | そのまま（この順で） | 303〜330、452〜474 |
| `docs/products/mac.md` | そのまま | 332〜375 |
| `docs/products/mii.md` | ① 小見出し `### READMEの冒頭にあった紹介` を付けて | 3、5、16〜23 |
| | ② そのまま | 29〜56 |
| | ③ 小見出し `### READMEの末尾にあった追記` を付けて | 589〜603 |
| `docs/products/development.md` | そのまま。ただし 569 行と 571 行（`<!-- project-overview:start -->` と `<!-- project-overview:end -->` の 2 行）は入れない。間の 570 行の文は入れる | 531〜577 |
| `docs/products/README.md` の `goal` の目印の間 | そのまま | 12 |
| `docs/products/README.md` の `status` の目印の間 | そのまま（`## 今どこまで動くか` の見出しの行 509 と、その上の `<a name="status"></a>` の行 507 は入れない） | 511〜529 |

**移さない行**（構造だけの行なので、どこにも入れません）: 1（題名）、25 と 27（古い目次）、507 と 509（上の表の通り）、569 と 571（目印）、579（「目次に戻る」）。

空行は、段落の区切りとして元の通りに保ちます。範囲の途中の空行も、そのまま入れます。

### 7.2 リンクの行き先を直す

移した先は `docs/products/` なので、リポジトリのルートは `../../` です。次の通りに直します。

| 元の書き方 | 直した書き方 |
| --- | --- |
| `](docs/…)`、`src="docs/…"`、`srcset="docs/…"` | `](../…)`、`src="../…"`、`srcset="../…"` |
| `](codex/…)`、`](toolkits/…)`、`](lib/…)`、`](app/…)`、`](components/…)`、`](services/…)`、`](scripts/…)`、`](systems/…)`、`](sites/…)`、`](data/…)`、`](examples/…)`、`](tests/…)`、`](.cursor/…)` | 先頭に `../../` を付ける |
| `](project.md…)`、`](CHANGELOG.md)`、`](package.json)`、`](package-lock.json)`、`](avokado.code-workspace)` | 先頭に `../../` を付ける |
| `](/noah/…)` のように `/` で始まる物（サイトの中の道） | `](https://avoado.si/noah/…)` |
| `](#status)` | `](../../README.md#status)` |
| `](#contents)` | `](../../README.md#contents)` |
| そのほかの `](#名前)` | その `<a name="名前"></a>` が同じファイルに移っていれば、そのまま。別のファイルに移っていれば `](ファイル名#名前)`。行き先: `films`・`mii` → `mii.md`、`eve` → `eve.md`、`catalog`・`noah-tools` → `noah.md`、`architecture`・`rockstaros` → `rockstaros.md`、`noah-mac` → `mac.md`、`noah-public` → `noah-public-launch.md`、`esim` → `esim.md`、`development` → `development.md` |
| `https://…` で始まる物 | 変えない |

表に無い形のリンクを見つけたら、行き先のファイルが実在する形に直して、報告に書きます。

### 7.3 見出しの段を 1 つ下げる

移した本文の `## ` で始まる行は `### ` に、`### ` で始まる行は `#### ` にします（各ページの見出しの下に収めるため）。コードの囲み（```` ``` ````）の中の行は変えません。7.1 で付ける小見出しは、表に書いた通り `### ` です。

## 8. 作業 C: 自己点検

終わったら、次を全部確かめます。落ちた物は直してから、もう一度確かめます。

1. **画像が全部ある**: `README.md` と `docs/products/*.md` の中の、`https://` で始まらない `src`・`srcset`・`![…](…)` の行き先が、全部実在する。
2. **リンクが切れていない**: 同じ 2 か所の、`https://` と `#` で始まらない `](…)` の行き先（`#` より前）が、全部実在する。`](ファイル#名前)` の形は、その名前の `<a name>` か見出しが、行き先のファイルにある。
3. **移し忘れが無い**: 旧 README の空でない行のうち、7.1 の「移さない行」以外の全部が、`docs/products/` のどれか 1 つのファイルにある（リンクの行き先と見出しの `#` を除いて比べる）。2 つのファイルに同じ行を入れていない。
4. **README の決まり**: `README.md` が 200 行以内。次の語句がある: `R5を現行設計`、`シミュレーション・実験室接続は未実装`、`docs/avocado-mini-r5/README.md`、`製造承認は**保留中**`、`R5実機試験の完了実績は0件`、`[全タスクの進捗](project.md#`、`product-baseline.md`、`<!-- project-overview:start -->`。次の語句が無い: `<!-- project-status:start -->`、`codex/os-game-design-review-20260909`。
5. **画像の大きさ**: 4 章の表の大きさと上限の通り。合計 6MB 以内。
6. **今ある検査**（`npm ci` をしなくても動く物だけでよい。動かない時は、その理由を報告する）:

   ```sh
   node scripts/check-sky.mjs
   node scripts/check-product-baseline.mjs
   node scripts/project-status.mjs --check
   node --experimental-strip-types --test tests/avocado-r5-docs.test.mjs
   ```

7. **片付け**: リポジトリの中に、途中の画像や試しのスクリプトを残していない（`git status --short` で、4 章の 11 個と `docs/products/` と、2 章で許した `README.md` の変更だけが増えている）。

## 9. 報告の形

最後に、次の形で報告します。Fable がこれを読んで、確認と commit をします。

1. **画像の表**: 11 個それぞれの、ファイル名・大きさ（幅 × 高さ）・容量・撮った URL・選んだ理由（1 行）。動く画像は、こま数も。
2. **5 章の基準で外した物**: 何を、なぜ外したか。
3. **`README.md` で変えた所**: `alt` を変えた行と、変える前・後。
4. **`README.md` の本文と、撮れた画面が合わない所**: 変えずに、ここに書く（例: 「5 列と書いてあるが、撮った画面は 4 列だった」）。
5. **作業 B の結果**: ファイルごとの入れた行数、7.2 の表に無くて自分で直したリンク、8 章の 1〜3 の結果。
6. **8 章の 4〜7 の結果**: コマンドと、通った・落ちた。
7. **できなかった事と、その理由**。

確認用に、11 個の画像を 1 枚に並べた見本（作業フォルダの `contact-sheet.png`）も作ります。

## 10. やらないこと

- commit、push、PR の作成、main への反映。
- 公開サイトでの、サインイン・登録・購入・Agent の実行・送信（2 章）。
- `README.md` の本文の書き換え（2 章の 2 つ以外）。
- 今ある画像やファイルの削除。
- 画面の塗りつぶし・ぼかし・表紙の差し替え（5 章）。
- 新しい検査スクリプトや npm scripts の追加（本人の回答は「規則だけ変える」）。

## 11. 次に撮り直す時

画面が大きく変わったら、`docs/assets/readme/<年>-<月>/` を新しく作り、3〜6 章の手順で撮り直して、`README.md` の画像の道を新しいフォルダへ向けます。古いフォルダは消しません。図と札の直し方は `docs/assets/readme/2026-12/src/README.md` にあります。

README の表の中には、札の画像を置きません。GitHub の表は、列が細くなると画像を潰すためです。表の中の札は「公開中」のように文字で書きます。

README の図は、mermaid ではなく画像にします。GitHub は mermaid の図の右下に操作ボタンを重ねるので、右下の箱が隠れるためです。

## 12. 2026-12-08 の実行の記録

**出来た画像（`docs/assets/readme/2026-12/`、合計 1.9MB）**

| ファイル | 大きさ | 容量 | 撮った所・選んだ理由 |
| --- | --- | --- | --- |
| `noah-home-still.webp` | 1600 × 1000 | 111KB | PC のホーム「すべて」の最初の画面。10 枚のうち、稲妻・ロボット・スケートボードがはっきり写る 1 枚 |
| `noah-home.webp` | 920 × 576、46 こま（8fps） | 1.05MB | 同じ画面の動く画像。スクロールなし、無限ループ |
| `tile-noah.webp` | 800 × 1000 | 39KB | スマホのホームの 2 列。スケートボードの足とロボットの表紙（顔が写らない瞬間） |
| `tile-eve.webp` | 800 × 1000 | 42KB | スマホの Eve。トラ、見出し、入力欄、相談の例 |
| `tile-mii.webp` | 800 × 1000 | 51KB | `mii-tower-on-dock.webp` から、本体を中央にして切り出し |
| `tile-compute.webp` | 800 × 1000 | 15KB | 図（`src/tile-compute.html`） |
| `noah-phone-3up.webp` | 1600 × 1039 | 123KB | (a) カテゴリ「開発」の一覧、(b) 困りごとの例 3（結果が日本語で読める）、(c) open-robotics-plugin の詳細 |
| `noah-portfolio.webp` | 1280 × 720 | 31KB | `/noah/profile`。PORTFOLIO の字と「Agentの仕事場」の見出しまで |
| `noah-usage.webp` | 1280 × 720 | 40KB | `/noah/usage`。2 つの円と見出しまで |
| `eve-ask.webp` | 1600 × 900 | 46KB | PC の Eve。入力欄に字を打った状態（送信していない） |
| `eve-lineage.webp` | 1600 × 1535 | 95KB | 組み合わせ例の 3 つ目（親 5、版 1 → 版 2）の家系図 |
| `esim-plan.webp` | 1600 × 338 | 24KB | `/noah/learn` の eSIM の案内のカード |
| `figure-compute.webp`・`figure-sharing.webp`・`figure-architecture.webp` | 2000 × 1000 | 82KB・65KB・83KB | 図（`src/` の HTML） |
| `logo-avokado.webp` | 288 × 288 | 23KB | `public/brand/avokado-rainbow-transparent-66dfbd0d.png` を縮めた物（冒頭のロゴ） |

**最初の指示から変えた所（4・5 章に反映済み）**

- 最初の指示は「テストのカードと、人が写る表紙を写さない」でした。その通りに撮ると、ホームの画像が、字だけのカードが並ぶ「開発」カテゴリの一覧になり、動く表紙が 1 つも写りませんでした。ホームの最初の画面（1 と 2）は、本番のホームをそのまま写す決まりに変えて、撮り直しました。
- 家系図は、親が 10 個の例だと高さが 1771px になりました。親が 5 個で、版の流れも写る 3 つ目の例に替えました。
- 「今どこまで動くか」の表の札は、画像から文字に変えました（列が細くなると画像が潰れるため）。
- 「全体のつながり」の図は、mermaid から画像（`figure-architecture.webp`）に替えました。GitHub は mermaid の図の右下に操作ボタンを重ねるので、最後の箱「みんなの計算」が隠れたためです。

**記録の移動（作業 B）**

- 旧 README（`8aaf59a` の 631 行）の空でない行のうち、構造だけの 8 行を除く 352 行を、`docs/products/` の 10 ファイルへ移しました。書き換えたリンクの行き先は 196 個で、切れたリンクは 0 個です。
- 移すスクリプトとは別に書いた点検で、11 か所すべてが「決めたファイルに、決めた順番で、ちょうど 1 回ずつ」ある事を確かめました。

**確かめた事**

- `node scripts/check-sky.mjs`、`node scripts/check-product-baseline.mjs`、`node scripts/project-status.mjs --check`、`node --experimental-strip-types --test tests/avocado-r5-docs.test.mjs`、`node --experimental-strip-types scripts/check-design-document-index.mjs`、`node scripts/check-repository-map.mjs`、`node scripts/check-repository-hygiene.mjs` は通りました。
- `npm run verify` の全体は、PR の自動検査で確かめました。7 つの検査のうち 6 つ（秘密情報の検査を含む）は通りました。`verify` は、テストより前の段階は全部通り、テストは 6,629 件のうち 6,587 件が通過、34 件が失敗です。失敗は main（`8aaf59a`）と同じ 34 件で、テストの名前も一致します。原因は `components/noah-locale` を読み込めない事で、この task の変更とは関係がありません。この task で増えた失敗は 0 件です。
- README を、GitHub の表示に合わせた手元の画面で、明るい画面・暗い画面、本文の幅 678px・948px、スマホの幅 390px で開いて見ました。切れた画像は 0 個です。
- PR は [#246](https://github.com/iceiceice999/rock/pull/246) です。GitHub の実際の画面（PR のブランチの README）でも開いて、明るい画面・暗い画面で、画像が全部表示される事を確かめました。
