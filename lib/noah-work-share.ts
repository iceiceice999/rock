/**
 * 仕事を取ってくる Agent と、受けた仕事を人と端末に分けて回し、1 件ごとの貢献を台帳に残す一周
 * （指示書 160 の 4.10。設計は docs/services/noah-work-share.md）。
 *
 * ノエルの言葉（Codex チャット 192、2026-11-27 01:28）:「あと仕事取ってくるエージェントやっぱ欲しくない？で、みんなに仕事撒いて。
 * で、みんなの要領でみたいな。仕事回すみたいな。計算量は結局決めてないんだけど、その計算資源を出した人に応じて配給みたいな」。
 *
 * 決まっている考え方（チャット 192 の案。ノエルは否定していない）:
 * - 次の仕事をどれだけ任せるかは「受注の前の空き容量」で決める。足りなければ下書きを作らず保留にする。
 * - 計算の対価は「検証を通った処理量」で決める。数えるのは、みんなの計算（docs/services/noah-compute-pool.md）の検収で
 *   結果が採用された端末の単位だけ（持ち主の違う端末の一致。食い違いはクラウドの参照計算が判定。
 *   docs/structure/05-business.md「端末提供者への還元」: 採用単位数 × 割当時の単価。待機時間・自己申告の時間は数えない）。
 *   端末への配り方・検収・計算枠の精算は、みんなの計算が持つ。ここはその記録を仕事ごとに写すだけで、別の検収や配り方を作らない。
 * - 案件を見つけた人（紹介）と、確かめた人（判断）の貢献も、別の種類として残す。
 *
 * ここは決まった式だけで、通信・保存・送信・送金をしない。
 * - 応募と送信は作らない。提案は下書きで止める（applyAllowed・sendAllowed は常に false。指示書 7 章の問い 5、AGENTS.md 6 章）。
 * - 配給（お金・品物）への反映は作らない。台帳の行（誰が・どの端末が・何を・どれだけ）までにする。単価は未定（null）のまま残す
 *   （定期便の決めていない事が決まるまで。指示書 7 章の問い 16）。
 * - 今ある部品を使う: 募集の判定・下書き・人の確認の配り方と多数決は lib/sky-gig-desk.ts、実行先の判定は lib/sky-company-order.ts と
 *   lib/sky-device-tiers.ts、端末で動く道具は Eve の工程（lib/noah-eve-agent-program.ts の CSV 整理）、
 *   端末へ回す口は、みんなの計算の eve-agent-chain-v1（lib/noah-compute-pool-workloads.ts）。
 */

import {
  COCONALA_DESK_POLICY,
  assignJudgmentTasks,
  draftProposal,
  planJudgmentTasks,
  readPostingConstraints,
  resolveJudgments,
  triageGig,
  type GigDeskPolicy,
  type GigOffer,
  type GigPosting,
  type GigTriage,
  type JudgmentTask,
  type ProposalRecord,
} from './sky-gig-desk.ts';
import { SKY_GIG_CAPABILITIES, SKY_GIG_OFFERS } from './sky-gig-offers.ts';
import { decideExecutionPlacement, type OrderChannel } from './sky-company-order.ts';
import { chooseExecutor, type ExecutorChoice } from './sky-device-tiers.ts';
import { parseCsv, serializeCsv, type CsvTable } from './csv-table.ts';
import { EVE_AGENT_IDS } from './noah-eve-agent-program.ts';
import type { RecipeCapability, RecipeObservation } from './sky-recipe-planner.ts';
import {
  WORK_KINDS,
  WORK_LIMITS,
  type WorkKind,
} from './noah-work-share-view.ts';

export { WORK_KINDS, WORK_LIMITS, WORK_SHARE_CONSENT, type WorkKind } from './noah-work-share-view.ts';

export class WorkShareError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function requireValue(condition: unknown, code: string, message: string, status = 400): asserts condition {
  if (!condition) throw new WorkShareError(code, message, status);
}

const scopePattern = /^owner-v1:[a-f0-9]{64}$/u;
const datePattern = /^\d{4}-\d{2}-\d{2}$/u;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const orderRefPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{2,59}$/u;
const CSV_AGENT = 'market:tool:rockstar-csv-cleanup';

/** 参加者の本人（owner-v1:…。仮名の印で、名前ではない）。 */
export const isWorkScope = (value: unknown): value is string => typeof value === 'string' && scopePattern.test(value);

function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// 1. 端末に回せる仕事の型
// ---------------------------------------------------------------------------

/**
 * 参加している端末で動かせる工程を持つ仕事の型。端末で動くのは、参加型の計算に登録された固定の道具だけ
 * （lib/noah-eve-agent-program.ts: 出典整理・無料記事・CSV 整理）。今は CSV の整形・検査を、行の塊（lot）に分けて回せる。
 * ここに無い型は、下書きまでは作れるが、受けた後の工程分けはまだできない（会社の中で進める）。
 */
export const WORK_DEVICE_OFFERS: Readonly<Record<string, { agents: readonly string[]; input: 'csv'; task: 'extract' }>> = {
  'csv-cleanup': { agents: [CSV_AGENT], input: 'csv', task: 'extract' },
};
if (!Object.values(WORK_DEVICE_OFFERS).every((item) => item.agents.every((agent) => EVE_AGENT_IDS.includes(agent))))
  throw new Error('参加型の計算に無い道具を、端末の工程にしています。');

// ---------------------------------------------------------------------------
// 2. 条件（予算・期限・分けて処理してよいか・AI）を確かめる
// ---------------------------------------------------------------------------

export type ConditionState = 'ok' | 'ng' | 'unconfirmed';
export type WorkConditions = {
  budget: { state: ConditionState; minYen: number | null; maxYen: number | null; proposeYen: number | null; note: string };
  deadline: { state: ConditionState; closesOn: string | null; wishOn: string | null; deliverOn: string | null; note: string };
  split: { state: 'yes' | 'no' | 'unconfirmed'; note: string };
  ai: { state: 'allowed' | 'not_allowed' | 'unconfirmed'; note: string };
};

