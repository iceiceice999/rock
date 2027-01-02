/** 未割当の工程を、本人が確認できる一文にする。会話・元資料や候補の権限は引き継がない。 */
import type { EveChatPlan } from './eve-chat.ts';
import { EVE_NEED_BRIEF_CHARS, eveNeedRequest } from './eve-need-birth.ts';
import { eveNeedSentText } from './eve-need-offer.ts';
import { evePainTerms } from './eve-pain-intake.ts';
import { OWNER_SCOPE_HEADER, readOwnerScope } from './owner-intent.ts';

export const gapBriefLimit = EVE_NEED_BRIEF_CHARS;
export function eveActionGaps(plan: EveChatPlan) {
  return plan.steps.flatMap(({ agentId, role, output }, index) => {
    if (agentId !== null || !role.trim() || !output.trim()) return [];
    const brief = ('渡した文章をもとに「' + role.trim() + '」を行い、「' + output.trim() + '」を文章か表で返して。').replace(/\s+/gu,' ');
    return [{ index, brief }];
  });
}

/** 送信する語は、本人が最終確認した文からだけ取る。本人専用で頼み、共有用の材料にしない。 */
export function eveGapRequest(sentence: string) {
  const brief = sentence.trim();
  if (!brief || brief.length > gapBriefLimit || /[\p{Cc}]/u.test(brief)) throw new Error('頼む内容を200文字以内の一文にしてください。');
  const signature = [...new Set(evePainTerms(brief))].filter(s => /^[^\s,\p{Cc}]{1,24}$/u.test(s)).slice(0,8);
  if (!signature.length) throw new Error('具体的な作業と結果を一文で書いてください。');
  return eveNeedRequest({ signature, brief, sensitive: true });
}

export async function submitEveGap(sentence: string, owner: string, send: typeof fetch = fetch) {
  if (!readOwnerScope(owner)) throw new Error('サインインした本人を確認してください。');
  const body = eveGapRequest(sentence);
  // 専用の条件を付けた依頼は、作成機能が閉じていれば本文も保存しない。
  const result = await send('/api/eve/need-requests?requireBuilder=1', {
    method: 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: owner }, body: JSON.stringify(body),
  });
  const value = await result.json() as {
    builder?: unknown; ownerScope?: unknown; recorded?: unknown; tomorrow?: unknown;
  } | null;
  if (result.status === 503 && value?.builder === false) throw new Error('現在は自動作成を利用できません。依頼は保存していません。');
  if (!result.ok || value?.ownerScope !== owner || value?.recorded !== true || value?.builder !== true) {
    throw new Error('受け付けを確認できません。再送する前に、本人の依頼一覧を確認してください。');
  }
  return eveNeedSentText(value.tomorrow === true ? 'tomorrow' : 'building');
}
