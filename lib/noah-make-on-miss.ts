/**
 * 検索の「無い」の後の案内。接続や Jev の記録を受け取って判定する。
 * 言葉・通信・保存を持たず、本人が押す前の画面で使える。
 */
export type NoahMakeCandidate = {
  id: string;
  usableParts: boolean;
  jevPassed: boolean;
  neededConnections: readonly string[];
  runnableHere: boolean;
  coveredByPlan: boolean;
};

export type NoahMakeOnMissInput = {
  candidates: readonly NoahMakeCandidate[];
  connected: ReadonlySet<string> | null;
  cannotMake?: { reason: string; alternative: string };
  build?: { reason: string; timeEstimate: string };
};

export type NoahMakeOnMissAnswer =
  | { kind: 'ready'; candidateIds: readonly string[]; reason: string }
  | { kind: 'connect'; candidateId: string; connections: readonly string[]; reason: string }
  | { kind: 'wait'; timeEstimate: string; reason: string }
  | { kind: 'unavailable'; alternative: string; reason: string };

/** 候補は入口の既存の順位で渡す。同じ条件には同じ答えを返す。 */
export function noahMakeOnMiss(input: NoahMakeOnMissInput): NoahMakeOnMissAnswer {
  if (input.cannotMake) return { kind: 'unavailable', ...input.cannotMake };
  const ready = new Set<string>();
  let connect: Extract<NoahMakeOnMissAnswer, { kind: 'connect' }> | undefined;
  for (const candidate of input.candidates) {
    if (candidate.usableParts !== true || candidate.jevPassed !== true || candidate.runnableHere !== true || candidate.coveredByPlan !== true) continue;
    if (candidate.neededConnections.length && !input.connected) continue;
    const missing = [...new Set(candidate.neededConnections.filter((connection) => !input.connected?.has(connection)))];
    if (!missing.length) {
      ready.add(candidate.id);
      if (ready.size === 3) break;
    } else {
      connect ??= { kind: 'connect', candidateId: candidate.id, connections: missing, reason: '確認済みの型を使うには、連携が必要です。' };
    }
  }
  if (ready.size) return { kind: 'ready', candidateIds: [...ready], reason: '確認済みの型を、いま使える部品で動かせます。' };
  if (connect) return connect;
  if (input.build) return { kind: 'wait', ...input.build };
  return { kind: 'unavailable', reason: 'この条件で作れる方法が見つかりませんでした。', alternative: '困りごとから選ぶ' };
}

/** A documented provider limit, checked locally before offering an Eve build. */
export function noahMakeSearchLimit(query: string): NoahMakeOnMissInput['cannotMake'] {
  const words = query.normalize('NFKC');
  const instagram = /instagram|インスタ(?:グラム)?/iu.test(words);
  const saved = /保存(?:済み|した)|ブックマーク|\bsaved\s+posts?\b/iu.test(words);
  const read = /読[むみ]|取得|取り込|一覧|\b(?:read|list|import)\b/iu.test(words);
  if (instagram && saved && read) return {
    reason: 'Instagram の保存済み投稿を外から読む公式の口はありません。',
    alternative: '投稿の共有から受け取り箱へ送る',
  };
  return undefined;
}

export const NOAH_MAKE_SEARCH_BUILD = {
  reason: '今すぐ使える型を確認できません。Eve に作り方を相談できます。',
  timeEstimate: '使い始められるのは試験に通った後です。時間は依頼内容で変わります。',
};

/** The existing search determines absence. This function only chooses the reply. */
export function noahMakeSearchAnswer(
  query: string,
  evidence: Pick<NoahMakeOnMissInput, 'candidates' | 'connected'> = { candidates: [], connected: null },
): NoahMakeOnMissAnswer | null {
  if (!query.trim()) return null;
  return noahMakeOnMiss({ ...evidence, cannotMake: noahMakeSearchLimit(query), build: NOAH_MAKE_SEARCH_BUILD });
}
