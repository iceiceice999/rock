/**
 * 検索の「無い」の後の案内。接続や Jev の記録を受け取って判定する。
 * 言葉・通信・保存を持たず、本人が押す前の画面で使える。
 *
 * 「すぐ使える」と出す候補は、既存の契約を画面へ渡すための、この狭い
 * JSON 形だけを受け取る。単なる `live`、`verified`、`dryRun: passed` や
 * truthy なフラグは、Jev の型例題合格・本人の scope・実行枠・支払枠の
 * 証拠ではないので、ここでは受け付けない。
 */
export type NoahMakeCandidateEvidence = {
  /** noahPackageListing / noahAssemblyTools が確認した、現在使える部品。 */
  parts: { usable: true };
  /** 先に Jev が合格にした型の例題。Eve の dry-run や棚の verified とは別。 */
  jev: { kind: 'type-example'; passed: true };
  /** 接続・実行の owner は、今見ている本人に固定されている。 */
  owner: { scope: 'current-owner' };
  /** 直ちに動かせるクラウド枠、または接続済み端末。 */
  execution: { available: true; place: 'cloud' | 'device' };
  /** 無料枠または本人の月額枠の範囲内。金額そのものは画面へ渡さない。 */
  budget: { within: true; basis: 'free' | 'monthly' };
};

export type NoahMakeCandidate = {
  /** 既存のパッケージ・Agent の不透明な ID。検索語ではない。 */
  id: string;
  evidence: NoahMakeCandidateEvidence;
  /** 既存の同意済み接続の不透明な参照。host・credential は入れない。 */
  neededConnections: readonly string[];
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

const MAX_REFERENCE_CHARS = 400;
const hasControl = (value: string) => Array.from(value).some((char) => {
  const code = char.codePointAt(0) ?? 0;
  return code < 0x20 || code === 0x7f;
});
/** References are shown as labels only; never accept a URL, query, or raw whitespace. */
const safeReference = (value: unknown): value is string => typeof value === 'string'
  && value.length > 0 && value.length <= MAX_REFERENCE_CHARS && value === value.trim()
  && !hasControl(value) && !/[?#\s]/u.test(value) && !value.includes('://');
const safeCandidate = (candidate: NoahMakeCandidate): boolean => {
  const proof = candidate?.evidence;
  return safeReference(candidate?.id)
    && !!proof
    && proof.parts?.usable === true
    && proof.jev?.kind === 'type-example' && proof.jev.passed === true
    && proof.owner?.scope === 'current-owner'
    && proof.execution?.available === true && (proof.execution.place === 'cloud' || proof.execution.place === 'device')
    && proof.budget?.within === true && (proof.budget.basis === 'free' || proof.budget.basis === 'monthly')
    && Array.isArray(candidate.neededConnections)
    && candidate.neededConnections.every(safeReference);
};
const uniqueReferences = (values: readonly string[]) => [...new Set(values)];

/** 候補は入口の既存の順位で渡す。同じ条件には同じ答えを返す。 */
export function noahMakeOnMiss(input: NoahMakeOnMissInput): NoahMakeOnMissAnswer {
  if (input.cannotMake) return { kind: 'unavailable', ...input.cannotMake };
  const ready = new Set<string>();
  let connect: Extract<NoahMakeOnMissAnswer, { kind: 'connect' }> | undefined;
  for (const candidate of input.candidates) {
    if (!safeCandidate(candidate)) continue;
    const needed = uniqueReferences(candidate.neededConnections);
    // An unavailable connection list is not an empty list. Do not turn an
    // unknown owner state into either a ready or a connect answer.
    if (needed.length && !input.connected) continue;
    const missing = needed.filter((connection) => !input.connected?.has(connection));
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
