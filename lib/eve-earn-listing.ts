/**
 * 出品の一式と、広告の案（作業票 417 の B2・3.4）。前の工程で作り終えた物だけを、本人が売り場の画面へ写せる順に並べる。
 * 通信しない。モデルに聞かない。出品・値段・広告の予算・配信・購入は、いつも本人。
 * 無い物は書かない。値段・売れ行き・効き目は作らない。
 */
import type { EveCombination } from './eve-combination.ts';
import type { EveRun } from './eve-combination-run.ts';
import { eveCheckAd } from './eve-part-adcheck.ts';
import { NOAH_ACCOUNTS } from './noah-business.ts';

const cut = (text: string, max: number) => {
  const chars = Array.from(new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text), (part) => part.segment);
  return chars.length > max ? null : text;
};
/** 広告の見出しと本文の長さ。多くの広告の欄に入る短さで、途中で切らない。 */
export const EVE_LISTING_AD = { title: 30, body: 90 } as const;

/** 広告の案。本文は、出品の説明の文をそのまま使う。点検に通らない物と、長すぎる物は出さない。 */
export function eveListingAd(title: string, listing: string): { title: string; body: string } | null {
  const head = cut(title.trim(), EVE_LISTING_AD.title);
  const sentences = listing.replace(/^PR\s*/u, '').match(/[^。！？!?\n]+[。！？!?]/gu)?.map((s) => s.trim()) ?? [];
  let body = '';
  for (const sentence of sentences) { const next = cut(`PR ${(body + sentence).replace(/^PR /u, '')}`, EVE_LISTING_AD.body); if (!next) break; body = next; }
  if (!head || !body) return null;
  return eveCheckAd({ 広告: `${body}\n${head}` }).ok ? { title: head, body } : null;
}

/** 出品の番で見せる文。題か説明が無い時は undefined（途中の物を、一式と言わない）。 */
export function eveListingPack(c: EveCombination, run: EveRun): string | undefined {
  const step = c.steps.find((s) => s.id === 'publish' && s.capability === 'publish.listing');
  const listing = run.steps.listing?.output, digital = !!c.blueprint?.startsWith('digital:');
  const made = run.steps.make?.output as { title?: unknown; files?: readonly { path?: unknown }[] } | undefined;
  const title = digital ? made?.title : c.title.split(' × ')[0];
  if (!step?.account || run.steps.listing?.state !== 'done' || typeof listing !== 'string' || !listing.trim() || typeof title !== 'string' || !title.trim()) return undefined;
  // 画像の名前は、渡す時の名前（lib/eve-part-public-image.ts）と同じ。
  const image = run.steps[digital ? 'cover' : 'listing-image']?.state === 'done' ? 'cover.png' : null;
  const files = [...(digital ? made?.files ?? [] : []).map((file) => file.path), image].filter((path): path is string => typeof path === 'string' && !!path);
  const place = NOAH_ACCOUNTS.find((a) => a.id === step.account);
  const ad = eveListingAd(title, listing);
  return [
    `【題】\n${title.trim()}`,
    `【説明】\n${listing.trim()}`,
    ...(files.length ? [`【添えるファイル】\n${[...new Set(files)].join('\n')}`] : []),
    `【出す前に、あなたが確かめる事】\n${[
      '・ファイルを開き、中身と説明が合っている',
      `・AI で作った物を出してよいか、表示が要るかを、${place?.label ?? '売り場'}の決まりで読んだ`,
      '・値段と、返品や問い合わせの受け方を決めた',
      '・ほかの人の作品・名前・ロゴが入っていない',
    ].join('\n')}`,
    ...(ad ? [`【広告を出す時の案】\n見出し「${ad.title}」\n本文「${ad.body}」${image ? `\n絵は ${image}` : ''}\n予算を決める事・配信・購入は、あなたがします。出さなくても、販売はできます。`] : []),
  ].join('\n\n');
}
