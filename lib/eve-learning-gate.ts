/**
 * 学習の入口（task 246。設計: docs/noah/model-shelf-design-20261211.md の 3 章と 8.2）。
 *
 * - 使うのは全員。学習に入るのは、条件 C1〜C8 を全部満たした記録だけ。
 *   研究機関の入口から来た記録だけは、C9（機関としての許可がある）も要る（設計書 3.8）。
 * - 通信も保存もしない、純粋な関数だけを置く。今の時刻は引数 now で受け取り、中で読まない。
 * - 分からない時は通さない。欄が欠けた記録・型が違う記録・知らない鍵がある記録は、読み取り（readLearningRecord）で
 *   null にして、呼ぶ側（decideLearningAll）が数える。
 * - 設定 EVE_LEARNING_GATE（既定は閉）を読む所は、この file に作らない（設計書 8.1。task 246 の 1 章）。
 */
import { NoahAgentError } from './noah-agent-upload.ts';

// ---------------------------------------------------------------------------
// 型と判定（設計書 3.3 のコードのまま）
// ---------------------------------------------------------------------------

export const EVE_LEARNING_PURPOSE = 'specialist-training' as const;
export const EVE_LEARNING_GATE_VERSION = 'eve-learning-gate/1' as const;

export type LearningConsent = {
  id: string;
  ownerScope: string;            // 同意した本人
  purpose: typeof EVE_LEARNING_PURPOSE;
  stepRefs: readonly string[];   // 対象の工程。空は「どの工程も対象にしない」
  startsAt: number;              // ミリ秒
  endsAt: number;                // ミリ秒。startsAt より後
  thirdPartyFree: boolean;       // C6: 本人が確かめた
  revokedAt: number | null;
};

export type LearningRecord = {
  workId: string;
  ownerScope: string;
  stepRef: string;
  shelf: 'earn' | 'education' | 'living';
  kind: string;                  // 仕事の種類（例: 'customer-reply'、'health-note'）
  acceptedByJev: boolean;        // C2
  evaluationVersion: string;
  fixCount: number;              // C3: 手直しの回数
  reRequestCount: number;        // C3: 同じ依頼の再依頼の回数
  spiderFindings: number;        // C5: 消した後の本文での検知の数
  spiderComplete: boolean;       // C5: 検査が最後まで終わった
  modelUnfiltered: boolean;      // 記録だけ。判定には使わない（C7 は廃止）
  textSha256: string;            // C8: 消した後の本文の hash
  completedAt: number;
};

export type LearningDecision =
  | { eligible: true; gate: typeof EVE_LEARNING_GATE_VERSION; consentId: string }
  | { eligible: false; gate: typeof EVE_LEARNING_GATE_VERSION; reasons: readonly LearningReason[] };

/**
 * 'owner-mismatch' は型に残すが、今の decideLearning は返さない（task 246 の 3 章）。'unfiltered-model' も同じ（前の判定を読むために残す）。
 * 他人の同意は「無い物」として扱い、'no-consent' を返す（設計書 3.7 の T7）。
 */
export type LearningReason =
  | 'no-consent' | 'consent-revoked' | 'consent-expired' | 'step-not-covered'
  | 'third-party-unconfirmed' | 'not-accepted' | 'too-many-fixes' | 're-requested'
  | 'excluded-kind' | 'spider-findings' | 'spider-incomplete' | 'unfiltered-model'
  | 'exam-overlap' | 'owner-mismatch' | 'no-institution-grant';

/** C9: 研究機関の入口から来た記録だけに当てる。ふつうの記録では渡さない（undefined・null）。 */
export type LearningInstitution = {
  ref: string;                   // 機関の番号。工程の名前と同じ形
  granted: boolean;              // 機関としての許可がある
};

export const EVE_LEARNING_EXCLUDED_KINDS: readonly string[] = ['health-note', 'customer-reply'];
export const EVE_LEARNING_MAX_FIXES = 1;

