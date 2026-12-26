/**
 * Eve のモデルの棚: 工程にモデルを当てる時の選ぶ順（task 245。設計: docs/noah/model-shelf-design-20261211.md の 2 章）。
 *
 * 通信も保存もしない計算だけ。時刻も乱数も読まない。候補の並びを入れ替えても、同じ物を選ぶ。
 *
 * 選ぶ順（設計書 2.2 の 4 段）:
 * 1. 例題に通った物だけを候補にする。
 * 2. 品質の幅で絞る（一番高い品質から qualityBandBps の中だけ）。
 * 3. 実費の上限で絞る（基準のモデルの、検収済み 1 件あたりの実費以下だけ）。基準が出せない時は飛ばし、掲載の段も見ない。
 *    掲載の段を見る時だけ、上限を基準 ×（1 ＋ sponsorCostToleranceBps）の切り捨てまで広げる（2026-12-11、10%。候補）。
 * 4. 掲載の段 → 実費 → 速さ → modelRef の順に並べ、先頭を選ぶ。
 *
 * 2 段目と 3 段目は柵。引数にも設定にも、柵を切る道を作らない（設計書 2.4）。
 * 払っていない提供元も、候補から外さない（掲載の段は並べる順だけに効く）。段の違う提供元は 100 → 50 → 30 の順。
 * 利用者が「掲載枠の優先を使わない」を選ぶ切り替えは作らない（本人、2026-12-11「だめ」）。
 * 例題に通ったか・検収に通ったかは Jev の結果を受け取るだけで、ここでは決めない（AGENTS.md §7）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { EVE_STEP_PRICE_RULES, eveStepInt, eveStepRows, sponsorCostCeiling } from './eve-step-price.ts';

export type ShelfCandidate = {
  modelRef: string;
  ownerKind: 'own' | 'provider' | 'user';
  examPassed: boolean;
  accepted30d: number;      // 検収に通った件数
  attempts30d: number;      // 全部の試行の数
  costMilliYen30d: number;  // 実費の合計
  examScoreBps: number;     // 例題の成績。記録が 20 件に足りない時に、品質の代わりに使う
  medianSeconds: number;
  sponsorTier: 0 | 30 | 50 | 100;
};
export type ShelfChoice =
  | { chosen: ShelfCandidate; sponsored: boolean; reasonJa: string; band: number; considered: number }
  | { chosen: null; reasonJa: string };

const OWNER_KINDS = ['own', 'provider', 'user'] as const;
const NO_EXAM_PASSED = '例題に通ったモデルがありません。';

type Scored = { candidate: ShelfCandidate; quality: number; unitCost: number | null; tier: number };

function check(value: unknown): ShelfCandidate {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('棚の候補の形を確かめてください。');
  const c = value as Record<string, unknown>;
  if (typeof c.modelRef !== 'string' || c.modelRef.length < 1 || c.modelRef.length > 200) throw new NoahAgentError('モデルの名前は 1〜200 文字にしてください。');
  if (!OWNER_KINDS.includes(c.ownerKind as ShelfCandidate['ownerKind'])) throw new NoahAgentError('モデルの持ち主の種類を確かめてください。');
  if (typeof c.examPassed !== 'boolean') throw new NoahAgentError('例題に通ったかは true か false にしてください。');
  const accepted = eveStepInt(c.accepted30d, '検収に通った件数'), attempts = eveStepInt(c.attempts30d, '試行の数');
  if (accepted > attempts) throw new NoahAgentError('検収に通った件数が、試行の数を超えています。');
  eveStepInt(c.costMilliYen30d, '実費の合計');
  eveStepInt(c.examScoreBps, '例題の成績', 10000);
  eveStepInt(c.medianSeconds, '速さ（秒）');
  if (!(EVE_STEP_PRICE_RULES.sponsorTiers as readonly unknown[]).includes(c.sponsorTier)) throw new NoahAgentError('掲載の段は 0・30・50・100 のどれかにしてください。');
  return value as ShelfCandidate;
}

/** 品質（bps）。検収の記録が minAccepted 件以上なら通過率、足りなければ例題の成績。 */
function quality(c: ShelfCandidate): number {
  return c.accepted30d >= EVE_STEP_PRICE_RULES.minAccepted ? Math.floor((c.accepted30d * 10000) / c.attempts30d) : c.examScoreBps;
}
/** 検収済み 1 件あたりの実費（切り上げ）。検収に通った件が無ければ、出せない（null）。 */
function unitCost(c: ShelfCandidate): number | null {
  return c.accepted30d > 0 ? Math.ceil(c.costMilliYen30d / c.accepted30d) : null;
}

