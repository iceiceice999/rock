import { OWNER_SCOPE_HEADER, readOwnerScope } from './owner-intent.ts';
import { runEveAgents } from './noah-eve-agent-program.ts';
import { callBrowserPool } from './noah-compute-pool-embed.ts';

/* eslint-disable no-control-regex -- Public input rejects control characters by design. */

export const TELEGRAM_POOL_ENDPOINT = '/api/eve/telegram/device';
export const SHARED_POOL_ENDPOINT = '/api/noah/shared-compute/pool';
export const EVE_POOL_WORKLOAD = 'eve-agent-chain-v1';
export const CSV_POOL_AGENT = 'market:tool:rockstar-csv-cleanup';
export const CITE_POOL_AGENT = 'market:tool:mr-citations';
export const POOL_REPLY_LIMIT = 4_000;
export const POOL_SUBMISSION_UNKNOWN =
  '提出結果を確認できません。共有計算がすでに処理を始めている可能性があります。再提出はしません。「状態をもう一度確認」で同じ依頼番号を照合してください。Telegramで /cancel を送ると、結果の受け取りだけを止められ、共有計算そのものは止まりません。';

const REQUEST_TIMEOUT_MS = 15_000;
const TEXT_LIMIT_BYTES = 4_096;

export type TelegramPoolKind = 'csv' | 'cite';
export type TelegramPoolJob = {
  ticket: string;
  kind: TelegramPoolKind;
  source: string;
  requestId: string;
  submitted: boolean;
};

export type PoolLot = { agents: string[]; source: string };
export type PoolSubmission = {
  action: 'submit';
  requestId: string;
  workload: typeof EVE_POOL_WORKLOAD;
  lots: [PoolLot];
  consentVersion: string;
  acceptThirdParty: true;
  speed: 'normal';
  dataScope: 'public';
  placement: 'grid_allowed';
};

export type SharedPoolBoard = {
  open: boolean;
  accepting?: boolean;
  ownerScope?: string;
  jobConsentVersion?: string;
  points?: { total: number };
  jobs?: SharedPoolJob[];
  results?: SharedPoolResultLot[] | null;
};
export type SharedPoolJob = {
  id?: string;
  requestId?: string;
  workload?: string;
  status?: string;
  lots?: number;
  verifiedLots?: number;
  cost?: number;
  refunded?: number;
};
export type SharedPoolResultLot = {
  seq?: number;
  status?: string;
  result?: { text?: unknown } | null;
};
export type PoolEstimate = {
  lots: number;
  normal: { total: number; cost?: number; surcharge?: number };
};
export type PoolResult =
  | { state: 'pending'; status: string }
  | { state: 'unconfirmed'; reason: string }
  | { state: 'done'; reply: string }
  | { state: 'failed'; reason: string }
  | { state: 'unavailable'; reason: string };
export type PoolSubmissionReconciliation =
  | { state: 'accepted'; result: PoolResult }
  | { state: 'rejected'; reason: string }
  | { state: 'unknown'; reason: string };

export class EveTelegramPoolError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'EveTelegramPoolError';
    this.status = status;
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown, name: string, max = 256): string {
  if (
    typeof value !== 'string' ||
    value.length < 1 ||
    value.length > max ||
    /[\u0000-\u001f\u007f]/u.test(value)
  )
    throw new EveTelegramPoolError(`${name}を確認できませんでした。`);
  return value;
}

function publicSource(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > TEXT_LIMIT_BYTES ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value) ||
    /[\uD800-\uDFFF]/u.test(value) ||
    new TextEncoder().encode(value).length > TEXT_LIMIT_BYTES
  )
    throw new EveTelegramPoolError(
      '依頼本文の長さまたは文字を確認できませんでした。',
    );
  return value;
}

function owner(value: string): string {
  if (!readOwnerScope(value))
    throw new EveTelegramPoolError('本人確認の状態を確認できませんでした。');
  return value;
}

