/**
 * 確かめた型の一覧を読む口（W-eve-search-to-build-3）。読むだけ。
 *
 * - 一覧は、検索の言葉を付けずに、まとめて返す。問い（?…）の付いた求めは、受け付けない（言葉を URL と記録に載せない）。
 * - 返すのは、Jev の例題に通り、部品が今も使える型だけ。1 回に 200 件まで（候補）。型が 20（候補）そろう前は、1 件も返さない。
 * - 5 分（候補）は、同じ答えを使い回してよい（Cache-Control）。
 * - 設定が閉じている時は、本人も棚も読まずに 404。棚が読めない時は 503（画面は、今の「待つ」を出す）。
 * - 記録（ログ）に、何も書かない。
 */
import { NOAH_MAKE_TYPES_REUSE_MS, noahMakeTypesServe, type NoahMakeTypeList, type NoahMakeTypeRow } from './noah-make-candidates.ts';
import { ownerScopeFor } from './owner-intent.ts';

export const NOAH_MAKE_TYPES_NO_WORDS = '一覧は、言葉を付けずに読んでください。';

export function createNoahMakeCandidatesApi(deps: {
  /** 「すぐ使える」の入口が開いているか（設定 EVE_MAKE_ONE_TAP と EVE_MAKE_READY の両方）。 */
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  /** 確かめた型の棚を読む。棚が無い間は、空の並びを返す。 */
  shelf: () => Promise<readonly NoahMakeTypeRow[]>;
  /** 本人がつないである物の番号。分からない時は null（つなぐ物がある型は、候補にしない）。 */
  connected?: (owner: string) => Promise<readonly string[] | null>;
  /** 今すぐ動かせる無料のクラウドがあるか。 */
  cloud: boolean;
}) {
  const json = (value: unknown, status = 200, cache = 'private, no-store') => Response.json(value, { status, headers: {
    'Cache-Control': cache, Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff',
  } });
  return async (request: Request) => {
    try {
      if (!deps.open) return json({ error: 'not_found' }, 404);
      if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
      if (new URL(request.url).search) return json({ error: NOAH_MAKE_TYPES_NO_WORDS }, 400);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner);
      const types = noahMakeTypesServe(await deps.shelf());
      const connected = types.length && deps.connected ? await deps.connected(owner).catch(() => null) : null;
      const body: NoahMakeTypeList & { ownerScope: string } = { ownerScope, types, connected: connected ? [...connected] : null, execution: deps.cloud ? 'cloud' : null };
      return json(body, 200, `private, max-age=${String(NOAH_MAKE_TYPES_REUSE_MS / 1000)}`);
    } catch (error) {
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'Noahを読み直して利用を開始してください。' }, 401);
      return json({ error: '型の一覧を読めませんでした。' }, 503);
    }
  };
}
