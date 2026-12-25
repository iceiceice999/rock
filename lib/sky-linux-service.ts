import {
  beginLinuxRun,
  finishLinuxRun,
  cancelLinuxRun,
  confirmLinuxRun,
  parseLinuxAgent,
  type LinuxLocalRun,
} from './sky-linux-local.ts';
import { parseLinuxModel, type LinuxModel } from './sky-linux-models.ts';
import { SKY_TOOL_COMMISSION_BPS } from './sky-marketplace-policy.ts';
import {
  skyPackageKindLinuxUserStopMessage,
  skyPackageKindStopMessage,
  skyPackageTake,
  skyPackageTakeBps,
  type SkyPackageKindAnswer,
  type SkyPackageTake,
} from './sky-package-kind.ts';
import { sha256Hex } from './rockstar-entitlement-claim.ts';

/** Amounts are USD cents. These are service records, never evidence of money movement. */
export const SKY_LINUX_BASE_MINOR = 1600;
export class LinuxServiceError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}
/**
 * 作者の分にかける会社の取り分の決まりの版（R-noah-fees-01、W-noah-fees-2）。
 * 2 = 利用者が作った Agent は 0%、Agent でない Tool は 10%。結果が来た仕事に、この番号を写す。
 * 番号の無い仕事は、この決まりを入れる前に終わった仕事で、前のまま 10%（さかのぼらない。条件 4）。
 */
export const SKY_LINUX_FEE_RULE = 2;
/** 包み（番号と、仕様の hash）ごとの種類。保存の側（lib/sky-linux-service-store.ts）が、Noah の記録から作って渡す。 */
export type LinuxPackageKinds = Record<string, SkyPackageKindAnswer>;
export const linuxPackageKindKey = (listing: Pick<LinuxListing, 'packageKey' | 'packageSha256'>) =>
  `${listing.packageKey}:${listing.packageSha256}`;
export type LinuxTerms = {
  schema: 'sky.linux-terms/1';
  version: string;
  currency: 'USD';
  baseMinor: 1600;
  cpuUnitMs: number;
  cpuUnitMinor: number;
  includedCpuMs: number;
  monthlyCapMinor: number;
  graceDays: number;
  leaseSeconds: number;
  retentionDays: number;
  termsUrl: string;
};
export type LinuxListing = {
  id: string;
  packageKey: string;
  packageSha256: string;
  creatorId: string;
  model: LinuxModel;
  agent: ReturnType<typeof parseLinuxAgent>;
  authorFeeMinor: number;
  digest: string;
  active: boolean;
};
export type LinuxJob = {
  id: string;
  listing: LinuxListing;
  period: string;
  inputSha256: string;
  reservedMinor: number;
  cpuLimitMs: number;
  approvedAt: number;
  state:
    | 'queued'
    | 'running'
    | 'review'
    | 'completed'
    | 'cancel_requested'
    | 'cancelled'
    | 'unknown';
  leaseUntil: number;
  claimId: string | null;
  receiptId: string | null;
  cpuMs: number;
  computeMinor: number;
  authorMinor: number;
  run: LinuxLocalRun;
  /** 仕事を受けた時に決めて写した、会社の取り分の率と根拠。写した後は書き換えない。無い仕事は、この決まりの前に受けた仕事。 */
  take?: SkyPackageTake;
  /** 結果が来た時の決まりの版（SKY_LINUX_FEE_RULE）。無い仕事は、この決まりの前に終わった仕事。 */
  feeRule?: number;
};
export type LinuxInvoice = {
  id: string;
  period: string;
  contractDigest: string;
  baseMinor: number;
  computeMinor: number;
  authorMinor: number;
  amountMinor: number;
  dueAt: number;
  state: 'open' | 'paid' | 'reversed';
  paymentSequence: number;
  paymentRef: string | null;
  providerInvoiceId: string | null;
  collectionUrl: string | null;
  collectionRequestedAt: number | null;
  /**
   * 集金を保留している印（月締めの時に付ける）。zero_take は、会社の取り分が 0% の分があり、この決済（Stripe）では集金できない請求書。
   * この印がある間は、自動でも、本人が押しても、集金しない。集金の道が後からつながっても、運営が 1 つずつ解くまで、請求しない。
   */
  collectionHold?: 'zero_take';
  allocations: {
    creatorId: string;
    grossMinor: number;
    commissionMinor: number;
    payableMinor: number;
    transferRef: string | null;
    transferRequestedAt: number | null;
    recoveryRequired: boolean;
    /**
     * grossMinor のうち、会社の取り分が 0% の分（利用者が作った Agent の分）。0 の時は、この欄を置かない。
     * この分の決済の実費は、受け取る側が持つ（R-noah-payments-03）。Stripe の送金（lib/sky-linux-billing.ts）は、この分を送らない。
     */
    zeroTakeMinor?: number;
    /**
     * 送金の頼みの印（transferRequestedAt）を最初に付けた出来事の番号。提供元へ送金を頼んでよいのは、この番号の呼び出しだけ。
     * 同時に来た別の呼び出しと、この欄の無い前の頼みは、送り直さずに、結果を聞きに行く（W-noah-port-day-8）。
     */
    transferRequestId?: string;
    /**
     * 冪等キーに入れる、頼んだ寄港日の月（'YYYY-MM'）。同じ寄港日の中の頼み直しは同じキー、次の寄港日の頼み直しは新しいキーになる。
     * この欄の無い前の頼みは、月の入らない前のキーのまま。
     */
    transferKeyPeriod?: string;
  }[];
};
export type LinuxAllocation = LinuxInvoice['allocations'][number];
/**
 * Stripe の送金の道で、作者へ送ってよい額。会社の取り分が 0% の分は入れない（会社が決済の実費を払う形にしないため。W-noah-fees-2 の条件 2）。
 * この決まりの前の請求書（zeroTakeMinor が無い）は、前と同じ額。
 */
