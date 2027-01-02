export const CREATOR_JOB_SCHEMA = 'eve.creator-jobs/1' as const;
export type Result<T> = { ok: true; value: T } | { ok: false; error: JobError };
export type JobErrorCode = 'INVALID_INPUT'|'BUYER_NOT_ENTERED'|'EVIDENCE_REQUIRED'|'EVIDENCE_INVALID'|'PRICE_INVALID'|'DEADLINE_INVALID'|'TERMS_MISSING'|'RIGHTS_MISSING'|'CONSENT_REQUIRED'|'STOPPED'|'UNKNOWN_JOB'|'DUPLICATE_EVENT'|'EVENT_NOT_ALLOWED'|'ACTOR_NOT_ALLOWED'|'FUNDING_REQUIRED'|'FUNDING_INVALID'|'DELIVERY_INVALID'|'DUPLICATE_JOB'|'STATE_INVALID';
export type JobError = { code: JobErrorCode; message: string; next?: readonly string[] };
export type BuyerInput = { entered: boolean; key?: string; label?: string };
export type DemandSourceInput = { url: string; checkedAt?: string };
export type FundingStatus = 'interest-only'|'user-declared'|'user-confirmed';
export type FundingInput = { mode: FundingStatus; payerKey?: string; amountYen?: number; evidenceUrl?: string };
export type DemandInput = { id: string; outcome: string; label: string; buyer: BuyerInput; priceYen: number; priceBasis?: 'entered'|'observed'|'provisional'; evidenceUrl?: string; sources?: readonly DemandSourceInput[]; funding?: FundingInput; delivery: { format: string; channel: string; acceptance: string }; deadline: { at: number; timezone: string }; rights: { scope: string; owner: 'buyer'|'creator'|'shared'|'unspecified'; license?: string } };
export type NormalizedDemand = { id: string; outcome: string; label: string; buyer: { entered: true; key: string; label?: string }; price: { amountYen: number; currency: 'JPY'; basis: 'entered'|'observed'|'provisional' }; evidenceUrl: string; funding: FundingInput; delivery: { format: string; channel: string; acceptance: string }; deadline: { at: number; timezone: string }; rights: { scope: string; owner: 'buyer'|'creator'|'shared'|'unspecified'; license?: string } };
export type JobStatus = 'matched'|'awaiting-funding'|'funded'|'in-progress'|'delivered'|'completed'|'cancelled'|'returned'|'stopped';
export type ConsentStatus = 'required'|'granted'|'revoked';
export type FeedbackCode = 'clear'|'late'|'quality'|'price'|'buyer'|'rights';
export type CancelCode = 'user-cancelled'|'buyer-withdrew'|'deadline-risk'|'rights-unclear';
export type ReturnCode = 'user-returned'|'quality'|'late'|'wrong-scope';
export type CreatorJob = { schema: typeof CREATOR_JOB_SCHEMA; id: string; demand: NormalizedDemand; status: JobStatus; consent: ConsentStatus; funding: FundingStatus; fundingAmountYen?: number; fundingEvidenceUrl?: string; delivery?: { artifactKey: string; evidenceUrl?: string; deliveredAt: number }; cancelCode?: CancelCode; returnCode?: ReturnCode; pausedFrom?: Exclude<JobStatus,'completed'|'cancelled'|'returned'|'stopped'>; feedbackCodes: readonly FeedbackCode[]; eventIds: readonly string[]; createdAt: number; updatedAt: number };
export type JobEventKind = 'consent-granted'|'consent-revoked'|'funding-declared'|'funding-confirmed'|'start'|'deliver'|'accept-delivery'|'income-noted'|'cancel'|'return'|'stop'|'resume'|'feedback';
export type JobEventInput = { id: string; kind: JobEventKind; actor: 'user'|'system'; at?: number; amountYen?: number; costYen?: number; minutes?: number; payerKey?: string; evidenceUrl?: string; artifactKey?: string; reasonCode?: CancelCode|ReturnCode|'user-stop'; feedback?: FeedbackCode };
export type CreatorJobEvent = { id: string; jobId: string; kind: JobEventKind; actor: 'user'; at: number; amountYen?: number; costYen?: number; minutes?: number; payerKey?: string; evidenceUrl?: string; artifactKey?: string; reasonCode?: CancelCode|ReturnCode|'user-stop'; feedback?: FeedbackCode };
export type CreatorJobStore = { schema: typeof CREATOR_JOB_SCHEMA; jobs: readonly CreatorJob[]; events: readonly CreatorJobEvent[] };
export type CreateJobInput = { id: string; demand: DemandInput|NormalizedDemand; consent?: 'required'|'granted' };
export type DemandMatch = { matched: boolean; status: 'candidate'|'ready'|'duplicate'|'blocked'; demandId: string; demand?: NormalizedDemand; target?: { id: string; outcome: string; label: string; priceYen: number; delivery: NormalizedDemand['delivery'] }; reasons: readonly string[]; next: readonly string[] };
export type OrderBrief = { headline: string; lines: readonly string[]; blocked: boolean; next: readonly string[] };
export type FeedbackTrend = { total: number; counts: Readonly<Record<FeedbackCode, number>>; top: FeedbackCode|null; recommendation: string };