/**
 * institution は、研究機関の入口から来た記録の時だけ渡す。渡さない時（undefined・null）は、C1〜C8 だけで決める。
 * 研究機関の記録では、受け取った値をそのまま渡す。readLearningInstitution の結果を渡すと、読めない値が null になり、
 * ふつうの記録として扱われてしまう。
 */
export function decideLearning(
  record: LearningRecord,
  consents: readonly LearningConsent[],
  examHashes: ReadonlySet<string>,
  now: number,
  institution?: LearningInstitution | null,
): LearningDecision {
  const reasons: LearningReason[] = [];
  const mine = consents.filter(c => c.ownerScope === record.ownerScope && c.purpose === EVE_LEARNING_PURPOSE);
  // 同意は、記録が終わった時と、今の両方で有効でなければならない（後から取り消したら、次の学習に入れない）。
  const live = mine.filter(c => c.revokedAt === null && c.startsAt <= record.completedAt && record.completedAt < c.endsAt && now < c.endsAt);
  const covering = live.find(c => c.stepRefs.includes(record.stepRef));
  if (mine.length === 0) reasons.push('no-consent');
  else if (mine.every(c => c.revokedAt !== null)) reasons.push('consent-revoked');
  else if (live.length === 0) reasons.push('consent-expired');
  else if (!covering) reasons.push('step-not-covered');
  if (covering && !covering.thirdPartyFree) reasons.push('third-party-unconfirmed');
  if (!record.acceptedByJev) reasons.push('not-accepted');
  if (record.fixCount > EVE_LEARNING_MAX_FIXES) reasons.push('too-many-fixes');
  if (record.reRequestCount > 0) reasons.push('re-requested');
  if (EVE_LEARNING_EXCLUDED_KINDS.includes(record.kind)) reasons.push('excluded-kind');
  if (!record.spiderComplete) reasons.push('spider-incomplete');
  else if (record.spiderFindings > 0) reasons.push('spider-findings');
  // C7 は 2026-12-29 の本人の決めで廃止。無検閲のモデルで作った成果も、ほかの条件を満たせば通す。
  if (examHashes.has(record.textSha256)) reasons.push('exam-overlap');
  // C9。C1〜C8 に足す条件なので、理由も最後に並べる（今ある並びを変えない）。許可は本人の同意の代わりにならない。
  // 渡されたが読めない時は、許可が無い物として落とす。
  if (institution !== undefined && institution !== null && readLearningInstitution(institution)?.granted !== true) {
    reasons.push('no-institution-grant');
  }
  return reasons.length === 0 && covering
    ? { eligible: true, gate: EVE_LEARNING_GATE_VERSION, consentId: covering.id }
    : { eligible: false, gate: EVE_LEARNING_GATE_VERSION, reasons };
}

// ---------------------------------------------------------------------------
// 入力の読み取り（分からない時は null。呼ぶ側が数える）
// ---------------------------------------------------------------------------

/** 数の上限。 */
export const EVE_LEARNING_LIMITS = {
  /** decideLearningAll に渡せる記録の数と、同意の数（それぞれ）。 */
  inputs: 100_000,
  /** 1 つの同意が対象にできる工程の数。 */
  stepRefs: 64,
  /** 本人の範囲（owner-v1: と 16 進 64 文字）の長さ。 */
  ownerScopeLength: 73,
  /** 仕事の番号・同意の番号の長さ（UUID）。 */
  idLength: 36,
  /** 評価の版の最大の長さ。 */
  evaluationVersion: 64,
} as const;

const STEP_REF = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const SHELVES: readonly LearningRecord['shelf'][] = ['earn', 'education', 'living'];
const RECORD_KEYS = [
  'workId', 'ownerScope', 'stepRef', 'shelf', 'kind', 'acceptedByJev', 'evaluationVersion', 'fixCount',
  'reRequestCount', 'spiderFindings', 'spiderComplete', 'modelUnfiltered', 'textSha256', 'completedAt',
] as const satisfies readonly (keyof LearningRecord)[];
const CONSENT_KEYS = [
  'id', 'ownerScope', 'purpose', 'stepRefs', 'startsAt', 'endsAt', 'thirdPartyFree', 'revokedAt',
] as const satisfies readonly (keyof LearningConsent)[];
const INSTITUTION_KEYS = ['ref', 'granted'] as const satisfies readonly (keyof LearningInstitution)[];

