import { tradeGateway } from './eve-revenue-gateway';
import { cloudCopyPrice, orderSummary, tradeProfile, tradeTick } from './eve-revenue-trade';
import { revenuePool } from './eve-revenue-pool';
import { noahComputePoolConfig } from './noah-compute-pool-server';
import { env } from 'cloudflare:workers';
import { noahCloudRuntime } from './noah-cloud-api';
import { noahNeuronMeter } from './noah-compute-neurons';
import { NO_OWN_DEVICES } from './noah-own-device-first';
import { revenueAccount } from './eve-revenue-identity';
import { noahCloudDependencies } from './noah-cloud-server';
import { noahProfileStore } from './noah-profile-server';
import { profileKeys } from './noah-profile-store';
import { noahIsOperator } from './noah-operator';
import { noahSnsCipher } from './noah-sns-accounts';
import { standingCloudRuntime } from './noah-standing-server';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent';
import { boundedNoahBody } from './noah-agent-api';
import { noahCloudId } from './noah-cloud-contract';
import {
  discoverRevenue,
  revenueSkills,
  revenueTick,
  type RevenueDeps,
  type RevenueState,
} from './eve-revenue-cloud';

const path = 'noah-private/eve-revenue/v1/operation';
const config = env as unknown as {
  BUCKET?: R2Bucket;
  EVE_CLOUD_ORDERS?: string;
  /** 'on' の時だけ、クラウドへ回した計算を本人のニューロンから引く（既定は閉。先に無料のクラウドの Worker の配備が要る）。 */
  EVE_REVENUE_NEURONS?: string;
  NOAH_CLOUD_URL?: string;
  NOAH_CLOUD_KEY?: string;
  NOAH_PROFILE_KEYS?: string;
  NOAH_REVIEWER_USER_IDS?: string;
  NOAH_REVIEWER_OWNER_SCOPES?: string;
};
async function operator(owner: string) {
  return noahIsOperator(owner, config);
}
async function service(): Promise<RevenueDeps> {
  const bucket = config.BUCKET,
    keys = profileKeys(config.NOAH_PROFILE_KEYS);
  if (!bucket || !keys) throw Error('storage');
  const cipher = (key: string) =>
    noahSnsCipher(keys.keys[key], 'eve-revenue-v1')!;
  const base = noahCloudDependencies();
  if (!base.freeRuntime) throw Error('runtime');
  const pool = revenuePool(base.db, await noahComputePoolConfig(), Date.now, 1, {
    own: NO_OWN_DEVICES,
    neurons:
      config.EVE_REVENUE_NEURONS === 'on'
        ? noahNeuronMeter(noahCloudRuntime({ url: config.NOAH_CLOUD_URL, key: config.NOAH_CLOUD_KEY }))
        : undefined,
  });
  return {
    rank: pool.rank,
    cancelPool: pool.cancel,
    now: Date.now,
    runtime: standingCloudRuntime(base),
    discover: discoverRevenue,
    profile: async (owner) =>
      (await operator(owner))
        ? (await noahProfileStore().load(owner)).profile
        : null,
    async read() {
      const obj = await bucket.get(path);
      if (!obj) return null;
      const data = await obj.json<{ key: string; body: string }>();
      const value = await cipher(data.key).open<RevenueState>(
        'operator',
        path,
        data.body,
      );
      return { value, etag: obj.etag };
    },
    async save(value, etag) {
      const body = await cipher(keys.active).seal('operator', path, value);
      const saved = await bucket.put(
        path,
        JSON.stringify({ key: keys.active, body }),
        { onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' } },
      );
      return saved?.etag ?? null;
    },
  };
}
/** 運転の画面の「開いている・閉じている」が読む口（lib/noah-automation-status.ts）。読むだけ。 */
export async function readRevenueState() {
  return (await service()).read();
}
export async function tickRevenue() {
  const deps = await service();
  // Process funded work before looking for new work. An upstream outage or
  // missing/invalid trade configuration must not disable existing draft jobs.
  if (config.EVE_CLOUD_ORDERS) {
    try {
      const gateway = await tradeGateway(config.EVE_CLOUD_ORDERS);
      if (gateway) await tradeTick(deps, gateway);
    } catch {
      console.warn('Eve cloud orders unavailable');
    }
  }
  await revenueTick(deps);
}
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'private,no-store',
      Vary: 'Cookie, Authorization',
    },
  });
