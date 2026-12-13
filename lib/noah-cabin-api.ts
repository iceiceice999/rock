/**
 * Cabin の入口 GET・POST /api/noah/cabins（作業票 285。設計: docs/noah/pass-cabin-ark-20261213.md の 7 章）。
 *
 * - 開くのは NOAH_CABINS=on で、計算枠の台帳（NOAH_COMPUTE_POOL）が開いている時だけ。閉じている時は、GET も POST も 404（DB に触らない）。
 * - GET ?familyKey=: 数・売れた数・最初の値段・売りに出ている席（安い順）・直近の取引 20 件・本人の席・本人の残り。
 * - POST の action: series.create（作った人だけ）・series.close（作った人だけ）・buy.first・list・unlist・buy。
 * - 買う時（buy・buy.first）は、本人が見た値段（priceNeurons）と依頼番号（requestId）を一緒に送る。値段が変わっていたら 409。
 * - 買う・売りに出す・series.create は、eSIM の人だけ（eSIM の利用権。lib/noah-plan-server.ts と同じ読み方）。
 *   eSIM をやめた後も、持っている席は消さない（広い範囲は、範囲の門で、eSIM が有効な間だけ効く）。
 * - こどもの登録の人は、買えない（isChild の口。作業票 286 では、こどもは自分の口座を持たないので、今は買う道が無い）。
 * - 円で買う道、円に替える道は、無い（口も無い）。後払い（作業票 283）にはつながない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { poolAdmits, type PoolConfig } from './noah-compute-pool-config.ts';
import { noahCabinPerks, noahCabinPrice, noahCabinSupply, type NoahLineageGenerations } from './noah-cabin.ts';
import { createNoahCabinStore } from './noah-cabin-store.ts';

type Database = Pick<D1Database, 'prepare' | 'batch'>;
export type NoahCabinDependencies = {
  /** NOAH_CABINS=on の時だけ true。 */
  open: boolean;
  /** 開いている時だけ渡す。閉じている時は null（DB に触らない）。 */
  db: Database | null;
  /** 計算枠の台帳の設定。台帳が閉じている時は null（Cabin も閉じる）。 */
  pool: PoolConfig | null;
  now: () => number;
  /** 本人。サインインしていない時は Error('UNAUTHORIZED') を投げる。 */
  authenticate: (request: Request) => Promise<string>;
  /** eSIM の利用権があるか。 */
  hasEsim: (owner: string) => Promise<boolean>;
  /** こどもの登録の人か（作業票 286）。既定は偽（今、こどもは自分の口座を持たない）。 */
  isChild?: (owner: string) => Promise<boolean>;
  /** Agent を作った人。分からない時は null（だれも Cabin を作れない）。 */
  creatorOf: (familyKey: string) => Promise<string | null>;
  /** 祖先の作者（代ごと）。無い時は、祖先はいない（5% は全部タンク）。 */
  lineageCreators?: (familyKey: string) => Promise<NoahLineageGenerations>;
};

const HEADERS = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });
/** Agent の家族の鍵（noah_intake_families.id の形。3〜400 字。空白と制御文字なし）。 */
const FAMILY = /^[\x21-\x7e]{3,400}$/u;
const CABIN = /^[\x21-\x7e]{3,400}#[1-9]\d{0,4}$/u;
const REQUEST = /^[A-Za-z0-9_-]{8,80}$/u;
const familyOfCabin = (cabinId: string) => cabinId.slice(0, cabinId.lastIndexOf('#'));