const JOB_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/u;
const TOKEN = /^[\p{L}\p{N}][\p{L}\p{N} ._:/-]{0,119}$/u;
const ARTIFACT = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/u;
const STATUSES: readonly JobStatus[] = ['matched', 'awaiting-funding', 'funded', 'in-progress', 'delivered', 'completed', 'cancelled', 'returned', 'stopped'];
const FEEDBACK: readonly FeedbackCode[] = ['clear', 'late', 'quality', 'price', 'buyer', 'rights'];
const EVENT_KINDS: readonly JobEventKind[] = ['consent-granted', 'consent-revoked', 'funding-declared', 'funding-confirmed', 'start', 'deliver', 'accept-delivery', 'income-noted', 'cancel', 'return', 'stop', 'resume', 'feedback'];

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(code: JobErrorCode, message: string, next?: readonly string[]): Result<T> => ({ ok: false, error: { code, message, ...(next?.length ? { next } : {}) } });
const record = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const integer = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
const text = (value: unknown, max = 120): value is string => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max && !/\p{Cc}/u.test(value);
const token = (value: unknown, max = 120): value is string => text(value, max) && TOKEN.test(value.trim());
const jobId = (value: unknown): value is string => typeof value === 'string' && JOB_ID.test(value);
const artifactKey = (value: unknown): value is string => typeof value === 'string' && ARTIFACT.test(value);

