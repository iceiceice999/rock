import { NoahAgentError, noahUploadId } from './noah-agent-upload.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';
import { isPoolSpeed, poolAdmits, type PoolConfig, type PoolSpeed } from './noah-compute-pool-config.ts';
import {
  POOL_DEVICE_KINDS,
  POOL_HOST_CONSENT,
  POOL_JOB_CONSENT,
  createComputePoolStore,
  type ComputePoolStore,
  type PoolDeviceKind,
} from './noah-compute-pool-store.ts';
import { isPoolTokenHash } from './noah-compute-pool-pair.ts';
import {
  SHARED_WORKLOAD_SHA256,
  SHARED_WORKLOAD_VERSION,
} from './noah-shared-workload.ts';

// HTTP surface of the shared compute pool: /api/noah/shared-compute/pool
// - a signed-in person: status, join/leave with a device, request work, gifts, tank
// - a joined device (id + one-time token): status, claim, heartbeat, release, complete
// The existing "shared compute" delegation setting governs both: pausing or denying it in
// "登録情報と任せる範囲" stops new assignments and new requests here as well.

const ACCOUNT_BODY = 1_100_000;
const respond = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      Vary: 'Cookie, Authorization',
      'X-Content-Type-Options': 'nosniff',
    },
  });
const inputError = () => new NoahAgentError('依頼の形式を確認してください。');
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw inputError();
  return value as Record<string, unknown>;
}
function keys(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some((key) => !allowed.includes(key)))
    throw inputError();
}
function leaseId(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{32}$/.test(value))
    throw inputError();
  return value;
}
function consent(input: Record<string, unknown>, version: string) {
  if (input.consentVersion !== version || input.acceptThirdParty !== true)
    throw new NoahAgentError(
      '第三者の参加端末での処理に明示的な同意が必要です。',
      403,
    );
}
/**
 * Only public input may go to other people's devices (design 9.2): keys, signed-in sessions and
 * a person's own material never do, at any speed. A request may state its scope and placement;
 * anything other than `public` and `grid_allowed` is refused. Unstated means the public input
 * the person consented to send.
 */
function publicOnly(input: Record<string, unknown>) {
  if (
    (input.dataScope !== undefined && input.dataScope !== 'public') ||
    (input.placement !== undefined && input.placement !== 'grid_allowed')
  )
    throw new NoahAgentError(
      'ほかの人の端末へ送れるのは、公開してよい入力だけです。鍵・ログインした状態・本人だけの資料は送れません。',
      403,
    );
}
function speedOf(input: Record<string, unknown>): PoolSpeed {
  if (input.speed === undefined) return 'normal';
  if (!isPoolSpeed(input.speed)) throw inputError();
  return input.speed;
}
async function body(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw inputError();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > ACCOUNT_BODY) {
      await reader.cancel();
      throw new NoahAgentError(
        '1回に送れる大きさ（約1MB）を超えています。ロットを分けて依頼してください。',
        413,
      );
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of chunks) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return record(
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
  );
}

