// eSIM の解約の受け付け（W-esim-design-12、R-esim-design-12）。
// 受け付けは記録だけ。返金・請求・通信の会社への連絡は、ここではしない。支払い済みの期間は短くしない。
import { readEsimCloudRequest } from './esim-cloud-access.ts';
import { parseEsimCloudPolicies } from './esim-cloud-grant.ts';
import { parseEsimServerPlanCatalog } from './esim-plan-catalog.ts';

type Database = Pick<D1Database, 'prepare'>;

export type EsimCancellation = {
  orderId: string;
  cancelledAt: number;
  /** 専用クラウドの利用期限。回線の期限ではない。 */
  usableUntil: number | null;
  /** pending: 通信の会社へ、まだ連絡していない。後でやり直す印。 */
  carrierNotice: 'pending' | 'sent';
};

export type EsimContract = {
  orderId: string;
  name: string;
  orderedAt: number;
  /** 専用クラウドの利用期限。回線の期限ではない。 */
  usableUntil: number | null;
  expired: boolean;
  cancelledAt: number | null;
  carrierNotice: 'pending' | 'sent' | null;
};

/** 専用クラウドの基本月額の契約。setup は /connect/service、workspace は /noah/linux で結んだ物。読めない時は unknown。 */
export type EsimCloudContract = 'none' | 'setup' | 'workspace' | 'unknown';

export type EsimContractList = {
  contracts: EsimContract[];
  /** eSIM かどうかを確かめられない注文がある。 */
  unverified: boolean;
  /** 100 件より多くて、出していない契約がある。 */
  more: boolean;
  cloudContract: EsimCloudContract;
};

/**
 * 文・ボタン・操作は、この 1 つの設定で一緒に開く。既定は閉。
 * 開ける前に: 0113 の表が本番にある事。通信の会社へ連絡して印を付ける手順がある事。専用クラウドの基本月額を本人がやめられる事。
 * 月額の請求（W-noah-free-paid-7）を作る時は、請求の側がこの記録を読む事。
 */
export function esimCancellationEnabled(config: { ESIM_CANCELLATION_ENABLED?: string }) {
  return config.ESIM_CANCELLATION_ENABLED === 'true';
}

const CONTRACT_LIMIT = 100;
// 全額を返金した注文・払っていない注文には、解約する契約が無い。
const CONTRACT = `o.mode='live' AND o.status IN ('paid','partially_refunded','refund_pending','disputed')`;
const ISSUED = `EXISTS (SELECT 1 FROM esim_provider_orders p
  WHERE p.sky_order_id=o.id AND p.owner_user_id=o.buyer_user_id)`;
const ESIM = `(${ISSUED} OR EXISTS (SELECT 1 FROM json_each(?) plan
  WHERE json_extract(plan.value,'$.packageKey')=o.package_key
    AND json_extract(plan.value,'$.manifestSha256')=o.manifest_sha256))`;

/** 読めない時は null。発行した注文は、一覧が無くても解約できる。 */
function planReferences(catalogJson: string | undefined) {
  try {
    return JSON.stringify(parseEsimServerPlanCatalog(catalogJson).plans
      .map(({ packageKey, manifestSha256 }) => ({ packageKey, manifestSha256 })));
  } catch { return null; }
}