function https(value: unknown): string | null {
  if (!text(value, 512)) return null;
  try {
    const url = new URL(value.trim());
    if (url.search) return null;
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

function issue(code: JobErrorCode, message: string, next?: readonly string[]): Result<never> {
  return fail(code, message, next);
}

function normalizeFunding(value: unknown): Result<NormalizedDemand['funding']> {
  const input = value === undefined ? { mode: 'interest-only' } : record(value);
  if (!input || !['interest-only', 'user-declared', 'user-confirmed'].includes(String(input.mode)))
    return issue('FUNDING_INVALID', '資金の状態は「関心のみ・本人申告・本人確認済み」のいずれかにしてください。');
  const mode = input.mode as FundingStatus;
  if (mode === 'interest-only') return ok({ mode });
  if (!token(input.payerKey, 120) || !integer(input.amountYen, 1, 1_000_000_000))
    return issue('FUNDING_INVALID', '支払う人の印と、1円以上の予算を本人が入力してください。');
  const evidenceUrl = https(input.evidenceUrl);
  if (mode === 'user-confirmed' && !evidenceUrl)
    return issue('EVIDENCE_REQUIRED', '本人確認済みの資金には、https の証拠URLが必要です。');
  return ok({ mode, payerKey: input.payerKey.trim(), amountYen: input.amountYen, ...(evidenceUrl ? { evidenceUrl } : {}) });
}

function targetOf(demand: NormalizedDemand) {
  return { id: demand.id, outcome: demand.outcome, label: demand.label, priceYen: demand.price.amountYen, delivery: demand.delivery };
}

function demandCanProgress(demand: NormalizedDemand): JobError | null {
  if (demand.rights.owner === 'unspecified') return { code: 'RIGHTS_MISSING', message: '権利の帰属が未定なので、仕事へ進めません。', next: ['権利の帰属を本人が選ぶ'] };
  if (demand.funding.mode !== 'interest-only') {
    if (demand.funding.payerKey !== demand.buyer.key || demand.funding.amountYen !== demand.price.amountYen)
      return { code: 'FUNDING_INVALID', message: '資金の支払う人と価格が需要の条件と一致しません。', next: ['買い手と価格を一致させてから再照合する'] };
  }
  return null;
}

function demandStateAllowed(demand: NormalizedDemand): Result<undefined> {
  const blockedReason = demandCanProgress(demand);
  return blockedReason ? { ok: false, error: blockedReason } : ok(undefined);
}

/** Normalize an EveDemand-compatible record without treating an observed demand as a paid order. */
export function normalizeDemand(input: unknown, now = Date.now()): Result<NormalizedDemand> {
  if (isNormalizedDemand(input)) {
    return normalizeDemand({
      id: input.id, outcome: input.outcome, label: input.label,
      buyer: input.buyer, priceYen: input.price.amountYen, priceBasis: input.price.basis,
      evidenceUrl: input.evidenceUrl, funding: input.funding, delivery: input.delivery,
      deadline: input.deadline, rights: input.rights,
    }, now);
  }
  const r = record(input);
  if (!r || !jobId(r.id) || !text(r.outcome) || !text(r.label)) return issue('INVALID_INPUT', '需要の番号・成果・題名を確認してください。');
  const buyer = record(r.buyer);
  if (!buyer || buyer.entered !== true) return issue('BUYER_NOT_ENTERED', '買い手は推測せず、本人が入力した印だけを使います。買い手を入力してください。');
  if (!token(buyer.key)) return issue('BUYER_NOT_ENTERED', '買い手の印がありません。本人が入力した買い手の識別子を入れてください。');
  const buyerLabel = buyer.label === undefined ? undefined : text(buyer.label, 120) ? buyer.label.trim() : null;
  if (buyerLabel === null) return issue('INVALID_INPUT', '買い手の表示名を確認してください。');
  if (!integer(r.priceYen, 1, 1_000_000_000)) return issue('PRICE_INVALID', '価格は1円以上の整数で入力してください。');
  const basis = r.priceBasis ?? 'entered';
  if (basis !== 'entered' && basis !== 'observed' && basis !== 'provisional') return issue('PRICE_INVALID', '価格の根拠を確認してください。');
  const delivery = record(r.delivery), deadline = record(r.deadline), rights = record(r.rights);
  if (!delivery || !text(delivery.format) || !text(delivery.channel) || !text(delivery.acceptance)) return issue('TERMS_MISSING', '納品形式・渡し方・受領条件をすべて入力してください。');
  if (!deadline || !integer(deadline.at, now + 1, 8640000000000000) || !text(deadline.timezone, 80)) return issue('DEADLINE_INVALID', '納期は現在より後の時刻とタイムゾーンを入力してください。');
  if (!rights || !text(rights.scope) || !['buyer', 'creator', 'shared', 'unspecified'].includes(String(rights.owner))) return issue('RIGHTS_MISSING', '権利の範囲と帰属を入力してください。');
  const license = rights.license === undefined ? undefined : text(rights.license, 160) ? rights.license.trim() : null;
  if (license === null) return issue('RIGHTS_MISSING', 'ライセンスの範囲を確認してください。');
  let evidenceUrl = https(r.evidenceUrl);
  const sources = Array.isArray(r.sources) ? r.sources : [];
  for (const source of sources) {
    const s = record(source);
    const candidate = s ? https(s.url) : null;
    if (!candidate) continue;
    if (s?.checkedAt !== undefined && (!text(s.checkedAt, 40) || !Number.isFinite(Date.parse(s.checkedAt)) || Date.parse(s.checkedAt) > now))
      return issue('EVIDENCE_INVALID', '出典を確かめた日時を確認してください。');
    evidenceUrl ??= candidate;
  }
  if (!evidenceUrl) return issue('EVIDENCE_REQUIRED', '需要の根拠として、https の証拠URLを1つ入力してください。');
  const funding = normalizeFunding(r.funding);
  if (!funding.ok) return funding;
  return ok({
    id: r.id, outcome: r.outcome.trim(), label: r.label.trim(),
    buyer: { entered: true, key: buyer.key.trim(), ...(buyerLabel ? { label: buyerLabel } : {}) },
    price: { amountYen: r.priceYen, currency: 'JPY', basis }, evidenceUrl,
    funding: funding.value,
    delivery: { format: delivery.format.trim(), channel: delivery.channel.trim(), acceptance: delivery.acceptance.trim() },
    deadline: { at: deadline.at, timezone: deadline.timezone.trim() },
    rights: { scope: rights.scope.trim(), owner: rights.owner as NormalizedDemand['rights']['owner'], ...(license ? { license } : {}) },
  });
}

/** Matching creates no job and never changes interest into money. */
export function matchDemand(input: unknown, existingJobs: readonly CreatorJob[] = [], now = Date.now()): DemandMatch {
  const normalized = normalizeDemand(input, now);
  const demandId = record(input)?.id;
  if (!normalized.ok) return { matched: false, status: 'blocked', demandId: typeof demandId === 'string' ? demandId : 'unknown', reasons: [normalized.error.message], next: normalized.error.next ?? ['入力を直してから、もう一度照合してください。'] };
  const target = targetOf(normalized.value);
  const active = existingJobs.find((job) => job.demand.id === normalized.value.id && !['completed', 'cancelled', 'returned'].includes(job.status));
  if (active) return { matched: false, status: 'duplicate', demandId: normalized.value.id, demand: normalized.value, target, reasons: ['同じ需要の仕事がすでにあります。'], next: ['既存の仕事を開き、状態を確認してください。'] };
  const blockedReason = demandCanProgress(normalized.value);
  if (blockedReason) return { matched: false, status: 'blocked', demandId: normalized.value.id, demand: normalized.value, target, reasons: [blockedReason.message], next: blockedReason.next ?? [] };
  if (normalized.value.funding.mode === 'interest-only') return { matched: true, status: 'candidate', demandId: normalized.value.id, demand: normalized.value, target, reasons: ['関心の表明だけです。支払い済み・受注済みとは扱いません。'], next: ['買い手・予算・納期・権利を本人が確認し、必要なら資金の証拠を入力してください。'] };
  return { matched: true, status: 'ready', demandId: normalized.value.id, demand: normalized.value, target, reasons: ['条件はそろいましたが、外部決済は照合していません。'], next: ['本人の同意後に、本人確認の資金イベントを明示的に記録してください。'] };
}

export function createJob(input: CreateJobInput, now = Date.now()): Result<CreatorJob> {
  if (!jobId(input?.id)) return issue('INVALID_INPUT', '仕事の番号は英数字の識別子で指定してください。');
  const demand = normalizeDemand(input?.demand, now);
  if (!demand.ok) return demand;
  const blockedReason = demandCanProgress(demand.value);
  if (blockedReason) return { ok: false, error: blockedReason };
  const consent = input.consent ?? 'required';
  if (consent !== 'required' && consent !== 'granted') return issue('CONSENT_REQUIRED', '同意の状態を確認してください。');
  return ok({
    schema: CREATOR_JOB_SCHEMA, id: input.id, demand: demand.value, status: 'matched', consent,
    funding: 'interest-only', feedbackCodes: [], eventIds: [], createdAt: now, updatedAt: now,
  });
}

function isNormalizedDemand(value: unknown): value is NormalizedDemand {
  const r = record(value);
  return Boolean(r?.buyer && record(r.price)?.currency === 'JPY' && typeof r.evidenceUrl === 'string' && record(r.delivery) && record(r.deadline) && record(r.rights));
}

export function emptyStore(): CreatorJobStore {
  return { schema: CREATOR_JOB_SCHEMA, jobs: [], events: [] };
}

export function storeWithJob(job: CreatorJob): CreatorJobStore {
  return { schema: CREATOR_JOB_SCHEMA, jobs: [job], events: [] };
}

function eventValue(input: JobEventInput, now: number): Result<CreatorJobEvent> {
  if (!input || typeof input !== 'object') return issue('INVALID_INPUT', 'イベントの形式を確認してください。');
  if (!jobId(input.id) || input.actor !== 'user') return issue('ACTOR_NOT_ALLOWED', 'この台帳の変更は本人の操作だけを受け付けます。');
  if (!EVENT_KINDS.includes(input.kind)) return issue('INVALID_INPUT', 'イベントの種類を確認してください。');
  const at = input.at ?? now;
  if (!integer(at, 1, now)) return issue('INVALID_INPUT', 'イベント時刻を確認してください。');
  const event: CreatorJobEvent = { id: input.id, jobId: '', kind: input.kind, actor: 'user', at };
  if (input.kind === 'funding-declared' || input.kind === 'funding-confirmed') {
    if (!token(input.payerKey, 120) || !integer(input.amountYen, 1, 1_000_000_000)) return issue('FUNDING_INVALID', '支払う人の印と、1円以上の資金額を入力してください。');
    event.payerKey = input.payerKey.trim();
    event.amountYen = input.amountYen;
    if (input.kind === 'funding-confirmed') {
      const evidenceUrl = https(input.evidenceUrl);
      if (!evidenceUrl) return issue('EVIDENCE_REQUIRED', '資金の本人確認にはhttpsの証拠URLが必要です。');
      event.evidenceUrl = evidenceUrl;
    }
  }
  if (input.kind === 'income-noted') {
    if (!artifactKey(input.artifactKey) || !integer(input.amountYen,1,1000000000) || !integer(input.costYen,0,1000000000) || !integer(input.minutes,0,1000000))
      return issue('INVALID_INPUT', '照合記号、1円以上の入金額、費用、作業時間を確認してください。');
    event.artifactKey = input.artifactKey;
    event.amountYen = input.amountYen;
    event.costYen = input.costYen;
    event.minutes = input.minutes;
  }
  if (input.kind === 'deliver') {
    const evidenceUrl = input.evidenceUrl === undefined ? undefined : https(input.evidenceUrl);
    if (input.evidenceUrl !== undefined && !evidenceUrl) return issue('EVIDENCE_INVALID', '納品の証拠URLを確認してください。');
    if (!artifactKey(input.artifactKey) && !evidenceUrl) return issue('DELIVERY_INVALID', '納品には正規化した成果物キーか証拠URLが必要です。');
    if (artifactKey(input.artifactKey)) event.artifactKey = input.artifactKey;
    if (evidenceUrl) event.evidenceUrl = evidenceUrl;
  }
  if (input.kind === 'cancel' && !['user-cancelled', 'buyer-withdrew', 'deadline-risk', 'rights-unclear'].includes(String(input.reasonCode))) return issue('INVALID_INPUT', 'キャンセル理由を選んでください。');
  if (input.kind === 'return' && !['user-returned', 'quality', 'late', 'wrong-scope'].includes(String(input.reasonCode))) return issue('INVALID_INPUT', '返品理由を選んでください。');
  if (input.kind === 'stop') event.reasonCode = 'user-stop';
  if (input.kind === 'cancel' || input.kind === 'return') event.reasonCode = input.reasonCode;
  if (input.kind === 'feedback' && !FEEDBACK.includes(input.feedback as FeedbackCode)) return issue('INVALID_INPUT', '感想の種類を選んでください。');
  if (input.kind === 'feedback') event.feedback = input.feedback;
  return ok(event);
}

function blocked(job: CreatorJob, kind: JobEventKind): Result<undefined> {
  if (job.status === 'stopped' && !['consent-granted', 'consent-revoked', 'resume', 'stop'].includes(kind)) return issue('STOPPED', '仕事は停止中です。再開前に同意を確認してください。', ['同意を付け直し、再開を押す']);
  if (job.consent !== 'granted' && !['consent-granted', 'consent-revoked', 'stop', 'feedback'].includes(kind)) return issue('CONSENT_REQUIRED', '先に本人の同意を記録してください。', ['同意を確認してから仕事を進める']);
  if (['completed', 'cancelled', 'returned'].includes(job.status) && kind !== 'feedback' && !(job.status === 'completed' && (kind === 'return' || kind === 'income-noted'))) return issue('EVENT_NOT_ALLOWED', 'この仕事は終端状態なので、状態を戻す操作はできません。');
  return ok(undefined);
}

function reduce(job: CreatorJob, event: CreatorJobEvent): Result<CreatorJob> {
  const gate = blocked(job, event.kind);
  if (!gate.ok) return gate;
  const base = { ...job, updatedAt: event.at, eventIds: [...job.eventIds, event.id] };
  switch (event.kind) {
    case 'consent-granted':
      if (job.consent === 'granted') return issue('EVENT_NOT_ALLOWED', '同意はすでに記録されています。');
      return ok({ ...base, consent: 'granted' });
    case 'consent-revoked':
      if (job.status === 'stopped') return issue('EVENT_NOT_ALLOWED', '仕事はすでに停止しています。');
      if (job.status === 'completed' || job.status === 'returned' || job.status === 'cancelled') return issue('EVENT_NOT_ALLOWED', '終了した仕事です。');
      return ok({ ...base, consent: 'revoked', status: 'stopped', pausedFrom: job.status });
    case 'stop':
      if (job.status === 'stopped') return issue('EVENT_NOT_ALLOWED', '仕事はすでに停止しています。');
      if (job.status === 'completed' || job.status === 'returned' || job.status === 'cancelled') return issue('EVENT_NOT_ALLOWED', '終了した仕事です。');
      return ok({ ...base, consent: 'revoked', status: 'stopped', pausedFrom: job.status });
    case 'resume':
      if (job.status !== 'stopped' || job.consent !== 'granted') return issue('CONSENT_REQUIRED', '停止中の仕事は、同意を付け直してから再開してください。');
      return ok({ ...base, status: job.pausedFrom ?? 'matched', pausedFrom: undefined });
    case 'funding-declared':
      if (!['matched', 'awaiting-funding'].includes(job.status) || event.payerKey !== job.demand.buyer.key || event.amountYen !== job.demand.price.amountYen) return issue('FUNDING_INVALID', '資金の支払う人と価格を需要の条件に一致させてください。');
      return ok({ ...base, status: 'awaiting-funding', funding: 'user-declared', fundingAmountYen: event.amountYen });
    case 'funding-confirmed':
      if (!['matched', 'awaiting-funding'].includes(job.status) || event.payerKey !== job.demand.buyer.key || !event.evidenceUrl || event.amountYen !== job.demand.price.amountYen) return issue('FUNDING_INVALID', '資金の支払う人・価格・本人確認済み証拠URLを需要の条件に一致させてください。');
      return ok({ ...base, status: 'funded', funding: 'user-confirmed', fundingAmountYen: event.amountYen, fundingEvidenceUrl: event.evidenceUrl });
    case 'start':
      if (job.status !== 'funded' || job.funding !== 'user-confirmed') return issue('FUNDING_REQUIRED', '関心だけの需要や未確認の資金では制作を始めません。本人確認済みの資金を記録してください。');
      return ok({ ...base, status: 'in-progress' });
    case 'deliver':
      if (job.status !== 'in-progress' || !event.artifactKey && !event.evidenceUrl) return issue('DELIVERY_INVALID', '制作中の仕事に、成果物キーまたは証拠URLを付けて納品してください。');
      return ok({ ...base, status: 'delivered', delivery: { artifactKey: event.artifactKey ?? `evidence:${event.id}`, ...(event.evidenceUrl ? { evidenceUrl: event.evidenceUrl } : {}), deliveredAt: event.at } });
    case 'income-noted':
      if (job.status !== 'completed') return issue('EVENT_NOT_ALLOWED', '検収後に入金を記録してください。');
      return ok(base);
    case 'accept-delivery':
      if (job.status !== 'delivered') return issue('EVENT_NOT_ALLOWED', '納品済みの仕事だけ受領できます。');
      return ok({ ...base, status: 'completed' });
    case 'cancel':
      if (job.status === 'stopped') return issue('STOPPED', '停止中は、再開または別途本人がキャンセルを選んでください。');
      return ok({ ...base, status: 'cancelled', cancelCode: event.reasonCode as CancelCode });
    case 'return':
      if (!['delivered', 'completed'].includes(job.status)) return issue('EVENT_NOT_ALLOWED', '納品後だけ返品を記録できます。');
      return ok({ ...base, status: 'returned', returnCode: event.reasonCode as ReturnCode });
    case 'feedback':
      return ok({ ...base, feedbackCodes: [...job.feedbackCodes, event.feedback as FeedbackCode] });
  }
}

/** Apply one user event immutably. Duplicate event IDs are rejected, not replayed. */
export function appendEvent(store: CreatorJobStore, targetJobId: string, input: JobEventInput, now = Date.now()): Result<CreatorJobStore> {
  if (store?.schema !== CREATOR_JOB_SCHEMA || !Array.isArray(store.jobs) || !Array.isArray(store.events)) return issue('STATE_INVALID', '保存した仕事の台帳を読み直してください。');
  if (store.events.length >= 5000) return issue('STATE_INVALID','履歴は5000件までです。保存してから新しい記録を始めてください。');
  const job = store.jobs.find((item) => item.id === targetJobId);
  if (!job) return issue('UNKNOWN_JOB', '仕事が見つかりません。');
  if (input && store.events.some((event) => event.id === input.id) || input && job.eventIds.includes(input.id)) return issue('DUPLICATE_EVENT', '同じ操作番号は二度記録できません。');
  if (input?.kind === 'income-noted' && store.events.some(e=>e.kind === 'income-noted' && (e.jobId === targetJobId || e.artifactKey === input.artifactKey)))
    return issue('DUPLICATE_EVENT', 'この案件または照合記号は記録済みです。');
  const value = eventValue(input, now);
  if (!value.ok) return value;
  if (value.value.at < job.updatedAt) return issue('INVALID_INPUT', 'イベント時刻は、現在の仕事の時刻以後にしてください。');
  if (!demandStateAllowed(job.demand).ok && !['consent-granted', 'consent-revoked', 'stop', 'feedback', 'cancel'].includes(value.value.kind)) return issue('RIGHTS_MISSING', '権利の帰属が未定、または資金条件が不一致なので進めません。');
  const event = { ...value.value, jobId: targetJobId };
  const nextJob = reduce(job, event);
  if (!nextJob.ok) return nextJob;
  return ok({ schema: CREATOR_JOB_SCHEMA, jobs: store.jobs.map((item) => item.id === targetJobId ? nextJob.value : item), events: [...store.events, event] });
}

function exact(value: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []) {
  const allowed = new Set([...required, ...optional]);
  return required.every((key) => Object.hasOwn(value, key)) && Object.keys(value).every((key) => allowed.has(key));
}

function canonicalDemand(value: unknown): Result<NormalizedDemand> {
  const r = record(value), buyer = r && record(r.buyer), price = r && record(r.price), funding = r && record(r.funding), delivery = r && record(r.delivery), deadline = r && record(r.deadline), rights = r && record(r.rights);
  if (!r || !exact(r, ['id', 'outcome', 'label', 'buyer', 'price', 'evidenceUrl', 'funding', 'delivery', 'deadline', 'rights'])
    || typeof r.id !== 'string' || typeof r.outcome !== 'string' || typeof r.label !== 'string' || typeof r.evidenceUrl !== 'string'
    || !buyer || !exact(buyer, ['entered', 'key'], ['label']) || typeof buyer.entered !== 'boolean' || typeof buyer.key !== 'string'
    || (buyer.label !== undefined && typeof buyer.label !== 'string')
    || !price || !exact(price, ['amountYen', 'currency', 'basis']) || typeof price.amountYen !== 'number' || typeof price.currency !== 'string' || typeof price.basis !== 'string'
    || !funding || !exact(funding, ['mode'], ['payerKey', 'amountYen', 'evidenceUrl']) || typeof funding.mode !== 'string'
    || (funding.payerKey !== undefined && typeof funding.payerKey !== 'string') || (funding.amountYen !== undefined && typeof funding.amountYen !== 'number') || (funding.evidenceUrl !== undefined && typeof funding.evidenceUrl !== 'string')
    || !delivery || !exact(delivery, ['format', 'channel', 'acceptance']) || typeof delivery.format !== 'string' || typeof delivery.channel !== 'string' || typeof delivery.acceptance !== 'string'
    || !deadline || !exact(deadline, ['at', 'timezone']) || !rights || !exact(rights, ['scope', 'owner'], ['license']))
    return issue('STATE_INVALID', '保存した需要に、許可されていない項目があります。');
  if (typeof deadline.at !== 'number' || typeof deadline.timezone !== 'string' || typeof rights.scope !== 'string' || typeof rights.owner !== 'string'
    || (rights.license !== undefined && typeof rights.license !== 'string')) return issue('STATE_INVALID', '保存した需要の値の型を確認できません。');
  const input: DemandInput = {
    id: String(r.id), outcome: String(r.outcome), label: String(r.label),
    buyer: { entered: buyer.entered === true, key: typeof buyer.key === 'string' ? buyer.key : '', ...(typeof buyer.label === 'string' ? { label: buyer.label } : {}) },
    priceYen: price.amountYen as number, priceBasis: price.basis as DemandInput['priceBasis'], evidenceUrl: typeof r.evidenceUrl === 'string' ? r.evidenceUrl : '',
    funding: { mode: funding.mode as FundingStatus, ...(typeof funding.payerKey === 'string' ? { payerKey: funding.payerKey } : {}), ...(integer(funding.amountYen) ? { amountYen: funding.amountYen } : {}), ...(typeof funding.evidenceUrl === 'string' ? { evidenceUrl: funding.evidenceUrl } : {}) },
    delivery: { format: String(delivery.format), channel: String(delivery.channel), acceptance: String(delivery.acceptance) },
    deadline: { at: deadline.at as number, timezone: String(deadline.timezone) },
    rights: { scope: String(rights.scope), owner: rights.owner as NormalizedDemand['rights']['owner'], ...(typeof rights.license === 'string' ? { license: rights.license } : {}) },
  };
  return normalizeDemand(input, 0);
}

function canonicalEvent(value: unknown): Result<CreatorJobEvent> {
  const r = record(value);
  if (!r || !exact(r, ['id', 'jobId', 'kind', 'actor', 'at'], ['amountYen', 'costYen', 'minutes', 'payerKey', 'evidenceUrl', 'artifactKey', 'reasonCode', 'feedback']) || !jobId(r.jobId)) return issue('STATE_INVALID', '保存したイベントの項目を確認できません。');
  const event = eventValue({ ...r, id: r.id, kind: r.kind, actor: r.actor, at: r.at } as JobEventInput, r.at as number);
  if (!event.ok) return issue('STATE_INVALID', event.error.message);
  return ok({ ...event.value, jobId: r.jobId });
}

function canonicalJob(value: unknown): Result<CreatorJob> {
  const r = record(value);
  if (!r || !exact(r, ['schema', 'id', 'demand', 'status', 'consent', 'funding', 'feedbackCodes', 'eventIds', 'createdAt', 'updatedAt'], ['fundingAmountYen', 'fundingEvidenceUrl', 'delivery', 'cancelCode', 'returnCode', 'pausedFrom'])
    || r.schema !== CREATOR_JOB_SCHEMA || !jobId(r.id) || !STATUSES.includes(r.status as JobStatus)
    || !['required', 'granted', 'revoked'].includes((typeof r.consent === 'string' ? r.consent : '')) || !['interest-only', 'user-declared', 'user-confirmed'].includes((typeof r.funding === 'string' ? r.funding : ''))
    || !Array.isArray(r.feedbackCodes) || r.feedbackCodes.some((code) => !FEEDBACK.includes(code as FeedbackCode))
    || !Array.isArray(r.eventIds) || r.eventIds.some((id) => !jobId(id)) || !integer(r.createdAt, 1) || !integer(r.updatedAt, r.createdAt))
    return issue('STATE_INVALID', '保存した仕事に、許可されていない状態または項目があります。');
  const demand = canonicalDemand(r.demand);
  if (!demand.ok) return demand;
  const allowed = demandStateAllowed(demand.value);
  if (!allowed.ok) return issue('STATE_INVALID', allowed.error.message);
  const output: CreatorJob = {
    schema: CREATOR_JOB_SCHEMA, id: r.id, demand: demand.value, status: r.status as JobStatus, consent: r.consent as ConsentStatus,
    funding: r.funding as FundingStatus, feedbackCodes: [...r.feedbackCodes] as FeedbackCode[], eventIds: [...r.eventIds] as string[], createdAt: r.createdAt, updatedAt: r.updatedAt,
  };
  if (r.fundingAmountYen !== undefined && !integer(r.fundingAmountYen, 1, 1_000_000_000)) return issue('STATE_INVALID', '保存した資金額を確認できません。');
  if (r.fundingAmountYen !== undefined) output.fundingAmountYen = r.fundingAmountYen;
  if (r.fundingEvidenceUrl !== undefined) {
    const url = https(r.fundingEvidenceUrl);
    if (!url) return issue('STATE_INVALID', '保存した資金の証拠URLを確認できません。');
    output.fundingEvidenceUrl = url;
  }
  if (r.delivery !== undefined) {
    const delivery = record(r.delivery);
    if (!delivery || !exact(delivery, ['artifactKey', 'deliveredAt'], ['evidenceUrl']) || !artifactKey(delivery.artifactKey) || !integer(delivery.deliveredAt, output.createdAt)) return issue('STATE_INVALID', '保存した納品記録を確認できません。');
    const evidenceUrl = delivery.evidenceUrl === undefined ? null : https(delivery.evidenceUrl);
    if (delivery.evidenceUrl !== undefined && !evidenceUrl) return issue('STATE_INVALID', '保存した納品の証拠URLを確認できません。');
    output.delivery = { artifactKey: delivery.artifactKey, deliveredAt: delivery.deliveredAt, ...(evidenceUrl ? { evidenceUrl } : {}) };
  }
  if (r.cancelCode !== undefined && ['user-cancelled', 'buyer-withdrew', 'deadline-risk', 'rights-unclear'].includes((typeof r.cancelCode === 'string' ? r.cancelCode : ''))) output.cancelCode = r.cancelCode as CancelCode; else if (r.cancelCode !== undefined) return issue('STATE_INVALID', '保存したキャンセル理由を確認できません。');
  if (r.returnCode !== undefined && ['user-returned', 'quality', 'late', 'wrong-scope'].includes((typeof r.returnCode === 'string' ? r.returnCode : ''))) output.returnCode = r.returnCode as ReturnCode; else if (r.returnCode !== undefined) return issue('STATE_INVALID', '保存した返品理由を確認できません。');
  if (r.pausedFrom !== undefined && STATUSES.includes(r.pausedFrom as JobStatus) && !['completed', 'cancelled', 'returned', 'stopped'].includes((typeof r.pausedFrom === 'string' ? r.pausedFrom : ''))) output.pausedFrom = r.pausedFrom as CreatorJob['pausedFrom']; else if (r.pausedFrom !== undefined) return issue('STATE_INVALID', '保存した停止前の状態を確認できません。');
  return ok(output);
}

function initialJob(id: string, demand: NormalizedDemand, createdAt: number): CreatorJob {
  return { schema: CREATOR_JOB_SCHEMA, id, demand, status: 'matched', consent: 'required', funding: 'interest-only', feedbackCodes: [], eventIds: [], createdAt, updatedAt: createdAt };
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, stable(entry)]));
  return value;
}

