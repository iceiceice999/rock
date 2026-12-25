import { noahMakeCandidatesApi } from '@/lib/noah-make-candidates-server';

/**
 * 確かめた型の一覧を読む口（W-eve-search-to-build-3）。読むだけ。検索の言葉は、受け取らない。
 * 設定（EVE_MAKE_ONE_TAP と EVE_MAKE_READY）が閉じている時は、本人も棚も読まずに 404 を返す。
 */
export const GET = (request: Request) => noahMakeCandidatesApi()(request);