function version(value: string): string {
  return text(value, '連携の版', 128);
}

function readKind(value: unknown): TelegramPoolKind {
  if (value === 'csv' || value === 'cite') return value;
  throw new EveTelegramPoolError('共有計算で対応していない依頼です。');
}

export function readTelegramPoolJob(value: unknown): TelegramPoolJob | null {
  const input = record(value);
  if (!input)
    throw new EveTelegramPoolError('共有計算の依頼を読み取れませんでした。');
  if (input.job === null) return null;
  const job = record(input.job);
  if (!job)
    throw new EveTelegramPoolError(
      '共有計算の依頼の形を確認できませんでした。',
    );
  return {
    ticket: text(job.ticket, '依頼番号', 256),
    kind: readKind(job.kind),
    source: publicSource(job.source),
    requestId: text(job.requestId, '計算依頼番号', 200),
    submitted: job.submitted === true,
  };
}

function recipe(job: TelegramPoolJob): PoolLot {
  return {
    agents: [job.kind === 'csv' ? CSV_POOL_AGENT : CITE_POOL_AGENT],
    source: job.source,
  };
}

export function poolLot(job: TelegramPoolJob): PoolLot {
  return recipe(job);
}

function checkScope(data: Record<string, unknown>, expected: string) {
  if (data.ownerScope !== undefined && data.ownerScope !== expected)
    throw new EveTelegramPoolError(
      '本人確認の状態が変わりました。画面を開き直してください。',
      409,
    );
}

function errorText(data: unknown, fallback: string) {
  const input = record(data);
  return typeof input?.error === 'string' && input.error.length <= 500
    ? input.error
    : fallback;
}

function responseStatus(error: unknown): number | null {
  const input = record(error);
  return typeof input?.status === 'number' && Number.isInteger(input.status)
    ? input.status
    : null;
}

function definitiveSubmissionRejection(error: unknown) {
  const status = responseStatus(error);
  return status !== null && status >= 400 && status < 500 && status !== 408;
}

async function jsonResponse(
  response: Response,
): Promise<Record<string, unknown>> {
  const data = await response.json().catch(() => null);
  const input = record(data);
  if (!response.ok || !input)
    throw new EveTelegramPoolError(
      errorText(data, '共有計算の操作を完了できませんでした。'),
      response.status,
    );
  return input;
}

async function telegramPost(
  ownerScope: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
) {
  const expected = owner(ownerScope);
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(TELEGRAM_POOL_ENDPOINT, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: {
      'Content-Type': 'application/json',
      [OWNER_SCOPE_HEADER]: expected,
    },
    body: JSON.stringify(body),
  });
  const data = await jsonResponse(response);
  checkScope(data, expected);
  return data;
}

export async function readTelegramPool(
  ownerScope: string,
  linkedVersion: string,
  signal?: AbortSignal,
) {
  return readTelegramPoolJob(
    await telegramPost(
      ownerScope,
      { action: 'poolRead', version: version(linkedVersion) },
      signal,
    ),
  );
}

function requireOk(data: Record<string, unknown>) {
  if (data.ok !== true)
    throw new EveTelegramPoolError('共有計算の操作を確認できませんでした.');
}

export async function startTelegramPool(
  ownerScope: string,
  linkedVersion: string,
  ticket: string,
  signal?: AbortSignal,
) {
  const data = await telegramPost(
    ownerScope,
    {
      action: 'poolStart',
      version: version(linkedVersion),
      ticket: text(ticket, '依頼番号'),
    },
    signal,
  );
  requireOk(data);
}

