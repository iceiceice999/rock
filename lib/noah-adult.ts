/**
 * 成人向け・無検閲・顔の差し替えの紹介かどうかを決める式（通信しない）。
 *
 * 2026-12-01 に、成人向けの創作と顔の差し替えの Agent を載せて、検索でも見つかるようにした。
 * 2026-12-04 の本番では、登録していない人が「adult」で 4 件、「uncensored」で 13 件、「face swap」で 8 件を見つけられた。年齢の区切りが無かった。
 * ここで当たる紹介は、画面で「18 歳以上です」と答えた人にだけ見せる（components/noah-adult.tsx）。載せる・載せないの決まり（lib/noah-collection.ts）は変えない。
 *
 * 決め方: 名前・説明・日本語の説明・分類の札を合わせて読む。
 * - はっきりした語（nsfw・r18・18+・erotic・hentai・porn・uncensored・abliterated・成人向け など）は、それだけで当てる。
 * - adult は、中身の語（content・chat・roleplay・image・video・only など）と並ぶ時だけ当てる（adult education・adult patients は当てない）。
 * - 顔・頭の差し替え（face swap・deepfake など）も当てる。
 */
export const NOAH_ADULT_KEY = 'noah-adult-v1';
const EXPLICIT = /\b(?:nsfw|r[ -]?18|18[ -]?plus|erotic\w*|erotik\w*|hentai|porn\w*|xxx|uncensored|abliterated|nudify\w*)\b|18\s?\+|成人向け|アダルト|エロ|官能|無検閲|無修正/iu;
const ADULT_CONTENT = /\badult[ -](?:content|chat\w*|role[ -]?play\w*|image\w*|video\w*|ai|fiction|stor(?:y|ies)|creative|only|themes?|entertainment|companion\w*)\b|\b(?:chat|contenido|chatbot) (?:para )?adult(?:s|os)?\b/iu;
const FACE = /\b(?:face[ -]?swap\w*|head[ -]?swap\w*|deep[ -]?fake\w*)\b|顔の差し替え|顔差し替え|顔交換/iu;
// 検査・見張りの道具（nsfw detection など）は、成人向けの中身ではない。
const SAFETY_TOOL = /\b(?:nsfw|deep[ -]?fake|adult|explicit)[ -](?:content[ -])?(?:detect\w*|filter\w*|classif\w*|moderat\w*)\b|\b(?:detect\w*|filter\w*|block\w*|moderat\w*)[ -](?:\w+[ -]){0,2}(?:nsfw|deep[ -]?fakes?|adult content|explicit)\b/iu;

export type NoahAdultSubject = { name?: string | null; summary?: string | null; summaryJa?: string | null; useCases?: readonly string[] | null };

export function noahAdultCard(card: NoahAdultSubject): boolean {
  if (card.useCases?.includes('creative')) return true;
  const text = [card.name, card.summary, card.summaryJa].filter((value): value is string => typeof value === 'string').join(' ').normalize('NFKC').replace(/[_]+/gu, ' ');
  if (!text) return false;
  if (SAFETY_TOOL.test(text)) return false;
  return EXPLICIT.test(text) || ADULT_CONTENT.test(text) || FACE.test(text);
}