export function linuxTransferMinor(a: Pick<LinuxAllocation, 'payableMinor' | 'zeroTakeMinor'>) {
  const zero = a.zeroTakeMinor ?? 0;
  if (!Number.isSafeInteger(a.payableMinor) || !Number.isSafeInteger(zero) || zero < 0 || zero > a.payableMinor)
    throw new LinuxServiceError('作者の精算の額を確かめられません。');
  return a.payableMinor - zero;
}
/** 集金を保留している請求書か。印のある物と、会社の取り分が 0% の分がある物（R-noah-fees-01・R-noah-payments-03、W-noah-fees-2 の条件 2）。 */
export function linuxInvoiceHeld(i: Pick<LinuxInvoice, 'collectionHold' | 'allocations'>) {
  // 精算の欄が無い（壊れた・古い）請求書は、保留とは言えない。未払いの判定では、今までどおり未払いに数える。
  return (
    i.collectionHold !== undefined ||
    (Array.isArray(i.allocations) && i.allocations.some((a) => (a.zeroTakeMinor ?? 0) !== 0))
  );
}
/** 決済の会社が、同じ冪等キーの頼みを同じ 1 つと見る時間（24 時間）。これより古い頼みは、前のキーでは送らない。 */
export const LINUX_TRANSFER_KEY_LIFE_MS = 24 * 3_600_000;
/**
 * 結果の分からない古い送金の頼みを、新しい冪等キーで頼み直してよい時か（W-noah-port-day-8 のお金の条件）。
 * 頼みの印から 24 時間より後で、頼んだ月と違う月（寄港日は月に 1 回なので、次の寄港日）だけ。
 * 呼ぶ側は、同じ回の中で、提供元に「無い」と確かめた後にだけ使う。
 */
export function linuxTransferRenewable(a: Pick<LinuxAllocation, 'transferRef' | 'transferRequestedAt'>, now: number) {
  return (
    !a.transferRef &&
    a.transferRequestedAt !== null &&
    a.transferRequestedAt > 0 &&
    now - a.transferRequestedAt > LINUX_TRANSFER_KEY_LIFE_MS &&
    linuxPeriod(now) > linuxPeriod(a.transferRequestedAt)
  );
}
export type LinuxWorkspace = {
  schema: 'sky.linux-workspace/1';
  id: string;
  ownerId: string;
  deviceRef: string;
  orderId: string;
  mode: 'sandbox' | 'live';
  terms: LinuxTerms;
  contractDigest: string;
  proofSalt: string;
  proofCommitment: string;
  acceptedAt: number;
  /** Undefined preserves legacy contracts; null defers billing/execution until verified setup. */
  serviceStartAt?: number | null;
  epoch: number;
  serviceWindows: { start: number; end: number | null }[];
  issuer: {
    sequence: number;
    state: 'active' | 'suspended' | 'terminated' | 'unknown';
    validUntil: number;
  };
  attachments: string[];
  jobs: LinuxJob[];
  invoices: LinuxInvoice[];
  receipts: { id: string; digest: string }[];
};
/** 会社の取り分が 0% の仕事（利用者が作った有料の Agent）を、受ける時に断る文。 */
export const LINUX_ZERO_TAKE_STOP_TEXT =
  '利用者が作った有料のAgentの仕事は、今は受け付けていません。会社の手数料は0%で、決済の会社の実費は受け取る側が持つ決まりのため、この決済（Stripe）では扱えません。';
function fail(message: string): never {
  throw new LinuxServiceError(message);
}
export function linuxText(value: unknown, max = 200): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    Array.from(value).some(
      (char) =>
        char.charCodeAt(0) < 32 && ![9, 10, 13].includes(char.charCodeAt(0)),
    )
  )
    fail('入力の形式を確認してください。');
  return value as string;
}
export function linuxInt(
  value: unknown,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0 || Number(value) > max)
    fail('金額・使用量・期限を確認してください。');
  return Number(value);
}
export function parseLinuxTerms(value: unknown): LinuxTerms {
  const v = value as LinuxTerms;
  if (
    !v ||
    v.schema !== 'sky.linux-terms/1' ||
    v.currency !== 'USD' ||
    v.baseMinor !== SKY_LINUX_BASE_MINOR
  )
    fail('最初のプランは月額16米ドルです。');
  linuxText(v.version, 80);
  linuxInt(v.cpuUnitMs);
  linuxInt(v.cpuUnitMinor);
  linuxInt(v.includedCpuMs);
  if (!v.includedCpuMs)
    fail('月額16米ドルのプランにはLinuxの利用枠が必要です。');
  linuxInt(v.monthlyCapMinor, 100_000_000);
  linuxInt(v.graceDays, 31);
  linuxInt(v.leaseSeconds, 300);
  linuxInt(v.retentionDays, 3650);
  if (
    !v.cpuUnitMs ||
    !v.leaseSeconds ||
    !v.retentionDays ||
    v.monthlyCapMinor < v.baseMinor
  )
    fail('料金の単位・上限・保持期間を確認してください。');
  const url = new URL(linuxText(v.termsUrl, 1000));
  if (url.protocol !== 'https:' || url.username || url.password)
    fail('契約条件のHTTPS URLが必要です。');
  return {
    schema: v.schema,
    version: v.version,
    currency: 'USD',
    baseMinor: 1600,
    cpuUnitMs: v.cpuUnitMs,
    cpuUnitMinor: v.cpuUnitMinor,
    includedCpuMs: v.includedCpuMs,
    monthlyCapMinor: v.monthlyCapMinor,
    graceDays: v.graceDays,
    leaseSeconds: v.leaseSeconds,
    retentionDays: v.retentionDays,
    termsUrl: url.href,
  };
}
export async function makeLinuxListing(value: {
  id: string;
  packageKey: string;
  packageSha256: string;
  creatorId: string;
  model: unknown;
  agent: unknown;
  authorFeeMinor: number;
}): Promise<LinuxListing> {
  const base = {
    id: linuxText(value.id),
    packageKey: linuxText(value.packageKey),
    packageSha256: linuxText(value.packageSha256),
    creatorId: linuxText(value.creatorId, 256),
    model: parseLinuxModel(value.model),
    agent: parseLinuxAgent(value.agent),
    authorFeeMinor: linuxInt(value.authorFeeMinor, 100_000),
  };
  if (
    !/^[a-f0-9]{64}$/.test(base.packageSha256) ||
    base.agent.modelId !== base.model.id
  )
    fail('PackageとAIの版が一致しません。');
  return {
    ...base,
    active: true,
    digest: await sha256Hex(JSON.stringify(base)),
  };
}
export const linuxPeriod = (now: number) =>
  new Date(now).toISOString().slice(0, 7);