function same(a: unknown, b: unknown) { return JSON.stringify(stable(a)) === JSON.stringify(stable(b)); }

function validateStore(value: unknown): Result<CreatorJobStore> {
  const r = record(value);
  if (!r || !exact(r, ['schema', 'jobs', 'events']) || r.schema !== CREATOR_JOB_SCHEMA || !Array.isArray(r.jobs) || !Array.isArray(r.events)) return issue('STATE_INVALID', '保存した台帳の形式が違います。');
  if (r.jobs.length > 500 || r.events.length > 5000) return issue('STATE_INVALID', '読み込める件数を超えています。');
  const paidJobs = new Set<string>(), references = new Set<string>();
  const events: CreatorJobEvent[] = [], eventById = new Map<string, CreatorJobEvent>();
  for (const raw of r.events) {
    const canonical = canonicalEvent(raw);
    if (!canonical.ok || eventById.has(canonical.value.id)) return issue('STATE_INVALID', 'イベントの履歴が重複または不正です。');
    if (canonical.value.kind === 'income-noted') {
      const {jobId, artifactKey} = canonical.value;
      if (!artifactKey || paidJobs.has(jobId) || references.has(artifactKey)) return issue('DUPLICATE_EVENT', '入金記録が重複しています。');
      paidJobs.add(jobId); references.add(artifactKey);
    }
    events.push(canonical.value); eventById.set(canonical.value.id, canonical.value);
  }
  const jobs: CreatorJob[] = [], jobIds = new Set<string>(), referencedEvents = new Set<string>();
  for (const raw of r.jobs) {
    const expected = canonicalJob(raw);
    if (!expected.ok || jobIds.has(expected.value.id)) return issue('STATE_INVALID', expected.ok ? '仕事の番号が重複しています。' : expected.error.message);
    jobIds.add(expected.value.id);
    const ordered = expected.value.eventIds.map((id) => { referencedEvents.add(id); return eventById.get(id); });
    if (ordered.some((event) => !event || event.jobId !== expected.value.id) || new Set(expected.value.eventIds).size !== expected.value.eventIds.length) return issue('STATE_INVALID', '仕事とイベントの対応が不正です。');
    let replay = initialJob(expected.value.id, expected.value.demand, expected.value.createdAt), lastAt = expected.value.createdAt;
    for (const event of ordered as CreatorJobEvent[]) {
      if (event.at < lastAt) return issue('STATE_INVALID', 'イベントの時刻が逆順です。');
      const next = reduce(replay, event);
      if (!next.ok) return issue('STATE_INVALID', next.error.message);
      replay = next.value; lastAt = event.at;
    }
    if (!same(replay, expected.value)) return issue('STATE_INVALID', '保存した最終状態がイベント履歴から再構築した状態と一致しません。');
    jobs.push(replay);
  }
  if (events.some((event) => !jobIds.has(event.jobId) || !referencedEvents.has(event.id))) return issue('STATE_INVALID', '仕事のないイベント、または履歴に記録されていないイベントがあります。');
  return ok({ schema: CREATOR_JOB_SCHEMA, jobs, events });
}

