# キャラクター・遺伝子の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 36

## 2026-12

◐ 2026-12-25　**質の数は、血の割合とは別の数にする**　— 仮の決め。作者への分配に使わない。照合済みの成績ができるまで、画面に出さない。　〔設計書だけ: `docs/noah/agent-genome.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L51)<br>
│<br>
● 2026-12-25　**登録した組み合わせと外の台帳の Agent は、親に選べない**　— 仮の決め。作者の印を持てないため。名義が移ると、前の持ち主の印は効かない。設定 NOAH\_GENE\_MERGE は閉じたまま。　〔コードあり（設定で閉じている）: `lib/noah-gene-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L54)<br>
│<br>
● 2026-12-25　**Agent を合わせる操作は、2 つずつ**　— 仮の決め。3 つ以上の親の記録は受ける。設定 NOAH\_GENE\_MERGE は閉じたまま。　〔コードあり（設定で閉じている）: `lib/noah-gene.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L50)<br>
│<br>
● 2026-12-14　**Eve のキャラクターから Web 版の Eve を開く**　— Noah のホームで Eve を押すと Web 版の Eve を開く。　〔コードあり: `components/noah-home-mascots.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L230)<br>
│<br>
● 2026-12-14　**Noah のホームで白虎と Eve が歩く**　— 元のドット絵を使い、利用者が散歩を止められるようにする。　〔コードあり: `components/noah-home-mascots.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L257)<br>
│<br>
● 2026-12-14　**シルバからタイムラインの銘柄を見る**　— 白虎の名前はシルバ。押すとホームのタイムラインにある Agent の銘柄情報と詳細へのリンクを表示する。　〔コードあり: `components/noah-home-mascots.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L229)<br>
│<br>
◐ 2026-12-13 18:54　**外の権利元の候補: IPX・サンリオ・クリプトン**　— 「自分で考えて。サンリオとかいいよね…そういうの探して」。問い合わせを送るのは本人の許可の後。　〔設計書だけ: `docs/noah/pass-cabin-ark-20261213.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L316)<br>
│<br>
● 2026-12-13 18:54　**キャラクターは、たまご（ガチャ）と毎日のパズルで手に入れる**　— 「九個のパズルピースに直して毎日ログインするたびにパズルピースが引かれて（ダブりは超微量のトークンに変わる）九枚揃うとそのキャラクターが使える」 2026-12-25: 着せると、相棒・詳細の絵が、着せた姿に変わるコードを足した。ホームを歩く相棒は、歩く絵がある絵柄だけが変わる。設定 NOAH\_CHARACTERS は閉。本番の表（0082・0087・しまった時刻の列）は、まだ。　〔コードあり（設定で閉じている）: `lib/noah-egg.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L312)<br>
│<br>
● 2026-12-13 18:54　**Noah のトラは白虎。20 の絵柄を Codex が作る**　— 「うん白虎、デザイン考えてからcodexで作って２０案バカかっこいいやつ色々絵柄」。5 つの印を全部の絵柄で守る。　〔コードあり: `design/noah-mascot/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L314)<br>
│<br>
○ 2026-12-13 18:54　**Eve の糸の動き: 工程で糸の形が変わり、できた時にたまごからキャラクターが出る**　— Claude の案。本人が Eve の絵を選んだ時だけ、製品に入れる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L314)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-06 00:07　**合成獣の絵は十二支12枚の絵のセットにする**　— 図形の絵は代わりとして残す。素材サイトの見本はリポジトリに入れない。　〔コードあり: `lib/noah-creature-art.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L376)<br>
│<br>
● 2026-12-06 00:07　**合体した姿は「絵の注文書」で描き、鍵の名前で保存**　— 描くまでは設計図。道具・枚数・費用は本人が決める。合体ラボは npm run noah:lab。　〔コードあり: `scripts/noah-fusion-lab.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L376)<br>
│<br>
● 2026-12-05 19:05　**合体を重ねて進化させる（記録・姿・成長・評価）**　— 親が3つ以上でも姿に出す。何も消えない記録。M&amp;A の評価額は試算で、売買値は当人同士。　〔コードあり: `lib/noah-agent-valuation.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L386)<br>
│<br>
◐ 2026-12-05 18:20　**Agent の絵は写真の粒度、掛け合わせはポケモン方式**　— ジャンル12種類（十二支）にし、分野の中で100種類ほど。遍歴を見せる案は設計の8章。　〔設計書だけ: `docs/noah/agent-genome.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L387)<br>
│<br>
● 2026-12-05　**種族はエージェントごと、ジャンルで分ける**　— 分野ごとに1つ。子は体を1番目の親、頭を最後の親から。何代目は親の最大代+1。珍しさは数えて出す。　〔コードあり: `lib/noah-creature-dex.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L388)<br>
│<br>
● 2026-12-04　**プロフィールカードの色の式を決めた**　— 公開した Agent の棚の割合で、稼ぐ＝黄・教育＝青・暮らし＝赤の色相を重みつきで平均。無ければ色なし。版 noah-card-color/1。　〔コードあり: `lib/noah-profile-card.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L500)<br>
│<br>
● 2026-12-04　**運営がAgentごとにキャラクター属性を自動で決める**　— 色は分野で決まり、お金・税は黄色。かたちは人・ロボット・動物・擬人化。task 170。　〔コードあり: `lib/noah-character-video.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1420)<br>
│<br>
● 2026-12-01　**カバーを16:9にしAgent名を映像の下に出す**　— 17本のカバー。上下の余白なし。タイムラインはGIF、詳細ページは動画。　〔コードあり: `components/noah-art-motion.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L546)<br>
│<br>
● 2026-12-01　**Seedance 2.0の17本をAgentの動画カバーに割り当てる**　— 動画付きの17件をNoahホームの初期表示の先頭に置く。　〔コードあり: `lib/noah-cover-storage.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L547)<br>
│<br>
● 2026-12-01　**初回チュートリアルのガチャで相棒Agentに出会う**　— 各Agentにキャラクターを持たせ、最初のやり取りから必要な情報だけを預けられるようにする。　〔コードあり: `components/noah-companion-tutorial.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L553)<br>
│<br>
● 2026-12-01　**お気に入りのキャラが自分のために動く様子を見せる**　— 口調は再訪時と登録時で一貫。仕草と報告は確認できた仕事の段階に合わせる。　〔コードあり: `lib/noah-companion-registration.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L554)<br>