// 分けて処理する事を断る書き方（同じ文の中で、分担・複数人・再委託などの後に、不可・禁止など）。先に調べる。
const splitForbidden = /(?:分担|分業|チーム|複数(?:人|名|の方)|再委託|外注|丸投げ)[^。\n]{0,12}?(?:不可|禁止|NG|お断り|ご遠慮|しないで)|第三者(?:への|に)?(?:共有|開示|提供|委託)(?:は|を)?(?:不可|禁止|NG|しない|お断り|ご遠慮)|ご本人(?:様)?(?:のみ|だけ)で(?:対応|作業)|社外(?:秘|に出さない|持ち出し(?:は)?(?:禁止|不可))/iu;
// 認める書き方。「不可」「可愛い」「可能性」を認めると読まない（可の前に不が無く、可の後が文の区切り）。
const splitAllowed = /(?:分担|分業|チーム|複数(?:人|名|の方)|再委託|外注)[^。\n]{0,12}?(?<!不)(?:可(?=です|。|、|\s|$|）|\)|！|!)|可能(?=です|。|、|\s|$)|OK|歓迎|構いません|問題ありません|大丈夫)/iu;

/**
 * 募集の文面から、仕事を分けて（参加者の人と端末に）処理してよいかを読む。書かれていなければ未確認のまま。
 * ここで「可」と読んでも、下書きの問いが 1 つ減るだけ。人と端末へ回すのは、受注の時に依頼者の答えを運営が記録した後だけ。
 */
export function readSplitPermission(posting: GigPosting): WorkConditions['split'] {
  const text = `${posting.title}\n${posting.body}`.normalize('NFKC');
  if (readPostingConstraints(posting).containsPersonalOrSecretData)
    return { state: 'no', note: '個人情報・秘密を含むかもしれない資料は、会社の中だけで扱う' };
  if (splitForbidden.test(text)) return { state: 'no', note: '再委託・第三者への共有を断る記載がある' };
  if (splitAllowed.test(text)) return { state: 'yes', note: '複数人・分担での作業を認める記載がある' };
  return { state: 'unconfirmed', note: '分けて処理してよいかの記載が無い。提案で確かめる' };
}

/** 予算・期限・分けてよいか・AI の可否を、募集の文面と受けるかの判定（triageGig）から並べる。推測で埋めない。 */
export function checkWorkConditions(posting: GigPosting, triage: GigTriage, offer: GigOffer | undefined, today: string): WorkConditions {
  requireValue(datePattern.test(today), 'TODAY', '今日の日付をYYYY-MM-DDで指定してください。');
  const budgetShort = triage.decision === 'skip' && triage.reasons.some((reason) => reason.startsWith('予算の上限'));
  const budget: WorkConditions['budget'] = {
    state: budgetShort ? 'ng' : posting.budgetMaxYen === null ? 'unconfirmed' : 'ok',
    minYen: posting.budgetMinYen,
    maxYen: posting.budgetMaxYen,
    proposeYen: triage.priceYen,
    note: budgetShort
      ? '予算の上限が、受けられる最低額に届かない'
      : posting.budgetMaxYen === null ? '見積り希望。提案する額で確かめる' : '予算の中で提案できる',
  };
  const earliest = offer ? addDays(today, offer.deliveryDays) : null;
  const closed = posting.closesOn !== null && posting.closesOn < today;
  const late = posting.deliveryOn !== null && earliest !== null && posting.deliveryOn < earliest;
  const deadline: WorkConditions['deadline'] = {
    state: closed || late ? 'ng' : posting.deliveryOn === null ? 'unconfirmed' : 'ok',
    closesOn: posting.closesOn,
    wishOn: posting.deliveryOn,
    deliverOn: triage.deliverOn ?? earliest,
    note: closed
      ? '応募の締切を過ぎている'
      : late ? `納品希望日に間に合わない（最短 ${earliest}）`
        : posting.deliveryOn === null ? '納品希望日は相談。提案する日で確かめる' : '納品希望日に間に合う',
  };
  const constraints = readPostingConstraints(posting);
  const ai: WorkConditions['ai'] = {
    state: constraints.aiUse,
    note: constraints.aiUse === 'allowed' ? 'AIの使用を認める記載がある'
      : constraints.aiUse === 'not_allowed' ? 'AIでの制作を認めない募集' : 'AIの使用は未確認。提案で明示して確かめる',
  };
  return { budget, deadline, split: readSplitPermission(posting), ai };
}

// ---------------------------------------------------------------------------
// 3. 受注の前の空き容量
// ---------------------------------------------------------------------------

/** 人の確認を配る相手の空き。性別を、割り当ての条件にも並び順の材料にもしない。ここに性別の項目を足さない（R-philosophy-06）。 */
export type WorkMemberCapacity = {
  /** 参加者の本人（owner-v1:…）。 */
  scope: string;
  /** 今引き受けられる人の確認の件数（一度に持てる件数 − まだ答えていない割当）。 */
  humanFree: number;
};

/**
 * みんなの計算（lib/noah-compute-pool-*.ts。docs/services/noah-compute-pool.md）の今の様子。
 * 端末の計算は、みんなの計算に登録した端末が引き受ける。配り方・検収・計算枠の精算は、あちらが持つ（ここで作り直さない）。
 */
export type WorkPoolCapacity = {
  /** 依頼を受け付けているか（NOAH_COMPUTE_POOL が on の時だけ。drain・閉の時は false）。 */
  open: boolean;
  /** 依頼する人（運営）の計算枠の残り。依頼の時に、塊の値段の合計を先に預ける。 */
  points: number;
  /** 1 つの塊（ロット）の値段（計算枠）。入力の大きさだけで決まる。 */
  lotCost: number;
  /** 今動いている端末の持ち主の人数（依頼する人を除く。自分の依頼は自分の端末に回らない）。 */
  providers: number;
  /** 1 つの塊の結果を確かめるのに要る、持ち主の違う端末の数。 */
  replication: number;
};

