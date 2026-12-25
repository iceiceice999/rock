# 261 — 奥の入口の次の段（申請が済んだ場所を、その場で出す。共有から入る。ほか）

前の票は [task 260](260-noah-deep-bridge.md)。設計は [docs/services/noah-deep-bridge.md](../../docs/services/noah-deep-bridge.md)、決まりは [docs/noah/spec-260-deep-bridge.md](../../docs/noah/spec-260-deep-bridge.md)（下では「spec」）。この票は、6 つの小さい作業の束である。**1 は、本人の申請が済んだ場所だけを作る。申請は外への申込なので、本人が出す（[AGENTS.md](../../AGENTS.md) 6 章）。** 2〜6 は、申請を待たずに作れる。

## 1. 申請が済んだ場所を「その場で出す」に上げる

**2026-12-25 の状態（W-noah-deep-3）。**4 つの場所とも、申請や登録が済んだ記録がリポジトリに無いので、届き方も接続口も変えていない。e-Stat は、サーバーを通る形の設計だけを書いた: [noah-deep-estat.md](../../docs/services/noah-deep-estat.md)。本人の確かめが出るまで作らない。

本人が済ませた場所から、1 つずつ作る。場所の一覧（`lib/noah-deep-places.ts`）の `reach` を `direct` に変え、接続口を足し、`why` と `next` と `credit` を直す。見本は `tests/fixtures/noah-deep/next-*.{json,xml}`（2026-12-11 の実際の応答）。

| 場所 | 本人がする事 | 作り方 |
| --- | --- | --- |
| 国立国会図書館サーチ | API 利用申請（<https://form2.ndl.go.jp/form/pub/ndl07/api>）。会社が使う事、続けて使う事を書く | `https://ndlsearch.ndl.go.jp/api/opensearch?any=<言葉>&cnt=5`。RSS の XML（見本 `next-ndl-opensearch.xml`）。ブラウザーの頁から直接呼べる（`access-control-allow-origin: *` を 12-11 に確かめた）。`<item>` ごとに `<title>`・`<link>`・`<author>`・`<dcterms:issued>`・`<dc:publisher>`・`<category>` を読む。`<description>` の HTML は使わない。画面に「国立国会図書館サーチの API を使っています」と書く。データの出し手ごとの条件は <https://ndlsearch.ndl.go.jp/help/api/provider> を読んで、許されている出し手だけに絞る（`dpid`） |
| CiNii Research | 開発者の登録（会社で使う事を、先にメールで伝える）。<https://support.nii.ac.jp/ja/cinii/api/developer> | `https://cir.nii.ac.jp/opensearch/all?q=<言葉>&format=json&count=5&appid=<ID>`。JSON（見本 `next-cinii-opensearch.json`）。`items[]` の `title`・`dc:creator`・`prism:publicationName`・`prism:publicationDate`・`link.@id`。ID を端末に置いてよいかを、登録の時の決まりで確かめる。置けないなら、下の e-Stat と同じ形にする |
| J-STAGE | WebAPI の営利利用の申請。<https://www.jstage.jst.go.jp/static/pages/WebAPI/-char/ja> | `https://api.jstage.jst.go.jp/searchapi/do?service=3&text=<言葉>&count=5`。Atom の XML（見本 `next-jstage-search.xml`）。ブラウザーの頁からは直接呼べない（12-11 の応答に、許す印が無い）ので、届き方は `extension`。24 時間を超えて、機械が読める形で置かない。「Powered by J-STAGE」を、J-STAGE へのリンク付きで出す。API を、頁の主な中身にしない決まりがあるので、ほかの場所と並べて出す |
| e-Stat | 利用の登録とアプリケーション ID。<https://www.e-stat.go.jp/api/> | ID は他の人に譲れない・貸せない決まりなので、端末に置かない。**サーバーを通る形の設計を、先に書く**（言葉が Noah のサーバーを通る、初めての場所になる。画面に、その事を書く。言葉は記録しない。応答は短い時間だけ置く）。鍵が無い時の応答は見本 `next-estat-no-key.json` |

EDINET は、鍵が要り、言葉で探す口が無い。会社の名前から EDINET コードを引く表が要る。別の票にする。

## 2. Android の「共有」から入る

**2026-12-25 直した形（W-noah-deep-4）。下の 6 つの箇条書きの形では作らない。** 理由: `app/web-app-manifests.ts` には、もう受け取り箱への `share_target`（`/api/noah/inbox/share-target`）がある。1 つのアプリが持てる共有の受け口は 1 つなので、`/noah/share` を足すと、受け取り箱の共有が壊れる。

- 共有の受け口は、受け取り箱のまま変えない。サービスワーカーも変えない。
- 受け取り箱の、文の入った項目に「奥を見る」を足した。押すと、`noahHandoffPut` で、端末の中だけで `/noah/deep` へ渡す。文は URL に載らない。
- ボタンの近くに「受け取り箱の文は、Noah のサーバーにあります。奥の入口でたずねた事は、サーバーに残りません。」と出す。

初めの案（記録。作らない）:

X やブラウザーの共有から、Noah を選ぶと、文が `/noah/deep` の欄に入る。

