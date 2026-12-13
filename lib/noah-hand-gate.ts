/**
 * 手の門（作業票 293 の 3.4・設計 6.2）。純粋な関数。上から順に 8 つの条件を見て、最初に欠けた所の印を返す。
 * 判定は Agent の返事ではなく、このコードがする（AGENTS.md §7「Eve は自分が作った組み合わせを合格にしない」）。
 * skip は本人に聞かない・鳴らさない。ask は、委任状が「毎回確かめる」で、欠けたのが範囲（out_of_scope）だけの時。
 */
import {
  NOAH_HANDS_LIMITS, handKind, handLevelRank, type HandArgs, type HandLevel, type HandMandate, type HandName, type ProposalSendArgs,
} from './noah-hands.ts';

export type HandGateReason =
  | 'closed' | 'unbound'
  | 'not_in_design' | 'design_changed'
  | 'no_mandate' | 'expired' | 'revoked' | 'out_of_scope'
  | 'unverified' | 'rule_silent' | 'rule_forbidden'
  | 'brake'
  | 'already'
  | 'content'
  | 'cap';
export const HAND_GATE_REASONS: readonly HandGateReason[] = [
  'closed', 'unbound', 'not_in_design', 'design_changed', 'no_mandate', 'expired', 'revoked', 'out_of_scope',
  'unverified', 'rule_silent', 'rule_forbidden', 'brake', 'already', 'content', 'cap',
];
/** 相手の決まりの判定（作業票 294 の売り場の印から、296 がつなぐ）。 */
export type HandRuleVerdict = 'allowed' | 'accepted' | 'silent' | 'forbidden' | 'unknown';
export type HandCallState = 'claimed' | 'sent' | 'failed' | 'unknown' | 'skipped';
export type HandDecision = 'run' | 'skip' | 'ask';

export type HandGateInput = {
  now: number;
  /** 1. 設定（NOAH_HANDS）が開いている。その手に、実行する役がつながっている。 */
  open: boolean;
  bound: boolean;
  ownerId: string;
  hand: HandName;
  args: HandArgs;
  /** その手が向かう相手。 */
  destination: string;
  /** 2 回出さないための鍵（読むだけの手は null）。 */
  target: { destination: string; targetKey: string } | null;
  /** この手で要る本人情報の段。 */
  level: HandLevel;
  /** 相手が、確かめた相手の一覧（委任状の "verified"）に入っているか。 */
  known: boolean;
  /** 2. 今の設計の手と digest。 */
  design: { hands: readonly string[]; digest: string };
  /** 3. 生きている（止めていない）委任状。無ければ、いちばん新しい物（期限切れ・止めた物を見分けるため）か null。 */
  mandate: HandMandate | null;
  /** 4. 相手の決まり。関数が無い間（undefined）は、読む手だけ通る。 */
  rule?: HandRuleVerdict;
  /** 5. 掛かっているブレーキの scope。 */
  brakes: readonly string[];
  /** 6. 同じ本人・同じ相手・同じ対象の、前の行（skipped でない物）の state。 */
  previous: HandCallState | null;
  /** 7. 中身の検査に使う物。 */
  today: string;
  offerFloorYen?: (offer: string) => number | null;
  /** 8. 数。 */
  counts: { sendsToday: number; signupsThisMonth: number; runsThisRun: number };
};
export type HandGateResult = { decision: HandDecision; reason: HandGateReason | null; previous?: HandCallState };

const URL_LIKE = /(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|net|org|jp|io|ai|co|dev|app|me|info)\b)/iu;
/** 今ある下書き（lib/sky-gig-desk.ts の draftProposal）の言葉と同じ: 「AIを使い」「担当者が内容を確認」。 */
export const PROPOSAL_AI_PHRASE = 'AIを使';
export const PROPOSAL_REVIEW_PHRASE = '確認';

/** 7. 中身の検査（earn.proposal.send）。通る時 true。 */
export function proposalContentOk(args: ProposalSendArgs, today: string, floorYen: (offer: string) => number | null): boolean {
  const n = Array.from(args.text).length;
  if (n < NOAH_HANDS_LIMITS.proposalMinChars || n > NOAH_HANDS_LIMITS.proposalMaxChars) return false;
  const text = args.text.normalize('NFKC');
  if (!text.includes(PROPOSAL_AI_PHRASE) || !text.includes(PROPOSAL_REVIEW_PHRASE)) return false;
  const floor = floorYen(args.offer);
  if (floor === null || args.priceYen < floor) return false;
  if (!(args.dueOn > today)) return false;
  return !URL_LIKE.test(text);
}

/** 8 つの条件を全部見て、欠けた物の印を順に返す（空なら全部満たす）。 */
export function handGateFailures(input: HandGateInput): { failures: HandGateReason[]; previous?: HandCallState } {
  const failures: HandGateReason[] = [];
  const kind = handKind(input.hand);
  // 1
  if (!input.open) failures.push('closed');
  else if (!input.bound) failures.push('unbound');
  // 2
  if (!input.design.hands.includes(input.hand)) failures.push('not_in_design');
  else if (input.mandate && input.mandate.designDigest !== input.design.digest) failures.push('design_changed');
  // 3
  const m = input.mandate;
  if (!m) failures.push('no_mandate');
  else if (m.revokedAt !== null) failures.push('revoked');
  else if (m.expiresAt <= input.now) failures.push('expired');
  else {
    const destinationOk = m.destinations === 'verified' ? input.known : m.destinations.includes(input.destination) && input.known;
    if (!m.hands.includes(input.hand) || !destinationOk || handLevelRank(input.level) > handLevelRank(m.level)) failures.push('out_of_scope');
  }
  // 4
  if (input.rule === undefined) {
    if (kind !== 'read') failures.push('unverified');
  } else if (input.rule === 'forbidden') failures.push('rule_forbidden');
  else if (input.rule === 'unknown') failures.push('unverified');
  else if (input.rule === 'silent' && !(m?.acks ?? []).some((a) => a.destination === input.destination)) failures.push('rule_silent');
  // 5
  const scopes = new Set(['all', `destination:${input.destination}`, `owner:${input.ownerId}`, `pair:${input.ownerId}:${input.destination}`]);
  if (input.brakes.some((b) => scopes.has(b))) failures.push('brake');
  // 6
  let previous: HandCallState | undefined;
  if (input.target && input.previous && input.previous !== 'skipped') { failures.push('already'); previous = input.previous; }
  // 7
  if (input.hand === 'earn.proposal.send' && !proposalContentOk(input.args as ProposalSendArgs, input.today, input.offerFloorYen ?? (() => null))) failures.push('content');
  // 8
  const L = NOAH_HANDS_LIMITS;
  if (input.counts.runsThisRun >= L.usesPerRun
    || (kind === 'send' && (!m || input.counts.sendsToday >= m.sendsPerDay))
    || (kind === 'identity' && (!m || input.counts.signupsThisMonth >= m.signupsPerMonth))) failures.push('cap');
  return previous ? { failures, previous } : { failures };
}

/** 門の判定。全部満たす → run。confirm の委任状で、欠けたのが範囲だけ → ask。それ以外 → skip。 */
export function handGate(input: HandGateInput): HandGateResult {
  const { failures, previous } = handGateFailures(input);
  if (!failures.length) return { decision: 'run', reason: null };
  const reason = failures[0];
  const ask = input.mandate?.mode === 'confirm' && failures.length === 1 && reason === 'out_of_scope';
  return { decision: ask ? 'ask' : 'skip', reason, ...(previous ? { previous } : {}) };
}
