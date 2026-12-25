/**
 * 手の門（作業票 293 の 3.4・設計 6.2）。純粋な関数。上から順に 9 つの条件を見て、最初に欠けた所の印を返す。
 * 判定は Agent の返事ではなく、このコードがする（AGENTS.md §7「Eve は自分が作った組み合わせを合格にしない」）。
 * skip は本人に聞かない・鳴らさない。ask は、欠けたのが「聞いてよい印」（new_destination・owner_confirm・changed・registration_missing・person_only）だけの時。
 * out_of_scope は、欠けたのが仕事の種類か金額の上限だけの時に聞く（R-noah-job-fetch-15）。手・相手・本人情報の段の外は、委任状が confirm の時だけ聞く。
 * 委任状の範囲は 5 つ（Agent・売り場・仕事の種類・金額の上限・期限。W-noah-job-fetch-16）。仕事の種類と金額の上限の外は out_of_scope。
 * 応募は、（本人・売り場・募集の番号）の鍵と、数の上限の表（lib/noah-hand-caps.ts）も見る（鍵をもう持っている → already。上限 → cap）。
 * 同じ条件を、手の記録を足す文（lib/noah-hands-store.ts の claim）がもう一度見る。ここは、理由の印を正しく付けるための先の確かめ。
 */
import {
  NOAH_HANDS_LIMITS, NOAH_HAND_POSTING_DAYS, NOAH_MANDATE_TEXT_VERSION, handDayLimit, handKind, handLevelRank, mandateAcked, type HandArgs, type HandLevel, type HandName, type ProposalSendArgs,
} from './noah-hands.ts';
import { handNeedsRegistration, type HandRegistration } from './noah-hands-registration.ts';
import type { HandApplicationUse } from './noah-hand-applications.ts';
import { NOAH_EARN_CAPS, venueApplicationLimit } from './noah-hand-caps.ts';
import { mandateCoversProposal, type ScopedMandate } from './noah-hand-terms.ts';

export type HandGateReason =
  | 'closed' | 'unbound'
  | 'not_in_design' | 'design_changed'
  | 'no_mandate' | 'expired' | 'revoked' | 'out_of_scope' | 'new_destination' | 'owner_denied' | 'owner_confirm' | 'changed'
  | 'registration_missing'
  | 'unverified' | 'rule_silent' | 'rule_forbidden' | 'person_only'
  | 'brake'
  | 'already'
  | 'content' | 'not_read'
  | 'cap'
  /** 門を通った後に、本人の任せ方（lib/noah-hands-trust.ts）で止まった物。wait: 許可を待つ。denied: 本人が「やめる」と答えた・待ちがいっぱい・任せ方を読めない。 */
  | 'trust_wait' | 'trust_denied';
/** この門（handGate）が返す印。任せ方の印は、門の後で付くので入れない。 */
export const HAND_GATE_REASONS: readonly HandGateReason[] = [
  'closed', 'unbound', 'not_in_design', 'design_changed', 'no_mandate', 'expired', 'revoked', 'out_of_scope', 'new_destination',
  'owner_denied', 'owner_confirm', 'changed', 'registration_missing', 'unverified', 'rule_silent', 'rule_forbidden', 'person_only', 'brake', 'already', 'content', 'not_read', 'cap',
];
/**
 * 本人がその登録先について決めた事（登録情報の「任せる範囲」。lib/noah-profile-store.ts の authorizeRevision と同じ読み方）。
 * none: まだ何も決めていない（委任状が、最初の確かめだけを飛ばしてよい）。allow: 任せる。deny: 任せない。confirm: 毎回確かめる。
 * changed: 登録先の条件の digest が、本人が前に確かめた時から変わった。paused: 本人がすべての委任を止めている。
 */
