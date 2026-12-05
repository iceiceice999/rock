/**
 * Noah が作った Agent のキャラクターの動画を、カードに付ける（task 170）。
 * 一覧は data/noah-characters/library.json（scripts/noah-character-video.mjs が書く）、ファイルは public/noah/characters/。
 * 付けるのは、作者の表紙も、ほかの動画（本人が配った 17 本など）も無いカードだけ。形が違う記録は使わない。
 */
import library from '../data/noah-characters/library.json' with { type: 'json' };
import type { NoahAgentCard } from './noah-agent-cards.ts';
import { noahCharacterPinVideo, parseNoahCharacterClip } from './noah-character-video.ts';
import type { NoahPinVideo } from './noah-pin-video.ts';

/** 一覧から、Agent の id → カードの動画の表を作る（記録の agentId と鍵が違う物、形が違う物は落とす）。 */
export function noahCharacterVideoTable(value: unknown): ReadonlyMap<string, NoahPinVideo> {
  const clips = value && typeof value === 'object' && (value as { schema?: unknown }).schema === 'noah-character-library/1' ? (value as { clips?: unknown }).clips : null;
  if (!clips || typeof clips !== 'object') return new Map();
  return new Map(Object.entries(clips).flatMap(([id, record]) => {
    const { clip } = parseNoahCharacterClip(record);
    return clip && clip.agentId === id ? [[id, noahCharacterPinVideo(clip)] as const] : [];
  }));
}

export const noahCharacterVideos = noahCharacterVideoTable(library);

export function withNoahCharacterVideo<T extends Pick<NoahAgentCard, 'id' | 'feedbackId' | 'marketplace' | 'pinVideo'>>(card: T, table: ReadonlyMap<string, NoahPinVideo> = noahCharacterVideos): T {
  if (card.pinVideo || card.marketplace?.cover) return card;
  const pinVideo = table.get(card.feedbackId ?? card.id) ?? table.get(card.id);
  return pinVideo ? { ...card, pinVideo } : card;
}
