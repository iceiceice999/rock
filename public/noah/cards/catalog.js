const assets = [
  "/noah/cards/photo0.webp",
  "/noah/cards/photo1.webp",
  "/noah/cards/photo2.webp",
  "/noah/cards/photo3.webp",
  "/brand/noah-icon-v2.png",
  "/noah/cards/photo4.webp",
];
const photos = assets.map((src) => {
  const image = new Image();
  image.src = src;
  return image;
});
document.getElementById("logo").src = assets[4];
const deck = [
  ["trip", "旅行計画", "切符", "集合時刻と寄り道を変える", "暮らし"],
  ["music", "音楽制作", "レコード", "音色とテンポを変えて聴く", "創作"],
  ["movie", "動画生成", "映画ポスター", "雨の街の短編を作る", "創作"],
  ["art", "画像生成", "額縁", "色と花の配置を変えて描く", "創作"],
  ["word", "翻訳", "辞書", "日本語の情景を訳す", "仕事"],
  ["code", "プログラミング", "ターミナル", "数式を動く波にする", "仕事"],
  ["food", "料理", "レシピカード", "人数に合わせて分量を変える", "暮らし"],
  ["shop", "買い物", "レシート", "予算と好みで候補を比べる", "暮らし"],
  ["style", "ファッション", "洋服のタグ", "差し色からコーデを組む", "暮らし"],
  ["lab", "研究", "実験ノート", "振り子の周期を比べる", "仕事"],
  ["game", "ゲーム制作", "ゲームソフト", "空を飛んで星を集める", "創作"],
  ["agent", "議事録", "カセット", "メモから担当と予定を拾う", "仕事"],
];
const ids = deck.map((x) => x[0]),
  meta = Object.fromEntries(deck.map((x) => [x[0], x]));
const opts = {
  music: [
    ["テンポ", 64, 144, 94],
    ["音色", "エレピ", "ベル", "シンセ"],
    ["メロディー", "夕凪", "波音", "星空"],
  ],
  movie: [
    ["雨の強さ", "霧雨", "雨", "どしゃ降り"],
    ["シーン", "午前二時", "夜明け前", "帰り道"],
  ],
  art: [
    ["色", "群青", "朱色", "若草"],
    ["花の数", 3, 13, 7],
    ["構図", 1, 99, 12],
  ],
  word: [
    ["見出し語", "木漏れ日", "夕凪", "花吹雪", "雨上がり", "さざ波", "黄昏"],
    ["訳す言語", "英語", "フランス語", "スペイン語"],
  ],
  code: [
    ["関数", "sin", "cos", "sin × cos"],
    ["周波数", 1, 12, 3],
    ["振幅", 1, 10, 6],
    ["線の本数", 6, 42, 24],
  ],
  food: [
    ["人数", 1, 8, 2],
    ["仕上げ", "バジル", "唐辛子", "レモン"],
  ],
  shop: [
    ["予算の上限", 8, 30, 18],
    ["重視するもの", "軽さ", "電池持ち", "価格"],
  ],
  style: [
    ["差し色", "レモン", "ワイン", "アイボリー"],
    ["気分", "街歩き", "休日", "夜の外出"],
  ],
  lab: [
    ["糸の長さ", 10, 180, 80],
    ["場所", "地球", "月", "火星"],
  ],
  game: [
    ["速さ", "ゆっくり", "ふつう", "速い"],
    ["空の色", "夕暮れ", "真夜中", "朝焼け"],
  ],
  agent: [["例文", "旅の相談", "仕事の相談"]],
};
const isNum = (a) => typeof a[1] === "number",
  lo = (a) => (isNum(a) ? a[1] : 0),
  hi = (a) => (isNum(a) ? a[2] : a.length - 2);
const initial = () =>
  Object.fromEntries(
    Object.entries(opts).map(([id, fields]) => [id, fields.map((a) => (isNum(a) ? a[3] : 0))]),
  );
let config = initial();
config.movie[0] = 1;
const choice = (id, n) => opts[id][n][config[id][n] + 1];
const words = [
  [
    "木漏れ日",
    "こもれび",
    "sunlight filtering through leaves",
    "le soleil à travers les feuilles",
    "luz del sol entre las hojas",
    "陽の光が木々の葉の間から差し込む様子。",
  ],
  [
    "夕凪",
    "ゆうなぎ",
    "the evening calm",
    "le calme du soir",
    "la calma del atardecer",
    "日が暮れる頃、海辺で風がやむひととき。",
  ],
  [
    "花吹雪",
    "はなふぶき",
    "a flurry of petals",
    "une pluie de pétales",
    "una lluvia de pétalos",
    "花びらが吹雪のように舞い散る様子。",
  ],
  [
    "雨上がり",
    "あめあがり",
    "just after the rain",
    "juste après la pluie",
    "justo después de la lluvia",
    "雨がやんだばかりの時間。",
  ],
  [
    "さざ波",
    "さざなみ",
    "gentle ripples",
    "de légères rides sur l’eau",
    "suaves ondas en el agua",
    "水面に生まれる、細かな波。",
  ],
  [
    "黄昏",
    "たそがれ",
    "twilight",
    "le crépuscule",
    "el crepúsculo",
    "日が沈んで、夜に変わる薄暗い頃。",
  ],
];
const gear = [
  ["AIR 01", 12800, 185, 28],
  ["LOOP 02", 16800, 237, 60],
  ["POP 03", 8900, 212, 22],
  ["MIST 04", 24900, 159, 42],
];
const ranked = () =>
  gear
    .filter((g) => g[1] <= config.shop[0] * 1000)
    .sort((a, b) => [a[2] - b[2], b[3] - a[3], a[1] - b[1]][config.shop[1]]);
const gravity = [9.81, 1.62, 3.71];
const period = (l = config.lab[0], g = config.lab[1]) =>
  2 * Math.PI * Math.sqrt(l / 100 / gravity[g]);
const colors = [
  ["#1233ae", "#f8e5b4", "#ff7557", "#feab14", "#86b8dc"],
  ["#c74827", "#fff2cd", "#f9acbb", "#512517", "#dbd448"],
  ["#a6bb59", "#234836", "#fcf2c5", "#f46727", "#f4cd55"],
];
const tone = ["#ffdd61", "#702336", "#fff9e9"],
  pal = ["LEMON", "MERLOT", "IVORY"];
const units = { music: [" BPM"], art: ["", " 本"], food: [" 人分"], lab: [" cm"], shop: ["千円"] };
const formula = () =>
  [
    "sin(" + config.code[1] + "x)",
    "cos(" + config.code[1] + "x)",
    "sin(" + config.code[1] + "x) * cos(x)",
  ][config.code[0]];
const num = (n) => String(n).padStart(2, "0");
const yen = (n) => "¥" + n.toLocaleString("ja-JP");