export type HandOwnerSetting = 'none' | 'allow' | 'deny' | 'confirm' | 'changed' | 'paused';
/** 読んだ募集の記録（noah_hand_postings）。 */
export type HandPostingRecord = { decision: 'propose' | 'skip'; floorYen: number | null; readAt: number };
/** 聞く（ask）にしてよい印。これだけが欠けた時は、手は動かさずに本人に知らせる。 */
const ASKABLE: readonly HandGateReason[] = ['new_destination', 'owner_confirm', 'changed', 'registration_missing', 'person_only'];
/** 相手の決まりの判定（lib/noah-hands-rule.ts）。person: 本人だけがする工程（本人確認など）がある。手は動かさず、本人に渡す。 */
export type HandRuleVerdict = 'allowed' | 'accepted' | 'silent' | 'forbidden' | 'unknown' | 'person';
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
  /** 相手が、今の確かめた相手の一覧に入っているか。 */
  known: boolean;
  /** 名乗る手の時: 本人がその登録先について決めた事。省くと none。 */
  owner?: HandOwnerSetting;
  /**
   * 9. 新しく仕事を取りに行く手（応募・登録）の時: 登録エージェントが付いていて（eSIM の人か、試しの人）、その手に要る項目がそろっているか（lib/noah-hands-registration.ts。項目の名前だけ）。
   * 渡さない時は、付いていないと読む（止まる）。読む手と、もう受けた仕事の続きの手では見ない。
   */
  registration?: HandRegistration;
  /** 応募の手の時: その本人・その Agent が読んだ募集の記録（無ければ null）。 */
  posting?: HandPostingRecord | null;
  /** 2. 今の設計の手と digest。 */
  design: { hands: readonly string[]; digest: string };
  /** 3. 生きている（止めていない）委任状。無ければ、いちばん新しい物（期限切れ・止めた物を見分けるため）か null。範囲の行がある委任状は、仕事の種類と金額の上限（scope）も持つ。 */
  mandate: ScopedMandate | null;
  /** 応募の手の時: （本人・売り場・募集の番号）の鍵と、売り場ごとの数の今の様子。鍵の表がまだ無い時は省く（前と同じに動く）。 */
  application?: HandApplicationUse | null;
  /** 4. 相手の決まり。関数が無い間（undefined）は、読む手だけ通る。 */
  rule?: HandRuleVerdict;
  /** 5. 掛かっているブレーキの scope。 */
  brakes: readonly string[];
  /** 6. 同じ本人・同じ相手・同じ対象の、前の行（skipped でない物）の state。 */
  previous: HandCallState | null;
  /** 7. 中身の検査に使う物。 */
  today: string;
  offerFloorYen?: (offer: string) => number | null;
  /** 8. 数。sendsToday は、その手（応募・返信・納品のどれか）だけの、直前の 24 時間の数。 */
  counts: { sendsToday: number; signupsThisMonth: number; runsThisRun: number };
};
export type HandGateResult = { decision: HandDecision; reason: HandGateReason | null; previous?: HandCallState; missing?: string[] };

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

/** 手・相手・本人情報の段が、委任状の範囲の中か。 */
const handInside = (m: ScopedMandate, input: HandGateInput) => m.hands.includes(input.hand) && input.known && handLevelRank(input.level) <= handLevelRank(m.level);
/** 仕事の種類（売る型）と、1 件の金額の上限が、委任状の範囲の中か（応募の手だけ。範囲の表があるのに行が無い委任状は、いつも外。表がまだ無い時は、見ない）。 */
const workInside = (m: ScopedMandate, input: HandGateInput) => input.hand !== 'earn.proposal.send' || mandateCoversProposal(m, input.args as ProposalSendArgs);