function periodEnd(period: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))
    fail('請求月を確認してください。');
  const [year, month] = period.split('-').map(Number);
  return Date.UTC(year, month, 1);
}
export async function createLinuxWorkspace(
  ownerId: string,
  deviceRef: string,
  orderId: string,
  termsValue: unknown,
  mode: 'sandbox' | 'live',
  now: number,
): Promise<LinuxWorkspace> {
  const terms = parseLinuxTerms(termsValue),
    id = crypto.randomUUID();
  linuxText(ownerId, 256);
  linuxText(deviceRef, 256);
  linuxText(orderId, 256);
  linuxInt(now);
  const agreement = {
    schema: 'sky.linux-agreement/1',
    id,
    ownerId,
    deviceRef,
    orderId,
    mode,
    terms,
    acceptedAt: now,
  };
  const contractDigest = await sha256Hex(JSON.stringify(agreement));
  const proofSalt = crypto.randomUUID() + crypto.randomUUID();
  // The public commitment contains neither identity nor the enumerable terms digest alone.
  const proofCommitment = await sha256Hex(
    `sky.linux-proof/1:${proofSalt}:${contractDigest}`,
  );
  return {
    schema: 'sky.linux-workspace/1',
    id,
    ownerId,
    deviceRef,
    orderId,
    mode,
    terms,
    contractDigest,
    proofSalt,
    proofCommitment,
    acceptedAt: now,
    epoch: 1,
    issuer: { sequence: 0, state: 'unknown', validUntil: 0 },
    serviceWindows: [],
    attachments: [],
    jobs: [],
    invoices: [],
    receipts: [],
  };
}
/** Dispatch consumes only this supported saved schema. No cast upgrades history. */
export function assertLinuxDispatchWorkspace(w: LinuxWorkspace) {
  if (!w || w.schema !== 'sky.linux-workspace/1' ||
    typeof w.ownerId !== 'string' || !w.ownerId || typeof w.id !== 'string' ||
    !['sandbox', 'live'].includes(w.mode) ||
    !Number.isSafeInteger(w.epoch) || w.epoch < 1 ||
    !/^[a-f0-9]{64}$/.test(w.contractDigest) ||
    !w.issuer || !['active', 'suspended', 'terminated', 'unknown'].includes(w.issuer.state) ||
    !Number.isSafeInteger(w.issuer.sequence) || !Number.isSafeInteger(w.issuer.validUntil) ||
    !Array.isArray(w.jobs) || !Array.isArray(w.invoices) || !Array.isArray(w.attachments) ||
    !Array.isArray(w.receipts) || !Array.isArray(w.serviceWindows) ||
    w.jobs.some(j => !j || !['queued', 'running', 'review', 'completed', 'cancel_requested', 'cancelled', 'unknown'].includes(j.state) ||
      [j.reservedMinor, j.cpuLimitMs, j.cpuMs, j.computeMinor, j.authorMinor, j.leaseUntil]
        .some(n => !Number.isSafeInteger(n) || n < 0)) ||
    w.invoices.some(i => !i || !['open', 'paid', 'reversed'].includes(i.state) || !Number.isSafeInteger(i.dueAt)))
    throw new LinuxServiceError('保存形式を確認してください。実行を停止し、保存データを保持しています。');
  parseLinuxTerms(w.terms);
}

/** Owner/ACL binding is independent of dispatch schema and billing readiness.
 * Arguments are resolved by the existing server session and owner-scoped row.
 */
export function linuxOwnerAccess(w: LinuxWorkspace, owner: string, recordOwner: string, now: number) {
  const retained = typeof owner === 'string' && owner.length > 0 && recordOwner === owner && w?.ownerId === owner;
  if (!retained) return { canRead: false, canExport: false, canExecute: false, reason: 'owner_required', dataRetained: true };
  try { return linuxAccess(w, now); }
  catch { return { canRead: true, canExport: true, canExecute: false, reason: 'dispatch_schema_unsupported', dataRetained: true }; }
}