export function serialize(store: CreatorJobStore): string {
  const checked = validateStore(store);
  if (!checked.ok) throw new Error(`${checked.error.code}: ${checked.error.message}`);
  return JSON.stringify(checked.value);
}

export function rehydrate(input: unknown): Result<CreatorJobStore> {
  try {
    const parsed = typeof input === 'string' ? JSON.parse(input) : input;
    return validateStore(parsed);
  } catch {
    return issue('STATE_INVALID', '保存したJSONを読み取れません。');
  }
}

export function followUps(job: CreatorJob): readonly string[] {
  switch (job.status) {
    case 'matched': return ['本人の同意を確認する', '買い手・予算・納期・権利をもう一度確認する'];
    case 'awaiting-funding': return ['本人が予算と証拠URLを確認して資金イベントを記録する'];
    case 'funded': return ['本人の同意を確認して制作を始める'];
    case 'in-progress': return ['成果物キーまたは証拠URLを付けて納品する'];
    case 'delivered': return ['本人が受領条件を確認して受領を記録する'];
    case 'stopped': return ['同意を付け直してから再開する'];
    case 'completed': return ['外部の請求・送金・領収書は別の承認経路で扱う'];
    case 'cancelled': return ['必要なら条件を直して、新しい仕事番号で照合する'];
    case 'returned': return ['返品理由を直し、再制作は新しい仕事番号で確認する'];
  }
}

