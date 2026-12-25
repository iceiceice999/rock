import { NoahAgentError, noahSha256 } from './noah-agent-upload.ts';
import {
  POOL_SYSTEM,
  jstDayKey,
  jstMonthEnd,
  jstMonthStart,
  poolAdmits,
  poolSpeedTerms,
  poolSurcharge,
  type PoolConfig,
  type PoolSpeed,
} from './noah-compute-pool-config.ts';
import { createPointsLedger, wholePoints } from './noah-compute-points.ts';
import { poolInputHoldsSecret } from './noah-compute-pool-secrets.ts';
import type { ExecutionPlacement } from './sky-company-order.ts';
import type { DataScope } from './sky-device-tiers.ts';
import {
  POOL_WORKLOAD_IDS,
  canonicalJson,
  poolHash,
  poolWorkload,
  prepareLot,
  prepareResult,
} from './noah-compute-pool-workloads.ts';

// Lot-based shared compute.
//
//   job  = one request, split into lots, paid from the requester's points (held in escrow)
//   lot  = one unit of input a device finishes within seconds
//   run  = one device's attempt at one lot (a short lease, then a result)
//
// A lot is accepted when enough runs by DIFFERENT owners agree. The server's own copy of
// the program is a referee only: on disagreement, when no second device arrives, for
// random spot checks, and for known-answer lots that test devices. It never replaces a
// device as the main computation: with no correct device result, a lot fails and the
// requester gets the points back.

export const POOL_HOST_CONSENT = 'pool-participant-v2';
export const POOL_JOB_CONSENT = 'pool-requester-v1';
export const POOL_DEVICE_KINDS = ['node', 'browser', 'android'] as const;
export type PoolDeviceKind = (typeof POOL_DEVICE_KINDS)[number];

type Database = Pick<D1Database, 'prepare' | 'batch'>;
type Bind = string | number | null;
export type PoolDevice = {
  id: string;
  tokenHash: string;
  ownerScope: string;
  kind: PoolDeviceKind;
  validStreak: number;
  canaryTotal: number;
  quarantinedUntil: number;
};
type ReturnedRun = {
  id: string;
  deviceId: string;
  owner: string;
  hash: string;
  finishedAt: number;
  streak: number;
};

const DAY = 86_400_000;
const CANARY_RETENTION_MS = 7 * DAY;
type CompanyDeadlineClass = 'now' | 'morning' | 'day';
type CompanyJobRequest = {
  requestId: string;
  workloadId: string;
  lots: unknown;
  placement: ExecutionPlacement;
  dataScope: DataScope;
  deadlineClass: CompanyDeadlineClass;
  now: number;
};
type Condition = { sql: string; bind: Bind[] };

function companyDeadline(kind: CompanyDeadlineClass, now: number, jobTtlMs: number) {
  if (kind === 'now') return now + jobTtlMs;
  if (kind === 'day') return now + DAY;
  if (kind !== 'morning')
    throw new NoahAgentError('会社の依頼の期限を確認してください。');
  // 07:00 JST is the candidate from task 180. At exactly 07:00, use the next day.
  const morning = Date.parse(`${jstDayKey(now)}T07:00:00+09:00`);
  return morning > now ? morning : morning + DAY;
}

/** Ratio from observed device times. A heartbeat or a lease is not eligibility time. */
export function poolUtilization(computingMs: number, eligibleMs: number) {
  if (
    !Number.isFinite(computingMs) || !Number.isFinite(eligibleMs) ||
    eligibleMs <= 0 || computingMs < 0 || computingMs > eligibleMs
  ) return null;
  return computingMs / eligibleMs;
}
const hash = (text: string) => noahSha256(new TextEncoder().encode(text));
const missingLease = () =>
  new NoahAgentError(
    'この割り当ては終了しました。端末の計算を停止してください。',
    409,
  );
const closed = () =>
  new NoahAgentError(
    'このアカウントでは、みんなの計算の受付をしていません。',
    403,
  );
const draining = (what: string) =>
  new NoahAgentError(
    `いまは${what}を止めています。開いている依頼は期限で終わり、残りの計算枠は戻ります。`,
    503,
  );
const FENCE = `NOT EXISTS (SELECT 1 FROM noah_compute_delegation_fences WHERE owner_scope=? AND action=? AND min_revision>?)`;
const ACTIVE_DEVICE = `EXISTS (SELECT 1 FROM noah_compute_devices WHERE id=? AND token_hash=? AND revoked_at IS NULL AND mode='pool')`;
const OPEN_JOB = `EXISTS (SELECT 1 FROM noah_compute_pool_jobs j WHERE j.id=? AND j.status='open' AND j.deadline>?)`;