/** 9 つの条件を全部見て、欠けた物の印を順に返す（空なら全部満たす）。 */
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
  // 前の版の文への同意は、同意が無いのと同じ（読み直して、出し直してもらう）。
  if (!m || (m.revokedAt === null && m.textVersion !== NOAH_MANDATE_TEXT_VERSION)) failures.push('no_mandate');
  else if (m.revokedAt !== null) failures.push('revoked');
  else if (m.expiresAt <= input.now) failures.push('expired');
  else {
    // 相手は、同意した時の一覧で固める。後から足された相手は、future が auto で、本人確認の段でない時だけ聞かずに進む。
    const listed = m.destinations.includes(input.destination) && input.known;
    if (!handInside(m, input) || !workInside(m, input)) failures.push('out_of_scope');
    else if (!listed && (m.future !== 'auto' || input.level === 'document')) failures.push('new_destination');
  }
  // 本人が登録先ごとに決めた事を、委任状は越えない（飛ばしてよいのは、まだ何も決めていない時の最初の確かめだけ）。
  if (kind === 'identity') {
    const owner = input.owner ?? 'none';
    if (owner === 'deny' || owner === 'paused') failures.push('owner_denied');
    else if (owner === 'confirm') failures.push('owner_confirm');
    else if (owner === 'changed') failures.push('changed');
  }
  // 9（本人に渡す時の順で、相手の決まりより先に見る）
  if (handNeedsRegistration(input.hand) && (!input.registration?.attached || input.registration.missing.length)) failures.push('registration_missing');
  // 4
  if (input.rule === undefined) {
    if (kind !== 'read') failures.push('unverified');
  } else if (input.rule === 'forbidden') failures.push('rule_forbidden');
  else if (input.rule === 'unknown') failures.push('unverified');
  else if (input.rule === 'person') failures.push('person_only');
  else if (input.rule === 'silent' && !mandateAcked(m?.acks, input.destination)) failures.push('rule_silent');
  // 5
  const scopes = new Set(['all', `destination:${input.destination}`, `owner:${input.ownerId}`, `pair:${input.ownerId}:${input.destination}`]);
  if (input.brakes.some((b) => scopes.has(b))) failures.push('brake');
  // 6
  let previous: HandCallState | undefined;
  const app = input.application ?? null;
  if (input.target && input.previous && input.previous !== 'skipped') { failures.push('already'); previous = input.previous; }
  // 手の記録に行が無くても、応募の鍵（本人・売り場・募集の番号）をもう持っている時は、出さない。
  else if (app?.held) failures.push('already');
  // 7
  if (input.hand === 'earn.proposal.send') {
    const args = input.args as ProposalSendArgs;
    if (!proposalContentOk(args, input.today, input.offerFloorYen ?? (() => null))) failures.push('content');
    // 読んで「出してよい」となった募集にだけ（読んでから 14 日以内・置いた最低額以上）。
    const p = input.posting;
    if (!p || p.decision !== 'propose' || input.now - p.readAt > NOAH_HAND_POSTING_DAYS * 86_400_000 || p.readAt > input.now || (p.floorYen !== null && args.priceYen < p.floorYen)) failures.push('not_read');
  }
  // 8
  const L = NOAH_HANDS_LIMITS;
  // 応募の上限（表は lib/noah-hand-caps.ts。数字は候補）: 同じ募集に応募できる人数と、その売り場の 24 時間の数。
  const applicationCap = !!app && !app.held
    && (app.owners >= NOAH_EARN_CAPS.ownersPerPosting || app.venueTaken >= venueApplicationLimit(app.venueFirstAt, input.now));
  if (input.counts.runsThisRun >= L.usesPerRun || applicationCap
    || (kind === 'send' && (!m || input.counts.sendsToday >= handDayLimit(input.hand, m.sendsPerDay)))
    || (kind === 'identity' && (!m || input.counts.signupsThisMonth >= m.signupsPerMonth))) failures.push('cap');
  return previous ? { failures, previous } : { failures };
}

/** 門の判定。全部満たす → run。欠けたのが「聞いてよい印」だけ → ask。それ以外 → skip。 */
export function handGate(input: HandGateInput): HandGateResult {
  const { failures, previous } = handGateFailures(input);
  if (!failures.length) return { decision: 'run', reason: null };
  const reason = failures[0];
  // 聞くのは、欠けたのが「聞いてよい印」だけの時。ほかが 1 つでも欠けたら skip。
  // 範囲の外は、仕事の種類か金額だけが外の時と、委任状が confirm の時に聞く。
  const askable = (r: HandGateReason) => ASKABLE.includes(r)
    || (r === 'out_of_scope' && !!input.mandate && (input.mandate.mode === 'confirm' || (handInside(input.mandate, input) && !workInside(input.mandate, input))));
  const ask = failures.every(askable);
  return { decision: ask ? 'ask' : 'skip', reason, ...(previous ? { previous } : {}), ...(failures.includes('registration_missing') ? { missing: [...(input.registration?.missing ?? [])] } : {}) };
}