export function linuxAccess(w: LinuxWorkspace, now: number) {
  assertLinuxDispatchWorkspace(w);
  const debt = w.invoices.some(
    // 会社の側で集金を保留している請求書は、本人に払う方法が無いので、未払いに数えない。
    (i) =>
      i.state === 'reversed' ||
      (i.state === 'open' && i.dueAt <= now && !linuxInvoiceHeld(i)),
  );
  const unreconciled = w.jobs.some(
    (j) =>
      j.period < linuxPeriod(now) && !j.receiptId && j.state !== 'cancelled',
  );
  const active =
    w.serviceStartAt !== null &&
    w.issuer.state === 'active' &&
    w.issuer.validUntil > now &&
    !debt &&
    !unreconciled;
  return {
    state: active ? 'added' : 'restricted',
    canExecute: active,
    canRead: true,
    canExport: true,
    reason: unreconciled
      ? 'usage_reconciliation_required'
      : debt
        ? 'payment_required'
        : w.serviceStartAt === null
          ? 'environment_required'
          : w.issuer.state !== 'active'
            ? 'entitlement_required'
            : w.issuer.validUntil <= now
              ? 'entitlement_expired'
              : null,
    dataRetained: true,
    retentionDays: w.terms.retentionDays,
  };
}
function requireAccess(w: LinuxWorkspace, now: number) {
  if (!linuxAccess(w, now).canExecute)
    fail(
      'LinuxのAddは停止中です。契約と支払いを確認してください。データは保持されています。',
    );
}
function priceCpu(
  w: LinuxWorkspace,
  cpuMs: number,
  period: string,
  omitJob?: string,
) {
  const prior = w.jobs
    .filter((j) => j.period === period && j.id !== omitJob && j.receiptId)
    .reduce((sum, j) => sum + j.cpuMs, 0);
  const before = Math.max(0, prior - w.terms.includedCpuMs),
    after = Math.max(0, prior + cpuMs - w.terms.includedCpuMs);
  const rate = (units: number) => {
    const n = BigInt(units) * BigInt(w.terms.cpuUnitMinor),
      d = BigInt(w.terms.cpuUnitMs);
    const result = Number((n + d - BigInt(1)) / d);
    if (!Number.isSafeInteger(result))
      fail('使用量が料金計算の上限を超えています。');
    return result;
  };
  return rate(after) - rate(before);
}
export function linuxMonthUsage(w: LinuxWorkspace, period: string) {
  let computeMinor = 0;
  let authorMinor = 0;
  let reservedMinor = 0;
  for (const job of w.jobs) {
    if (job.period !== period) continue;
    if (job.receiptId) {
      computeMinor += job.computeMinor;
      authorMinor += job.authorMinor;
    } else if (job.state !== 'cancelled') {
      reservedMinor += job.reservedMinor;
    }
  }
  const baseMinor = w.terms.baseMinor;
  return {
    period, baseMinor, computeMinor, authorMinor, reservedMinor,
    maximumMinor: baseMinor + computeMinor + authorMinor + reservedMinor,
  };
}
export function linuxMonthTotal(w: LinuxWorkspace, period: string) {
  return linuxMonthUsage(w, period).maximumMinor;
}
export type LinuxEvent = {
  schema: 'sky.linux-event/1';
  id: string;
  workspaceId: string;
  issuedAt: number;
  kind: 'issuer' | 'result' | 'collection' | 'payment' | 'transfer';
  payload: Record<string, unknown>;
};
export type LinuxCommand =
  | { action: 'add'; listingId: string }
  | {
      action: 'run';
      listingDigest?: string;
      listingId: string;
      requestId: string;
      input: string;
      maximumMinor: number;
      cpuLimitMs: number;
      accepted: true;
    }
  | { action: 'claim'; jobId: string; claimId: string }
  | { action: 'heartbeat'; jobId: string; claimId: string }
  | { action: 'cancel'; jobId: string }
  | { action: 'confirm'; jobId: string }
  | { action: 'close-month'; period: string };
/**
 * kinds は、保存の側が Noah の記録から作った、包みごとの種類（出品者が書けない印）。
 * 渡された時は、作者の分がある仕事を受ける前に種類を確かめ、率を仕事に写す。種類が読めない時は、率を決めずに止める。
 * 渡されない時（保存の側を通らない呼び出し）は、率を写さない。写した率の無い仕事は、月締めで前のまま 10%。
 */
