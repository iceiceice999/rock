import { env } from 'cloudflare:workers';
import { esimCloudAccessStore } from './esim-cloud-access';
import { database, requestUser } from './fund-store';
import { noahCloudRuntime } from './noah-cloud-api';
import { noahCloudDigest } from './noah-cloud-contract';
import { noahReviewerAccess } from './noah-reviewer';
import type { NoahCharacterDependencies } from './noah-character-api';

/**
 * キャラクターの入口の依存（作業票 281）。環境変数を読むのは、この file だけ。
 * 開くのは NOAH_CHARACTERS=on の時だけ（既定は閉じている）。operator・owner-v1:… で、人を限って開ける（lib/noah-setting-scope.ts）。券を配れるのは、審査者だけ。
 * eSIM を始めた時の券は、別の設定 NOAH_CHARACTER_ESIM_TICKET=on の時だけ（既定は閉じている）。
 * 乱数は、要求ごとに crypto.getRandomValues で 1 つ作る（Math.random は使わない）。
 */
export function noahCharacterDependencies(open = (env as unknown as Record<string, string | undefined>).NOAH_CHARACTERS === 'on'): NoahCharacterDependencies {
  const config = env as unknown as Record<string, string | undefined>;
  return {
    // 閉じている時は、DB の口も取らない（GET は { open: false } だけ、POST は 404）。
    db: open ? database() : null,
    now: Date.now,
    rand: () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296,
    open,
    ...noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES),
    esimTicket: config.NOAH_CHARACTER_ESIM_TICKET === 'on',
    hasEsim: async (owner) => (await esimCloudAccessStore(database(), env).listActive(owner)).length > 0,
    // かぶりのニューロン。トラのゲームのごほうびと同じ、無料クラウドの月の上限の中へ足す。使えない時は 0。
    grantNeurons: async (owner, run, coins) => {
      // 作業票 283: NOAH_NEURON_PAID が開いている時は、計算枠の台帳（grant。運営が出す、もらった分）で渡す。閉じている時は、今のまま。
      if (config.NOAH_NEURON_PAID === 'on') {
        const [{ noahNeuronMeter }, { NOAH_COIN_NEURONS }, { ownerScopeFor }] = await Promise.all([import('./noah-neuron-server'), import('./noah-character-api'), import('./owner-intent')]);
        const meter = noahNeuronMeter();
        if (meter) return { granted: await meter.grantCharacter(await ownerScopeFor(owner), run, coins * NOAH_COIN_NEURONS, Date.now()) };
      }
      const { NOAH_CLOUD_MODE, NOAH_CLOUD_URL, NOAH_CLOUD_KEY } = config;
      if (NOAH_CLOUD_MODE !== 'free') return { granted: 0 };
      const response = await noahCloudRuntime({ url: NOAH_CLOUD_URL, key: NOAH_CLOUD_KEY })({
        action: 'character-grant', owner: await noahCloudDigest(owner), run, coins,
      });
      if (!response.ok) { await response.body?.cancel(); return { granted: 0 }; }
      const body = await response.json() as { granted?: unknown };
      return { granted: typeof body.granted === 'number' ? body.granted : 0 };
    },
  };
}

/** 入口の依存。設定が人を限っている時は、開いている人だけに開く。 */
export async function noahCharacterDependenciesFor(request: Request): Promise<NoahCharacterDependencies> {
  const { noahSettingOpenFor } = await import('./noah-setting-server');
  return noahCharacterDependencies(await noahSettingOpenFor(request, (env as unknown as Record<string, string | undefined>).NOAH_CHARACTERS));
}