/** 実費 → 速さ → modelRef（辞書順。同じ入力で必ず同じ答えにするため）。実費が出せない物は後ろ。 */
function byCost(a: Scored, b: Scored): number {
  if (a.unitCost !== b.unitCost) {
    if (a.unitCost === null) return 1;
    if (b.unitCost === null) return -1;
    return a.unitCost - b.unitCost;
  }
  if (a.candidate.medianSeconds !== b.candidate.medianSeconds) return a.candidate.medianSeconds - b.candidate.medianSeconds;
  return a.candidate.modelRef < b.candidate.modelRef ? -1 : a.candidate.modelRef > b.candidate.modelRef ? 1 : 0;
}

export function chooseShelfModel(candidates: ShelfCandidate[], options: { sponsorOpen: boolean }): ShelfChoice {
  const rows = eveStepRows<unknown>(candidates, '棚の候補').map(check);
  if (!options || typeof options.sponsorOpen !== 'boolean') throw new NoahAgentError('掲載の段を見るかは true か false にしてください。');
  const names = new Set(rows.map((c) => c.modelRef));
  if (names.size !== rows.length) throw new NoahAgentError('同じモデルの名前が 2 回入っています。');

  // 1. 例題に通った物だけ。
  const passed: Scored[] = rows.filter((c) => c.examPassed).map((candidate) => ({
    candidate,
    quality: quality(candidate),
    unitCost: unitCost(candidate),
    // 自社の専門家は「掲載なし」の段に置く（入力に別の値が入っていても）。
    tier: candidate.ownerKind === 'own' ? 0 : candidate.sponsorTier,
  }));
  if (passed.length === 0) return { chosen: null, reasonJa: NO_EXAM_PASSED };

  // 2. 品質の幅（柵）。
  const top = Math.max(...passed.map((s) => s.quality));
  const inBand = passed.filter((s) => s.quality >= top - EVE_STEP_PRICE_RULES.qualityBandBps);

  // 3. 実費の上限（柵）。基準 = 幅の中の他社のうち、記録が足りる物の、検収済み 1 件あたりの実費の一番小さい値。
  //    掲載の段を見る時（sponsorOpen で、柵が立った時）だけ、上限を sponsorCostCeiling（基準 × 1.1 の切り捨て）まで広げる。
  //    見ない時は、基準以下のまま。幅は定数で、引数からも設定からも変えられない。
  const references = inBand.filter((s) => s.candidate.ownerKind === 'provider' && s.candidate.accepted30d >= EVE_STEP_PRICE_RULES.minAccepted);
  const fenced = references.length > 0;
  const useSponsor = options.sponsorOpen && fenced;
  let kept = inBand;
  if (fenced) {
    const reference = Math.min(...references.map((s) => s.unitCost as number));
    const ceiling = useSponsor ? sponsorCostCeiling(reference) : reference;
    // 実費が出せない物は、上限以下だと示せないので外す（掲載料で、実費の分からない物が選ばれないように）。
    kept = inBand.filter((s) => s.unitCost !== null && s.unitCost <= ceiling);
  }

  // 4. 並べる。柵が立った時だけ、掲載の段を最初の鍵にする（柵が立たない時は、掲載枠を効かせない）。
  //    plain の先頭は、広げた分にも基準そのもの（実費 = 基準）が残るので、基準以下の中で一番安い物と同じになる。
  const plain = [...kept].sort(byCost);
  const ordered = useSponsor ? [...kept].sort((a, b) => (b.tier - a.tier) || byCost(a, b)) : plain;
  const chosen = ordered[0].candidate;
  const sponsored = useSponsor && chosen !== plain[0].candidate;
  const n = kept.length;
  const reasonJa = sponsored
    ? `例題に通り、品質と費用が同じ幅の候補 ${n} 件のうち、掲載枠の提供元を優先しました。`
    : ordered[0].unitCost === null
      ? `例題に通り、品質が同じ幅の候補 ${n} 件のうち、一番速い物を選びました。`
      : `例題に通り、品質と費用が同じ幅の候補 ${n} 件のうち、費用が一番小さい物を選びました。`;
  return { chosen, sponsored, reasonJa, band: n, considered: passed.length };
}
