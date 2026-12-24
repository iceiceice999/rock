import { NOAH_PUBLIC_ORIGIN } from "./noah-public-origin.ts";

// Only these public catalog IDs have commissioned Nöah examples. A title or
// keyword match would give unrelated or private listings the same artwork.
const selections = [
  [
    "trip",
    "cd3bfd59c14b77a7697b",
    "MindtripAI",
    "旅行計画",
    "切符",
    "暮らし",
    "鎌倉から江の島へ。集合時刻と寄り道を選んで、自分だけの旅の切符を作れます。",
  ],
  [
    "music",
    "26662fb4ae13b10fa23c",
    "ACE-Step",
    "音楽制作",
    "レコード",
    "創作",
    "夕暮れのレコード。音色とテンポを変えて短いループを試聴できます。",
  ],
  [
    "movie",
    "c3d61879bf93a86c70ab",
    "AI Image to Video Generator",
    "動画生成",
    "映画ポスター",
    "創作",
    "午前二時の東京。雨の強さとタイトルを選んで、6秒の映像を作れます。",
  ],
  [
    "art",
    "871bd48a33f5a2ab02f7",
    "AI Image Creator",
    "画像生成",
    "額縁",
    "創作",
    "花の版画。色と構図を選んで一枚の絵に仕上げます。",
  ],
  [
    "word",
    "4035242b3f45db486429",
    "MachineTranslation.com",
    "翻訳",
    "辞書",
    "仕事",
    "木漏れ日、夕凪、花吹雪。日本語の風景を3言語で読み比べられます。",
  ],
  [
    "code",
    "ce4e58553bea6313acf7",
    "Aider",
    "プログラミング",
    "ターミナル",
    "仕事",
    "関数を変えて、コードから生まれる波の動きを見てみましょう。",
  ],
  [
    "food",
    "a55032ba8c49f95e4070",
    "CookPal AI",
    "料理",
    "レシピカード",
    "暮らし",
    "トマトのパスタ。人数を選ぶと材料の分量が変わります。",
  ],
  [
    "shop",
    "6dcda870ae39ecc06d10",
    "Gift Spotter",
    "買い物",
    "レシート",
    "暮らし",
    "予算や好みに合わせて、見本のヘッドホンを比較できます。",
  ],
  [
    "style",
    "95bf4009d467a5b05c91",
    "Virtual Try On Clothes",
    "ファッション",
    "洋服のタグ",
    "暮らし",
    "青いジャケットに合わせて、差し色と小物を選べます。",
  ],
  [
    "lab",
    "0551cf10eef1fe76f6a3",
    "PhysicsAI",
    "研究",
    "実験ノート",
    "仕事",
    "地球と月で振り子の動きはどう変わる？ 糸の長さと重力を変えて比べられます。",
  ],
  [
    "game",
    "33346a09a4c5ef69d9fd",
    "AGM: AI Game Maker",
    "ゲーム制作",
    "ゲームソフト",
    "創作",
    "夕空を飛ぶ飛行機を操って、15秒でいくつ星を集められる？",
  ],
  [
    "agent",
    "085d018e309594540266",
    "MeetingNotes",
    "議事録",
    "カセット",
    "仕事",
    "打ち合わせメモから、時刻や担当者ごとの作業を取り出せます。",
  ],
] as const;

export const featuredCards = selections.map(([key, hash, name, category, form, group, example]) => {
  const id = "research-" + hash;
  const path = "/noah/agents/" + id;
  return {
    key,
    id,
    name,
    category,
    form,
    group,
    example,
    path,
    url: NOAH_PUBLIC_ORIGIN + path,
    poster: "/noah/cards/" + key + ".jpg",
    movie: "/noah/theater/card-" + key + ".mp4",
    play: "/noah/cards/play.html#" + key,
  };
});
export type FeaturedCard = (typeof featuredCards)[number];
export const featuredCard = (id: string) => featuredCards.find((card) => card.id === id);

export const musicEditions = [
  { key: "red", label: "ポートレート", alt: "赤い背景にヘッドホンを着けた人物の横顔" },
  { key: "flower", label: "フラワー", alt: "ユリの花に絡む銀のイヤホン" },
] as const;

// The link can only select artwork belonging to this exact public Agent.
export function featuredEdition(card: FeaturedCard, cover?: unknown) {
  const art = card.key === "music" ? musicEditions.find((item) => item.key === cover) : undefined;
  if (!art) return { poster: card.poster, url: card.url, movie: card.movie, alt: card.category + "の" + card.form };
  const path = "/noah/cards/ace-" + art.key;
  return { poster: path + ".jpg", url: card.url + "?cover=" + art.key, movie: path + ".mp4", alt: art.alt };
}

export function featuredMetadata(card: FeaturedCard, cover?: unknown) {
  const edition = featuredEdition(card, cover);
  const title = card.name + " · " + card.category + " — Nöah";
  const description = "Nöahの体験例。" + card.example;
  const images = [
    {
      url: NOAH_PUBLIC_ORIGIN + edition.poster,
      width: 1200,
      height: 630,
      type: "image/jpeg",
      alt: edition.alt + "。" + card.example,
    },
  ];
  return {
    title,
    description,
    metadataBase: new URL(NOAH_PUBLIC_ORIGIN),
    alternates: { canonical: card.url },
    openGraph: {
      type: "website" as const,
      title,
      description,
      url: edition.url,
      siteName: "Nöah",
      locale: "ja_JP",
      images,
    },
    twitter: { card: "summary_large_image" as const, title, description, images },
  };
}