export async function finishTelegramPool(
  ownerScope: string,
  linkedVersion: string,
  ticket: string,
  reply: string,
  signal?: AbortSignal,
) {
  if (
    typeof reply !== 'string' ||
    !reply.trim() ||
    reply.length > POOL_REPLY_LIMIT
  )
    throw new EveTelegramPoolError(
      '検収済みの返事がTelegramの上限を超えています。',
    );
  const data = await telegramPost(
    ownerScope,
    {
      action: 'poolFinish',
      version: version(linkedVersion),
      ticket: text(ticket, '依頼番号'),
      reply,
    },
    signal,
  );
  requireOk(data);
}

export async function failTelegramPool(
  ownerScope: string,
  linkedVersion: string,
  ticket: string,
  signal?: AbortSignal,
) {
  const data = await telegramPost(
    ownerScope,
    {
      action: 'poolFail',
      version: version(linkedVersion),
      ticket: text(ticket, '依頼番号'),
    },
    signal,
  );
  requireOk(data);
}

/** Run only the shipped, side-effect-free Eve program in this browser. No poolStart is sent. */
export function runTelegramPoolLocally(job: TelegramPoolJob): string {
  const result = runEveAgents({
    agents: [job.kind === 'csv' ? CSV_POOL_AGENT : CITE_POOL_AGENT],
    source: job.source,
  });
  if (
    !result ||
    typeof result.text !== 'string' ||
    !result.text.trim() ||
    result.text.length > POOL_REPLY_LIMIT
  )
    throw new EveTelegramPoolError(
      'このブラウザで作った結果をTelegramの上限に収められませんでした。',
    );
  return result.text;
}

export async function finishTelegramPoolLocally(
  ownerScope: string,
  linkedVersion: string,
  ticket: string,
  reply: string,
  signal?: AbortSignal,
) {
  if (
    typeof reply !== 'string' ||
    !reply.trim() ||
    reply.length > POOL_REPLY_LIMIT
  )
    throw new EveTelegramPoolError(
      'このブラウザで作った返事がTelegramの上限を超えています。',
    );
  const data = await telegramPost(
    ownerScope,
    {
      action: 'poolLocalFinish',
      version: version(linkedVersion),
      ticket: text(ticket, '依頼番号'),
      reply,
    },
    signal,
  );
  requireOk(data);
}

function readSharedPoolData(data: unknown, expected: string): SharedPoolBoard {
  const input = record(data);
  if (!input || typeof input.open !== 'boolean')
    throw new EveTelegramPoolError(
      'みんなの計算の状態を読み取れませんでした。',
    );
  checkScope(input, expected);
  if (input.open && input.ownerScope !== expected)
    throw new EveTelegramPoolError(
      '本人確認の状態が変わりました。画面を開き直してください。',
      409,
    );
  return input as SharedPoolBoard;
}

export async function readSharedPool(
  ownerScope: string,
  signal?: AbortSignal,
): Promise<SharedPoolBoard> {
  const expected = owner(ownerScope);
  const data = await callBrowserPool<unknown>(null, null, signal);
  return readSharedPoolData(data, expected);
}

export async function estimateTelegramPool(
  ownerScope: string,
  job: TelegramPoolJob,
  signal?: AbortSignal,
): Promise<PoolEstimate> {
  const expected = owner(ownerScope);
  const data = await callBrowserPool<unknown>(
    expected,
    {
      action: 'estimate',
      workload: EVE_POOL_WORKLOAD,
      lots: [recipe(job)],
      dataScope: 'public',
      placement: 'grid_allowed',
    },
    signal,
  );
  const input = record(data),
    normal = record(input?.normal);
  if (
    !input ||
    !normal ||
    typeof input.lots !== 'number' ||
    !Number.isSafeInteger(input.lots) ||
    input.lots !== 1 ||
    typeof normal.total !== 'number' ||
    !Number.isSafeInteger(normal.total) ||
    normal.total < 0
  )
    throw new EveTelegramPoolError('共有計算の費用を確認できませんでした。');
  return { lots: input.lots, normal: normal as PoolEstimate['normal'] };
}