## 2026-11

○ 2026-11-26　**約1.5万件の動画/GIFをAgentカードに使い、名前を動画上に重ねる**　— 文字は白基準のdifference合成。再生・読込は可視カードだけ。未受領分を割当済みにしない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1364)<br>
│<br>
● 2026-11-25　**カードの絵は「作者の表紙→図解→場面」の順**　— mainのNoahAgentPinに図解を足し、App Store型カードはやめた。ピン図解のtaskは131。　〔コードあり: `components/noah-published-feed.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1292)<br>
│<br>
● 2026-11-25　**ピン画像は収集した動画（音なしmp4・縦3:4）、無いAgentは図解**　— AI中心で足りない所は実写。Agentごとに中身で探す。集めて割り当てるのはtask132（Codex）。　〔コードあり: `scripts/noah-pin-video.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1295)<br>
│<br>
● 2026-11-25　**ピンのカードは題名だけ、図解は見えている間約7秒で繰り返す**　— 保存と「その他」はPCはホバー、スマホは「…」から。Noahの案内（広告を含む）は必ず書く。　〔コードあり: `components/noah-pin-scene.module.css`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1294)<br>
│<br>
○ 2026-11-25　**図解の色を赤・黄・青・白中心のポップな8組に（紫は使わない）**　— 黄金比の並びで1枚ずつ選ぶ。特定の店の色・ロゴは写さない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1293)<br>
│<br>
● 2026-11-24 04:08　**Noahのマスコットはオレンジ1色の「点のトラ」。読み込みでスケボーゲーム**　— 24×10点、目・鼻・縞は穴。難しい版を使い、ふつう版は戻せるよう残す。　〔コードあり: `scripts/noah-offline-entry.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1296)<br>
│<br>
● 2026-11-24　**ピンの絵をバージョンTAKE（24種類の資料の図解）に作り直し**　— 場面の絵はバージョン1として枝に残す。灰色の面に青1色、数は描かない。　〔コードあり: `lib/noah-pin-diagram.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1286)<br>
│<br>
● 2026-11-24　**図解の動きは「ぽよん」を採用（ぴょこっ・ふわっは削除）**　— 形・色・順番は元のまま、部品の出方だけ可愛い動きにした。　〔コードあり: `components/noah-pin-scene.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1288)<br>
│<br>
● 2026-11-24　**図解は motion-prompt（MIT）のコードを写してcanvasで描く**　— 許諾は vendor/motion-prompt/LICENSE。仮の字はAgentの札に、作り話の数は描かない。　〔コードあり: `lib/noah-pin-diagram.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1287)<br>
│<br>
✕ 2026-11-24　**図解の色は1枚ずつ違う深い色の組（App Store風）**　— 字はWCAG 4.5以上で試験が確かめる。並んだカードは同じ色にしない。　〔置き換え済み: `line 971`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1289)<br>
│<br>
○ 2026-11-24　**1枚の絵の配色を黄金比 70:25:5（ベース・メイン・アクセント）**　— 24種の図の形を塗り画素が約72:24:4になるまで直す。試験が確かめる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1291)<br>
│<br>
✕ 2026-11-24　**カードの色相を黄金角（約137.5度）ずつ回して作る**　— 字の大きさ・行の高さ・間も黄金比。表示しないカードがあると後ろの色がずれる。　〔置き換え済み: `line 974`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1290)<br>
│<br>
✕ 2026-11-24　**ピンの絵の動きは「画面に入った時に1回」**　— CSSだけで形・透明度・線の描き足し。動きを減らす設定では止まった絵。　〔置き換え済み: `line 967`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1285)<br>
│<br>
✕ 2026-11-22　**ピンの絵は構図100選のような場面の絵（16の型）**　— 札は元の文にある言葉だけ。棚の17枚はClaude、約1.7万件はlunamaxへ（task131）。　〔置き換え済み: `line 967`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1284)<br>

