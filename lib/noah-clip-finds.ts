import { noahClipLinkKey } from './noah-clip-menu.ts';
import { parseNoahInboxInput, type NoahInboxParsedInput } from './noah-inbox.ts';

/**
 * 「探してくる」で見つけた物を、受け取り箱の候補の形にする所だけ。通信も保存もしない。
 * 外の口（公式の検索・公開の頁）へのつなぎは、まだ無い。
 * 見つけた相手への操作（返信・いいね・フォロー）は、入れる形も返す形も持たない。
 */

/** 1 日に候補へ入れる数の上限（候補の数字。変えるのは本人）。 */
export const NOAH_CLIP_FINDS_PER_DAY = 20;
const REASON_LIMIT = 200;

export type NoahClipFind = {
  /** 見つけた所。公式の検索の口がある SNS の名前か、公開の頁なら web。 */
  place: string;
  url: string; title: string;
  /** 見つけた理由。無い物は候補にしない。 */
  reason: string;
};
export type NoahClipFindCandidate = NoahInboxParsedInput & { source: `sns:find:${string}` };

/**
 * @param usedToday 今日すでに入れた数。本人が消した物も数える（消すたびに上限が戻らないように、呼ぶ側が記録から渡す）。
 */
export function noahClipFindCandidates(finds: readonly NoahClipFind[], options: { inboxUrls: readonly string[]; usedToday: number }) {
  const used = Number.isSafeInteger(options.usedToday) && options.usedToday >= 0 ? options.usedToday : NOAH_CLIP_FINDS_PER_DAY;
  const room = Math.max(0, NOAH_CLIP_FINDS_PER_DAY - used);
  const known = new Set(options.inboxUrls.map(noahClipLinkKey).filter((key) => key !== null));
  const candidates: NoahClipFindCandidate[] = [];
  let duplicates = 0, rejected = 0, overLimit = 0;
  for (const find of finds) {
    const key = noahClipLinkKey(find.url), reason = Array.from(find.reason.trim()).slice(0, REASON_LIMIT).join('');
    if (!key || !reason || !/^[a-z]{1,20}$/u.test(find.place)) { rejected += 1; continue; }
    if (known.has(key)) { duplicates += 1; continue; }
    let parsed: NoahInboxParsedInput;
    try { parsed = parseNoahInboxInput({ url: find.url, title: find.title, text: '見つけた理由: ' + reason }); } catch { rejected += 1; continue; }
    if (candidates.length >= room) { overLimit += 1; continue; }
    known.add(key);
    candidates.push({ ...parsed, source: `sns:find:${find.place}` as NoahClipFindCandidate['source'] });
  }
  return { candidates, duplicates, rejected, overLimit };
}