- `app/web-app-manifests.ts` の `noahWebManifest()` に `share_target` を足す。`{ action: '/noah/share', method: 'POST', enctype: 'multipart/form-data', params: { title: 'title', text: 'text', url: 'url' } }`。GET にしない（言葉が URL に載るため）。
- `public/sw.js` の `fetch` の頭に、`POST` で `/noah/share` の時だけの分かれ道を足す。フォームを読み、`text`（無ければ `title`）と `url` をつないで 2,000 字に切り、渡しの形（spec 7 章の `{ kind: 'deep', text, at }`）で、サービスワーカーの置き場（Cache Storage か IndexedDB）に置き、`/noah/deep` へ 303 で送る。サーバーへは送らない。
- `/noah/deep` は、開いた時に、その置き場も 1 回だけ読んで消す。
- サービスワーカーが入っていない時は、`/noah/share` への POST がサーバーに届く。その時は、中身を読まずに `/noah/deep` へ 303 で送る口を 1 つ置く（文は渡らない。画面に「もう一度、共有してください」と出す）。
- iPhone の Safari は、共有の受け取りに対応していない（[WebKit bug 194593](https://bugs.webkit.org/show_bug.cgi?id=194593)）。iPhone は「貼り付ける」で入る。
- サービスワーカーを変える時は、今ある試験（`tests/` の `sw` を読む物）を全部通し、版の名前（`CACHE`）を上げる。

## 3. 画面の文を 6 つの言語にする

**2026-12-25 実装した（W-noah-deep-5）。**試験は `tests/noah-i18n-deep.test.mjs`。

`lib/noah-i18n-deep.ts` を作り、spec 9 章の文の 5 つの言語（en・zh-CN・ko・es・ar）を入れ、`lib/noah-i18n.ts` につなぐ。場所の `holds`・`why`・`next` も入れる。場所の名前と、相手から来た文は訳さない。

## 4. 「今きいていそうな物」の道に足す

**2026-12-25 実装した（W-noah-deep-7）。**`noahNeedDeepExit` が、わからない・見つからない負か、調べている所の時だけ出す。道の段・カード・点は変えない。

困りごとが「調べれば済む」型の時に、奥の入口を道として出す（[spec-176](../../docs/noah/spec-176-need-resolution.md)）。部品のカード（`data/noah-part-cards.json`）は、本番で動いた道具だけを載せる決まりなので、奥の入口はカードにせず、`lib/noah-need-route.ts` に「調べる」の役割の時の出口として足す。意味の近さの数（`data/noah-part-card-vectors.json`）は変えない。

## 5. 拡張の一周を、実際の Chrome で確かめる

公開の後に、本人の Chrome で、次を確かめて、結果を [docs/products/noah.md](../../docs/products/noah.md) に書く。

1. 外のサイトで文を選び、右クリック →「Nöah で奥を見る」→ `/noah/deep` が開き、欄に文が入る。URL に文が無い。
2. ポップアップの「これ不便」→ `/noah/pain` が開き、欄に文が入る。
3. `/noah/deep` で、arXiv がその場で出る（拡張がある時）。
4. 拡張を切った時、arXiv が「入口を開く」になる。

## 6. mii の声

**2026-12-25 設計を書いた: [noah-deep-voice.md](../../docs/services/noah-deep-voice.md)。コードはまだ無い。**

mii は、同じ式（`lib/noah-deep-*.ts`）を使い、場所ごとの件数と、1 件目の題を声で読む。画面が無いので、資料の一覧は、スマホの Noah へ送る。設計を先に書く（[04](../../docs/structure/04-eve-noa-amc-sky.md) の 3 章の書式）。

## 申請が要らない小さい直しの候補（2026-12-11。実装の見直しで見つけた。ノエルが「進めて」と言った時に、上から）

| 事 | 今 | 直しの案 |
| --- | --- | --- |
| 札の書き方 | 場所の名前と持ち主が同じ時に「Crossref（Crossref）」と出る | 同じ時は、かっこを省く（`lib/noah-deep-cite.ts`。決まりの正本の 6 章も直す） |
| 開いた直後の画面 | 言葉が無い時に、「探す言葉が要ります。」が 7 枚の枠に並ぶ（スマホで長い） | 言葉が無い間は、「その場所で探す」と「入口だけ案内する場所」を、畳んだ形（`<details>`）で出す |
| カタカナと漢字が続く言葉 | 「マイナ保険証」が「マイナ」と「保険証」に分かれて、言葉の枠を 2 つ使う | カタカナの語と漢字の並びが、間に何も挟まずに続く時は、1 つの言葉にする（10 字まで）。「インボイス制度」も 1 つになるので、当たる件数が変わる。実際の文で確かめてから決める |
| 言葉の減らし方 | 0 件の時、3 つ → 1 つに減らす | 3 つ → 2 つ → 1 つ、と 1 つずつ減らす（通信が 1 回増える。国会会議録は 3 秒空けるので、待ち時間も増える） |
| 「税収上振れ」 | 「税収上」になる | 語に分けた結果が「上・振・れ」の時の決まりを足す。ほかの言葉を壊さないかを、実際の文で確かめてから |
| ひらがなだけの名詞 | 「がん」「こども」「いじめ」が取れない | よく出る語の短い一覧を持つか、「言葉を足す」の欄の近くに、その事を 1 行書く |

2026-12-11 作業票 272 の行 M で上の小修正を実装した。ひらがなだけの名詞は手入力の案内を選んだ。絞り直しは、見つかった時または 1 語で止め、場所ごとの間隔を保つ。対象試験 92 件が成功。Chrome の 390 px と 1280 px で、空入力と入力済みの開閉、横はみ出し 0、44 px 未満の操作箇所 0 を確認した。
