import { env } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { noahCloudRuntime } from './noah-cloud-api';
import { noahCloudDigest } from './noah-cloud-contract';
import { noahReviewerAccess } from './noah-reviewer';
import { NOAH_COIN_NEURONS, type NoahCharacterDependencies } from './noah-character-api';
import { noahNeuronMeter } from './noah-neuron-server';
import { ownerScopeFor } from './owner-intent';

/**
 * キャラクターの入口の依存（作業票 281）。環境変数を読むのは、この file だけ。
 * 開くのは NOAH_CHARACTERS=on の時だけ（既定は閉じている）。券を配れるのは、審査者だけ。
 * 乱数は、要求ごとに crypto.getRandomValues で 1 つ作る（Math.random は使わない）。
 */
export function noahCharacterDependencies(): NoahCharacterDependencies {
  const config = env as unknown as Record<string, string | undefined>;
  const open = config.NOAH_CHARACTERS === 'on';
  return {
    // 閉じている時は、DB の口も取らない（GET は { open: false } だけ、POST は 404）。
    db: open ? database() : null,
    now: Date.now,
    rand: () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296,
    open,
    ...noahReviewerAccess(requestUser, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES),
    // かぶりのニューロン。トラのゲームのごほうびと同じ、無料クラウドの月の上限の中へ足す。使えない時は 0。
    grantNeurons: async (owner, run, coins) => {
      // 作業票 283: NOAH_NEURON_PAID が開いている時は、計算枠の台帳（grant。運営が出す、もらった分）で渡す。閉じている時は、今のまま。
      const meter = noahNeuronMeter();
      if (meter) return { granted: await meter.grantCharacter(await ownerScopeFor(owner), run, coins * NOAH_COIN_NEURONS, Date.now()) };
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