export function orderBrief(job: CreatorJob): OrderBrief {
  const d = job.demand;
  const blockedState = ['matched', 'awaiting-funding', 'stopped', 'cancelled', 'returned'].includes(job.status);
  return {
    headline: d.label,
    lines: [
      `買い手: ${d.buyer.label ?? d.buyer.key}`,
      `価格: ¥${d.price.amountYen.toLocaleString('ja-JP')}`,
      `納期: ${new Date(d.deadline.at).toLocaleString('ja-JP', {timeZone:'Asia/Tokyo'})}（日本時間）`,
      `納品: ${d.delivery.format} / ${d.delivery.channel} / ${d.delivery.acceptance}`,
      `権利: ${d.rights.scope}（${({buyer:'買い手',creator:'作り手',shared:'共有',unspecified:'未定'})[d.rights.owner]}）`,
      `外部操作: なし（応募・請求・送金・公開はこのモジュールから行わない）`,
    ],
    blocked: blockedState,
    next: followUps(job),
  };
}

export function feedbackTrend(store: CreatorJobStore): FeedbackTrend {
  const counts: Record<FeedbackCode, number> = { clear: 0, late: 0, quality: 0, price: 0, buyer: 0, rights: 0 };
  for (const event of store.events) if (event.kind === 'feedback' && event.feedback) counts[event.feedback] += 1;
  const top = FEEDBACK.filter(code => counts[code] > 0).reduce<FeedbackCode | null>((best, code) => best === null || counts[code] > counts[best] ? code : best, null);
  const recommendation = top === 'late' ? '納期の見積りと途中確認を先に見直す。' : top === 'quality' ? '受領条件を具体化し、納品前の確認を増やす。' : top === 'price' ? '価格と実費を分けて再確認する。' : top === 'rights' ? '権利範囲と利用許可を先に固定する。' : top === 'buyer' ? '買い手の入力と連絡経路を再確認する。' : top === 'clear' ? '現在の手順を維持する。' : 'まだ傾向はありません。';
  return { total: Object.values(counts).reduce((sum, value) => sum + value, 0), counts, top, recommendation };
}