export async function linuxCommand(
  original: LinuxWorkspace,
  command: LinuxCommand,
  catalog: LinuxListing[],
  now: number,
  kinds?: LinuxPackageKinds,
) {
  assertLinuxDispatchWorkspace(original);
  if (!command || !['add', 'run', 'claim', 'heartbeat', 'cancel', 'confirm', 'close-month'].includes(command.action))
    throw new LinuxServiceError('対応する操作を選んでください。', 400);
  const w: LinuxWorkspace = structuredClone(original);
  const listing = (id: string) =>
    catalog.find((x) => x.id === id && x.active) ??
    fail('このモデル・Agentは現在利用できません。');
  const job = (id: string) =>
    w.jobs.find((j) => j.id === id) ?? fail('仕事が見つかりません。');
  if (command.action === 'add') {
    requireAccess(w, now);
    listing(command.listingId);
    if (!w.attachments.includes(command.listingId))
      w.attachments.push(command.listingId);
  } else if (command.action === 'run') {
    requireAccess(w, now);
    const item = listing(command.listingId);
    if (command.listingDigest !== undefined && command.listingDigest !== item.digest)
      fail('選んだAgentの版が変わりました。実行条件を確認してください。');
    if (command.accepted !== true || !w.attachments.includes(item.id))
      fail('追加・料金・実行内容を確認してください。');
    const input = linuxText(command.input, 4000),
      inputSha256 = await sha256Hex(input);
    if (!/^[a-f0-9-]{36}$/.test(command.requestId))
      fail('仕事IDを確認してください。');
    const old = w.jobs.find((j) => j.id === command.requestId);
    if (old) {
      if (
        old.inputSha256 !== inputSha256 ||
        old.listing.digest !== item.digest ||
        old.cpuLimitMs !== command.cpuLimitMs ||
        old.reservedMinor !== command.maximumMinor
      )
        fail('同じ仕事IDの内容が異なります。');
      return w;
    }
    if (w.jobs.length >= 100) fail('保存上限です。成果を持ち出してください。');
    const cpuLimitMs = linuxInt(command.cpuLimitMs, 170000),
      reservedMinor = linuxInt(command.maximumMinor, w.terms.monthlyCapMinor);
    // Reserve without relying on remaining included units: concurrent jobs must not spend those units twice.
    const upper =
      Number(
        (BigInt(cpuLimitMs) * BigInt(w.terms.cpuUnitMinor) +
          BigInt(w.terms.cpuUnitMs - 1)) /
          BigInt(w.terms.cpuUnitMs),
      ) + item.authorFeeMinor;
    if (
      !cpuLimitMs ||
      upper > reservedMinor ||
      linuxMonthTotal(w, linuxPeriod(now)) + reservedMinor >
        w.terms.monthlyCapMinor
    )
      fail('今回または月間の承認上限を超えます。');
    // 受ける時に、会社の取り分の率を決めて、仕事に写す（W-noah-fees-2 の条件 1）。後から種類が変わっても、この仕事の率は変わらない。
    const known = kinds?.[linuxPackageKindKey(item)];
    if (kinds && item.authorFeeMinor > 0 && (!known || known.kind === null))
      fail(skyPackageKindLinuxUserStopMessage(known?.kind === null ? known.reason : 'package_missing'));
    const take = known && known.kind !== null ? skyPackageTake(known) : undefined;
    // 集金の道が Stripe しか無い間は、会社の取り分が 0% で、作者の分がある仕事を受けない（W-noah-fees-2 の条件 2）。
    // 受けると、集金できない請求書ができるため。0% の分を集金する道をつなぐ時に、ここを外す。
    if (take && take.bps === 0 && item.authorFeeMinor > 0) fail(LINUX_ZERO_TAKE_STOP_TEXT);
    const agent = { ...item.agent, id: item.id, sha256: item.digest };
    const run = beginLinuxRun(
      agent,
      input,
      command.requestId,
      item.model.sha256,
    );
    run.job.templateId = 'sky-linux-service';
    w.jobs.unshift({
      id: command.requestId,
      listing: structuredClone(item),
      period: linuxPeriod(now),
      inputSha256,
      reservedMinor,
      cpuLimitMs,
      approvedAt: now,
      state: 'queued',
      claimId: null,
      leaseUntil: 0,
      receiptId: null,
      cpuMs: 0,
      computeMinor: 0,
      authorMinor: 0,
      run,
      ...(take ? { take } : {}),
    });
  } else if (command.action === 'claim' || command.action === 'heartbeat') {
    requireAccess(w, now);
    const j = job(command.jobId);
    const current = listing(j.listing.id);
    if (
      current.digest !== j.listing.digest ||
      j.receiptId ||
      j.period !== linuxPeriod(now)
    )
      fail('モデル版・仕事・請求月を確認してください。');
    if (command.action === 'claim') {
      if (j.state !== 'queued') fail('受付済みの仕事は自動で再実行しません。');
      j.claimId = linuxText(command.claimId);
      j.state = 'running';
    } else if (
      j.state !== 'running' ||
      j.claimId !== command.claimId ||
      j.leaseUntil <= now
    )
      fail('実行許可が失効しました。停止して使用量を返してください。');
    j.leaseUntil = Math.min(
      now + w.terms.leaseSeconds * 1000,
      w.issuer.validUntil,
      periodEnd(j.period),
    );
  } else if (command.action === 'cancel') {
    const j = job(command.jobId);
    if (!j.receiptId && j.state !== 'cancelled') {
      j.state = j.state === 'queued' ? 'cancelled' : 'cancel_requested';
      j.leaseUntil = 0;
      j.run = cancelLinuxRun(j.run);
      if (j.state === 'cancelled') j.run.stop = 'confirmed';
    }
  } else if (command.action === 'confirm') {
    const j = job(command.jobId);
    if (j.state !== 'review') fail('確認する下書きがありません。');
    j.run = confirmLinuxRun(j.run);
    j.state = 'completed';
  } else if (command.action === 'close-month') {
    if (
      periodEnd(command.period) > now ||
      command.period < linuxPeriod(w.acceptedAt)
    )
      fail('請求対象月がまだ終了していません。');
    if (w.invoices.some((i) => i.period === command.period)) return w;
    const jobs = w.jobs.filter((j) => j.period === command.period);
    if (
      !jobs.length &&
      (w.serviceStartAt === null ||
        (w.serviceStartAt !== undefined &&
          w.serviceStartAt >= periodEnd(command.period)))
    )
      return w;
    if (jobs.some((j) => !j.receiptId && j.state !== 'cancelled'))
      fail('使用量未確定の仕事があります。照合してから締めてください。');
    const computeMinor = jobs.reduce((s, j) => s + j.computeMinor, 0),
      authorMinor = jobs.reduce((s, j) => s + j.authorMinor, 0);
    // 仕事ごとの、会社の取り分の率（1 万分率）。
    // 1. 受けた時に写した率があれば、それ。2. この決まりの前に終わった仕事は、前のまま 10%（さかのぼらない。条件 4）。
    // 3. 前に受けて、後に終わった仕事は、今の Noah の記録で決める。読めない時は、率を決めずに止める。
    const takeBps = (j: LinuxJob) => {
      if (j.take) {
        if (j.take.bps !== skyPackageTakeBps(j.take.kind))
          fail('仕事に写した率を確かめられません。月締めを止めています。');
        return j.take.bps;
      }
      if (!kinds || j.feeRule !== SKY_LINUX_FEE_RULE) return SKY_TOOL_COMMISSION_BPS;
      const known = kinds[linuxPackageKindKey(j.listing)];
      if (!known || known.kind === null)
        fail(skyPackageKindStopMessage(known?.kind === null ? known.reason : 'package_missing'));
      return skyPackageTakeBps(known.kind);
    };
    const creators = [...new Set(jobs.map((j) => j.listing.creatorId))];
    const allocations = creators
      .map((creatorId) => {
        // 率ごとに作者の分を足してから、率をかける（同じ率の中の端数は、今までと同じ切り捨て）。
        const pools = new Map<number, number>();
        for (const j of jobs)
          if (j.listing.creatorId === creatorId && j.authorMinor > 0) {
            const bps = takeBps(j);
            pools.set(bps, (pools.get(bps) ?? 0) + j.authorMinor);
          }
        let grossMinor = 0,
          commissionMinor = 0,
          zeroTakeMinor = 0;
        for (const [bps, gross] of pools) {
          const part = Number((BigInt(gross) * BigInt(bps)) / BigInt(10_000));
          if (!Number.isSafeInteger(gross) || !Number.isSafeInteger(part))
            fail('作者の分が、計算の上限を超えています。');
          grossMinor += gross;
          commissionMinor += part;
          if (bps === 0) zeroTakeMinor += gross;
        }
        return {
          creatorId,
          grossMinor,
          commissionMinor,
          payableMinor: grossMinor - commissionMinor,
          transferRef: null,
          transferRequestedAt: null,
          recoveryRequired: false,
          ...(zeroTakeMinor > 0 ? { zeroTakeMinor } : {}),
        };
      })
      .filter((a) => a.grossMinor > 0);
    const end = periodEnd(command.period),
      start = Date.parse(command.period + '-01T00:00:00Z');
    const activeMs = w.serviceWindows.reduce(
      (sum, window) =>
        sum +
        Math.max(
          0,
          Math.min(end, window.end ?? w.issuer.validUntil) -
            Math.max(start, window.start),
        ),
      0,
    );
    const baseMinor = Math.ceil((w.terms.baseMinor * activeMs) / (end - start));
    if (baseMinor === 0 && jobs.length === 0)
      fail('有効なサービス期間がありません。');
    w.invoices.push({
      id: `${w.id}:${command.period}`,
      period: command.period,
      contractDigest: w.contractDigest,
      baseMinor,
      computeMinor,
      authorMinor,
      amountMinor: baseMinor + computeMinor + authorMinor,
      dueAt: periodEnd(command.period) + w.terms.graceDays * 86400000,
      state: 'open',
      paymentSequence: 0,
      paymentRef: null,
      providerInvoiceId: null,
      collectionUrl: null,
      collectionRequestedAt: null,
      ...(allocations.some((a) => a.zeroTakeMinor) ? { collectionHold: 'zero_take' as const } : {}),
      allocations,
    });
  } else fail('対応する操作を選んでください。');
  return w;
}
/** Only call after role-specific signature verification; browser commands cannot invoke this. */
export async function applyLinuxEvent(
  original: LinuxWorkspace,
  event: LinuxEvent,
  now: number,
) {
  assertLinuxDispatchWorkspace(original);
  const w = structuredClone(original),
    p = event.payload;
  linuxInt(event.issuedAt);
  if (
    event.schema !== 'sky.linux-event/1' ||
    event.workspaceId !== w.id ||
    Math.abs(event.issuedAt - now) > 300000
  )
    fail('証拠の宛先・期限が一致しません。');
  linuxText(event.id);
  const digest = await sha256Hex(JSON.stringify(event));
  const prior = w.receipts.find((r) => r.id === event.id);
  if (prior) {
    if (prior.digest !== digest) fail('同じ証拠IDの内容が異なります。');
    return w;
  }
  if (w.receipts.length >= 1000)
    fail('証拠の保存上限です。照合・持出しが必要です。');
  if (event.kind === 'issuer') {
    const sequence = linuxInt(p.sequence);
    if (
      p.orderId !== w.orderId ||
      p.deviceRef !== w.deviceRef ||
      sequence <= w.issuer.sequence ||
      !['active', 'suspended', 'terminated', 'unknown'].includes(
        String(p.state),
      )
    )
      fail('利用権の順序・注文・端末が一致しません。');
    const validUntil = linuxInt(p.validUntil);
    if (
      validUntil > now + 86400000 ||
      (p.state === 'active' && validUntil <= now)
    )
      fail('利用権の確認期限を超えています。');
    const open = w.serviceWindows.find((window) => window.end === null);
    if (p.state === 'active' && w.serviceStartAt !== null) {
      if (open && w.issuer.validUntil < now) {
        open.end = w.issuer.validUntil;
        w.serviceWindows.push({ start: now, end: null });
      } else if (!open) w.serviceWindows.push({ start: now, end: null });
    } else if (open) open.end = Math.min(now, w.issuer.validUntil);
    w.issuer = {
      sequence,
      state: p.state as LinuxWorkspace['issuer']['state'],
      validUntil,
    };
    w.epoch++;
  } else if (event.kind === 'result') {
    const j =
      w.jobs.find((j) => j.id === p.jobId) ?? fail('仕事が見つかりません。');
    if (
      j.receiptId ||
      !j.claimId ||
      p.claimId !== j.claimId ||
      p.contractDigest !== w.contractDigest ||
      p.listingDigest !== j.listing.digest ||
      p.inputSha256 !== j.inputSha256
    )
      fail('実行の証拠が依頼と一致しません。');
    if (
      !['succeeded', 'cancelled', 'failed'].includes(String(p.outcome)) ||
      p.meter !== 'linux-wait4-child-cpu/1'
    )
      fail('実行結果と実測方法を確認してください。');
    const cpuMs = linuxInt(p.cpuMs, j.cpuLimitMs),
      durationMs = linuxInt(p.durationMs, 240000);
    j.cpuMs = cpuMs;
    j.computeMinor = priceCpu(w, cpuMs, j.period, j.id);
    const stopped = j.state === 'cancel_requested' || p.outcome !== 'succeeded';
    j.authorMinor = stopped ? 0 : j.listing.authorFeeMinor;
    if (j.computeMinor + j.authorMinor > j.reservedMinor)
      fail('実測料金が承認上限を超えています。');
    if (stopped) {
      j.run = cancelLinuxRun(j.run);
      j.run.stop = 'confirmed';
      j.state = 'cancelled';
    } else {
      j.run = finishLinuxRun(j.run, {
        text: linuxText(p.text, 32000),
        modelSha256: j.listing.model.sha256,
        durationMs,
      });
      j.state = 'review';
    }
    j.receiptId = event.id;
    j.leaseUntil = 0;
    // この決まりの後に終わった仕事の印。月締めは、この印のある仕事から、新しい率を当てる。
    j.feeRule = SKY_LINUX_FEE_RULE;
  } else if (event.kind === 'collection') {
    const invoice =
      w.invoices.find((i) => i.id === p.invoiceId) ??
      fail('請求書が見つかりません。');
    if (p.state === 'requested') {
      if (
        invoice.state !== 'open' ||
        p.amountMinor !== invoice.amountMinor ||
        p.currency !== 'USD'
      )
        fail('請求書の受付内容が一致しません。');
      if (!invoice.collectionRequestedAt) invoice.collectionRequestedAt = now;
      w.receipts.push({ id: event.id, digest });
      return w;
    }
    if (
      invoice.state !== 'open' ||
      p.amountMinor !== invoice.amountMinor ||
      p.currency !== 'USD' ||
      typeof p.providerInvoiceId !== 'string' ||
      !/^in_[A-Za-z0-9]+$/.test(p.providerInvoiceId)
    )
      fail('請求書の照合に失敗しました。');
    if (
      invoice.providerInvoiceId &&
      invoice.providerInvoiceId !== p.providerInvoiceId
    )
      fail('請求書の二重作成を拒否しました。');
    let url: string | null = null;
    if (p.collectionUrl) {
      if (typeof p.collectionUrl !== 'string')
        fail('請求書URLが一致しません。');
      const parsed = new URL(p.collectionUrl);
      if (
        parsed.protocol !== 'https:' ||
        parsed.hostname !== 'invoice.stripe.com' ||
        parsed.username ||
        parsed.password
      )
        fail('請求書URLが一致しません。');
      url = parsed.href;
    }
    invoice.providerInvoiceId = p.providerInvoiceId;
    invoice.collectionUrl = url;
  } else if (event.kind === 'payment') {
    const invoice =
      w.invoices.find((i) => i.id === p.invoiceId) ??
      fail('請求書が見つかりません。');
    const sequence = linuxInt(p.sequence);
    if (
      sequence <= invoice.paymentSequence ||
      p.amountMinor !== invoice.amountMinor ||
      p.currency !== 'USD' ||
      !['paid', 'reversed'].includes(String(p.state))
    )
      fail('入金の金額・通貨・順序が一致しません。');
    invoice.state = p.state as 'paid' | 'reversed';
    invoice.paymentSequence = sequence;
    invoice.paymentRef = linuxText(p.paymentRef);
    for (const a of invoice.allocations)
      a.recoveryRequired =
        invoice.state === 'reversed' && a.transferRef !== null;
    w.epoch++;
  } else if (event.kind === 'transfer') {
    const invoice =
      w.invoices.find((i) => i.id === p.invoiceId) ??
      fail('請求書が見つかりません。');
    const a =
      invoice.allocations.find((a) => a.creatorId === p.creatorId) ??
      fail('作者の精算が見つかりません。');
    // 送る額は、会社の取り分が 0% の分を除いた額（linuxTransferMinor）。この決まりの前の請求書では、payableMinor と同じ。
    const sendMinor = linuxTransferMinor(a);
    if (p.state === 'reversed') {
      if (
        invoice.state !== 'reversed' ||
        !a.transferRef ||
        p.transferRef !== a.transferRef ||
        p.amountMinor !== sendMinor ||
        p.currency !== 'USD'
      )
        fail('作者送金の取消と一致しません。');
      a.recoveryRequired = false;
    } else {
      // 新しく頼むのは、入金済みの時だけ。結果の記録は、入金が返金・異議になった後でも受ける
      // （送った物が帳簿に無いと、取り消せないため。W-noah-port-day-8）。
      if (
        !(invoice.state === 'paid' || (invoice.state === 'reversed' && p.state !== 'requested')) ||
        p.paymentRef !== invoice.paymentRef ||
        a.transferRef ||
        sendMinor <= 0 ||
        p.amountMinor !== sendMinor ||
        p.currency !== 'USD'
      )
        fail('入金確認と作者への送金が一致しません。');
      if (p.state === 'requested') {
        const renew = p.renewOf !== undefined;
        // 古い頼みの置き換えは、見た印と今の印が同じ時だけ（同時に来た 2 つのうち、1 つだけが通る）。
        if (
          renew &&
          (p.renewOf !== a.transferRequestedAt || !linuxTransferRenewable(a, now))
        )
          fail('古い送金の頼みを、まだ置き換えられません。提供元で照合してください。');
        if (renew || !a.transferRequestedAt) {
          a.transferRequestedAt = now;
          a.transferRequestId = event.id;
          a.transferKeyPeriod = linuxPeriod(now);
        }
      } else {
        if (!a.transferRequestedAt) fail('作者送金の受付記録がありません。');
        a.transferRef = linuxText(p.transferRef);
        a.recoveryRequired = invoice.state === 'reversed';
      }
    }
  } else fail('証拠の種類を確認してください。');
  w.receipts.push({ id: event.id, digest });
  return w;
}