export type WorkCapacityInput = {
  members: readonly WorkMemberCapacity[];
  pool: WorkPoolCapacity;
  /** 依頼する側（運営）の本人。 */
  operator: string | null;
};

export type CapacitySnapshot = {
  /** 人の確認を引き受けられる人数（空きが 1 件以上）。 */
  people: number;
  humanFree: number;
  /** 計算を引き受けている人数（みんなの計算で今動いている端末の持ち主。依頼する人を除く）。 */
  computePeople: number;
  /** 今の計算枠で送れる塊の数（受け付けていない時と、引き受ける人が足りない時は 0）。 */
  computeFree: number;
};

export type CapacityFit = CapacitySnapshot & {
  fits: boolean; needHuman: number; needLots: number; needPoints: number; shortHuman: number; shortCompute: number; reasons: string[];
};

function validateCapacity(input: WorkCapacityInput) {
  requireValue(Array.isArray(input?.members) && input.members.length <= 5_000, 'CAPACITY_MEMBERS', '参加者の一覧を確認してください。');
  const seen = new Set<string>();
  for (const member of input.members) {
    requireValue(isWorkScope(member?.scope) && !seen.has(member.scope), 'CAPACITY_MEMBER', '参加者の印が不正か重複しています。');
    seen.add(member.scope);
    requireValue(Number.isSafeInteger(member.humanFree) && member.humanFree >= 0, 'CAPACITY_MEMBER', '参加者の件数が不正です。');
  }
  const pool = input.pool;
  requireValue(
    !!pool && typeof pool.open === 'boolean' &&
      [pool.points, pool.providers].every((value) => Number.isSafeInteger(value) && value >= 0) &&
      [pool.lotCost, pool.replication].every((value) => Number.isSafeInteger(value) && value >= 1),
    'CAPACITY_POOL', 'みんなの計算の様子を確認してください。',
  );
  requireValue(input.operator === null || isWorkScope(input.operator), 'CAPACITY_OPERATOR', '運営の印が不正です。');
}

export function capacitySnapshot(input: WorkCapacityInput): CapacitySnapshot {
  validateCapacity(input);
  const { pool } = input;
  return {
    people: input.members.filter((member) => member.humanFree > 0).length,
    humanFree: input.members.reduce((sum, member) => sum + member.humanFree, 0),
    computePeople: pool.providers,
    computeFree: pool.open && pool.providers >= pool.replication ? Math.floor(pool.points / pool.lotCost) : 0,
  };
}

/** 人の確認の割当を、今ある配り方（引き受けの少ない人から・同じ問いを同じ人に二度渡さない）で試す。 */
function fitHuman(items: number, quorum: number, members: readonly WorkMemberCapacity[]) {
  const tasks: JudgmentTask[] = Array.from({ length: items }, (_, index) => ({
    taskId: `capacity:item${index + 1}`, orderId: 'capacity', itemId: `item${index + 1}`,
    question: '空き容量の確かめ', options: ['はい', 'いいえ'], quorum, rateYen: 0,
  }));
  return assignJudgmentTasks(
    tasks,
    members.map((member) => ({ ref: member.scope, capacity: member.humanFree, insideCompany: false })),
    { placement: 'grid_allowed', reasons: [], humanReviewRequired: true },
  );
}

/**
 * 次の仕事を受けられるかを、受注の前の空き容量で決める。
 * 人: 確認項目 × 確認する人数を、別々の人に割り当てられるか。
 * 計算: みんなの計算が受け付けていて、持ち主の違う端末が要る数だけ動いていて、塊の値段の合計が運営の計算枠に収まるか。
 */
export function capacityFit(need: { humanItems: number; quorum: number; lots: number }, input: WorkCapacityInput): CapacityFit {
  requireValue(
    Number.isSafeInteger(need?.humanItems) && need.humanItems >= 0 && need.humanItems <= WORK_LIMITS.questions &&
      [1, 3, 5].includes(need.quorum) && Number.isSafeInteger(need.lots) && need.lots >= 0 && need.lots <= WORK_LIMITS.lots,
    'CAPACITY_NEED', '必要な件数が不正です。',
  );
  const snapshot = capacitySnapshot(input);
  const { pool } = input;
  const shortHuman = need.humanItems ? fitHuman(need.humanItems, need.quorum, input.members).short.reduce((sum, item) => sum + item.missing, 0) : 0;
  const shortCompute = Math.max(0, need.lots - snapshot.computeFree);
  const needPoints = need.lots * pool.lotCost;
  const computeReason = !need.lots || !shortCompute ? null
    : !pool.open ? 'みんなの計算が依頼を受け付けていない（NOAH_COMPUTE_POOL）'
      : pool.providers < pool.replication ? `計算を引き受けている人が足りない（今 ${pool.providers} 人。1 つの塊に持ち主の違う端末が ${pool.replication} 台要る）`
        : `計算枠が足りない（必要 ${needPoints}、残り ${pool.points}）`;
  const reasons = [
    ...(shortHuman ? [`人の確認が ${shortHuman} 件分足りない（確認 ${need.humanItems} 項目を ${need.quorum} 人ずつ）`] : []),
    ...(computeReason ? [computeReason] : []),
  ];
  return {
    ...snapshot, fits: reasons.length === 0, needHuman: need.humanItems * need.quorum, needLots: need.lots, needPoints,
    shortHuman, shortCompute, reasons,
  };
}

// ---------------------------------------------------------------------------
// 4. 営業の Agent: 募集から、条件と提案の下書きまで（応募・送信はしない）
// ---------------------------------------------------------------------------

export type WorkDraft = {
  posting: GigPosting;
  offerId: string | null;
  offerName: string | null;
  /** draft: 下書きを作った / skip: 受けない / hold: 空き容量が足りないので今は出さない。 */
  decision: 'draft' | 'skip' | 'hold';
  reasons: string[];
  conditions: WorkConditions;
  capacity: CapacityFit;
  /** この型は、受けた後に端末へ回す工程を持つか。 */
  deviceSteps: boolean;
  proposal: { text: string; priceYen: number; deliverOn: string } | null;
  /** 送るのは、いつも本人。下書きで止める。 */
  submission: 'owner';
  applyAllowed: false;
  sendAllowed: false;
};

