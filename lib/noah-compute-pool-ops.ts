import journal from '../drizzle-main/meta/_journal.json' with { type: 'json' };
import { POOL_SYSTEM, readPoolConfig, type PoolConfig } from './noah-compute-pool-config.ts';
import { createPointsLedger } from './noah-compute-points.ts';
import { POOL_HOST_CONSENT } from './noah-compute-pool-store.ts';
import type { noahReviewerAccess } from './noah-reviewer.ts';

type Database = Pick<D1Database, 'prepare' | 'batch'>;
type Bind = string | number;
type MigrationReceipt = { hash: string; created_at: number };

const ACTIVE_HOSTS = `FROM noah_compute_pool_hosts h
  JOIN noah_compute_devices d ON d.id=h.device_id
  WHERE h.cohort=? AND d.owner_scope=h.owner_scope AND d.stripe_account=h.cohort
    AND d.mode='pool' AND d.revoked_at IS NULL AND d.consent_version=?`;

async function readMigrations(db: Database) {
  try {
    const { results: applied } = await db.prepare(
      'SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 5',
    ).all<MigrationReceipt>();
    if (applied.some(({ hash, created_at }) =>
      typeof hash !== 'string' || !hash || !Number.isSafeInteger(created_at) || created_at < 0,
    )) {
      return { error: '移行履歴の形式を確認できません。' };
    }
    const last = applied[0]?.created_at ?? -Infinity;
    return {
      applied,
      pending: journal.entries.filter(({ when }) => when > last).map(({ tag }) => tag),
    };
  } catch {
    return { error: '本番D1の移行台帳を読み取れません。' };
  }
}

async function readTables(db: Database) {
  try {
    const { results } = await db.prepare(
      "SELECT type, count(*) AS n FROM sqlite_master WHERE name LIKE 'noah_compute_p%' GROUP BY type",
    ).all<{ type: string; n: number }>();
    return {
      table: results.find(({ type }) => type === 'table')?.n ?? 0,
      index: results.find(({ type }) => type === 'index')?.n ?? 0,
    };
  } catch {
    return null;
  }
}