export function createNoahCabinApi(deps: NoahCabinDependencies) {
  return async (request: Request) => {
    if (!deps.open || !deps.db || !deps.pool) return json({ error: 'not_found' }, 404);
    const pool = deps.pool;
    const store = createNoahCabinStore(deps.db, pool, { lineageCreators: deps.lineageCreators });
    const at = deps.now();
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: 'method' }, 405);
      const url = new URL(request.url);
      if (request.method === 'GET') {
        const familyKey = url.searchParams.get('familyKey');
        if (!familyKey || !FAMILY.test(familyKey)) return json({ error: 'invalid_request' }, 400);
        let owner: string | null = null;
        try { owner = await deps.authenticate(request); } catch (error) {
          if (!(error instanceof Error && error.message === 'UNAUTHORIZED')) throw error;
        }
        const [board, creator] = await Promise.all([store.board(familyKey, owner), deps.creatorOf(familyKey)]);
        const balance = owner && poolAdmits(pool, owner) ? (await store.ledger.balance(owner, at)).total : null;
        return json({
          open: true, familyKey,
          series: board.series && {
            supply: board.series.supply, priceNeurons: board.series.priceNeurons, perks: board.series.perks, state: board.series.state,
          },
          sold: board.sold, listings: board.listings, trades: board.trades, mine: board.mine,
          signedIn: owner !== null, isCreator: owner !== null && owner === creator, balance, now: at,
        });
      }
      const owner = await deps.authenticate(request);
      if (request.headers.get('origin') !== url.origin) return json({ error: 'origin' }, 403);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'invalid_request' }, 415);
      const input = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 4000))) as Record<string, unknown>;
      if (!input || typeof input !== 'object' || Array.isArray(input)) return json({ error: 'invalid_request' }, 400);
      if (!poolAdmits(pool, owner)) throw new NoahAgentError('ニューロンの台帳を、まだ使えません。', 403);
      const esim = async () => {
        let ok = false;
        try { ok = await deps.hasEsim(owner); } catch { ok = false; }
        if (!ok) throw new NoahAgentError('Cabin は、eSIM の人だけが持てます。', 403);
      };
      const adult = async () => {
        if (deps.isChild && await deps.isChild(owner)) throw new NoahAgentError('こどもの登録では、Cabin を持てません。', 403);
      };
      const buying = () => {
        if (!pool.accepting) throw new NoahAgentError('今は、売り買いを止めています。', 503);
      };
      const price = noahCabinPrice(input.priceNeurons);
      switch (input.action) {
        case 'series.create': {
          const familyKey = input.familyKey, supply = noahCabinSupply(input.supply), perks = noahCabinPerks(input.perks);
          if (typeof familyKey !== 'string' || !FAMILY.test(familyKey) || supply === null || price === null || !perks)
            return json({ error: 'invalid_request' }, 400);
          if ((await deps.creatorOf(familyKey)) !== owner) throw new NoahAgentError('Cabin を作れるのは、この Agent を作った人だけです。', 403);
          await esim();
          const series = await store.createSeries({ familyKey, creator: owner, supply, priceNeurons: price, perks, now: at });
          return json({ series }, 201);
        }
        case 'series.close': {
          const familyKey = input.familyKey;
          if (typeof familyKey !== 'string' || !FAMILY.test(familyKey)) return json({ error: 'invalid_request' }, 400);
          return json({ series: await store.close(familyKey, owner) });
        }
        case 'buy.first': {
          const familyKey = input.familyKey, requestId = input.requestId;
          if (typeof familyKey !== 'string' || !FAMILY.test(familyKey) || price === null || typeof requestId !== 'string' || !REQUEST.test(requestId))
            return json({ error: 'invalid_request' }, 400);
          buying(); await esim(); await adult();
          const done = await store.buyFirst({ familyKey, buyer: owner, priceNeurons: price, requestId, now: at });
          return json({ trade: done.trade, already: done.already }, done.already ? 200 : 201);
        }
        case 'buy': {
          const cabinId = input.cabinId, requestId = input.requestId;
          if (typeof cabinId !== 'string' || !CABIN.test(cabinId) || price === null || typeof requestId !== 'string' || !REQUEST.test(requestId))
            return json({ error: 'invalid_request' }, 400);
          buying(); await esim(); await adult();
          const done = await store.buy({ cabinId, buyer: owner, priceNeurons: price, requestId, now: at });
          return json({ trade: done.trade, already: done.already }, done.already ? 200 : 201);
        }
        case 'list': {
          const cabinId = input.cabinId;
          if (typeof cabinId !== 'string' || !CABIN.test(cabinId) || price === null) return json({ error: 'invalid_request' }, 400);
          buying(); await esim();
          await store.list({ cabinId, seller: owner, priceNeurons: price, now: at });
          return json({ board: await store.board(familyOfCabin(cabinId), owner) });
        }
        case 'unlist': {
          const cabinId = input.cabinId;
          if (typeof cabinId !== 'string' || !CABIN.test(cabinId)) return json({ error: 'invalid_request' }, 400);
          await store.unlist({ cabinId, seller: owner });
          return json({ board: await store.board(familyOfCabin(cabinId), owner) });
        }
        default:
          return json({ error: 'invalid_action' }, 400);
      }
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'signin' }, 401);
      if (error instanceof Error && error.message === 'ORIGIN') return json({ error: 'origin' }, 403);
      if (error instanceof SyntaxError) return json({ error: 'invalid_request' }, 400);
      throw error;
    }
  };
}