export async function revenueRequest(request: Request) {
  try {
    // 本人か運営者かを確かめられない時は、運営者でない人と同じに断る。始める・止めるは、運営者だけ。
    const owner = await revenueAccount(request).catch(() => undefined);
    if (owner === null && request.method === 'GET') return json({ error: 'account' }, 401);
    if (!owner || !(await operator(owner).catch(() => false))) return json({ error: 'forbidden' }, 403);
    const deps = await service(),
      row = await deps.read();
    if (row && row.value.owner !== owner)
      return json({ error: 'occupied' }, 409);
    const ownerScope = await ownerScopeFor(owner);
    // 今の状態の版。保存のたびに変わる。「始める」は、この版を見た画面からだけ受ける。
    let version = row?.etag ?? null;
    const show = (s?: RevenueState, ready?: boolean) =>
      json({
        ownerScope,
        version,
        orders: orderSummary(s?.orders),
        ordersConfigured: Boolean(config.EVE_CLOUD_ORDERS),
        ready,
        priority: s?.priority,
        running: s?.running ?? false,
        state: s?.state ?? '停止中',
        turns: s?.turns ?? 0,
        planOnly: s?.planOnly ?? false,
        lastChecked: s?.lastChecked ?? null,
        proposed: s?.proposed ?? 0,
        inferenceAttempts: s?.inferenceAttempts ?? 0,
        compute: s?.pool ?? null,
        results: s?.results ?? [],
        due: s?.due ?? null,
      });
    if (request.method === 'GET')
      return show(
        row?.value,
        revenueSkills(await deps.profile(owner)).length > 0,
      );
    if (
      request.method !== 'POST' ||
      request.headers.get('origin') !== 'https://avoado.si' ||
      request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope ||
      !request.headers.get('content-type')?.startsWith('application/json')
    )
      return json({ error: 'intent' }, 403);
    const input = JSON.parse(
      new TextDecoder().decode(await boundedNoahBody(request, 512)),
    );
    if (input.action === 'stop') {
      if (!row || !row.value.running) return show(row?.value);
      delete row.value.priority;
      row.value.running = false;
      if (row.value.orders) row.value.orders.enabled = false;
      row.value.state = '停止中';
      version = await deps.save(row.value, row.etag);
      if (!version) return json({ error: 'retry' }, 409);
      await deps.cancelPool?.(row.value.pool);
      return show(row.value);
    }
    if (input.action === 'start-orders') {
      if (!row || input.confirm !== true || input.policy !== 'copy-review/1' ||
          input.agentId !== row.value.agentId || input.price !== cloudCopyPrice)
        return json({ error: 'request' }, 400);
      const gateway = await tradeGateway(config.EVE_CLOUD_ORDERS);
      if (!gateway) return json({ error: 'orders-unconfigured' }, 409);
      const s = row.value;
      const revision = await tradeProfile(deps, s, gateway);
      if (revision === null || (s.orders && s.orders.pin !== gateway.pin) ||
          (s.orders?.job && s.orders.revision !== revision))
        return json({ error: 'changed' }, 409);
      if (s.orders?.enabled) return show(s);
      s.orders = { closed: {}, ...s.orders, enabled: true, revision, pin: gateway.pin,
        due: Date.now(), status: '売り場と委任の確認待ち' };
      version = await deps.save(s, row.etag);
      if (!version) return json({ error: 'retry' }, 409);
      return show(s);
    }
    if (
      input.action !== 'start' ||
      (input.planOnly !== undefined && typeof input.planOnly !== 'boolean') ||
      !noahCloudId(input.agentId) ||
      input.confirm !== true
    )
      return json({ error: 'request' }, 400);
    if (row?.value.running) return show(row.value);
    // 遅れて届いた、または送り直された「始める」で、止めた後に動き出さないようにする。
    if (input.version !== version) return json({ error: 'changed' }, 409);
    const skills = revenueSkills(await deps.profile(owner));
    if (input.priority !== undefined && !skills.includes(input.priority))
      return json({ error: 'skills' }, 409);
    if (!skills.length) return json({ error: 'skills' }, 409);
    const agentId = input.agentId;
    const { connectionId, connected, digest } = await deps.runtime.inspect(
      owner,
      agentId,
    );
    if (!connected || !connectionId || !digest)
      return json({ error: 'connection' }, 409);
    const old = row?.value;
    if (old?.pending && input.planOnly === true)
      return json({ error: 'pending' }, 409);
    if (
      old &&
      (old.agentId !== agentId ||
        old.connectionId !== connectionId ||
        old.digest !== digest)
    )
      return json({ error: 'changed' }, 409);
    const value: RevenueState = {
      owner,
      agentId,
      connectionId,
      digest,
      turns: 0,
      versions: {},
      results: [],
      seen: [],
      ...old,
      orders: old?.orders && { ...old.orders, enabled: false },
      planOnly: input.planOnly === true,
      priority: input.priority,
      running: true,
      due: Date.now(),
      state: '開始待ち',
    };
    version = await deps.save(value, version);
    if (!version)
      return json({ error: 'retry' }, 409);
    return show(value);
  } catch {
    return json({ error: 'unavailable' }, 503);
  }
}