export async function submitTelegramPool(
  ownerScope: string,
  job: TelegramPoolJob,
  consentVersion: string,
  signal?: AbortSignal,
) {
  const expected = owner(ownerScope);
  const consent = text(consentVersion, '共有計算の同意版', 200);
  const body: PoolSubmission = {
    action: 'submit',
    requestId: text(job.requestId, '計算依頼番号', 200),
    workload: EVE_POOL_WORKLOAD,
    lots: [recipe(job)],
    consentVersion: consent,
    acceptThirdParty: true,
    speed: 'normal',
    dataScope: 'public',
    placement: 'grid_allowed',
  };
  return callBrowserPool<Record<string, unknown>>(expected, body, signal);
}

function readJob(
  data: SharedPoolBoard,
  requestId: string,
): SharedPoolJob | null {
  return (
    (data.jobs ?? []).find((job) => job && job.requestId === requestId) ?? null
  );
}

function readReply(data: SharedPoolBoard): string | null {
  const lots = data.results;
  if (
    !Array.isArray(lots) ||
    !lots.length ||
    lots.some((lot) => lot.status !== 'verified')
  )
    return null;
  const texts = lots.map((lot) => {
    const result = record(lot.result);
    return typeof result?.text === 'string' && result.text.trim()
      ? result.text
      : null;
  });
  if (texts.some((value) => value === null)) return null;
  const reply = (texts as string[]).join('\n\n');
  return reply.length <= POOL_REPLY_LIMIT ? reply : null;
}

export async function readTelegramPoolResult(
  ownerScope: string,
  requestId: string,
  signal?: AbortSignal,
): Promise<PoolResult> {
  const expected = owner(ownerScope);
  const id = text(requestId, '計算依頼番号', 200);
  let data: SharedPoolBoard;
  try {
    data = readSharedPoolData(
      await callBrowserPool<unknown>(
        null,
        null,
        signal,
        `?requestId=${encodeURIComponent(id)}`,
      ),
      expected,
    );
  } catch (error) {
    if (error instanceof EveTelegramPoolError && error.status === 503)
      return { state: 'unavailable', reason: error.message };
    throw error;
  }
  if (!data.open)
    return {
      state: 'unavailable',
      reason: 'みんなの計算は現在利用できません。',
    };
  const job = readJob(data, id);
  if (!job)
    return {
      state: 'unconfirmed',
      reason: '同じ依頼番号の共有計算を確認できませんでした。',
    };
  if (job.status === 'done') {
    const reply = readReply(data);
    return reply === null
      ? { state: 'failed', reason: '検収済みの結果を読み取れませんでした。' }
      : { state: 'done', reply };
  }
  if (
    job.status === 'failed' ||
    job.status === 'cancelled' ||
    job.status === 'expired'
  )
    return {
      state: 'failed',
      reason: '共有計算の依頼が完了できませんでした。',
    };
  return { state: 'pending', status: job.status ?? '計算中' };
}

/** Reconcile a failed submit by requestId. This never submits again. */
export async function reconcileTelegramPoolSubmission(
  ownerScope: string,
  job: TelegramPoolJob,
  submissionError: unknown,
  signal?: AbortSignal,
): Promise<PoolSubmissionReconciliation> {
  try {
    const result = await readTelegramPoolResult(
      ownerScope,
      job.requestId,
      signal,
    );
    if (result.state === 'unconfirmed')
      return definitiveSubmissionRejection(submissionError)
        ? {
            state: 'rejected',
            reason: '共有計算には受理されませんでした。',
          }
        : { state: 'unknown', reason: POOL_SUBMISSION_UNKNOWN };
    if (result.state === 'unavailable')
      return { state: 'unknown', reason: POOL_SUBMISSION_UNKNOWN };
    return { state: 'accepted', result };
  } catch {
    return { state: 'unknown', reason: POOL_SUBMISSION_UNKNOWN };
  }
}

/* eslint-enable no-control-regex */