export type LinuxEventKey = {
  id: string;
  role: LinuxEvent['kind'] | 'worker';
  publicKey: string;
  mode: 'sandbox' | 'live';
  ownerId?: string;
  workspaceId?: string;
};
export async function verifyLinuxEnvelope(
  value: unknown,
  keys: LinuxEventKey[],
  mode: 'sandbox' | 'live',
  now: number,
) {
  const v = value as { keyId: string; event: LinuxEvent; signature: string };
  const key = keys.find(
    (k) =>
      k.id === v?.keyId &&
      k.mode === mode &&
      (k.role === v?.event?.kind ||
        (k.role === 'worker' && v?.event?.kind === 'result')),
  );
  if (
    !key ||
    !Number.isSafeInteger(v.event.issuedAt) ||
    typeof v.signature !== 'string' ||
    !/^[A-Za-z0-9_-]{86}$/.test(v.signature)
  )
    fail('信頼できる証拠の署名が必要です。');
  if (
    key.role === 'worker' &&
    (!key.workspaceId || key.workspaceId !== v.event.workspaceId)
  )
    fail('実行環境と契約が一致しません。');
  const decode = (text: string) =>
    Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
      c.charCodeAt(0),
    );
  const cryptoKey = await crypto.subtle.importKey(
    'spki',
    decode(key.publicKey),
    'Ed25519',
    false,
    ['verify'],
  );
  const message = new TextEncoder().encode(
    `sky.linux-event-signature/1:${mode}:${JSON.stringify(v.event)}`,
  );
  if (
    !(await crypto.subtle.verify(
      'Ed25519',
      cryptoKey,
      decode(v.signature),
      message,
    )) ||
    Math.abs(v.event.issuedAt - now) > 300000
  )
    fail('証拠の署名または期限を確認できません。');
  return v.event;
}

