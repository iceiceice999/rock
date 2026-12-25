import { env } from 'cloudflare:workers';
import { esimCloudAccessStore } from './esim-cloud-access';
import { database, requestUser } from './fund-store';
import type { NoahArkDependencies } from './noah-ark-api';

/**
 * こどもの Ark の入口の依存（作業票 286）。環境変数を読むのは、この file だけ。
 * 開くのは NOAH_ARK_CHILDREN=on の時だけ（既定は閉じている。開けるのは本人）。
 * eSIM の人かは、有料の読み方（lib/noah-plan-server.ts）と同じ listActive で読む。
 */
export function noahArkDependencies(): NoahArkDependencies {
  const config = env as unknown as Record<string, string | undefined>;
  const open = config.NOAH_ARK_CHILDREN === 'on';
  return {
    // 閉じている時は、DB の口も取らない（GET は { open: false } だけ、POST は 404）。
    db: open ? database() : null,
    now: Date.now,
    open,
    authenticate: requestUser,
    hasEsim: async (owner) => (await esimCloudAccessStore(database(), env).listActive(owner)).length > 0,
  };
}