/** 鍵がちょうど keys だけの、ふつうの object か。知らない鍵・欠けた鍵があれば null。 */
function exactObject(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const own = Reflect.ownKeys(value);
  if (own.length !== keys.length) return null;
  for (const key of own) if (typeof key !== 'string' || !keys.includes(key)) return null;
  for (const key of keys) {
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || !('value' in desc)) return null; // getter は読まない
  }
  return value as Record<string, unknown>;
}
/** 制御文字（0〜31・127）を含むか。 */
function hasControl(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}
function fixedText(value: unknown, length: number): value is string {
  return typeof value === 'string' && value.length === length && !hasControl(value) && !/\s/.test(value);
}
function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function stepRef(value: unknown): value is string {
  return typeof value === 'string' && STEP_REF.test(value);
}

/** 記録を読む。欄が欠けた・型が違う・知らない鍵がある時は null（黙って直さない）。 */
export function readLearningRecord(value: unknown): LearningRecord | null {
  const o = exactObject(value, RECORD_KEYS);
  if (!o) return null;
  const {
    workId, ownerScope, stepRef: step, shelf, kind, acceptedByJev, evaluationVersion, fixCount,
    reRequestCount, spiderFindings, spiderComplete, modelUnfiltered, textSha256, completedAt,
  } = o;
  if (!fixedText(workId, EVE_LEARNING_LIMITS.idLength)) return null;
  if (!fixedText(ownerScope, EVE_LEARNING_LIMITS.ownerScopeLength)) return null;
  if (!stepRef(step)) return null;
  if (typeof shelf !== 'string' || !(SHELVES as readonly string[]).includes(shelf)) return null;
  // 仕事の種類は、工程の名前と同じ形（小文字・数字・-）。形の違う種類は、除く種類と比べられないので捨てる。
  if (!stepRef(kind)) return null;
  if (typeof evaluationVersion !== 'string' || evaluationVersion.length < 1 || evaluationVersion.length > EVE_LEARNING_LIMITS.evaluationVersion || hasControl(evaluationVersion)) return null;
  if (typeof acceptedByJev !== 'boolean' || typeof spiderComplete !== 'boolean' || typeof modelUnfiltered !== 'boolean') return null;
  if (!count(fixCount) || !count(reRequestCount) || !count(spiderFindings) || !count(completedAt)) return null;
  if (typeof textSha256 !== 'string' || !SHA256_HEX.test(textSha256)) return null;
  return {
    workId, ownerScope, stepRef: step, shelf: shelf as LearningRecord['shelf'], kind, acceptedByJev, evaluationVersion,
    fixCount, reRequestCount, spiderFindings, spiderComplete, modelUnfiltered, textSha256, completedAt,
  };
}

/** 同意を読む。目的が 'specialist-training' でない同意も null（成果データの提供の同意を、学習に使わない）。 */
export function readLearningConsent(value: unknown): LearningConsent | null {
  const o = exactObject(value, CONSENT_KEYS);
  if (!o) return null;
  const { id, ownerScope, purpose, stepRefs, startsAt, endsAt, thirdPartyFree, revokedAt } = o;
  if (!fixedText(id, EVE_LEARNING_LIMITS.idLength)) return null;
  if (!fixedText(ownerScope, EVE_LEARNING_LIMITS.ownerScopeLength)) return null;
  if (purpose !== EVE_LEARNING_PURPOSE) return null;
  if (!Array.isArray(stepRefs) || stepRefs.length > EVE_LEARNING_LIMITS.stepRefs) return null;
  const steps: string[] = [];
  for (let i = 0; i < stepRefs.length; i++) {
    if (!Object.hasOwn(stepRefs, i)) return null; // 穴のある配列
    const step: unknown = stepRefs[i];
    if (!stepRef(step) || steps.includes(step)) return null;
    steps.push(step);
  }
  if (!count(startsAt) || !count(endsAt) || endsAt <= startsAt) return null;
  if (typeof thirdPartyFree !== 'boolean') return null;
  if (revokedAt !== null && !count(revokedAt)) return null;
  return { id, ownerScope, purpose, stepRefs: Object.freeze(steps), startsAt, endsAt, thirdPartyFree, revokedAt };
}