export function esimCancellationStore(
  db: Database,
  catalogJson: string | undefined,
  /** 専用クラウドの利用期限。確かめられない時は null。 */
  resolveUsableUntil: (owner: string, orderId: string) => Promise<number | null>,
) {
  const plans = planReferences(catalogJson);
  // 期限を確かめられない事で、解約を止めない。
  const usableUntil = async (owner: string, orderId: string) => {
    try { return await resolveUsableUntil(owner, orderId); } catch { return null; }
  };

  /** 請求の側も、ここで読む。行があれば、cancelledAt より後の請求を作らない。 */
  async function find(owner: string, orderId: string) {
    return db.prepare(`SELECT sky_order_id AS orderId, cancelled_at AS cancelledAt,
        usable_until AS usableUntil, carrier_notice_state AS carrierNotice
      FROM esim_cancellations WHERE sky_order_id=? AND owner_user_id=?`)
      .bind(orderId, owner).first<EsimCancellation>();
  }

  /** この解約では止まらない契約。確かめられない時は、「無い」と言わない。 */
  async function cloudContract(owner: string): Promise<EsimCloudContract> {
    try {
      const setup = await db.prepare(`SELECT 1 AS found FROM rockstar_service_setups
        WHERE owner_user_id=? AND json_extract(payload,'$.acceptedAt') IS NOT NULL LIMIT 1`).bind(owner).first();
      if (setup) return 'setup';
      const workspace = await db.prepare(`SELECT 1 AS found FROM sky_linux_service_documents
        WHERE owner_user_id=? AND kind='workspace' AND json_extract(payload,'$.mode') IS NOT 'sandbox' LIMIT 1`).bind(owner).first();
      return workspace ? 'workspace' : 'none';
    } catch { return 'unknown'; }
  }

  return {
    find,
    async list(owner: string, now = Date.now()): Promise<EsimContractList> {
      const { results } = await db.prepare(`SELECT o.id AS orderId, o.name, o.created_at AS orderedAt,
          c.cancelled_at AS cancelledAt, c.usable_until AS usableUntil, c.carrier_notice_state AS carrierNotice
        FROM sky_commerce_orders o
        LEFT JOIN esim_cancellations c ON c.sky_order_id=o.id AND c.owner_user_id=o.buyer_user_id
        WHERE o.buyer_user_id=? AND ${CONTRACT} AND ${ESIM}
        ORDER BY c.cancelled_at IS NOT NULL, o.created_at DESC LIMIT ?`)
        .bind(owner, plans ?? '[]', CONTRACT_LIMIT + 1).all<Omit<EsimContract, 'expired'>>();
      const unverified = plans === null && await db.prepare(`SELECT 1 AS found FROM sky_commerce_orders o
        WHERE o.buyer_user_id=? AND ${CONTRACT} AND NOT ${ISSUED} LIMIT 1`).bind(owner).first() !== null;
      const contracts: EsimContract[] = [];
      for (const row of results.slice(0, CONTRACT_LIMIT)) {
        const until = row.usableUntil ?? await usableUntil(owner, row.orderId);
        contracts.push({ ...row, usableUntil: until, expired: until !== null && until <= now });
      }
      return { contracts, unverified, more: results.length > CONTRACT_LIMIT, cloudContract: await cloudContract(owner) };
    },
    /** 同じ注文は 1 件だけ。2 回目は、最初の記録をそのまま返す。 */
    async cancel(owner: string, orderId: string, now = Date.now()) {
      const existing = await find(owner, orderId);
      if (existing) return existing;
      const until = await usableUntil(owner, orderId);
      await db.prepare(`INSERT INTO esim_cancellations
          (sky_order_id,owner_user_id,cancelled_at,usable_until,carrier_notice_state,carrier_notified_at)
        SELECT o.id,o.buyer_user_id,?,?,'pending',NULL FROM sky_commerce_orders o
        WHERE o.id=? AND o.buyer_user_id=? AND ${CONTRACT} AND ${ESIM}
        ON CONFLICT(sky_order_id) DO NOTHING`)
        .bind(now, until, orderId, owner, plans ?? '[]').run();
      const saved = await find(owner, orderId);
      if (!saved) throw new Error(plans === null ? 'CONTRACT_UNVERIFIED' : 'CONTRACT_NOT_FOUND');
      return saved;
    },
  };
}

/**
 * 専用クラウドの利用期限。今の利用権が有効なら、その期限。
 * 過ぎた期限は、利用権が無くなった後も分かるので返す。まだ先なのに利用権を確かめられない時は null。
 */
export async function esimCloudUsableUntil(
  db: Database, policiesJson: string | undefined, owner: string, orderId: string,
  currentExpiry: () => Promise<number | null>, now = Date.now(),
) {
  const row = await db.prepare(`SELECT o.package_key AS packageKey, o.manifest_sha256 AS manifestSha256,
      e.activated_at AS activatedAt
    FROM esim_device_entitlements e
    JOIN sky_commerce_orders o ON o.id=e.sky_order_id AND o.buyer_user_id=e.owner_user_id
    WHERE e.sky_order_id=? AND e.owner_user_id=?`)
    .bind(orderId, owner).first<{ packageKey: string; manifestSha256: string; activatedAt: number }>();
  const policy = row && parseEsimCloudPolicies(policiesJson)
    .find((item) => item.packageKey === row.packageKey && item.manifestSha256 === row.manifestSha256);
  if (row && policy) {
    const until = row.activatedAt + policy.accessDurationDays * 86_400_000;
    if (until <= now) return until;
  }
  return currentExpiry();
}

const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
});

function failure(error: unknown) {
  const code = error instanceof Error ? error.message : '';
  const known: Record<string, [string, number]> = {
    UNAUTHORIZED: ['unauthorized', 401],
    ORIGIN: ['origin_rejected', 403],
    CONTRACT_NOT_FOUND: ['contract_not_found', 404],
    CLOUD_ACCESS_BODY_TOO_LARGE: ['invalid_request', 413],
    CONTRACT_UNVERIFIED: ['contract_unverified', 503],
  };
  const [name, status] = known[code] ?? ['cancellation_unavailable', 503];
  return json({ error: name }, status);
}

export function createEsimCancellationApi({ enabled, authenticate, store }: {
  enabled: boolean;
  authenticate: (request: Request) => Promise<string>;
  store: () => ReturnType<typeof esimCancellationStore>;
}) {
  return {
    async GET(request: Request) {
      if (!enabled) return json({ enabled: false });
      try {
        return json({ enabled: true, ...await store().list(await authenticate(request)) });
      } catch (error) { return failure(error); }
    },
    async POST(request: Request) {
      if (!enabled) return json({ error: 'cancellation_unavailable' }, 503);
      try {
        if (request.headers.get('origin') !== new URL(request.url).origin) throw new Error('ORIGIN');
        const owner = await authenticate(request);
        const raw = await readEsimCloudRequest(request);
        let input: unknown;
        try { input = JSON.parse(raw); } catch { return json({ error: 'invalid_request' }, 400); }
        const orderId = input && typeof input === 'object' && Object.keys(input).join() === 'orderId'
          ? (input as { orderId: unknown }).orderId : null;
        if (typeof orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(orderId))
          return json({ error: 'invalid_request' }, 400);
        return json({ cancellation: await store().cancel(owner, orderId) });
      } catch (error) { return failure(error); }
    },
  };
}
