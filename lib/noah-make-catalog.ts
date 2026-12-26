import { eveNeedTypeReady } from './eve-need-builder.ts';
import { createEveNeedShelf, EVE_NEED_SHELF_PREFIX } from './eve-need-types.ts';
import type { EveNeedRequestBucket } from './eve-need-requests.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { NOAH_MAKE_TYPES_MAX, NOAH_MAKE_TYPES_REUSE_MS, noahMakeAdoptId, noahMakeTypeRead, noahMakeTypesServe, type NoahMakeTypeList, type NoahMakeTypeRow } from './noah-make-candidates.ts';

export const NOAH_MAKE_CATALOG_KEY = `${EVE_NEED_SHELF_PREFIX}public.json`;
const TYPE_KEY = /^[a-z]+(?:\.[a-z]+){3}$/u;
const MAX_BYTES = 128_000;
const READ_CONCURRENCY = 4;

type Listing = { typeKey: string; proof: string; keys: string[] };
type Ready = NonNullable<Awaited<ReturnType<typeof eveNeedTypeReady>>>;
type Entry = { row: NoahMakeTypeRow; ready: Ready };

/** 運営が公開を選んだ型を固定の一覧から読む。本人の依頼や他の棚の行を列挙しない。 */
function readManifest(text: string): Listing[] {
  if (new TextEncoder().encode(text).length > MAX_BYTES) throw new Error('invalid type catalog');
  const value = JSON.parse(text) as { schema?: unknown; types?: unknown } | null;
  if (value?.schema !== 'noah-make-catalog/1' || !Array.isArray(value.types) || value.types.length > NOAH_MAKE_TYPES_MAX) throw new Error('invalid type catalog');
  const seen = new Set<string>();
  return value.types.map((value: unknown) => {
    const row = value as Partial<Listing> | null;
    if (!row || Object.keys(row).sort().join() !== 'keys,proof,typeKey' ||
      typeof row.typeKey !== 'string' || !TYPE_KEY.test(row.typeKey) || seen.has(row.typeKey) ||
      !noahMakeAdoptId(row.proof) || !Array.isArray(row.keys) || row.keys.length > 12 ||
      !row.keys.every(key => typeof key === 'string' && key.length <= 30)) throw new Error('invalid type catalog entry');
    seen.add(row.typeKey);
    return { typeKey: row.typeKey, proof: row.proof, keys: row.keys };
  });
}

export function createNoahMakeCatalog(bucket: EveNeedRequestBucket, now: () => number = Date.now) {
  const shelf = createEveNeedShelf(bucket);
  const manifest = async () => {
    const file = await bucket.get(NOAH_MAKE_CATALOG_KEY);
    return file ? readManifest(await file.text()) : [];
  };
  const idOf = (listing: Listing) => sha256Hex(`${listing.typeKey}:${listing.proof}`);
  async function checked(listing: Listing, cells: Pick<typeof shelf, 'cell'>): Promise<Entry | null> {
    const type = await shelf.typeAt(listing.typeKey);
    // 公開一覧と、運営が Jev の試験を通して保存した同じ版の型を照合する。
    if (type?.origin !== 'operator' || type.proof !== listing.proof) return null;
    const ready = await eveNeedTypeReady(cells, type);
    if (!ready) return null;
    // この棚の型は渡された文から結果を返す自分用 Agent。接続や実行権限の登録を行わない。
    const row = noahMakeTypeRead({ id: await idOf(listing), name: ready.plan.name, keys: listing.keys, href: '/noah/engineering?personal=list', connections: [], adopt: true });
    return row ? { row: { ...row, jev: 'type-example-passed', partsUsable: true }, ready } : null;
  }
  async function read() {
    const listings = await manifest();
    const cells = new Map<Parameters<typeof shelf.cell>[0], ReturnType<typeof shelf.cell>>();
    const source = { cell(key: Parameters<typeof shelf.cell>[0]) {
      const prior = cells.get(key);
      if (prior) return prior;
      const next = shelf.cell(key);
      cells.set(key, next);
      return next;
    } };
    const rows: NoahMakeTypeRow[] = [];
    for (let index = 0; index < listings.length; index += READ_CONCURRENCY) {
      for (const entry of await Promise.all(listings.slice(index, index + READ_CONCURRENCY).map(row => checked(row, source)))) {
        if (entry) rows.push(entry.row);
      }
    }
    return rows;
  }
  let cache: { at: number; result: Promise<NoahMakeTypeRow[]> } | null = null;
  function rows() {
    const at = now();
    if (cache && at >= cache.at && at - cache.at < NOAH_MAKE_TYPES_REUSE_MS) return cache.result;
    const result = read().catch(error => {
      if (cache?.result === result) cache = null;
      throw error;
    });
    cache = { at, result };
    return result;
  }
  // 同時の選択だけをまとめる。次に押された時は、同じ番号でも棚を読み直す。
  const selecting = new Map<string, Promise<Ready | null>>();
  async function select(id: string): Promise<Ready | null> {
    const visible: NoahMakeTypeList['types'] = noahMakeTypesServe(await rows());
    if (!visible.some(row => row.id === id && row.adopt)) return null;
    const previous = selecting.get(id);
    if (previous) return previous;
    const pending = (async () => {
      const listings = await manifest();
      const ids = await Promise.all(listings.map(idOf));
      const listing = listings[ids.indexOf(id)];
      return listing ? (await checked(listing, shelf))?.ready ?? null : null;
    })().finally(() => selecting.delete(id));
    selecting.set(id, pending);
    return pending;
  }
  return { rows, select };
}
