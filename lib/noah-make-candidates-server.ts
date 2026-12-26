import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { eveOneTapConfig } from './eve-one-tap-server';
import type { EveNeedRequestBucket } from './eve-need-requests';
import { createNoahMakeAdoptApi } from './noah-make-adopt-api';
import { createNoahMakeCandidatesApi } from './noah-make-candidates-api';
import { createNoahMakeCatalog } from './noah-make-catalog';

const catalogs = new WeakMap<EveNeedRequestBucket, ReturnType<typeof createNoahMakeCatalog>>();
function config() {
  const bindings = env as unknown as Record<string, string | undefined> & { BUCKET?: EveNeedRequestBucket };
  const bucket = bindings.BUCKET;
  let catalog = bucket && catalogs.get(bucket);
  if (bucket && !catalog) {
    catalog = createNoahMakeCatalog(bucket);
    catalogs.set(bucket, catalog);
  }
  const cloud = bindings.NOAH_CLOUD_MODE === 'free' &&
    /^https:\/\/noah-free-cloud-agents\.[a-z0-9-]+\.workers\.dev$/.test(bindings.NOAH_CLOUD_URL ?? '') &&
    (bindings.NOAH_CLOUD_KEY?.length ?? 0) >= 32;
  return { catalog, cloud, open: eveOneTapConfig().ready };
}

export function noahMakeCandidatesApi() {
  const { catalog, cloud, open } = config();
  return createNoahMakeCandidatesApi({ open, authenticate: requestUser, shelf: cloud && catalog ? catalog.rows : async () => [], cloud });
}

export function noahMakeAdoptApi() {
  const { catalog, cloud, open } = config();
  return createNoahMakeAdoptApi({
    open: open && cloud && !!catalog,
    authenticate: requestUser, catalog: catalog ?? { select: async () => null }, database,
  });
}
