/**
 * Cabin の入口の依存（作業票 285）。環境変数を読むのは、この file だけ。
 * 開くのは NOAH_CABINS=on で、計算枠の台帳（NOAH_COMPUTE_POOL）が開いている時だけ（既定は閉じている。開けるのは本人）。
 * - 本人: eSIM の鍵（app/api/noah/point-market/route.ts と同じ読み方）。計算枠の台帳の持ち主と同じ人（eSIM の鍵の持ち主）になる。
 * - eSIM の人か: eSIM の利用権（lib/noah-plan-server.ts の noahPlanSourceWithEsim が使うのと同じ listActive）。新しい読み方は作らない。
 * - 作った人: 名義の記録（noah_akira_titles）の最初の行（cause='first'）の持ち主。記録が無い時は null（だれも Cabin を作れない）。
 * - 祖先の作者: 作業票 290 の lib/noah-lineage-creators.ts が main に入るまでは、渡さない（祖先はいない。5% は全部タンク）。
 * - こども: 作業票 286 では、こどもは親の行にぶら下がる記録で、自分の口座を持たない。だから、今は買う道が無い。口だけ置く（偽）。
 */
import { env } from 'cloudflare:workers';
import { database } from './fund-store';
import { esimCloudAccessStore, esimCloudRequestToken } from './esim-cloud-access';
import { readPoolConfig } from './noah-compute-pool-config';
import { parseAkiraFlags } from './noah-akira-config';
import { createNoahCabinApi, type NoahCabinDependencies } from './noah-cabin-api';
import { createNoahCabinStore } from './noah-cabin-store';
import { noahAgentRange, type NoahAgentRange } from './noah-cabin';

const isOpen = (config: Record<string, unknown>) => config.NOAH_CABINS === 'on' && readPoolConfig(config) !== null;

export function noahCabinDependencies(): NoahCabinDependencies {
  const config = env as unknown as Record<string, string | undefined>;
  const open = isOpen(config);
  const db = open ? database() : null;
  const realm = parseAkiraFlags(config).realm;
  return {
    open, db, pool: open ? readPoolConfig(config) : null, now: Date.now,
    // 読み方は /api/noah/point-market と同じ（eSIM の鍵で、Noah の範囲）。書く時の同じ画面からの確かめは、入口がする。
    authenticate: async (request) => {
      const token = esimCloudRequestToken(request);
      if (!token) throw new Error('UNAUTHORIZED');
      return (await esimCloudAccessStore(database(), env).authenticateContext(token, 'noah')).owner;
    },
    hasEsim: async (owner) => (await esimCloudAccessStore(database(), env).listActive(owner)).length > 0,
    isChild: async () => false,
    creatorOf: async (familyKey) => {
      try {
        const row = await database().prepare(
          "SELECT owner_id FROM noah_akira_titles WHERE realm=? AND agent_ref=? AND cause='first' ORDER BY effective_at, created_at LIMIT 1",
        ).bind(realm, familyKey).first<{ owner_id: string }>();
        return row?.owner_id ?? null;
      } catch { return null; }
    },
  };
}

export const noahCabinApi = () => createNoahCabinApi(noahCabinDependencies());

/**
 * 範囲の門（lib/noah-cloud-api.ts の start）が読む。閉じている時は undefined（今の動きのまま。何も読まない）。
 * Cabin を持っていて、今も eSIM が有効な時だけ、作った人が決めた物差しを返す。読めない時は null（今の動き）。
 */
export function noahCabinRangeReader(): ((owner: string, familyKeys: readonly string[]) => Promise<NoahAgentRange | null>) | undefined {
  const config = env as unknown as Record<string, string | undefined>;
  if (!isOpen(config)) return undefined;
  const pool = readPoolConfig(config)!;
  return async (owner, familyKeys) => {
    try {
      const held = await createNoahCabinStore(database(), pool).holding(owner, familyKeys);
      if (!held) return null;
      if ((await esimCloudAccessStore(database(), env).listActive(owner)).length === 0) return null;
      return noahAgentRange({ hasPass: true, hasCabin: true, perks: held.perks });
    } catch { return null; }
  };
}