type DeskInput = {
  offers?: readonly GigOffer[];
  capabilities?: readonly RecipeCapability[];
  observations?: readonly RecipeObservation[];
  proposals?: readonly ProposalRecord[];
  policy?: GigDeskPolicy;
};

/** 送信は必ず本人（下書きで止める）。今の窓口の決まりの初期値は自動なので、ここで上書きする。 */
const ownerPolicy = (policy: GigDeskPolicy = COCONALA_DESK_POLICY): GigDeskPolicy => ({ ...policy, submission: 'owner' });

/** 提案の下書きに、まだ確かめていない条件の問いを足す（送らない。本人が読んで直す）。 */
function withQuestions(text: string, conditions: WorkConditions, splitting: boolean) {
  const asks = [
    ...(splitting && conditions.split.state !== 'yes'
      ? ['・公開してよい部分を、同意した参加者の端末と確認者に分けて処理してよいか（個人情報・秘密は会社の中だけで扱います）'] : []),
    ...(conditions.budget.state === 'unconfirmed' ? ['・ご提示の金額でよいか'] : []),
    ...(conditions.deadline.state === 'unconfirmed' ? ['・ご提示の納品日でよいか'] : []),
  ];
  if (!asks.length) return text;
  const marker = '・お渡しいただける資料の形式';
  return text.includes(marker) ? text.replace(marker, [marker, ...asks].join('\n')) : `${text}\n■ あわせて確認したいこと\n${asks.join('\n')}`;
}

export function draftWork(input: DeskInput & {
  posting: GigPosting;
  today: string;
  company: { name: string };
  capacity: WorkCapacityInput;
}): WorkDraft {
  const policy = ownerPolicy(input.policy);
  const offers = input.offers ?? SKY_GIG_OFFERS;
  const triage = triageGig({
    posting: input.posting, offers, capabilities: input.capabilities ?? SKY_GIG_CAPABILITIES,
    observations: input.observations, proposals: input.proposals, policy, today: input.today,
  });
  const offer = offers.find((item) => item.id === triage.offerId);
  const conditions = checkWorkConditions(input.posting, triage, offer, input.today);
  const deviceSteps = !!offer && Object.hasOwn(WORK_DEVICE_OFFERS, offer.id);
  // 参加者に分けるのは、分けてよい（または未確認で、提案で確かめる）時だけ。分けない仕事は空き容量を使わない。
  const outside = conditions.split.state !== 'no' && triage.outsideReview;
  const capacity = capacityFit({
    humanItems: outside && offer ? Math.min(offer.judgmentItems, WORK_LIMITS.questions) : 0,
    quorum: policy.judgmentQuorum,
    lots: outside && deviceSteps ? 1 : 0,
  }, input.capacity);
  const base = {
    posting: input.posting, offerId: offer?.id ?? null, offerName: offer?.name ?? null, conditions, capacity, deviceSteps,
    submission: 'owner' as const, applyAllowed: false as const, sendAllowed: false as const,
  };
  if (triage.decision === 'skip' || !offer) return { ...base, decision: 'skip', reasons: triage.reasons, proposal: null };
  if (!capacity.fits) return { ...base, decision: 'hold', reasons: ['受注の前の空き容量が足りないので、今は提案しない', ...capacity.reasons], proposal: null };
  const draft = draftProposal(input.posting, triage, offer, input.company, 'owner');
  const text = withQuestions(draft.text, conditions, outside);
  requireValue(text.length >= 200 && text.length <= 3_000, 'DRAFT_LENGTH', '提案の下書きは200〜3000文字にしてください。');
  return { ...base, decision: 'draft', reasons: triage.reasons, proposal: { text, priceYen: draft.priceYen, deliverOn: draft.deliverOn } };
}

/** 公開の一覧から、受けられそうな募集を読む順に並べる（売れる型の語に当たる数が多い順。受付の終わった物と読んだ物は外す）。 */
export function pickPostingsToRead<Card extends { requestId: string; title: string; category: string; open: boolean }>(
  cards: readonly Card[],
  seen: readonly string[],
  limit = 4,
  offers: readonly GigOffer[] = SKY_GIG_OFFERS,
): Card[] {
  const done = new Set(seen);
  return cards
    .filter((card) => card.open && !done.has(card.requestId))
    .map((card) => {
      const text = `${card.title}\n${card.category}`.normalize('NFKC').toLowerCase();
      const hits = Math.max(0, ...offers.map((offer) => offer.keywords.filter((word) => text.includes(word.normalize('NFKC').toLowerCase())).length));
      return { card, hits };
    })
    .filter((item) => item.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.card.requestId.localeCompare(b.card.requestId))
    .slice(0, Math.max(0, Math.min(limit, 8)))
    .map((item) => item.card);
}

// ---------------------------------------------------------------------------
// 5. 受けた仕事を工程に分ける（人の工程は「仕事に参加する」へ、計算の工程は参加している端末へ）
// ---------------------------------------------------------------------------

export type WorkQuestion = { itemId: string; question: string; options: string[]; pass: string };

export type WorkPlan = {
  schema: 'noah-work-plan/1';
  orderId: string;
  channel: OrderChannel;
  orderRef: string;
  posting: { id: string; url: string | null; title: string; category: string | null };
  offer: { id: string; name: string; deliverable: string };
  placement: 'grid_allowed';
  /** 端末の工程の置き場所と検証の仕方（lib/sky-device-tiers.ts）。 */
  executor: ExecutorChoice;
  conditions: WorkConditions;
  /** 依頼者の答え（運営が受注の時に確かめて書く）。 */
  answers: { ai: 'allowed'; split: 'yes'; inputPublic: true };
  /** 受注の前の空き容量（受けた時の写し）。 */
  capacity: CapacityFit;
  input: { bytes: number; rows: number; keptRows: number; removedDuplicates: number; columns: number; digest: string };
  device: { agents: string[]; lots: { lot: number; bytes: number; rows: number }[] };
  human: { quorum: number; items: WorkQuestion[] };
  /** 人の確認の割当（受けた時に固定）。 */
  assignments: { taskId: string; itemId: string; member: string }[];
  /** 割当時の単価。今は全部未定（配給の決め事の後）。 */
  rates: Record<WorkKind, null>;
  priceYen: number | null;
  deliverOn: string | null;
  foundBy: string | null;
  acceptedBy: string;
  acceptedAt: number;
};