export function createComputePoolStore(
  db: Database,
  config: PoolConfig,
  random: () => number = Math.random,
) {
  const ledger = createPointsLedger(db, config);
  const cohort = config.cohort;
  const q = (sql: string, ...bind: Bind[]) => db.prepare(sql).bind(...bind);
  const admit = (owner: string) => {
    if (!poolAdmits(config, owner)) throw closed();
  };
  const trusted = (streak: number) => streak >= config.trustAfter;
  // How often this instance ran the server's copy of a program: to referee real lots,
  // and to prepare known-answer test lots (for logs and tests).
  const counters = { references: 0, tests: 0 };

  // ---- joining ----
  /** One-time starter points and the month's base points. Each is recorded once. */
  async function welcome(
    owner: string,
    now: number,
    base: { ref: string; amount: number; expiresAt: number } | null,
  ) {
    admit(owner);
    if (config.starterPoints > 0)
      await ledger.grant({
        owner,
        amount: config.starterPoints,
        source: 'starter',
        ref: 'starter',
        giftable: false,
        expiresAt: now + config.starterDays * DAY,
        now,
      });
    if (base && base.amount > 0)
      await ledger.grant({
        owner,
        amount: base.amount,
        source: 'base',
        ref: base.ref,
        giftable: true,
        expiresAt: base.expiresAt,
        now,
      });
  }

  async function enroll(
    owner: string,
    deviceId: string,
    kind: PoolDeviceKind,
    revision: number,
    now: number,
    /** A computer that made its own token sends only the hash (design 2.4). */
    givenTokenHash?: string,
  ) {
    admit(owner);
    if (!config.accepting) throw draining('新しい端末の登録');
    const token = givenTokenHash === undefined ? crypto.randomUUID() : null,
      tokenHash = token === null ? givenTokenHash! : await hash(token);
    const [, enrolled] = await db.batch([
      // Free slots held by old consent versions and devices inactive past the idle limit.
      q(
        `UPDATE noah_compute_devices SET revoked_at=? WHERE owner_scope=? AND mode='pool' AND revoked_at IS NULL
        AND ((stripe_account=? AND consent_version<>?) OR
          (enrolled_at<? AND id<>? AND id IN (SELECT device_id FROM noah_compute_pool_hosts WHERE last_claim_at<?)))`,
        now,
        owner,
        cohort,
        POOL_HOST_CONSENT,
        now - config.idleDeviceMs,
        deviceId,
        now - config.idleDeviceMs,
      ),
      q(
        `INSERT INTO noah_compute_devices(id,owner_scope,token_hash,mode,stripe_account,consent_version,profile_revision,enrolled_at)
        SELECT ?,?,?,'pool',?,?,?,? WHERE ${FENCE}
        AND (SELECT count(*) FROM noah_compute_devices WHERE owner_scope=? AND revoked_at IS NULL)<?
        ON CONFLICT(id) DO UPDATE SET token_hash=excluded.token_hash,mode=excluded.mode,stripe_account=excluded.stripe_account,
          consent_version=excluded.consent_version,profile_revision=excluded.profile_revision,enrolled_at=excluded.enrolled_at,revoked_at=NULL
        WHERE owner_scope=excluded.owner_scope AND revoked_at IS NOT NULL`,
        deviceId,
        owner,
        tokenHash,
        cohort,
        POOL_HOST_CONSENT,
        revision,
        now,
        owner,
        'connect',
        revision,
        owner,
        config.maxDevices,
      ),
      // A returning device keeps its record, including a quarantine.
      q(
        `INSERT INTO noah_compute_pool_hosts(device_id,cohort,owner_scope,kind,created_at)
        SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM noah_compute_devices WHERE id=? AND token_hash=? AND revoked_at IS NULL)
        ON CONFLICT(device_id) DO UPDATE SET kind=excluded.kind WHERE owner_scope=excluded.owner_scope`,
        deviceId,
        cohort,
        owner,
        kind,
        now,
        deviceId,
        tokenHash,
      ),
    ]);
    if (!enrolled.meta.changes) {
      // The answer to a computer's registration can be lost: the same person sending the same
      // device and hash again is the same registration. Anything else is refused.
      if (
        givenTokenHash !== undefined &&
        (await q(
          `SELECT 1 FROM noah_compute_devices d JOIN noah_compute_pool_hosts h ON h.device_id=d.id
          WHERE d.id=? AND d.owner_scope=? AND d.token_hash=? AND d.revoked_at IS NULL AND d.mode='pool'
          AND d.stripe_account=? AND d.consent_version=?`,
          deviceId,
          owner,
          givenTokenHash,
          cohort,
          POOL_HOST_CONSENT,
        ).first())
      )
        return { ok: true as const };
      throw new NoahAgentError(
        '端末を追加できません。登録済みの端末の数と、任せる範囲の設定を確認してください。',
        409,
      );
    }
    return token === null ? { ok: true as const } : { deviceToken: token };
  }

  async function revoke(owner: string, deviceId: string, now: number) {
    const [device] = await db.batch([
      q(
        `UPDATE noah_compute_devices SET revoked_at=COALESCE(revoked_at,?) WHERE id=? AND owner_scope=? AND mode='pool'`,
        now,
        deviceId,
        owner,
      ),
      q(
        `UPDATE noah_compute_pool_runs SET status='released',finished_at=? WHERE device_id=? AND status='leased'
        AND EXISTS(SELECT 1 FROM noah_compute_devices WHERE id=? AND owner_scope=? AND revoked_at IS NOT NULL)`,
        now,
        deviceId,
        deviceId,
        owner,
      ),
    ]);
    if (!device.meta.changes)
      throw new NoahAgentError('端末が見つかりません。', 404);
    return { ok: true };
  }

  async function authenticateDevice(
    id: string,
    token: string,
  ): Promise<PoolDevice> {
    const tokenHash = await hash(token);
    const row = await q(
      `SELECT d.owner_scope AS ownerScope,h.kind,h.valid_streak AS validStreak,h.canary_total AS canaryTotal,
        h.quarantined_until AS quarantinedUntil
      FROM noah_compute_devices d JOIN noah_compute_pool_hosts h ON h.device_id=d.id
      WHERE d.id=? AND d.token_hash=? AND d.revoked_at IS NULL AND d.mode='pool' AND d.stripe_account=? AND d.consent_version=?`,
      id,
      tokenHash,
      cohort,
      POOL_HOST_CONSENT,
    ).first<Omit<PoolDevice, 'id' | 'tokenHash'>>();
    if (!row || !poolAdmits(config, row.ownerScope)) throw closed();
    return { id, tokenHash, ...row };
  }

  async function deviceStatus(device: PoolDevice, now: number) {
    const host = await q(
      `SELECT valid_total AS validTotal,invalid_total AS invalidTotal,
        quarantined_until AS quarantinedUntil,last_claim_at AS lastClaimAt
      FROM noah_compute_pool_hosts WHERE device_id=?`,
      device.id,
    ).first<{
      validTotal: number;
      invalidTotal: number;
      quarantinedUntil: number;
      lastClaimAt: number;
    }>();
    if (!host) throw closed();
    return { now, accepting: config.accepting, ...host };
  }

  // ---- requesting ----
  async function prepareJob(workloadId: unknown, rawLots: unknown) {
    const workload = poolWorkload(workloadId);
    if (
      !Array.isArray(rawLots) ||
      rawLots.length < 1 ||
      rawLots.length > config.maxLotsPerJob
    )
      throw new NoahAgentError(
        `1回の依頼は1〜${config.maxLotsPerJob}ロットにしてください。`,
      );
    const lots = rawLots.map((raw) => prepareLot(workload, raw));
    const cost = lots.reduce((sum, lot) => sum + lot.cost, 0);
    const inputHash = await poolHash({
      workload: workload.id,
      lots: lots.map((lot) => lot.input),
    });
    return { workload, lots, cost, inputHash };
  }

  /** R-06: nothing shaped like a key, a session or a passcode is handed to another person's device. */
  function withoutSecrets(lots: { input: unknown }[]) {
    if (lots.some((lot) => poolInputHoldsSecret(lot.input)))
      throw new NoahAgentError(
        '鍵・ログインした状態・暗証番号のような文字が入っています。ほかの人の端末へは送れません。その部分を消してから依頼してください。',
        403,
      );
  }

  async function existingJob(owner: string, requestId: string, inputHash: string, speed: PoolSpeed = 'normal') {
    // The speed columns exist only after migration 0098; they are read only while express is on.
    const express = config.expressEnabled;
    const job = await q(
      `SELECT id,cohort,input_hash AS inputHash,cost,lot_count AS lots${express ? ',speed,surcharge_bps AS surchargeBps' : ''}
      FROM noah_compute_pool_jobs WHERE owner_scope=? AND request_id=?`,
      owner,
      requestId,
    ).first<{ id: string; cohort: string; inputHash: string; cost: number; lots: number; speed?: PoolSpeed; surchargeBps?: number }>();
    if (!job) return null;
    if (
      job.inputHash !== inputHash ||
      (owner === POOL_SYSTEM.company && job.cohort !== cohort) ||
      (express && (job.speed ?? 'normal') !== speed)
    )
      throw new NoahAgentError('同じ依頼番号の内容を変更できません。', 409);
    if (!express || job.speed === 'normal' || job.speed === undefined)
      return { jobId: job.id, cost: job.cost, lots: job.lots };
    const reserve = await q(
      'SELECT COALESCE(SUM(cost*?/10000),0) AS n FROM noah_compute_pool_lots WHERE job_id=?',
      job.surchargeBps ?? 0,
      job.id,
    ).first<{ n: number }>();
    return { jobId: job.id, cost: job.cost, lots: job.lots, speed: job.speed, surcharge: reserve?.n ?? 0 };
  }

  /** The most the surcharge of a whole job can be: the sum of every lot's surcharge. */
  const surchargeReserve = (lots: { cost: number }[], surchargeBps: number) =>
    lots.reduce((sum, lot) => sum + poolSurcharge(lot.cost, surchargeBps), 0);

  /** Both queues reserve the same points and create the same escrow and lots. */
  async function writeJob({ owner, requestId, job, consentVersion, revision, now, deadline, guard, speed = 'normal' }: {
    owner: string; requestId: string; job: Awaited<ReturnType<typeof prepareJob>>;
    consentVersion: string; revision: number; now: number; deadline: number; guard: Condition; speed?: PoolSpeed;
  }) {
    const { workload, inputHash, cost: base, lots } = job;
    // An express job holds its base cost and its largest possible surcharge from the start.
    // What is not paid out is refunded when the job is settled.
    const { surchargeBps } = poolSpeedTerms(config, speed);
    const surcharge = surchargeReserve(lots, surchargeBps);
    const cost = base + surcharge;
    const withSpeed = config.expressEnabled && speed !== 'normal';
    const jobId = crypto.randomUUID(),
      opId = crypto.randomUUID();
    const rows = JSON.stringify(
      await Promise.all(
        lots.map(async (lot, seq) => ({
          seq,
          cost: lot.cost,
          input: canonicalJson(lot.input),
          hash: await poolHash(lot.input),
        })),
      ),
    );
    const funds = ledger.fundsCond(owner, cost, now);
    const [op] = await db.batch([
      ledger.opStatement(
        {
          id: opId,
          owner,
          kind: 'spend',
          amount: cost,
          ref: requestId,
          counterparty: jobId,
          now,
        },
        {
          sql: `${funds.sql} AND ${guard.sql}
            AND NOT EXISTS(SELECT 1 FROM noah_compute_pool_jobs WHERE owner_scope=? AND request_id=?)`,
          bind: [...funds.bind, ...guard.bind, owner, requestId],
        },
      ),
      ...ledger.debitStatements(opId, owner, cost, now),
      ...ledger.creditStatements(
        opId,
        ledger.escrowLot(`job:${jobId}`, cost, now),
      ),
      q(
        `INSERT INTO noah_compute_pool_jobs(id,cohort,owner_scope,request_id,workload,artifact_hash,input_hash,lot_count,cost,
          consent_version,profile_revision,created_at,deadline,status${withSpeed ? ',speed,surcharge_bps' : ''})
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,'open'${withSpeed ? ',?,?' : ''} WHERE EXISTS(SELECT 1 FROM noah_compute_point_ops WHERE id=?)`,
        jobId,
        cohort,
        owner,
        requestId,
        workload.id,
        workload.artifactSha256,
        inputHash,
        lots.length,
        base,
        consentVersion,
        revision,
        now,
        deadline,
        ...(withSpeed ? [speed, surchargeBps] : []),
        opId,
      ),
      q(
        `INSERT INTO noah_compute_pool_lots(job_id,seq,cost,input_json,input_hash,replication,status,created_at)
        SELECT ?,json_extract(value,'$.seq'),json_extract(value,'$.cost'),json_extract(value,'$.input'),
          json_extract(value,'$.hash'),?,'open',?
        FROM json_each(?) WHERE EXISTS(SELECT 1 FROM noah_compute_pool_jobs WHERE id=?)`,
        jobId,
        config.replication,
        now,
        rows,
        jobId,
      ),
    ]);
    if (op.meta.changes !== 1) return null;
    return withSpeed
      ? { jobId, cost: base, lots: lots.length, speed, surcharge }
      : { jobId, cost: base, lots: lots.length };
  }

  async function submit(
    owner: string,
    requestId: string,
    workloadId: unknown,
    rawLots: unknown,
    revision: number,
    now: number,
    speed: PoolSpeed = 'normal',
  ) {
    admit(owner);
    if (!config.accepting) throw draining('新しい依頼の受付');
    // Who may choose express (the eSIM entitlement) is checked by the API before this call.
    if (speed !== 'normal' && !config.expressEnabled) throw draining('速い便の受付');
    const job = await prepareJob(workloadId, rawLots);
    const { inputHash } = job;
    const cost = job.cost + surchargeReserve(job.lots, poolSpeedTerms(config, speed).surchargeBps);
    const prior = await existingJob(owner, requestId, inputHash, speed);
    if (prior) return prior;
    withoutSecrets(job.lots);
    const created = await writeJob({
      owner, requestId, job, consentVersion: POOL_JOB_CONSENT, revision, now, speed,
      deadline: now + config.jobTtlMs,
      guard: {
        sql: `${FENCE}
          AND (SELECT count(*) FROM noah_compute_pool_jobs WHERE owner_scope=? AND created_at>?)<?`,
        bind: [owner, 'run', revision, owner, now - 60_000, config.submitPerMinute],
      },
    });
    if (created) return created;
    const raced = await existingJob(owner, requestId, inputHash, speed);
    if (raced) return raced;
    if (
      !(await q(`SELECT 1 WHERE ${FENCE}`, owner, 'run', revision).first())
    )
      throw new NoahAgentError('委任の設定が更新されました。', 409);
    const have = await ledger.balance(owner, now);
    if (have.total < cost)
      throw new NoahAgentError(
        `計算枠が足りません（必要 ${cost}、残り ${have.total}）。端末を提供してためるか、おすそわけ・タンクを使えます。`,
        409,
      );
    throw new NoahAgentError('短時間の受付上限に達しました。', 429);
  }

  /** What a request would hold, before the person commits: normal n points, express at most m. */
  async function estimate(workloadId: unknown, rawLots: unknown) {
    const job = await prepareJob(workloadId, rawLots);
    const normal = { cost: job.cost, surcharge: 0, total: job.cost };
    if (!config.expressEnabled) return { lots: job.lots.length, normal };
    const of = (speed: PoolSpeed) => {
      const terms = poolSpeedTerms(config, speed);
      const surcharge = surchargeReserve(job.lots, terms.surchargeBps);
      return { cost: job.cost, surcharge, total: job.cost + surcharge, surchargeBps: terms.surchargeBps, width: terms.width };
    };
    return {
      lots: job.lots.length,
      normal,
      express: of('express'),
      expressWide: of('express-wide'),
      hedge: config.expressHedge,
    };
  }

  function companyAdmit() {
    if (!config.accepting || config.companyEnabled !== true)
      throw draining('会社の仕事の受付');
  }

  async function mintCompany(amount: number, ref: string, now: number) {
    companyAdmit();
    wholePoints(amount, 1, Number.MAX_SAFE_INTEGER);
    if (typeof ref !== 'string' || !ref.trim()) throw new NoahAgentError('会社の発行番号を確認してください。');
    const owner = POOL_SYSTEM.company;
    const id = crypto.randomUUID();
    const [op] = await db.batch([
      ledger.opStatement({ id, owner, kind: 'mint', amount, ref, now }, ledger.mintWithinDailyCap(amount, now, true)),
      ...ledger.creditStatements(id, {
        id: `company-mint:${id}`, owner, source: 'pool', amount, giftable: false, now,
        expiresAt: ledger.earnedLot(owner, amount, now).expiresAt,
      }),
    ]);
    if (op.meta.changes === 1) return { amount, already: false };
    const prior = await ledger.findOp(owner, 'mint', ref);
    if (prior?.amount === amount) return { amount, already: true };
    if (prior) throw new NoahAgentError('同じ発行番号の内容を変更できません。', 409);
    throw new NoahAgentError('会社の計算枠の発行上限に達しました。', 429);
  }

  const waitingLotsSql = `FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id
    WHERE j.cohort=? AND j.canary=0 AND j.status='open' AND j.deadline>? AND l.status='open'`;

  async function submitCompany({ requestId, workloadId, lots, placement, dataScope, deadlineClass, now }: CompanyJobRequest) {
    companyAdmit();
    if (placement?.placement !== 'grid_allowed' || dataScope !== 'public')
      throw new NoahAgentError('会社の管理外に出せる公開入力だけを参加端末へ配れます。');
    if (typeof requestId !== 'string' || !requestId.trim()) throw new NoahAgentError('会社の依頼番号を確認してください。');
    const owner = POOL_SYSTEM.company;
    const deadline = companyDeadline(deadlineClass, now, config.jobTtlMs);
    const job = await prepareJob(workloadId, lots);
    const prior = await existingJob(owner, requestId, job.inputHash);
    if (prior) return { ...prior, already: true };
    withoutSecrets(job.lots);
    const created = await writeJob({
      owner, requestId, job, consentVersion: 'company-v1', revision: 0, now, deadline,
      guard: {
        sql: `(SELECT count(*) ${waitingLotsSql} AND j.owner_scope=?)+?<=?`,
        bind: [cohort, now, owner, job.lots.length, config.companyBacklogMax],
      },
    });
    if (created) return { ...created, already: false };
    const raced = await existingJob(owner, requestId, job.inputHash);
    if (raced) return { ...raced, already: true };
    if ((await ledger.balance(owner, now)).total < job.cost)
      throw new NoahAgentError('会社の計算枠が足りません。', 409);
    throw new NoahAgentError('会社の仕事の待ち行列の上限に達しました。', 429);
  }

  /** Close the books of a finished job: unverified lots fail and their points go back. */
  async function settle(jobId: string, now: number) {
    const job = await q(
      `SELECT j.owner_scope AS owner,j.status,j.settled,j.canary,
        (SELECT remaining FROM noah_compute_point_lots WHERE id=?) AS held,
        (SELECT o.id FROM noah_compute_point_ops o WHERE o.cohort=j.cohort AND o.owner_scope=j.owner_scope AND o.kind='spend' AND o.ref=j.request_id) AS spendOp
      FROM noah_compute_pool_jobs j WHERE j.id=? AND j.cohort=?`,
      `job:${jobId}`,
      jobId,
      cohort,
    ).first<{
      owner: string;
      status: string;
      settled: number;
      canary: number;
      held: number | null;
      spendOp: string | null;
    }>();
    if (!job || job.settled || job.status === 'open') return;
    const held = job.held ?? 0;
    const escrow = `job:${jobId}`;
    const statements = [
      q(
        `UPDATE noah_compute_pool_jobs SET settled=1 WHERE id=? AND settled=0 AND status<>'open'
        AND COALESCE((SELECT remaining FROM noah_compute_point_lots WHERE id=?),0)=?`,
        jobId,
        escrow,
        held,
      ),
    ];
    if (held > 0) {
      // The refund keeps the latest expiry of the points that paid for the job. When the
      // pool could not finish the work, it is usable for at least 7 more days.
      const origin = await q(
        `SELECT COALESCE(MAX(l.expires_at),0) AS expiresAt,COALESCE(MIN(l.giftable),0) AS giftable
        FROM noah_compute_point_entries e JOIN noah_compute_point_lots l ON l.id=e.lot_id
        WHERE e.op_id=? AND e.delta<0`,
        job.spendOp,
      ).first<{ expiresAt: number; giftable: number }>();
      const grace = job.status === 'cancelled' ? 0 : now + 7 * DAY;
      const opId = crypto.randomUUID();
      statements.push(
        ledger.opStatement(
          {
            id: opId,
            owner: job.owner,
            kind: 'refund',
            amount: held,
            ref: jobId,
            now,
          },
          {
            sql: `EXISTS(SELECT 1 FROM noah_compute_pool_jobs WHERE id=? AND settled=1)
              AND (SELECT remaining FROM noah_compute_point_lots WHERE id=?)=?`,
            bind: [jobId, escrow, held],
          },
        ),
        ...ledger.debitLotStatements(opId, escrow, held),
        ...ledger.creditStatements(opId, {
          id: `refund:${jobId}`,
          owner: job.owner,
          source: 'refund',
          amount: held,
          giftable: !!origin?.giftable,
          expiresAt: Math.max(origin?.expiresAt ?? 0, grace),
          now,
        }),
      );
    }
    if (job.canary)
      // A device that walked away from its test lot let a lease lapse.
      statements.push(
        q(
          `UPDATE noah_compute_pool_hosts SET lapsed_total=lapsed_total+1 WHERE device_id IN (
            SELECT device_id FROM noah_compute_pool_runs WHERE job_id=? AND status='leased')
          AND EXISTS(SELECT 1 FROM noah_compute_pool_jobs WHERE id=? AND settled=1)`,
          jobId,
          jobId,
        ),
      );
    statements.push(
      q(
        `UPDATE noah_compute_pool_lots SET status='failed',input_json=NULL WHERE job_id=? AND status='open'
        AND EXISTS(SELECT 1 FROM noah_compute_pool_jobs WHERE id=? AND settled=1)`,
        jobId,
        jobId,
      ),
      q(
        `UPDATE noah_compute_pool_runs SET status='expired',finished_at=COALESCE(finished_at,?),result_json=NULL
        WHERE job_id=? AND status IN ('leased','returned')
        AND EXISTS(SELECT 1 FROM noah_compute_pool_jobs WHERE id=? AND settled=1)`,
        now,
        jobId,
        jobId,
      ),
    );
    await db.batch(statements);
  }

  async function cancel(owner: string, jobId: string, now: number) {
    const result = await q(
      `UPDATE noah_compute_pool_jobs SET status='cancelled',finished_at=? WHERE id=? AND owner_scope=? AND cohort=? AND status='open'`,
      now,
      jobId,
      owner,
      cohort,
    ).run();
    if (!result.meta.changes) {
      const job = await q(
        'SELECT status FROM noah_compute_pool_jobs WHERE id=? AND owner_scope=? AND cohort=?',
        jobId,
        owner,
        cohort,
      ).first<{ status: string }>();
      if (job?.status !== 'cancelled')
        throw new NoahAgentError('取り消せる依頼が見つかりません。', 404);
    }
    await settle(jobId, now);
    return { ok: true };
  }

  // ---- providing ----
  /** A lot with a known answer, handed to one device to check that it computes honestly. */
  async function leaseCanary(device: PoolDevice, now: number) {
    const workload = poolWorkload(
      POOL_WORKLOAD_IDS[Math.floor(random() * POOL_WORKLOAD_IDS.length)],
    );
    const { input, cost } = prepareLot(
      workload,
      workload.sample(Math.floor(random() * 0x7fffffff)),
    );
    counters.tests++;
    const expected = await poolHash(workload.reference(input));
    const jobId = crypto.randomUUID(),
      runId = crypto.randomUUID().replaceAll('-', ''),
      leaseId = crypto.randomUUID().replaceAll('-', '');
    const inputHash = await poolHash(input);
    const until = now + config.leaseMs;
    const [, , lease] = await db.batch([
      q(
        `INSERT INTO noah_compute_pool_jobs(id,cohort,owner_scope,request_id,workload,artifact_hash,input_hash,lot_count,cost,
          consent_version,profile_revision,canary,created_at,deadline,status)
        SELECT ?,?,?,?,?,?,?,1,0,?,0,1,?,?,'open' WHERE ${ACTIVE_DEVICE}`,
        jobId,
        cohort,
        POOL_SYSTEM.canary,
        jobId,
        workload.id,
        workload.artifactSha256,
        inputHash,
        POOL_JOB_CONSENT,
        now,
        until,
        device.id,
        device.tokenHash,
      ),
      q(
        `INSERT INTO noah_compute_pool_lots(job_id,seq,cost,input_json,input_hash,replication,status,expected_hash,created_at)
        SELECT ?,0,?,?,?,1,'open',?,? WHERE EXISTS(SELECT 1 FROM noah_compute_pool_jobs WHERE id=?)`,
        jobId,
        cost,
        canonicalJson(input),
        inputHash,
        expected,
        now,
        jobId,
      ),
      q(
        `INSERT INTO noah_compute_pool_runs(id,job_id,seq,device_id,owner_scope,lease_id,leased_at,lease_until,status)
        SELECT ?,?,0,?,?,?,?,?,'leased' WHERE EXISTS(SELECT 1 FROM noah_compute_pool_lots WHERE job_id=? AND seq=0)`,
        runId,
        jobId,
        device.id,
        device.ownerScope,
        leaseId,
        now,
        until,
        jobId,
      ),
    ]);
    if (!lease.meta.changes) return null;
    return {
      runId,
      leaseId,
      workload: workload.id,
      artifactSha256: workload.artifactSha256,
      input,
      expiresAt: until,
      lotMs: workload.lotMs,
    };
  }

  /** Up to a fifth shorter (候補), fixed per device, so waiting devices do not all ask at once.
   * Never longer: the device program caps its wait at 60 seconds, which would undo the spread. */
  const spread = (device: PoolDevice, ms: number) =>
    ms - (parseInt(device.tokenHash.slice(0, 8), 16) % (Math.floor(ms / 5) + 1));

  async function claim(
    device: PoolDevice,
    now: number,
    max: number,
    workloads: readonly string[],
  ) {
    const supported = POOL_WORKLOAD_IDS.filter((id) => workloads.includes(id));
    // `now` lets a device measure lease time against the server's clock, not its own.
    if (device.quarantinedUntil > now)
      return {
        leases: [],
        retryAfterMs: Math.min(device.quarantinedUntil - now, 10 * 60_000),
        quarantinedUntil: device.quarantinedUntil,
        now,
      };
    if (!supported.length) return { leases: [], retryAfterMs: spread(device, 60_000), now };
    // Draining: leases already handed out may still finish, but nothing new is given.
    if (!config.accepting)
      return { leases: [], retryAfterMs: spread(device, 10 * 60_000), now, closing: true };
    const seen = q(
      'UPDATE noah_compute_pool_hosts SET last_claim_at=? WHERE device_id=?',
      now,
      device.id,
    );
    // A device first proves itself on known-answer lots. Until then it gets nothing else.
    if (device.canaryTotal < config.newHostCanaries) {
      const lease = await leaseCanary(device, now);
      await seen.run();
      return { leases: lease ? [lease] : [], retryAfterMs: spread(device, 2_000), now };
    }
    const limit = Math.max(1, Math.min(max, config.claimMax));
    const marks = supported.map(() => '?').join(',');
    const lot = 'r.job_id=l.job_id AND r.seq=l.seq';
    const readyOrder = `(SELECT count(*) FROM noah_compute_pool_runs r WHERE ${lot} AND r.status='returned') DESC`;
    const sharesCompany = config.companyEnabled === true;
    // Express (2026-12-14): a lot is "fast" while it is among the first `width` open express
    // lots of its requester (oldest first). Fast lots go before every other user lot and are
    // leased to `expressHedge` extra devices. The requester's later express lots wait in the
    // normal order; they are not blocked. With express off, none of this is in the SQL.
    const express = config.expressEnabled === true;
    const fast: Condition = express
      ? {
          sql: `(j.speed<>'normal' AND (SELECT count(*) FROM noah_compute_pool_lots l2 JOIN noah_compute_pool_jobs j2 ON j2.id=l2.job_id
            WHERE j2.cohort=j.cohort AND j2.owner_scope=j.owner_scope AND j2.speed<>'normal' AND j2.canary=0
              AND j2.status='open' AND j2.deadline>? AND l2.status='open'
              AND (j2.created_at<j.created_at OR (j2.created_at=j.created_at
                AND (j2.id<j.id OR (j2.id=j.id AND l2.seq<l.seq)))))
            < CASE j.speed WHEN 'express-wide' THEN ? ELSE ? END)`,
          bind: [now, config.expressWideWidth, config.expressWidth],
        }
      : { sql: '0', bind: [] };
    const hedge = express
      ? { sql: `+CASE WHEN ${fast.sql} THEN ? ELSE 0 END`, bind: [...fast.bind, config.expressHedge] }
      : { sql: '', bind: [] };
    // A normal lot that has waited too long gets the same rank as the fast ones, so later
    // express requests do not all go before it. It gets no extra device.
    const fastOrder = express
      ? {
          sql: `CASE WHEN ${fast.sql} OR (j.speed='normal' AND l.created_at<=?) THEN 0 ELSE 1 END,`,
          bind: [...fast.bind, now - config.normalAgingMs],
        }
      : { sql: '', bind: [] };
    const companyOrder = sharesCompany ? 'CASE WHEN j.owner_scope=? THEN 1 ELSE 0 END,' : '';
    const deadlineOrder = sharesCompany ? 'j.deadline,' : '';
    const laneOrder = `${companyOrder}${fastOrder.sql}${deadlineOrder}`;
    const laneBind = [...(sharesCompany ? [POOL_SYSTEM.company] : []), ...fastOrder.bind];
    const readbackFirst = express ? "CASE WHEN j.speed<>'normal' THEN 0 ELSE 1 END," : '';
    const readbackOrder = sharesCompany
      ? `${companyOrder}${readbackFirst}${deadlineOrder}${readyOrder},l.seq,l.created_at,l.job_id,r.id`
      : `${readbackFirst}l.seq,r.id`;
    const readbackBind = sharesCompany ? [POOL_SYSTEM.company] : [];

    // A trusted device may be the only one to compute a new lot, except for random audits.
    const alone =
      trusted(device.validStreak) && random() >= config.auditRate;
    const results = await db.batch([
      seen,
      // This owner's lapsed leases must close first: one owner holds one run per lot.
      q(
        `UPDATE noah_compute_pool_hosts SET lapsed_total=lapsed_total+(SELECT count(*) FROM noah_compute_pool_runs r
          WHERE r.device_id=noah_compute_pool_hosts.device_id AND r.status='leased' AND r.lease_until<=?)
        WHERE owner_scope=? AND cohort=?`,
        now,
        device.ownerScope,
        cohort,
      ),
      q(
        `UPDATE noah_compute_pool_runs SET status='expired',finished_at=? WHERE owner_scope=? AND status='leased' AND lease_until<=?`,
        now,
        device.ownerScope,
        now,
      ),
      q(
        `INSERT INTO noah_compute_pool_runs(id,job_id,seq,device_id,owner_scope,lease_id,leased_at,lease_until,status)
        SELECT lower(hex(randomblob(16))),l.job_id,l.seq,?,?,lower(hex(randomblob(16))),?,min(?,j.deadline),'leased'
        FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id
        WHERE l.status='open' AND j.status='open' AND j.cohort=? AND j.canary=0 AND j.deadline>? AND j.owner_scope<>?
          AND (?=1 OR j.owner_scope<>?) AND j.workload IN (${marks})
          AND NOT EXISTS (SELECT 1 FROM noah_compute_pool_runs r WHERE ${lot} AND r.owner_scope=?
            AND r.status IN ('leased','returned','accepted','rejected'))
          AND (SELECT count(*) FROM noah_compute_pool_runs r WHERE ${lot}
            AND (r.status='returned' OR (r.status='leased' AND r.lease_until>?)))<l.replication${hedge.sql}
          AND (SELECT count(*) FROM noah_compute_pool_runs r WHERE ${lot})<?
          AND ${ACTIVE_DEVICE}
          AND NOT EXISTS (SELECT 1 FROM noah_compute_delegation_fences f JOIN noah_compute_devices d ON d.owner_scope=f.owner_scope
            WHERE d.id=? AND f.action='connect' AND f.min_revision>d.profile_revision)
          AND NOT EXISTS (SELECT 1 FROM noah_compute_pool_runs r WHERE r.device_id=? AND r.status='leased' AND r.lease_until>?)
          AND NOT EXISTS (SELECT 1 FROM noah_compute_pool_runs r WHERE ${lot} AND r.device_id=? AND r.status='released' AND r.finished_at>?)
        ORDER BY ${laneOrder}${readyOrder},l.seq,l.created_at,l.job_id
        LIMIT ?`,
        device.id,
        device.ownerScope,
        now,
        now + config.leaseMs,
        cohort,
        now,
        device.ownerScope,
        Number(sharesCompany),
        POOL_SYSTEM.company,
        ...supported,
        device.ownerScope,
        now,
        ...hedge.bind,
        config.maxRunsPerLot,
        device.id,
        device.tokenHash,
        device.id,
        device.id,
        now,
        device.id,
        now - 60_000,
        ...laneBind,
        limit,
      ),
      ...(alone
        ? [
            q(
              `UPDATE noah_compute_pool_lots SET replication=1 WHERE status='open' AND replication=2
              AND EXISTS (SELECT 1 FROM noah_compute_pool_runs r WHERE r.job_id=noah_compute_pool_lots.job_id
                AND r.seq=noah_compute_pool_lots.seq AND r.device_id=? AND r.leased_at=? AND r.status='leased')
              AND (SELECT count(*) FROM noah_compute_pool_runs r WHERE r.job_id=noah_compute_pool_lots.job_id
                AND r.seq=noah_compute_pool_lots.seq)=1`,
              device.id,
              now,
            ),
          ]
        : []),
    ]);
    if (!results[3].meta.changes) {
      const waiting = await q(
        `SELECT 1 FROM noah_compute_pool_jobs WHERE cohort=? AND status='open' AND canary=0 AND deadline>?
          AND (?=1 OR owner_scope<>?) LIMIT 1`,
        cohort,
        now,
        Number(sharesCompany),
        POOL_SYSTEM.company,

      ).first();
      return { leases: [], retryAfterMs: spread(device, waiting ? 3_000 : 15_000), now };
    }
    const rows = await q(
      `SELECT r.id AS runId,r.lease_id AS leaseId,r.lease_until AS expiresAt,j.workload,j.artifact_hash AS artifactSha256,l.input_json AS input
      FROM noah_compute_pool_runs r JOIN noah_compute_pool_lots l ON l.job_id=r.job_id AND l.seq=r.seq
      JOIN noah_compute_pool_jobs j ON j.id=r.job_id
      WHERE r.device_id=? AND r.leased_at=? AND r.status='leased' AND j.canary=0 ORDER BY ${readbackOrder}`,
      device.id,
      now,
      ...readbackBind,
    ).all<{
      runId: string;
      leaseId: string;
      expiresAt: number;
      workload: string;
      artifactSha256: string;
      input: string | null;
    }>();
    const leases = rows.results
      .filter((row) => row.input !== null)
      .map((row) => ({
        ...row,
        input: JSON.parse(row.input!),
        lotMs: poolWorkload(row.workload).lotMs,
      }));
    // Now and then a known-answer lot rides along with real work. It looks the same.
    if (leases.length && random() < config.canaryRate) {
      const test = await leaseCanary(device, now);
      if (test) leases.splice(Math.floor(random() * (leases.length + 1)), 0, test);
    }
    return { leases, retryAfterMs: 0, now };
  }

  const liveRun = `id=? AND lease_id=? AND device_id=? AND status='leased' AND lease_until>?
    AND ${ACTIVE_DEVICE} AND EXISTS (SELECT 1 FROM noah_compute_pool_jobs j WHERE j.id=noah_compute_pool_runs.job_id AND j.status='open' AND j.deadline>?)`;
  const liveBind = (
    d: PoolDevice,
    runId: string,
    leaseId: string,
    now: number,
  ) => [runId, leaseId, d.id, now, d.id, d.tokenHash, now];

  async function heartbeat(
    device: PoolDevice,
    runId: string,
    leaseId: string,
    now: number,
  ) {
    const row = await q(
      `UPDATE noah_compute_pool_runs SET lease_until=min(?,leased_at+?,
        (SELECT j.deadline FROM noah_compute_pool_jobs j WHERE j.id=noah_compute_pool_runs.job_id))
      WHERE ${liveRun} RETURNING lease_until AS expiresAt`,
      now + config.leaseMs,
      config.maxLeaseMs,
      ...liveBind(device, runId, leaseId, now),
    ).first<{ expiresAt: number }>();
    if (!row) throw missingLease();
    return { ...row, now };
  }

  async function release(
    device: PoolDevice,
    runId: string,
    leaseId: string,
    now: number,
  ) {
    await q(
      `UPDATE noah_compute_pool_runs SET status='released',finished_at=? WHERE id=? AND lease_id=? AND device_id=? AND status='leased'`,
      now,
      runId,
      leaseId,
      device.id,
    ).run();
    return { ok: true };
  }

  const readRun = (device: PoolDevice, runId: string, leaseId: string) =>
    q(
      `SELECT r.status,r.job_id AS jobId,r.seq,j.workload,l.receipt_id AS receiptId
      FROM noah_compute_pool_runs r JOIN noah_compute_pool_jobs j ON j.id=r.job_id
      JOIN noah_compute_pool_lots l ON l.job_id=r.job_id AND l.seq=r.seq
      WHERE r.id=? AND r.lease_id=? AND r.device_id=?`,
      runId,
      leaseId,
      device.id,
    ).first<{
      status: string;
      jobId: string;
      seq: number;
      workload: string;
      receiptId: string | null;
    }>();
  const outcome = (run: { status: string; receiptId: string | null }) => ({
    state: run.status as 'returned' | 'accepted' | 'rejected',
    receiptId: run.status === 'accepted' ? run.receiptId : null,
  });

  async function complete(
    device: PoolDevice,
    runId: string,
    leaseId: string,
    rawResult: unknown,
    elapsedMs: number,
    now: number,
  ) {
    const run = await readRun(device, runId, leaseId);
    if (!run) throw missingLease();
    if (['returned', 'accepted', 'rejected'].includes(run.status))
      return outcome(run);
    const workload = poolWorkload(run.workload);
    const result = prepareResult(workload, rawResult);
    // A result of the wrong shape is a wrong result: it is recorded and judged like one.
    const resultHash = result === null ? 'malformed' : await poolHash(result);
    const saved = await q(
      `UPDATE noah_compute_pool_runs SET status='returned',result_hash=?,elapsed_ms=?,finished_at=?,
        result_json=CASE WHEN ? IS NULL OR EXISTS (SELECT 1 FROM noah_compute_pool_runs o WHERE o.job_id=noah_compute_pool_runs.job_id
          AND o.seq=noah_compute_pool_runs.seq AND o.result_hash=? AND o.result_json IS NOT NULL) THEN NULL ELSE ? END
      WHERE ${liveRun}`,
      resultHash,
      elapsedMs,
      now,
      result === null ? null : resultHash,
      resultHash,
      result === null ? null : canonicalJson(result),
      ...liveBind(device, runId, leaseId, now),
    ).run();
    if (!saved.meta.changes) {
      const after = await readRun(device, runId, leaseId);
      if (after && ['returned', 'accepted', 'rejected'].includes(after.status))
        return outcome(after);
      throw missingLease();
    }
    await judge(run.jobId, run.seq, now);
    const after = await readRun(device, runId, leaseId);
    return outcome(after!);
  }

  // ---- verification ----
  /**
   * Decide one lot from the results returned so far.
   * `force` makes the server referee decide now (a lot whose second device never came).
   */
  async function judge(jobId: string, seq: number, now: number, force = false) {
    const lot = await q(
      `SELECT l.status,l.replication,l.expected_hash AS expected,l.cost,l.input_json AS input,
        j.workload,j.canary,j.status AS jobStatus,j.deadline${config.expressEnabled ? ',j.speed,j.surcharge_bps AS surchargeBps' : ''}
      FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id WHERE l.job_id=? AND l.seq=?`,
      jobId,
      seq,
    ).first<{
      speed?: PoolSpeed;
      surchargeBps?: number;
      status: string;
      replication: number;
      expected: string | null;
      cost: number;
      input: string | null;
      workload: string;
      canary: number;
      jobStatus: string;
      deadline: number;
    }>();
    if (!lot || lot.status !== 'open' || lot.jobStatus !== 'open') return;
    const returned = (
      await q(
        `SELECT r.id,r.device_id AS deviceId,r.owner_scope AS owner,r.result_hash AS hash,r.finished_at AS finishedAt,
          COALESCE(h.valid_streak,0) AS streak
        FROM noah_compute_pool_runs r LEFT JOIN noah_compute_pool_hosts h ON h.device_id=r.device_id
        WHERE r.job_id=? AND r.seq=? AND r.status='returned' ORDER BY r.finished_at,r.id`,
        jobId,
        seq,
      ).all<ReturnedRun>()
    ).results;
    if (!returned.length) return;

    let accepted: ReturnedRun[] = [],
      rejected: ReturnedRun[] = [],
      by: 'quorum' | 'referee' | 'canary' | null = null;
    const reference = async () => {
      counters.references++;
      return poolHash(
        poolWorkload(lot.workload).reference(JSON.parse(lot.input!)),
      );
    };
    const split = (good: string) => {
      accepted = returned.filter((run) => run.hash === good);
      rejected = returned.filter((run) => run.hash !== good);
    };
    if (lot.expected) {
      split(lot.expected);
      by = 'canary';
    } else {
      const hashes = new Set(returned.map((run) => run.hash));
      // One device alone is enough only when it has a record of correct work.
      const needed =
        lot.replication === 1 && !trusted(returned[0].streak)
          ? 2
          : lot.replication;
      const waited = now - returned[0].finishedAt >= config.soloRefereeMs;
      if (hashes.size > 1 || returned[0].hash === 'malformed') {
        // Devices disagree: the fixed program on the server decides who is right.
        split(await reference());
        by = 'referee';
      } else if (returned.length >= needed) {
        if (random() < config.spotRate && lot.input) {
          // Spot check: agreeing devices are still compared with the server now and then.
          split(await reference());
          by = accepted.length ? 'quorum' : 'referee';
        } else {
          accepted = returned;
          by = 'quorum';
        }
      } else if ((force || waited) && lot.input) {
        // No second device came in time: the referee checks the single result.
        split(await reference());
        by = 'referee';
      } else {
        if (needed > lot.replication)
          await q(
            `UPDATE noah_compute_pool_lots SET replication=? WHERE job_id=? AND seq=? AND status='open' AND replication<?`,
            needed,
            jobId,
            seq,
            needed,
          ).run();
        return;
      }
    }

    const receiptId = accepted.length ? crypto.randomUUID() : null;
    const escrow = `job:${jobId}`;
    const guard = (runId: string) => ({
      sql: `EXISTS(SELECT 1 FROM noah_compute_pool_runs WHERE id=? AND status='returned')
        AND EXISTS(SELECT 1 FROM noah_compute_pool_lots WHERE job_id=? AND seq=? AND status='open')
        AND ${OPEN_JOB}`,
      bind: [runId, jobId, seq, jobId, 0] as Bind[],
    });
    const statements: D1PreparedStatement[] = [];
    // 1. Reputation and points, while the runs still read 'returned'. A second, concurrent
    //    judgement finds them changed and does nothing.
    for (const run of rejected) {
      const g = guard(run.id);
      statements.push(
        q(
          `UPDATE noah_compute_pool_hosts SET valid_streak=0,invalid_total=invalid_total+1,
            quarantined_until=max(quarantined_until,?+?*min(invalid_total+1,30))
          WHERE device_id=? AND ${g.sql}`,
          now,
          config.quarantineMs,
          run.deviceId,
          ...g.bind,
        ),
      );
    }
    let paid = 0;
    const share = accepted.length ? Math.floor(lot.cost / accepted.length) : 0;
    for (const run of accepted) {
      const g = guard(run.id);
      statements.push(
        q(
          `UPDATE noah_compute_pool_hosts SET valid_streak=valid_streak+1,valid_total=valid_total+1,
            canary_total=canary_total+? WHERE device_id=? AND ${g.sql}`,
          lot.canary,
          run.deviceId,
          ...g.bind,
        ),
      );
      const opId = crypto.randomUUID();
      if (lot.canary) {
        // A passed test is paid from the separate non-company issuance budget.
        const cap = ledger.mintWithinDailyCap(config.canaryReward, now, false);
        if (config.canaryReward > 0)
          statements.push(
            ledger.opStatement(
              {
                id: opId,
                owner: run.owner,
                kind: 'mint',
                amount: config.canaryReward,
                ref: run.id,
                counterparty: jobId,
                now,
              },
              {
                sql: `${g.sql} AND ${cap.sql}`,
                bind: [...g.bind, ...cap.bind],
              },
            ),
            ...ledger.creditStatements(
              opId,
              ledger.earnedLot(run.owner, config.canaryReward, now),
            ),
          );
      } else if (share > 0) {
        paid += share;
        statements.push(
          ledger.opStatement(
            {
              id: opId,
              owner: run.owner,
              kind: 'earn',
              amount: share,
              ref: run.id,
              counterparty: jobId,
              now,
            },
            g,
          ),
          ...ledger.debitLotStatements(opId, escrow, share),
          ...ledger.creditStatements(
            opId,
            ledger.earnedLot(run.owner, share, now),
          ),
        );
      }
    }
    if (accepted.length && !lot.canary && lot.cost > paid) {
      // Points that do not divide evenly go to the pool's own account, never away.
      const opId = crypto.randomUUID(),
        g = guard(accepted[0].id),
        rest = lot.cost - paid;
      statements.push(
        ledger.opStatement(
          {
            id: opId,
            owner: POOL_SYSTEM.treasury,
            kind: 'fee',
            amount: rest,
            ref: `${jobId}:${seq}`,
            counterparty: jobId,
            now,
          },
          g,
        ),
        ...ledger.debitLotStatements(opId, escrow, rest),
        ...ledger.creditStatements(opId, ledger.treasuryLot(rest, now)),
      );
      paid = lot.cost;
    }
    // Express: the accepted owners also get the surcharge, from the same escrow. It was held
    // in full at submit, so it can never pay out more than was held. An uneven remainder goes
    // to the pool's own account like the base cost's remainder.
    const express = !!(config.expressEnabled && !lot.canary && lot.speed && lot.speed !== 'normal');
    const surcharge = express && accepted.length ? poolSurcharge(lot.cost, lot.surchargeBps ?? 0) : 0;
    if (surcharge > 0) {
      const extra = Math.floor(surcharge / accepted.length);
      for (const run of accepted) {
        if (extra <= 0) break;
        const opId = crypto.randomUUID();
        statements.push(
          ledger.opStatement(
            { id: opId, owner: run.owner, kind: 'earn', amount: extra, ref: `express:${run.id}`, counterparty: jobId, now },
            guard(run.id),
          ),
          ...ledger.debitLotStatements(opId, escrow, extra),
          ...ledger.creditStatements(opId, ledger.earnedLot(run.owner, extra, now)),
        );
      }
      const rest = surcharge - extra * accepted.length;
      if (rest > 0) {
        const opId = crypto.randomUUID();
        statements.push(
          ledger.opStatement(
            { id: opId, owner: POOL_SYSTEM.treasury, kind: 'fee', amount: rest, ref: `express:${jobId}:${seq}`, counterparty: jobId, now },
            guard(accepted[0].id),
          ),
          ...ledger.debitLotStatements(opId, escrow, rest),
          ...ledger.creditStatements(opId, ledger.treasuryLot(rest, now)),
        );
      }
    }
    // 2. The lot.
    if (accepted.length) {
      statements.push(
        q(
          `UPDATE noah_compute_pool_lots SET status='verified',result_hash=?,receipt_id=?,verified_by=?,verified_at=?,input_json=NULL,
            result_json=(SELECT r.result_json FROM noah_compute_pool_runs r WHERE r.job_id=? AND r.seq=? AND r.result_hash=?
              AND r.result_json IS NOT NULL LIMIT 1)
          WHERE job_id=? AND seq=? AND status='open' AND ${OPEN_JOB}`,
          accepted[0].hash,
          receiptId,
          by,
          now,
          jobId,
          seq,
          accepted[0].hash,
          jobId,
          seq,
          jobId,
          0,
        ),
        q(
          `UPDATE noah_compute_pool_jobs SET verified_lots=verified_lots+1,paid=paid+?,
            status=CASE WHEN verified_lots+1=lot_count THEN 'done' ELSE status END,
            settled=CASE WHEN verified_lots+1=lot_count
              AND COALESCE((SELECT remaining FROM noah_compute_point_lots WHERE id=?),0)=0 THEN 1 ELSE settled END,
            finished_at=CASE WHEN verified_lots+1=lot_count THEN ? ELSE finished_at END
          WHERE id=? AND status='open' AND EXISTS(SELECT 1 FROM noah_compute_pool_lots WHERE job_id=? AND seq=? AND receipt_id=?)`,
          lot.canary ? 0 : paid,
          // A finished job whose escrow still holds points (an express surcharge that was not
          // paid) stays unsettled, so the next sweep refunds the rest. Otherwise it is 0 here.
          escrow,
          now,
          jobId,
          jobId,
          seq,
          receiptId,
        ),
      );
    } else if (lot.canary) {
      statements.push(
        q(
          `UPDATE noah_compute_pool_lots SET status='failed',input_json=NULL WHERE job_id=? AND seq=? AND status='open'`,
          jobId,
          seq,
        ),
        q(
          `UPDATE noah_compute_pool_jobs SET status='failed',settled=1,finished_at=? WHERE id=? AND status='open'`,
          now,
          jobId,
        ),
      );
    }
    // 3. The runs. The result text of a run is not kept after the lot is decided.
    for (const run of accepted)
      statements.push(
        q(
          `UPDATE noah_compute_pool_runs SET status='accepted',result_json=NULL WHERE id=? AND status='returned'
          AND EXISTS(SELECT 1 FROM noah_compute_pool_lots WHERE job_id=? AND seq=? AND receipt_id=?)`,
          run.id,
          jobId,
          seq,
          receiptId,
        ),
      );
    for (const run of rejected)
      statements.push(
        q(
          `UPDATE noah_compute_pool_runs SET status='rejected',result_json=NULL WHERE id=? AND status='returned'`,
          run.id,
        ),
      );
    // Express hedge: the slower extra device is not waited for. Its lease ends here, so it
    // stops (its next call is answered "this assignment has ended") and no lapse is counted.
    if (express && accepted.length)
      statements.push(
        q(
          `UPDATE noah_compute_pool_runs SET status='released',finished_at=? WHERE job_id=? AND seq=? AND status='leased'
          AND EXISTS(SELECT 1 FROM noah_compute_pool_lots WHERE job_id=? AND seq=? AND receipt_id=?)`,
          now,
          jobId,
          seq,
          jobId,
          seq,
          receiptId,
        ),
      );
    await db.batch(statements);
  }

  // ---- housekeeping ----
  /** Bounded upkeep. Runs on every account request and on the scheduled tick. */
  async function sweep(now: number, limit = 20) {
    // Lots whose only result has waited long enough: the referee decides them.
    const solo = await q(
      `SELECT DISTINCT r.job_id AS jobId,r.seq FROM noah_compute_pool_runs r
      JOIN noah_compute_pool_jobs j ON j.id=r.job_id JOIN noah_compute_pool_lots l ON l.job_id=r.job_id AND l.seq=r.seq
      WHERE r.status='returned' AND j.cohort=? AND j.status='open' AND l.status='open'
        AND (r.finished_at<=? OR j.deadline<=?) ORDER BY r.finished_at LIMIT ?`,
      cohort,
      now - config.soloRefereeMs,
      now + config.soloRefereeMs,
      limit,
    ).all<{ jobId: string; seq: number }>();
    for (const row of solo.results) await judge(row.jobId, row.seq, now, true);
    // Jobs past their deadline end here. What is not verified is refunded.
    const due = await q(
      `UPDATE noah_compute_pool_jobs SET status='expired',finished_at=? WHERE id IN (
        SELECT id FROM noah_compute_pool_jobs WHERE cohort=? AND status='open' AND deadline<=? ORDER BY deadline LIMIT ?)
      RETURNING id`,
      now,
      cohort,
      now,
      limit,
    ).all<{ id: string }>();
    const open = await q(
      `SELECT id FROM noah_compute_pool_jobs WHERE cohort=? AND settled=0 AND status<>'open' ORDER BY finished_at LIMIT ?`,
      cohort,
      limit,
    ).all<{ id: string }>();
    for (const id of new Set([...due.results, ...open.results].map((r) => r.id)))
      await settle(id, now);
    await db.batch([
      q(
        `UPDATE noah_compute_pool_hosts SET lapsed_total=lapsed_total+(SELECT count(*) FROM noah_compute_pool_runs r
          WHERE r.device_id=noah_compute_pool_hosts.device_id AND r.status='leased' AND r.lease_until<=?)
        WHERE cohort=? AND device_id IN (SELECT device_id FROM noah_compute_pool_runs WHERE status='leased' AND lease_until<=?)`,
        now,
        cohort,
        now,
      ),
      q(
        `UPDATE noah_compute_pool_runs SET status='expired',finished_at=? WHERE status='leased' AND lease_until<=?
        AND job_id IN (SELECT id FROM noah_compute_pool_jobs WHERE cohort=?)`,
        now,
        now,
        cohort,
      ),
      // Results are kept for a limited time, then only their hash and receipt remain.
      q(
        `UPDATE noah_compute_pool_lots SET result_json=NULL WHERE result_json IS NOT NULL AND verified_at<=?
        AND job_id IN (SELECT id FROM noah_compute_pool_jobs WHERE cohort=?)`,
        now - config.resultRetentionMs,
        cohort,
      ),
    ]);
    // Finished known-answer lots are test records, not anybody's work: drop them after a week.
    const stale = `SELECT id FROM noah_compute_pool_jobs WHERE cohort=? AND canary=1 AND status<>'open' AND finished_at<=?
      ORDER BY finished_at,id LIMIT 200`;
    const before = now - CANARY_RETENTION_MS;
    await db.batch([
      q(`DELETE FROM noah_compute_pool_runs WHERE job_id IN (${stale})`, cohort, before),
      q(`DELETE FROM noah_compute_pool_lots WHERE job_id IN (${stale})`, cohort, before),
      q(
        `DELETE FROM noah_compute_pool_jobs WHERE cohort=? AND canary=1 AND status<>'open' AND finished_at<=?
        AND NOT EXISTS (SELECT 1 FROM noah_compute_pool_lots l WHERE l.job_id=noah_compute_pool_jobs.id)`,
        cohort,
        before,
      ),
    ]);
    await ledger.returnExpiredGifts(now, null, limit);
  }

  // ---- reading ----
  async function companyMetrics(now: number) {
    const rows = await q(
      `SELECT
        (SELECT count(*) ${waitingLotsSql}) AS waitingLots,
        (SELECT count(*) ${waitingLotsSql} AND j.owner_scope=?) AS companyWaitingLots,
        (SELECT count(*) FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id
          WHERE j.cohort=? AND j.canary=0 AND l.status='verified' AND l.verified_at>? AND l.verified_at<=?) AS verifiedLastHour,
        (SELECT COALESCE(SUM(amount),0) FROM noah_compute_point_ops
          WHERE cohort=? AND kind='mint' AND owner_scope=? AND created_at>=? AND created_at<=?) AS companyMintedLastDay`,
      cohort, now, cohort, now, POOL_SYSTEM.company,
      cohort, now - 60 * 60_000, now, cohort, POOL_SYSTEM.company, now - DAY, now,
    ).first<{ waitingLots: number; companyWaitingLots: number; verifiedLastHour: number; companyMintedLastDay: number }>();
    if (!rows) throw new Error('The pool measurements are unavailable.');
    return { ...rows, backlogDepth: rows.verifiedLastHour > 0 ? rows.waitingLots / rows.verifiedLastHour : null };
  }

  async function summary(owner: string, now: number) {
    admit(owner);
    const monthStart = jstMonthStart(now);
    const monthEnd = jstMonthEnd(now);
    // An older canary can be gone even though the device's lifetime count remains.
    const canaryHistoryMayBeMissing = now - CANARY_RETENTION_MS >= monthStart;
    const [points, earned, passed, devices] = await Promise.all([
      ledger.balance(owner, now),
      q(
        `SELECT COALESCE(SUM(CASE WHEN created_at>=? THEN amount END),0) AS earnedThisMonth,
                COALESCE(SUM(CASE WHEN created_at<? THEN amount END),0) AS earnedLastMonth
          FROM noah_compute_point_ops
          WHERE cohort=? AND owner_scope=? AND kind IN ('earn','mint')
            AND created_at>=? AND created_at<?`,
        monthStart, monthStart, cohort, owner, jstMonthStart(now, -1), monthEnd,
      ).first<{ earnedThisMonth: number; earnedLastMonth: number }>(),
      q(
        `SELECT CASE WHEN ? AND
          (SELECT COALESCE(sum(h.canary_total),0) FROM noah_compute_pool_hosts h
            WHERE h.cohort=? AND h.owner_scope=?) >
          (SELECT count(*) FROM noah_compute_pool_runs cr
            JOIN noah_compute_pool_jobs cj ON cj.id=cr.job_id
            WHERE cr.owner_scope=? AND cr.status='accepted' AND cj.cohort=? AND cj.canary=1)
          THEN NULL ELSE count(*) END AS passedThisMonth
          FROM noah_compute_pool_runs r
          JOIN noah_compute_pool_lots l ON l.job_id=r.job_id AND l.seq=r.seq
          JOIN noah_compute_pool_jobs j ON j.id=l.job_id
          WHERE r.owner_scope=? AND r.status='accepted' AND j.cohort=?
            AND l.status='verified' AND l.verified_at>=? AND l.verified_at<?`,
        Number(canaryHistoryMayBeMissing), cohort, owner, owner, cohort,
        owner, cohort, monthStart, monthEnd,
      ).first<{ passedThisMonth: number | null }>(),
      q(
        `SELECT count(*) AS registered,
                count(CASE WHEN h.last_claim_at>? THEN 1 END) AS active
          FROM noah_compute_pool_hosts h
          JOIN noah_compute_devices d ON d.id=h.device_id
          WHERE h.cohort=? AND h.owner_scope=? AND d.owner_scope=h.owner_scope
            AND d.mode='pool' AND d.stripe_account=h.cohort AND d.revoked_at IS NULL
            AND d.consent_version=?`,
        now - 5 * 60_000, cohort, owner, POOL_HOST_CONSENT,
      ).first<{ registered: number; active: number }>(),
    ]);
    if (!earned || !passed || !devices) throw new Error('The pool summary is unavailable.');
    return {
      balance: points.total,
      expiringThisMonth: points.expiringThisMonth,
      ...earned,
      ...passed,
      devices,
    };
  }

  async function status(owner: string, now: number, requestId?: string) {
    admit(owner);
    await ledger.returnExpiredGifts(now, owner, 5);
    await ledger.expire(owner, now);
    const monthStart = jstMonthStart(now);
    const [points, tank, gifts, history, devices, jobs, earned, pool] =
      await Promise.all([
        ledger.balance(owner, now),
        ledger.tank(owner, now),
        ledger.gifts(owner),
        ledger.history(owner, 20),
        q(
          `SELECT d.id,d.enrolled_at AS enrolledAt,d.revoked_at AS revokedAt,d.consent_version AS consentVersion,
            h.kind,h.valid_streak AS validStreak,
            h.valid_total AS validTotal,h.invalid_total AS invalidTotal,h.canary_total AS canaryTotal,
            h.quarantined_until AS quarantinedUntil,h.last_claim_at AS lastClaimAt
          FROM noah_compute_devices d JOIN noah_compute_pool_hosts h ON h.device_id=d.id
          WHERE d.owner_scope=? AND d.mode='pool' AND d.stripe_account=? ORDER BY d.revoked_at IS NOT NULL,d.enrolled_at DESC LIMIT 20`,
          owner,
          cohort,
        ).all<{
          id: string;
          enrolledAt: number;
          revokedAt: number | null;
          consentVersion: string;
          kind: PoolDeviceKind;
          validStreak: number;
          validTotal: number;
          invalidTotal: number;
          canaryTotal: number;
          quarantinedUntil: number;
          lastClaimAt: number;
        }>(),
        q(
          `SELECT id,request_id AS requestId,workload,status,lot_count AS lots,verified_lots AS verifiedLots,cost,paid,
            created_at AS createdAt,deadline,finished_at AS finishedAt${config.expressEnabled ? `,speed,
            (SELECT COALESCE(SUM(l.cost*j.surcharge_bps/10000),0) FROM noah_compute_pool_lots l WHERE l.job_id=j.id) AS surcharge,
            (SELECT COALESCE(SUM(o.amount),0) FROM noah_compute_point_ops o
              WHERE o.cohort=j.cohort AND o.owner_scope=j.owner_scope AND o.kind='refund' AND o.ref=j.id) AS refundedPoints` : ''}
          FROM noah_compute_pool_jobs j WHERE owner_scope=? AND cohort=? ${requestId ? 'AND request_id=?' : ''}
          ORDER BY created_at DESC,rowid DESC LIMIT 20`,
          owner,
          cohort,
          ...(requestId ? [requestId] : []),
        ).all<{
          id: string;
          requestId: string;
          workload: string;
          status: string;
          lots: number;
          verifiedLots: number;
          cost: number;
          paid: number;
          createdAt: number;
          deadline: number;
          finishedAt: number | null;
          speed?: PoolSpeed;
          surcharge?: number;
          refundedPoints?: number;
        }>(),
        q(
          `SELECT COALESCE(SUM(amount),0) AS n FROM noah_compute_point_ops
          WHERE cohort=? AND owner_scope=? AND kind IN ('earn','mint') AND created_at>=?`,
          cohort,
          owner,
          monthStart,
        ).first<{ n: number }>(),
        q(
          `SELECT
            (SELECT count(*) FROM noah_compute_pool_hosts h JOIN noah_compute_devices d ON d.id=h.device_id
              WHERE h.cohort=? AND d.revoked_at IS NULL AND d.consent_version=? AND h.last_claim_at>?) AS devices,
            (SELECT count(DISTINCT h.owner_scope) FROM noah_compute_pool_hosts h JOIN noah_compute_devices d ON d.id=h.device_id
              WHERE h.cohort=? AND d.revoked_at IS NULL AND d.consent_version=? AND h.last_claim_at>?) AS people,
            (SELECT count(*) FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id
              WHERE j.cohort=? AND j.canary=0 AND j.status='open' AND l.status='open') AS waitingLots,
            (SELECT count(*) FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id
              WHERE j.cohort=? AND j.canary=0 AND l.status='verified' AND l.verified_at>?) AS verifiedLastHour`,
          cohort,
          POOL_HOST_CONSENT,
          now - 5 * 60_000,
          cohort,
          POOL_HOST_CONSENT,
          now - 5 * 60_000,
          cohort,
          cohort,
          now - 60 * 60_000,
        ).first<{
          devices: number;
          people: number;
          waitingLots: number;
          verifiedLastHour: number;
        }>(),
      ]);
    // The results of one job are returned only when that job is asked for by its number.
    let results: { seq: number; status: string; receiptId: string | null; verifiedBy: string | null; result: unknown }[] | null = null;
    if (requestId && jobs.results[0]) {
      const lots = await q(
        `SELECT seq,status,receipt_id AS receiptId,verified_by AS verifiedBy,result_json AS result
        FROM noah_compute_pool_lots WHERE job_id=? ORDER BY seq`,
        jobs.results[0].id,
      ).all<{
        seq: number;
        status: string;
        receiptId: string | null;
        verifiedBy: string | null;
        result: string | null;
      }>();
      results = lots.results.map((lot) => ({
        ...lot,
        result: lot.result ? JSON.parse(lot.result) : null,
      }));
    }
    return {
      accepting: config.accepting,
      points,
      earnedThisMonth: earned?.n ?? 0,
      tank,
      gifts,
      history,
      limits: {
        giftMin: config.giftMin,
        giftMaxPerGift: config.giftMaxPerGift,
        giftMonthlyCap: config.giftMonthlyCap,
      },
      devices: devices.results.map((d) => ({
        id: d.id,
        kind: d.kind,
        enrolledAt: d.enrolledAt,
        active: d.revokedAt === null && d.consentVersion === POOL_HOST_CONSENT,
        proven: d.canaryTotal >= config.newHostCanaries,
        trusted: trusted(d.validStreak),
        validTotal: d.validTotal,
        invalidTotal: d.invalidTotal,
        quarantinedUntil: d.quarantinedUntil > now ? d.quarantinedUntil : null,
        lastClaimAt: d.lastClaimAt || null,
      })),
      jobs: jobs.results.map(({ refundedPoints, ...job }) => ({
        ...job,
        title: poolWorkload(job.workload).title,
        // An express job held its surcharge too; what came back is the refund on the books.
        refunded:
          job.status === 'open'
            ? 0
            : job.speed && job.speed !== 'normal'
              ? (refundedPoints ?? 0)
              : job.cost - job.paid,
      })),
      // Present only while the express switch is on: the screen draws the speed choice from it.
      ...(config.expressEnabled
        ? {
            express: {
              surchargeBps: config.expressSurchargeBps,
              wideSurchargeBps: config.expressWideSurchargeBps,
              width: config.expressWidth,
              wideWidth: config.expressWideWidth,
              hedge: config.expressHedge,
            },
          }
        : {}),
      results,
      pool: pool ?? {
        devices: 0,
        people: 0,
        waitingLots: 0,
        verifiedLastHour: 0,
      },
      workloads: POOL_WORKLOAD_IDS.map((id) => {
        const w = poolWorkload(id);
        return { id, title: w.title, artifactSha256: w.artifactSha256 };
      }),
    };
  }

  return {
    ledger,
    counters,
    welcome,
    enroll,
    revoke,
    authenticateDevice,
    deviceStatus,
    submit,
    estimate,
    submitCompany,
    mintCompany,
    companyMetrics,
    cancel,
    settle,
    claim,
    heartbeat,
    release,
    complete,
    judge,
    sweep,
    summary,
    status,
  };
}
export type ComputePoolStore = ReturnType<typeof createComputePoolStore>;