export type LinuxWorkerRequest = {
  schema: 'sky.linux-worker-request/1';
  workspaceId: string;
  issuedAt: number;
  action: 'status' | 'claim' | 'heartbeat' | 'close-month' | 'setup-ready';
  jobId?: string;
  claimId?: string;
  period?: string;
  revision?: number;
  contractDigest?: string;
  setupChallenge?: string;
  probeSha256?: string;
};
export async function verifyLinuxWorker(
  value: unknown,
  keys: LinuxEventKey[],
  now: number,
) {
  const v = value as {
    keyId: string;
    request: LinuxWorkerRequest;
    signature: string;
  };
  const key = keys.find(
    (k) =>
      k.id === v?.keyId &&
      k.role === 'worker' &&
      k.mode === 'live' &&
      k.workspaceId === v?.request?.workspaceId &&
      k.ownerId,
  );
  if (
    !key ||
    v.request.schema !== 'sky.linux-worker-request/1' ||
    !Number.isSafeInteger(v.request.issuedAt) ||
    Math.abs(now - v.request.issuedAt) > 60000 ||
    !/^[A-Za-z0-9_-]{86}$/.test(v.signature)
  )
    fail('実行環境の認証を確認できません。');
  const decode = (s: string) =>
    Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
      c.charCodeAt(0),
    );
  const publicKey = await crypto.subtle.importKey(
    'spki',
    decode(key.publicKey),
    'Ed25519',
    false,
    ['verify'],
  );
  if (
    !(await crypto.subtle.verify(
      'Ed25519',
      publicKey,
      decode(v.signature),
      new TextEncoder().encode(
        `sky.linux-worker-request/1:live:${JSON.stringify(v.request)}`,
      ),
    ))
  )
    fail('実行環境の署名を確認できません。');
  return { ownerId: key.ownerId!, request: v.request };
}

export async function linuxRequestText(request: Request, maximum: number) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maximum) {
      await reader.cancel();
      throw new LinuxServiceError('入力が長すぎます。', 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