/** Read a cohort's actual records. Closed intake still permits schema and ledger checks. */
export async function poolOpsReport(
  db: Database,
  config: PoolConfig | null,
  now: number,
  closedConfig?: PoolConfig | null,
) {
  const [migrations, tables] = await Promise.all([readMigrations(db), readTables(db)]);
  const settings = config ?? (closedConfig === undefined
    ? readPoolConfig({ NOAH_COMPUTE_POOL: 'drain' })
    : closedConfig);
  if (!tables?.table || !settings) {
    return {
      audit: null, devicesActive: null, peopleActive: null, waitingLots: null,
      oldestWaitingMs: null, jobs24h: null, refereeShare24h: null, invalid24h: null,
      quarantined: null, mint24h: null, mode: tables?.table ? 'closed' : null, migrations, tables,
    };
  }

  const { cohort } = settings;
  const dayStart = now - 86_400_000;
  const read = async <T>(sql: string, ...bind: Bind[]) => {
    try {
      return await db.prepare(sql).bind(...bind).first<T>();
    } catch {
      return null;
    }
  };
  const [audit, active, waiting, jobs24h, verified, invalid24h, quarantine, minted] =
    await Promise.all([
      createPointsLedger(db, settings).audit().catch(() => null),
      read<{ node: number; browser: number; android: number; people: number }>(
        `SELECT count(CASE WHEN h.kind='node' THEN 1 END) AS node,
                count(CASE WHEN h.kind='browser' THEN 1 END) AS browser,
                count(CASE WHEN h.kind='android' THEN 1 END) AS android,
                count(DISTINCT h.owner_scope) AS people
          ${ACTIVE_HOSTS} AND h.last_claim_at>? AND h.last_claim_at<=?`,
        cohort, POOL_HOST_CONSENT, now - 5 * 60_000, now,
      ),
      read<{ user: number; company: number; oldest: number | null }>(
        `SELECT count(CASE WHEN j.owner_scope<>? THEN 1 END) AS user,
                count(CASE WHEN j.owner_scope=? THEN 1 END) AS company,
                min(l.created_at) AS oldest
          FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id
          WHERE j.cohort=? AND j.canary=0 AND j.status='open' AND j.deadline>? AND l.status='open'`,
        POOL_SYSTEM.company, POOL_SYSTEM.company, cohort, now,
      ),
      read<{ done: number; failed: number; cancelled: number; expired: number }>(
        `SELECT count(CASE WHEN status='done' THEN 1 END) AS done,
                count(CASE WHEN status='failed' THEN 1 END) AS failed,
                count(CASE WHEN status='cancelled' THEN 1 END) AS cancelled,
                count(CASE WHEN status='expired' THEN 1 END) AS expired
          FROM noah_compute_pool_jobs
          WHERE cohort=? AND canary=0 AND finished_at>=? AND finished_at<=?`,
        cohort, dayStart, now,
      ),
      read<{ referee: number; total: number }>(
        `SELECT count(CASE WHEN l.verified_by='referee' THEN 1 END) AS referee, count(*) AS total
          FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id
          WHERE j.cohort=? AND j.canary=0 AND l.status='verified' AND l.verified_at>=? AND l.verified_at<=?`,
        cohort, dayStart, now,
      ),
      read<{ devices: number; runs: number }>(
        `SELECT count(DISTINCT r.device_id) AS devices, count(*) AS runs
          FROM noah_compute_pool_runs r JOIN noah_compute_pool_jobs j ON j.id=r.job_id
          WHERE j.cohort=? AND r.status='rejected' AND r.finished_at>=? AND r.finished_at<=?`,
        cohort, dayStart, now,
      ),
      read<{ n: number }>(
        `SELECT count(*) AS n ${ACTIVE_HOSTS} AND h.quarantined_until>?`,
        cohort, POOL_HOST_CONSENT, now,
      ),
      read<{ canary: number; company: number }>(
        `SELECT COALESCE(sum(CASE WHEN owner_scope<>? THEN amount END),0) AS canary,
                COALESCE(sum(CASE WHEN owner_scope=? THEN amount END),0) AS company
          FROM noah_compute_point_ops WHERE cohort=? AND kind='mint' AND created_at>=? AND created_at<=?`,
        POOL_SYSTEM.company, POOL_SYSTEM.company, cohort, dayStart, now,
      ),
    ]);
  return {
    audit,
    devicesActive: active && { node: active.node, browser: active.browser, android: active.android },
    peopleActive: active?.people ?? null,
    waitingLots: waiting && { user: waiting.user, company: waiting.company },
    oldestWaitingMs: waiting?.oldest == null ? null : now - waiting.oldest,
    jobs24h,
    refereeShare24h: verified?.total ? verified.referee / verified.total : null,
    invalid24h,
    quarantined: quarantine?.n ?? null,
    mint24h: minted && {
      canary: { amount: minted.canary, cap: settings.mintDailyCap },
      company: { amount: minted.company, cap: settings.companyMintDaily },
    },
    mode: config ? config.accepting ? 'on' : 'drain' : 'closed',
    migrations,
    tables,
  };
}

function respond(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      Vary: 'Cookie, Authorization',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function createComputePoolOpsApi(deps: {
  db?: Database;
  config: PoolConfig | null;
  closedConfig?: PoolConfig | null;
  access: ReturnType<typeof noahReviewerAccess>;
  now?: () => number;
}) {
  return async (request: Request) => {
    const owner = await deps.access.authenticate(request).catch(() => '');
    if (!owner || owner.startsWith('noah-browser:') || !deps.access.reviewers.includes(owner))
      return respond({ error: '見つかりません。' }, 404);
    if (request.method !== 'GET') return respond({ error: 'この操作は利用できません。' }, 405);
    if (!deps.db) return respond({ error: '運営の計算状況を読み取れません。' }, 503);
    return respond(await poolOpsReport(deps.db, deps.config, (deps.now ?? Date.now)(), deps.closedConfig));
  };
}