export function createComputePoolApi(deps: {
  db: Pick<D1Database, 'prepare' | 'batch'>;
  config: PoolConfig | null;
  authenticate: (request: Request) => Promise<string>;
  authorize: (
    owner: string,
    target: string,
    action: string,
    digest: string,
    confirmed: boolean,
  ) => Promise<number>;
  /** The month's base points of this person, when a plan or line entitles them to some. */
  monthlyBase?: (
    owner: string,
    now: number,
  ) => Promise<{ ref: string; amount: number; expiresAt: number } | null>;
  now?: () => number;
  random?: () => number;
  /** Unexpected failures are answered with 503 and handed here for logging. */
  report?: (error: unknown) => void;
  /** A prepared store (tests). By default one is made from `db` and `config`. */
  store?: ComputePoolStore | null;
  /** Whether this signed-in person holds the Noah eSIM entitlement. Express needs it; absent = no. */
  expressEntitled?: (user: string, now: number) => Promise<boolean>;
}) {
  const random = deps.random ?? Math.random;
  const store =
    deps.store ??
    (deps.config
      ? createComputePoolStore(deps.db, deps.config, random)
      : null);
  async function account(request: Request, write = false) {
    const user = await deps.authenticate(request);
    if (!user || user.startsWith('noah-browser:')) throw Error('UNAUTHORIZED');
    const owner = await ownerScopeFor(user);
    if (write && request.headers.get(OWNER_SCOPE_HEADER) !== owner)
      throw new NoahAgentError(
        'アカウントを確認し、画面を開き直してください。',
        409,
      );
    return { user, owner };
  }
  const delegated = (user: string, action: 'connect' | 'run') =>
    deps.authorize(
      user,
      SHARED_WORKLOAD_VERSION,
      action,
      SHARED_WORKLOAD_SHA256,
      true,
    );

  /** Unreadable counts as no. */
  async function expressEntitled(user: string, now: number) {
    try {
      return (await deps.expressEntitled?.(user, now)) === true;
    } catch {
      return false;
    }
  }

  return async (request: Request) => {
    try {
      const clock = deps.now ?? Date.now;
      if (request.method === 'GET' && new URL(request.url).searchParams.get('view') === 'summary') {
        const { config } = deps;
        if (!store || !config?.accepting) return respond({ open: false });
        const { owner } = await account(request);
        if (!poolAdmits(config, owner)) return respond({ open: false });
        return respond({ open: true, ...(await store.summary(owner, clock())) });
      }
      if (!store)
        return respond(
          { open: false, error: 'みんなの計算は準備中です。' },
          request.method === 'GET' ? 200 : 503,
        );
      if (request.method === 'GET') {
        const { owner, user } = await account(request);
        const query = new URL(request.url).searchParams.get('requestId');
        const requestId = query === null ? undefined : noahUploadId(query);
        const now = clock();
        await store.welcome(
          owner,
          now,
          (await deps.monthlyBase?.(owner, now)) ?? null,
        );
        await store.sweep(now);
        const status = await store.status(owner, now, requestId);
        return respond({
          open: true,
          ownerScope: owner,
          hostConsentVersion: POOL_HOST_CONSENT,
          jobConsentVersion: POOL_JOB_CONSENT,
          ...status,
          // The screen lets only a person with the eSIM press express. The request is checked again.
          ...(status.express
            ? { express: { ...status.express, entitled: await expressEntitled(user, now) } }
            : {}),
        });
      }
      if (request.method !== 'POST')
        return respond({ error: 'この操作は利用できません。' }, 405);
      const origin = request.headers.get('origin');
      if (
        (origin !== null && origin !== new URL(request.url).origin) ||
        request.headers.get('sec-fetch-site') === 'cross-site'
      )
        throw Error('ORIGIN');
      if (
        request.headers.get('content-type')?.split(';')[0].trim() !==
        'application/json'
      )
        return respond({ error: 'JSONで送信してください。' }, 415);
      const input = await body(request);
      const action = input.action;
      const now = clock();

      // ---- a joined device ----
      if (
        action === 'status' ||
        action === 'claim' ||
        action === 'heartbeat' ||
        action === 'release' ||
        action === 'complete'
      ) {
        const device = await store.authenticateDevice(
          noahUploadId(input.deviceId),
          noahUploadId(input.deviceToken),
        );
        const base = ['action', 'deviceId', 'deviceToken'];
        if (action === 'status') {
          keys(input, base);
          return respond(await store.deviceStatus(device, now));
        }
        if (action === 'claim') {
          keys(input, [...base, 'max', 'workloads']);
          const max = input.max ?? 1;
          if (
            typeof max !== 'number' ||
            !Number.isInteger(max) ||
            max < 1 ||
            max > 16 ||
            !Array.isArray(input.workloads) ||
            input.workloads.length < 1 ||
            input.workloads.length > 16 ||
            !input.workloads.every(
              (w) => typeof w === 'string' && w.length <= 64,
            )
          )
            throw inputError();
          // Devices that ask for work also keep the pool's books moving.
          if (random() < 0.1) await store.sweep(now, 5);
          return respond(
            await store.claim(device, now, max, input.workloads as string[]),
          );
        }
        keys(input, [
          ...base,
          'runId',
          'leaseId',
          ...(action === 'complete' ? ['result', 'elapsedMs'] : []),
        ]);
        const run = leaseId(input.runId),
          lease = leaseId(input.leaseId);
        if (action === 'heartbeat')
          return respond(await store.heartbeat(device, run, lease, now));
        if (action === 'release')
          return respond(await store.release(device, run, lease, now));
        if (
          typeof input.elapsedMs !== 'number' ||
          !Number.isInteger(input.elapsedMs) ||
          input.elapsedMs < 0 ||
          input.elapsedMs > 10 * 60_000
        )
          throw inputError();
        return respond(
          await store.complete(
            device,
            run,
            lease,
            input.result,
            input.elapsedMs,
            now,
          ),
        );
      }

      // ---- a signed-in person ----
      if (origin === null) throw Error('ORIGIN');
      const { owner, user } = await account(request, true);
      switch (action) {
        case 'enroll': {
          keys(input, [
            'action',
            'deviceId',
            'kind',
            'consentVersion',
            'acceptThirdParty',
            'deviceTokenHash',
          ]);
          consent(input, POOL_HOST_CONSENT);
          if (!POOL_DEVICE_KINDS.includes(input.kind as PoolDeviceKind))
            throw inputError();
          // A computer registers with a hash of the token it made itself. The token never
          // reaches this server's answer, the phone, the QR code or a log.
          if (
            input.deviceTokenHash !== undefined &&
            (input.kind !== 'node' || !isPoolTokenHash(input.deviceTokenHash))
          )
            throw inputError();
          return respond(
            await store.enroll(
              owner,
              noahUploadId(input.deviceId),
              input.kind as PoolDeviceKind,
              await delegated(user, 'connect'),
              now,
              input.deviceTokenHash as string | undefined,
            ),
          );
        }
        case 'revoke':
          keys(input, ['action', 'deviceId']);
          return respond(
            await store.revoke(owner, noahUploadId(input.deviceId), now),
          );
        case 'estimate':
          keys(input, ['action', 'workload', 'lots', 'dataScope', 'placement']);
          publicOnly(input);
          return respond(await store.estimate(input.workload, input.lots));
        case 'submit': {
          keys(input, [
            'action',
            'requestId',
            'workload',
            'lots',
            'consentVersion',
            'acceptThirdParty',
            'speed',
            'dataScope',
            'placement',
          ]);
          consent(input, POOL_JOB_CONSENT);
          publicOnly(input);
          const speed = speedOf(input);
          if (speed !== 'normal') {
            if (!deps.config?.expressEnabled)
              throw new NoahAgentError('速い便は、いま受け付けていません。', 503);
            if (!(await expressEntitled(user, now)))
              throw new NoahAgentError(
                '速い便は、Noah用eSIMの利用権がある人だけが選べます。ふつうの速さなら依頼できます。',
                403,
              );
          }
          return respond(
            await store.submit(
              owner,
              noahUploadId(input.requestId),
              input.workload,
              input.lots,
              await delegated(user, 'run'),
              now,
              speed,
            ),
          );
        }
        case 'cancel':
          keys(input, ['action', 'jobId']);
          return respond(
            await store.cancel(owner, noahUploadId(input.jobId), now),
          );
        case 'giftCreate':
          keys(input, ['action', 'requestId', 'amount']);
          return respond(
            await store.ledger.giftCreate(
              owner,
              input.amount as number,
              noahUploadId(input.requestId),
              now,
            ),
          );
        case 'giftRedeem':
          keys(input, ['action', 'code']);
          return respond(await store.ledger.giftRedeem(owner, input.code, now));
        case 'giftCancel':
          keys(input, ['action', 'giftId']);
          return respond(
            await store.ledger.giftReturn(
              owner,
              noahUploadId(input.giftId),
              now,
            ),
          );
        case 'tankDeposit':
          keys(input, ['action', 'requestId', 'amount']);
          return respond(
            await store.ledger.tankDeposit(
              owner,
              input.amount as number,
              noahUploadId(input.requestId),
              now,
            ),
          );
        case 'tankWithdraw':
          keys(input, ['action', 'requestId', 'amount']);
          return respond(
            await store.ledger.tankWithdraw(
              owner,
              input.amount as number,
              noahUploadId(input.requestId),
              now,
            ),
          );
        default:
          throw inputError();
      }
    } catch (e) {
      if (e instanceof NoahAgentError)
        return respond({ error: e.message }, e.status);
      if (e instanceof SyntaxError || e instanceof TypeError)
        return respond({ error: '入力形式を確認してください。' }, 400);
      if (e instanceof Error && e.message === 'UNAUTHORIZED')
        return respond({ error: 'Noah用eSIMの接続を確認してください。' }, 401);
      if (e instanceof Error && e.message === 'ORIGIN')
        return respond({ error: 'Noahの画面から操作してください。' }, 403);
      deps.report?.(e);
      return respond({ error: '計算の受付状況を確認できませんでした。' }, 503);
    }
  };
}