## 2026-09

◌ 2026-09-08　**グラセフに合うIP・AIインフルエンサー**　— 「このキャラが入れる」オンライン／オフライン。AIインフルエンサー、AIのIP。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L963)<br>
◐ 2026-12-25　**質の数は、血の割合とは別の数にする**　— 仮の決め。作者への分配に使わない。照合済みの成績ができるまで、画面に出さない。　〔設計書だけ: `docs/noah/agent-genome.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L52)<br>
● 2026-12-25　**登録した組み合わせと外の台帳の Agent は、親に選べない**　— 仮の決め。作者の印を持てないため。名義が移ると、前の持ち主の印は効かない。設定 NOAH\_GENE\_MERGE は閉じたまま。　〔コードあり（設定で閉じている）: `lib/noah-gene-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L55)<br>
● 2026-12-25　**Agent を合わせる操作は、2 つずつ**　— 仮の決め。3 つ以上の親の記録は受ける。設定 NOAH\_GENE\_MERGE は閉じたまま。　〔コードあり（設定で閉じている）: `lib/noah-gene.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L51)<br>
● 2026-12-14　**Eve のキャラクターから Web 版の Eve を開く**　— Noah のホームで Eve を押すと Web 版の Eve を開く。　〔コードあり: `components/noah-home-mascots.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L231)<br>
● 2026-12-14　**Noah のホームで白虎と Eve が歩く**　— 元のドット絵を使い、利用者が散歩を止められるようにする。　〔コードあり: `components/noah-home-mascots.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L258)<br>
● 2026-12-14　**シルバからタイムラインの銘柄を見る**　— 白虎の名前はシルバ。押すとホームのタイムラインにある Agent の銘柄情報と詳細へのリンクを表示する。　〔コードあり: `components/noah-home-mascots.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L230)<br>
◐ 2026-12-13 18:54　**外の権利元の候補: IPX・サンリオ・クリプトン**　— 「自分で考えて。サンリオとかいいよね…そういうの探して」。問い合わせを送るのは本人の許可の後。　〔設計書だけ: `docs/noah/pass-cabin-ark-20261213.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L317)<br>
● 2026-12-13 18:54　**キャラクターは、たまご（ガチャ）と毎日のパズルで手に入れる**　— 「九個のパズルピースに直して毎日ログインするたびにパズルピースが引かれて（ダブりは超微量のトークンに変わる）九枚揃うとそのキャラクターが使える」 2026-12-25: 着せると、相棒・詳細の絵が、着せた姿に変わるコードを足した。ホームを歩く相棒は、歩く絵がある絵柄だけが変わる。設定 NOAH\_CHARACTERS は閉。本番の表（0082・0087・しまった時刻の列）は、まだ。　〔コードあり（設定で閉じている）: `lib/noah-egg.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L313)<br>
● 2026-12-13 18:54　**Noah のトラは白虎。20 の絵柄を Codex が作る**　— 「うん白虎、デザイン考えてからcodexで作って２０案バカかっこいいやつ色々絵柄」。5 つの印を全部の絵柄で守る。　〔コードあり: `design/noah-mascot/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L315)<br>
○ 2026-12-13 18:54　**Eve の糸の動き: 工程で糸の形が変わり、できた時にたまごからキャラクターが出る**　— Claude の案。本人が Eve の絵を選んだ時だけ、製品に入れる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L315)　（主な分野: Eve の仕様）<br>
● 2026-12-06 00:07　**合成獣の絵は十二支12枚の絵のセットにする**　— 図形の絵は代わりとして残す。素材サイトの見本はリポジトリに入れない。　〔コードあり: `lib/noah-creature-art.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L377)<br>
● 2026-12-06 00:07　**合体した姿は「絵の注文書」で描き、鍵の名前で保存**　— 描くまでは設計図。道具・枚数・費用は本人が決める。合体ラボは npm run noah:lab。　〔コードあり: `scripts/noah-fusion-lab.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L377)<br>
● 2026-12-05 19:05　**合体を重ねて進化させる（記録・姿・成長・評価）**　— 親が3つ以上でも姿に出す。何も消えない記録。M&amp;A の評価額は試算で、売買値は当人同士。　〔コードあり: `lib/noah-agent-valuation.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L387)<br>
◐ 2026-12-05 18:20　**Agent の絵は写真の粒度、掛け合わせはポケモン方式**　— ジャンル12種類（十二支）にし、分野の中で100種類ほど。遍歴を見せる案は設計の8章。　〔設計書だけ: `docs/noah/agent-genome.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L388)<br>
● 2026-12-05　**種族はエージェントごと、ジャンルで分ける**　— 分野ごとに1つ。子は体を1番目の親、頭を最後の親から。何代目は親の最大代+1。珍しさは数えて出す。　〔コードあり: `lib/noah-creature-dex.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L389)<br>
● 2026-12-04　**プロフィールカードの色の式を決めた**　— 公開した Agent の棚の割合で、稼ぐ＝黄・教育＝青・暮らし＝赤の色相を重みつきで平均。無ければ色なし。版 noah-card-color/1。　〔コードあり: `lib/noah-profile-card.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L501)<br>
● 2026-12-04　**運営がAgentごとにキャラクター属性を自動で決める**　— 色は分野で決まり、お金・税は黄色。かたちは人・ロボット・動物・擬人化。task 170。　〔コードあり: `lib/noah-character-video.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1421)<br>
● 2026-12-01　**カバーを16:9にしAgent名を映像の下に出す**　— 17本のカバー。上下の余白なし。タイムラインはGIF、詳細ページは動画。　〔コードあり: `components/noah-art-motion.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L547)<br>
● 2026-12-01　**Seedance 2.0の17本をAgentの動画カバーに割り当てる**　— 動画付きの17件をNoahホームの初期表示の先頭に置く。　〔コードあり: `lib/noah-cover-storage.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L548)<br>
● 2026-12-01　**初回チュートリアルのガチャで相棒Agentに出会う**　— 各Agentにキャラクターを持たせ、最初のやり取りから必要な情報だけを預けられるようにする。　〔コードあり: `components/noah-companion-tutorial.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L554)<br>
● 2026-12-01　**お気に入りのキャラが自分のために動く様子を見せる**　— 口調は再訪時と登録時で一貫。仕草と報告は確認できた仕事の段階に合わせる。　〔コードあり: `lib/noah-companion-registration.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L555)<br>
○ 2026-11-26　**約1.5万件の動画/GIFをAgentカードに使い、名前を動画上に重ねる**　— 文字は白基準のdifference合成。再生・読込は可視カードだけ。未受領分を割当済みにしない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1365)<br>
● 2026-11-25　**カードの絵は「作者の表紙→図解→場面」の順**　— mainのNoahAgentPinに図解を足し、App Store型カードはやめた。ピン図解のtaskは131。　〔コードあり: `components/noah-published-feed.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1293)<br>
● 2026-11-25　**ピン画像は収集した動画（音なしmp4・縦3:4）、無いAgentは図解**　— AI中心で足りない所は実写。Agentごとに中身で探す。集めて割り当てるのはtask132（Codex）。　〔コードあり: `scripts/noah-pin-video.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1296)<br>
● 2026-11-25　**ピンのカードは題名だけ、図解は見えている間約7秒で繰り返す**　— 保存と「その他」はPCはホバー、スマホは「…」から。Noahの案内（広告を含む）は必ず書く。　〔コードあり: `components/noah-pin-scene.module.css`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1295)<br>
○ 2026-11-25　**図解の色を赤・黄・青・白中心のポップな8組に（紫は使わない）**　— 黄金比の並びで1枚ずつ選ぶ。特定の店の色・ロゴは写さない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1294)<br>
● 2026-11-24 04:08　**Noahのマスコットはオレンジ1色の「点のトラ」。読み込みでスケボーゲーム**　— 24×10点、目・鼻・縞は穴。難しい版を使い、ふつう版は戻せるよう残す。　〔コードあり: `scripts/noah-offline-entry.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1297)<br>
● 2026-11-24　**ピンの絵をバージョンTAKE（24種類の資料の図解）に作り直し**　— 場面の絵はバージョン1として枝に残す。灰色の面に青1色、数は描かない。　〔コードあり: `lib/noah-pin-diagram.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1287)<br>
● 2026-11-24　**図解の動きは「ぽよん」を採用（ぴょこっ・ふわっは削除）**　— 形・色・順番は元のまま、部品の出方だけ可愛い動きにした。　〔コードあり: `components/noah-pin-scene.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1289)<br>
● 2026-11-24　**図解は motion-prompt（MIT）のコードを写してcanvasで描く**　— 許諾は vendor/motion-prompt/LICENSE。仮の字はAgentの札に、作り話の数は描かない。　〔コードあり: `lib/noah-pin-diagram.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1288)<br>
✕ 2026-11-24　**図解の色は1枚ずつ違う深い色の組（App Store風）**　— 字はWCAG 4.5以上で試験が確かめる。並んだカードは同じ色にしない。　〔置き換え済み: `line 971`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1290)<br>
○ 2026-11-24　**1枚の絵の配色を黄金比 70:25:5（ベース・メイン・アクセント）**　— 24種の図の形を塗り画素が約72:24:4になるまで直す。試験が確かめる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1292)<br>
✕ 2026-11-24　**カードの色相を黄金角（約137.5度）ずつ回して作る**　— 字の大きさ・行の高さ・間も黄金比。表示しないカードがあると後ろの色がずれる。　〔置き換え済み: `line 974`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1291)<br>
✕ 2026-11-24　**ピンの絵の動きは「画面に入った時に1回」**　— CSSだけで形・透明度・線の描き足し。動きを減らす設定では止まった絵。　〔置き換え済み: `line 967`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1286)<br>
✕ 2026-11-22　**ピンの絵は構図100選のような場面の絵（16の型）**　— 札は元の文にある言葉だけ。棚の17枚はClaude、約1.7万件はlunamaxへ（task131）。　〔置き換え済み: `line 967`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1285)<br>
◌ 2026-09-08　**グラセフに合うIP・AIインフルエンサー**　— 「このキャラが入れる」オンライン／オフライン。AIインフルエンサー、AIのIP。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L964)<br>