/** 研究機関の許可を読む。ref は工程の名前と同じ形、granted は真偽値。それ以外は null。 */
export function readLearningInstitution(value: unknown): LearningInstitution | null {
  const o = exactObject(value, INSTITUTION_KEYS);
  if (!o) return null;
  const { ref, granted } = o;
  if (!stepRef(ref) || typeof granted !== 'boolean') return null;
  return { ref, granted };
}

// ---------------------------------------------------------------------------
// まとめて判定
// ---------------------------------------------------------------------------

export type LearningBatchDecision = { workId: string; stepRef: string; decision: LearningDecision };
export type LearningAllResult = {
  decisions: LearningBatchDecision[];
  unreadableRecords: number;
  unreadableConsents: number;
};

/**
 * 読み取りと判定を、まとめて行う。読めない記録・同意は捨てて数える（判定には使わない）。
 * 記録と同意は、それぞれ 10 万件まで。超えたら NoahAgentError（途中まで判定して返す事はしない）。
 */
export function decideLearningAll(
  values: unknown[],
  consents: unknown[],
  examHashes: ReadonlySet<string>,
  now: number,
): LearningAllResult {
  if (!Array.isArray(values) || !Array.isArray(consents)) throw new NoahAgentError('記録と同意は配列で渡してください。');
  if (values.length > EVE_LEARNING_LIMITS.inputs || consents.length > EVE_LEARNING_LIMITS.inputs) {
    throw new NoahAgentError(`記録と同意は、それぞれ ${EVE_LEARNING_LIMITS.inputs} 件までです。`, 413);
  }
  if (!count(now)) throw new NoahAgentError('今の時刻は 0 以上の整数（ミリ秒）で渡してください。');
  const readConsents: LearningConsent[] = [];
  let unreadableConsents = 0;
  for (const value of consents) {
    const consent = readLearningConsent(value);
    if (consent) readConsents.push(consent);
    else unreadableConsents++;
  }
  // 本人ごとに分けてから判定する（10 万件どうしでも、全部を毎回なめない）。中身は decideLearning の絞り込みと同じ。
  const byOwner = new Map<string, LearningConsent[]>();
  for (const consent of readConsents) {
    const list = byOwner.get(consent.ownerScope);
    if (list) list.push(consent);
    else byOwner.set(consent.ownerScope, [consent]);
  }
  const decisions: LearningBatchDecision[] = [];
  let unreadableRecords = 0;
  for (const value of values) {
    const record = readLearningRecord(value);
    if (!record) { unreadableRecords++; continue; }
    const decision = decideLearning(record, byOwner.get(record.ownerScope) ?? [], examHashes, now);
    decisions.push({ workId: record.workId, stepRef: record.stepRef, decision });
  }
  return { decisions, unreadableRecords, unreadableConsents };
}

// ---------------------------------------------------------------------------
// 束の hash
// ---------------------------------------------------------------------------

/**
 * 束の中の本文の hash（textSha256）の集まりの hash。辞書順に並べ、改行でつなぎ、SHA-256（小文字の 16 進）。
 * 同じ集まりなら、渡した並びが違っても同じ値になる。空の配列・重なり・形の違う hash は NoahAgentError。
 */
export async function learningBatchDigest(textSha256s: readonly string[]): Promise<string> {
  if (!Array.isArray(textSha256s) || textSha256s.length === 0) throw new NoahAgentError('束には 1 件以上の記録が要ります。');
  for (const hash of textSha256s) {
    if (typeof hash !== 'string' || !SHA256_HEX.test(hash)) throw new NoahAgentError('本文の hash は、小文字の 16 進 64 文字です。');
  }
  const sorted = [...textSha256s].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === sorted[i - 1]) throw new NoahAgentError('束の中に、同じ本文の hash が 2 回あります。');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sorted.join('\n')));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