export type WorkLotRecipe = { lot: number; recipe: { agents: string[]; source: string } };

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * みんなの計算への依頼番号。受注と何回目で決まる UUID v4 の形（あちらの依頼番号の決まりに合わせる）。
 * 1 回目は全部の塊、2 回目からは検収に通らなかった塊だけを、1 件の依頼にまとめる。同じ番号を二度送っても二重にならない。
 */
export async function workJobRequestId(orderId: string, attempt: number) {
  requireValue(uuidPattern.test(orderId) && Number.isSafeInteger(attempt) && attempt >= 1 && attempt <= 20, 'LOT_ID', '依頼の回の番号が不正です。');
  const hex = await sha256Hex(`noah-work-pool/1:${orderId}:${attempt}`);
  const variant = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const utf8Bytes = (text: string) => new TextEncoder().encode(text).length;
const edgeWhitespace = /^[\s　]+|[\s　]+$/gu;

/**
 * 依頼の CSV を、端末へ回す塊に分ける。
 * - 重複（端を整えた後に全部の列が同じ行）は、ここで先に 1 つにする。塊をまたいだ重複が残らないので、
 *   端末の結果をつなげた物は、全体を 1 回で整えた結果と同じになる。
 * - 塊は見出しの行を付けて 4,096 バイト以内（Eve の工程の入力の上限。みんなの計算の eve-agent-chain-v1 も同じ）。行の途中では切らない。
 */
export function splitCsvForDevices(csv: string) {
  requireValue(typeof csv === 'string' && csv.trim().length > 0, 'INPUT_EMPTY', '依頼のCSVを貼り付けてください。');
  const source = csv.replace(/^﻿/u, '');
  const bytes = utf8Bytes(source);
  requireValue(bytes <= WORK_LIMITS.inputBytes, 'INPUT_SIZE', `依頼のCSVは ${WORK_LIMITS.inputBytes / 1024} KiB 以内にしてください。`);
  let table: CsvTable;
  try {
    table = parseCsv(source);
  } catch (error) {
    throw new WorkShareError('INPUT_CSV', error instanceof Error ? error.message : 'CSVを読み取れませんでした。');
  }
  requireValue(table.rows.length > 0, 'INPUT_ROWS', 'CSVにデータの行がありません。');
  const keys = new Set<string>();
  const kept: string[][] = [];
  for (const row of table.rows) {
    const key = JSON.stringify(row.map((cell) => cell.replace(edgeWhitespace, '')));
    if (keys.has(key)) continue;
    keys.add(key);
    kept.push(row);
  }
  const chunks: string[][][] = [];
  let current: string[][] = [];
  for (const row of kept) {
    const tryRows = [...current, row];
    if (utf8Bytes(serializeCsv({ headers: table.headers, rows: tryRows })) <= WORK_LIMITS.lotBytes) {
      current = tryRows;
      continue;
    }
    requireValue(current.length > 0, 'INPUT_ROW_SIZE', '1行が長すぎるため、端末へ分けられません（見出しと合わせて4,096バイトまで）。');
    chunks.push(current);
    current = [row];
    requireValue(utf8Bytes(serializeCsv({ headers: table.headers, rows: current })) <= WORK_LIMITS.lotBytes, 'INPUT_ROW_SIZE', '1行が長すぎるため、端末へ分けられません（見出しと合わせて4,096バイトまで）。');
  }
  if (current.length) chunks.push(current);
  requireValue(chunks.length <= WORK_LIMITS.lots, 'INPUT_LOTS', `端末へ回す塊は ${WORK_LIMITS.lots} 個までです。CSVを分けてください。`);
  return {
    headers: table.headers,
    rows: table.rows.length,
    keptRows: kept.length,
    removedDuplicates: table.rows.length - kept.length,
    bytes,
    chunks: chunks.map((rows) => ({ rows: rows.length, source: serializeCsv({ headers: table.headers, rows }) })),
  };
}

function validateQuestions(questions: unknown): WorkQuestion[] {
  requireValue(Array.isArray(questions) && questions.length >= 1 && questions.length <= WORK_LIMITS.questions, 'QUESTIONS', `人の確認の問いを1〜${WORK_LIMITS.questions}個書いてください。`);
  return questions.map((value, index) => {
    const item = value as Partial<WorkQuestion> | null;
    const question = typeof item?.question === 'string' ? item.question.trim() : '';
    const options = Array.isArray(item?.options) ? item.options.map((option) => (typeof option === 'string' ? option.trim() : '')) : [];
    requireValue(question.length >= 2 && question.length <= 300, 'QUESTION', `${index + 1}つ目の問いを2〜300文字で書いてください。`);
    requireValue(
      options.length >= 2 && options.length <= 4 && options.every((option) => option.length >= 1 && option.length <= 80) && new Set(options).size === options.length,
      'QUESTION_OPTIONS', `${index + 1}つ目の問いの選択肢は、重複のない2〜4個にしてください。`,
    );
    requireValue(typeof item?.pass === 'string' && options.includes(item.pass.trim()), 'QUESTION_PASS', `${index + 1}つ目の問いの「合格の答え」を選択肢から選んでください。`);
    // 番号は 3 文字以上（人の確認の配り方 lib/sky-gig-desk.ts の決まり）。
    return { itemId: `item${index + 1}`, question, options, pass: (item.pass as string).trim() };
  });
}

/**
 * 受けた仕事を工程に分けて、割当を固定する（受注の時に 1 回）。
 * - 端末: 依頼の CSV を塊に分け、みんなの計算の CSV 整理（eve-agent-chain-v1）へ回す。
 *   検収は、あちらの決まり（持ち主の違う端末の結果の一致。食い違いはクラウドの参照計算が判定）。
 * - 人: 確認の問いを、受注の前の空き容量の中で、引き受けの少ない人から 1 問ずつ別の人へ配る。
 * - 分けてよいと依頼者が答え、資料が公開してよい物で、個人情報・秘密を含まない仕事だけを受ける（それ以外は会社の中で進める）。
 */
export async function planWorkOrder(input: DeskInput & {
  orderId: string;
  orderRef: string;
  posting: GigPosting;
  today: string;
  now: number;
  answers: { ai: boolean; split: boolean; inputPublic: boolean };
  csv: string;
  questions: unknown;
  capacity: WorkCapacityInput;
  acceptedBy: string;
  foundBy: string | null;
}): Promise<{ plan: WorkPlan; lots: WorkLotRecipe[] }> {
  requireValue(uuidPattern.test(input.orderId), 'ORDER_ID', '受注IDが不正です。');
  requireValue(orderRefPattern.test(input.orderRef ?? ''), 'ORDER_REF', '売り場の取引番号を3〜60文字の英数字・-・_で書いてください。');
  requireValue(isWorkScope(input.acceptedBy), 'ORDER_ACCEPTED_BY', '受けた人の印が不正です。');
  requireValue(input.foundBy === null || isWorkScope(input.foundBy), 'ORDER_FOUND_BY', '案件を見つけた人の確認コードを確かめてください。');
  requireValue(Number.isSafeInteger(input.now) && input.now > 0, 'ORDER_TIME', '時刻が不正です。');
  const policy = ownerPolicy(input.policy);
  const offers = input.offers ?? SKY_GIG_OFFERS;
  const triage = triageGig({
    posting: input.posting, offers, capabilities: input.capabilities ?? SKY_GIG_CAPABILITIES,
    observations: input.observations, proposals: input.proposals, policy, today: input.today,
  });
  requireValue(triage.decision === 'propose', 'ORDER_TRIAGE', `この募集は受けられません（${triage.reasons.join('。')}）。`, 409);
  const offer = offers.find((item) => item.id === triage.offerId)!;
  const device = WORK_DEVICE_OFFERS[offer.id];
  requireValue(device, 'ORDER_OFFER', `「${offer.name}」は、まだ端末と人に分けられません。会社の中で進めてください。`, 409);
  requireValue(input.answers?.ai === true, 'ORDER_AI', '依頼者がAIの使用を認めた事を確かめてください。', 409);
  requireValue(input.answers.split === true && input.answers.inputPublic === true, 'ORDER_SPLIT',
    '依頼者が「分けて処理してよい」「資料は参加者に見せてよい」と答えた仕事だけを、人と端末に回せます。', 409);
  const constraints = readPostingConstraints(input.posting);
  const placement = decideExecutionPlacement({
    aiUse: 'allowed', dataMayLeaveCompany: true,
    containsPersonalOrSecretData: constraints.containsPersonalOrSecretData, humanReviewRequired: true,
  });
  requireValue(placement.placement === 'grid_allowed', 'ORDER_PLACEMENT', `この仕事は会社の中だけで扱います（${placement.reasons.join('。')}）。`, 409);
  const executor = chooseExecutor({ task: device.task, data: 'client-consented', available: ['member-phone', 'member-home', 'company-home', 'cloud'] });
  const questions = validateQuestions(input.questions);
  const split = splitCsvForDevices(input.csv);
  const capacity = capacityFit({ humanItems: questions.length, quorum: policy.judgmentQuorum, lots: split.chunks.length }, input.capacity);
  requireValue(capacity.fits, 'ORDER_CAPACITY', `受注の前の空き容量が足りません（${capacity.reasons.join('。')}）。`, 409);
  const tasks = planJudgmentTasks({ orderId: input.orderId, items: questions.map(({ itemId, question, options }) => ({ itemId, question, options })), policy });
  const assigned = assignJudgmentTasks(
    tasks,
    input.capacity.members.map((member) => ({ ref: member.scope, capacity: member.humanFree, insideCompany: false })),
    placement,
  );
  requireValue(assigned.short.length === 0, 'ORDER_CAPACITY', '人の確認を割り当てきれませんでした。空き容量を読み直してください。', 409);
  const plan: WorkPlan = {
    schema: 'noah-work-plan/1',
    orderId: input.orderId,
    channel: input.posting.channel,
    orderRef: input.orderRef,
    posting: { id: input.posting.id, url: input.posting.url, title: input.posting.title, category: input.posting.category },
    offer: { id: offer.id, name: offer.name, deliverable: offer.deliverable },
    placement: 'grid_allowed',
    executor,
    conditions: { ...checkWorkConditions(input.posting, triage, offer, input.today), split: { state: 'yes', note: '依頼者が分けて処理してよいと答えた' }, ai: { state: 'allowed', note: '依頼者がAIの使用を認めた' } },
    answers: { ai: 'allowed', split: 'yes', inputPublic: true },
    capacity,
    input: {
      bytes: split.bytes, rows: split.rows, keptRows: split.keptRows, removedDuplicates: split.removedDuplicates,
      columns: split.headers.length, digest: await sha256Hex(input.csv.replace(/^﻿/u, '')),
    },
    device: { agents: [...device.agents], lots: split.chunks.map((chunk, index) => ({ lot: index + 1, bytes: utf8Bytes(chunk.source), rows: chunk.rows })) },
    human: { quorum: policy.judgmentQuorum, items: questions },
    assignments: assigned.assignments.map((item) => ({ taskId: item.taskId, itemId: item.itemId, member: item.memberRef })),
    rates: { compute: null, human: null, referral: null, judgment: null },
    priceYen: triage.priceYen,
    deliverOn: triage.deliverOn,
    foundBy: input.foundBy,
    acceptedBy: input.acceptedBy,
    acceptedAt: input.now,
  };
  return { plan, lots: split.chunks.map((chunk, index) => ({ lot: index + 1, recipe: { agents: [...device.agents], source: chunk.source } })) };
}

/** 保存した計画を読み直す（形が崩れていたら使わない）。 */
export function readWorkPlan(json: string): WorkPlan {
  const plan = JSON.parse(json) as WorkPlan;
  requireValue(plan?.schema === 'noah-work-plan/1' && uuidPattern.test(plan.orderId) && Array.isArray(plan.device?.lots) && Array.isArray(plan.human?.items) && Array.isArray(plan.assignments),
    'PLAN_SHAPE', '保存した計画を読めません。', 500);
  return plan;
}

// ---------------------------------------------------------------------------
// 6. 検収（端末の結果をつなげ、人の確認を多数決でまとめる）
// ---------------------------------------------------------------------------

/** 結果が採用された端末（みんなの計算の、採用された 1 回分の計算）。 */
export type WorkLotRun = { runId: string; deviceId: string; provider: string };

export type WorkLotState = {
  lot: number;
  /** みんなの計算の依頼（その回）。まだ送っていない塊は null。 */
  jobId: string | null;
  /**
   * missing: まだ送っていない / open: 端末の計算と検収の途中 / verified: 検収に通った /
   * failed: その回の依頼の期限までに通らなかった（送り直せる） / cancelled: その回の依頼を取り消した。
   */
  status: 'missing' | 'open' | 'verified' | 'failed' | 'cancelled';
  /** みんなの計算の検収番号。無い物は数えない。 */
  receiptId: string | null;
  /** 検収の仕方（quorum: 持ち主の違う端末の一致 / referee: クラウドの参照計算が判定）。 */
  verifiedBy: string | null;
  resultText: string | null;
  /** 結果が採用された端末（検収に通った時だけ）。 */
  runs: WorkLotRun[];
};
export type WorkAnswer = { taskId: string; member: string; option: string };
export type WorkDecision = { taskId: string; option: string; by: string };
export type WorkLedgerRow = { reference: string; kind: WorkKind; member: string; deviceId: string | null; units: number; rateMinor: null };

export type WorkReview = {
  passed: boolean;
  reasons: string[];
  lots: { total: number; verified: number };
  /** split と waitingTasks は問いの番号（会社の担当が決められるのは、この 2 つだけ）。failed は問題が見つかった問いの文。 */
  human: { total: number; decided: number; waiting: number; waitingTasks: string[]; split: string[]; failed: string[] };
  /** 端末の結果をつなげた納品物（全部の塊が検証を通った時だけ）。 */
  output: { csv: string; rows: number } | null;
  /** 採用した単位（計算・人の工程・会社が決めた問いの判断）。納品の時に台帳へ書く。 */
  adopted: WorkLedgerRow[];
};

/** 検証を通った塊（みんなの計算の検収に通り、検収番号・結果・採用された端末と持ち主がある物）。 */
export const verifiedLot = (lot: WorkLotState) =>
  lot.status === 'verified' && !!lot.receiptId && typeof lot.resultText === 'string' && lot.runs.length > 0 &&
  lot.runs.every((run) => !!run.runId && !!run.deviceId && isWorkScope(run.provider));

/** 塊の結果を順につなげる。見出しが全部同じで、行の数が計画と合う事を確かめる。 */
export function mergeLotResults(plan: WorkPlan, lots: readonly WorkLotState[]) {
  const ordered = plan.device.lots.map((item) => lots.find((lot) => lot.lot === item.lot));
  if (!ordered.every((lot): lot is WorkLotState => !!lot && verifiedLot(lot))) return null;
  let headers: string[] | null = null;
  const rows: string[][] = [];
  for (const lot of ordered) {
    const table = parseCsv(lot.resultText!.replace(/^﻿/u, ''));
    if (headers && JSON.stringify(headers) !== JSON.stringify(table.headers))
      throw new WorkShareError('MERGE_HEADERS', '塊ごとの見出しが一致しません。', 409);
    headers = table.headers;
    rows.push(...table.rows);
  }
  if (!headers || rows.length !== plan.input.keptRows)
    throw new WorkShareError('MERGE_ROWS', `つなげた行の数（${rows.length}）が、計画の行の数（${plan.input.keptRows}）と合いません。`, 409);
  return { csv: serializeCsv({ headers, rows }), rows: rows.length };
}

const tasksOf = (plan: WorkPlan): JudgmentTask[] => plan.human.items.map((item) => ({
  taskId: `${plan.orderId}:${item.itemId}`, orderId: plan.orderId, itemId: item.itemId,
  question: item.question, options: item.options, quorum: plan.human.quorum, rateYen: 0,
}));

/**
 * 検収する。合格は、全部の塊が検証を通り、つなげた行の数が合い、全部の問いの結論が「合格の答え」の時だけ。
 * 割れた問い・答えがそろわない問いは、会社の担当が決めた答え（decisions）で結論にする。
 */
export function reviewWork(plan: WorkPlan, lots: readonly WorkLotState[], answers: readonly WorkAnswer[], decisions: readonly WorkDecision[]): WorkReview {
  const verified = plan.device.lots.filter((item) => lots.some((lot) => lot.lot === item.lot && verifiedLot(lot)));
  const reasons: string[] = [];
  const waitingLots = plan.device.lots.length - verified.length;
  if (waitingLots) reasons.push(`端末の計算が ${waitingLots} 件、まだ検証を通っていない`);
  let output: WorkReview['output'] = null;
  try {
    output = waitingLots ? null : mergeLotResults(plan, lots);
  } catch (error) {
    reasons.push(error instanceof Error ? error.message : '端末の結果をつなげられない');
  }
  const tasks = tasksOf(plan);
  const resolved = resolveJudgments(
    tasks,
    plan.assignments.map((item) => ({ taskId: item.taskId, itemId: item.itemId, memberRef: item.member })),
    answers.map((answer) => ({ taskId: answer.taskId, memberRef: answer.member, option: answer.option })),
  );
  const finals = new Map<string, string>();
  const decidedBy = new Map<string, string>();
  for (const result of resolved.results) {
    if (result.state === 'decided' && result.option) finals.set(result.taskId, result.option);
  }
  for (const decision of decisions) {
    const result = resolved.results.find((item) => item.taskId === decision.taskId);
    const task = tasks.find((item) => item.taskId === decision.taskId);
    // 会社の担当が決められるのは、割れた問いと、答えがそろわない問いだけ。多数決で決まった問いは変えない。
    if (!result || !task || result.state === 'decided' || !task.options.includes(decision.option) || finals.has(decision.taskId)) continue;
    finals.set(decision.taskId, decision.option);
    decidedBy.set(decision.taskId, decision.by);
  }
  const split = resolved.results.filter((item) => item.state === 'split' && !finals.has(item.taskId)).map((item) => item.taskId);
  const waitingTasks = resolved.results.filter((item) => item.state === 'waiting' && !finals.has(item.taskId)).map((item) => item.taskId);
  const waiting = waitingTasks.length;
  const failed = plan.human.items
    .filter((item) => finals.has(`${plan.orderId}:${item.itemId}`) && finals.get(`${plan.orderId}:${item.itemId}`) !== item.pass)
    .map((item) => item.question);
  if (waiting) reasons.push(`人の確認が ${waiting} 問、まだそろっていない`);
  if (split.length) reasons.push(`答えが割れた問いが ${split.length} 問ある（会社の担当が決める）`);
  if (failed.length) reasons.push(`確認で問題が見つかった: ${failed.join(' / ')}`);
  // 計算は、結果が採用された端末ごとに 1 単位（2 台が一致した塊は 2 単位。外れた結果・期限後の結果は数えない）。
  const adopted: WorkLedgerRow[] = [
    ...lots.filter(verifiedLot).filter((lot) => plan.device.lots.some((item) => item.lot === lot.lot)).flatMap((lot) => lot.runs.map((run): WorkLedgerRow => ({
      reference: `compute:${run.runId}`, kind: 'compute', member: run.provider, deviceId: run.deviceId, units: 1, rateMinor: null,
    }))),
    ...resolved.contributions.map((item): WorkLedgerRow => ({
      reference: `human:${item.id}`, kind: 'human', member: item.participantRef, deviceId: null, units: item.acceptedUnits, rateMinor: null,
    })),
    ...[...decidedBy.entries()].map(([taskId, by]): WorkLedgerRow => ({
      reference: `judgment:item:${taskId}`, kind: 'judgment', member: by, deviceId: null, units: 1, rateMinor: null,
    })),
  ];
  return {
    passed: reasons.length === 0 && output !== null,
    reasons,
    lots: { total: plan.device.lots.length, verified: verified.length },
    human: { total: tasks.length, decided: finals.size, waiting, waitingTasks, split, failed },
    output,
    adopted,
  };
}

// ---------------------------------------------------------------------------
// 7. 貢献の台帳（お金は動かさない）
// ---------------------------------------------------------------------------

/**
 * 納品の時に台帳へ書く行。採用した単位に、紹介（案件を見つけた人）と判断（条件を確かめて受けた人・検収した人）を足す。
 * 参照（reference）は 1 単位に 1 つで、同じ参照は二度書かない（再送・再検収で増えない）。
 */
export function deliveryLedger(plan: WorkPlan, review: WorkReview, reviewedBy: string): WorkLedgerRow[] {
  requireValue(review.passed, 'LEDGER_REVIEW', '検収に合格していない仕事は、納品の台帳に書けません。', 409);
  requireValue(isWorkScope(reviewedBy), 'LEDGER_REVIEWER', '検収した人の印が不正です。');
  const rows: WorkLedgerRow[] = [
    ...review.adopted,
    ...(plan.foundBy ? [{ reference: `referral:${plan.orderId}`, kind: 'referral' as const, member: plan.foundBy, deviceId: null, units: 1, rateMinor: null }] : []),
    { reference: `judgment:accept:${plan.orderId}`, kind: 'judgment', member: plan.acceptedBy, deviceId: null, units: 1, rateMinor: null },
    { reference: `judgment:review:${plan.orderId}`, kind: 'judgment', member: reviewedBy, deviceId: null, units: 1, rateMinor: null },
  ];
  requireValue(new Set(rows.map((row) => row.reference)).size === rows.length, 'LEDGER_DUPLICATE', '同じ貢献を二重に数えられません。', 500);
  return rows;
}

/** 人ごと・種類ごとの合計。お金の額は出さない（単価は未定）。 */
export function summarizeLedger(rows: readonly { kind: WorkKind; member: string; units: number }[]) {
  const byMember = new Map<string, Record<WorkKind, number>>();
  const totals = Object.fromEntries(WORK_KINDS.map((kind) => [kind, 0])) as Record<WorkKind, number>;
  for (const row of rows) {
    const line = byMember.get(row.member) ?? (Object.fromEntries(WORK_KINDS.map((kind) => [kind, 0])) as Record<WorkKind, number>);
    line[row.kind] += row.units;
    totals[row.kind] += row.units;
    byMember.set(row.member, line);
  }
  return { totals, members: [...byMember.entries()].map(([member, kinds]) => ({ member, ...kinds })).sort((a, b) => a.member.localeCompare(b.member)) };
}

/** 参加者に見せる材料（納品物の頭の部分）。全部は出さない。 */
export function materialPreview(csv: string, maxBytes = 4_000) {
  const lines = csv.split(/\r?\n/u).filter(Boolean);
  const kept: string[] = [];
  let size = 0;
  for (const line of lines) {
    size += utf8Bytes(line) + 1;
    if (size > maxBytes) break;
    kept.push(line);
  }
  return { text: kept.join('\n'), shownRows: Math.max(0, kept.length - 1), totalRows: Math.max(0, lines.length - 1) };
}
