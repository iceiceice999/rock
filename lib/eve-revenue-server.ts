import { revenuePool } from './eve-revenue-pool';
import { noahComputePoolConfig } from './noah-compute-pool-server';
import { env } from 'cloudflare:workers';
import { hasRockstarPasswordCookie } from './rockstar-password';
import { requestUser } from './request-auth';
import { noahCloudDependencies } from './noah-cloud-server';
import { noahProfileStore } from './noah-profile-server';
import { profileKeys } from './noah-profile-store';
import { noahReviewerAccess } from './noah-reviewer';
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
  NOAH_PROFILE_KEYS?: string;
  NOAH_REVIEWER_USER_IDS?: string;
  NOAH_REVIEWER_OWNER_SCOPES?: string;
};
async function operator(owner: string) {
  if (!owner || owner.startsWith('noah-browser:')) return false;
  const access = noahReviewerAccess(
    async () => owner,
    config.NOAH_REVIEWER_USER_IDS,
    config.NOAH_REVIEWER_OWNER_SCOPES,
  );
  await access.authenticate(new Request('https://avoado.si/'));
  return access.reviewers.includes(owner);
}
async function service(): Promise<RevenueDeps> {
  const bucket = config.BUCKET,
    keys = profileKeys(config.NOAH_PROFILE_KEYS);
  if (!bucket || !keys) throw Error('storage');
  const cipher = (key: string) =>
    noahSnsCipher(keys.keys[key], 'eve-revenue-v1')!;
  const base = noahCloudDependencies();
  if (!base.freeRuntime) throw Error('runtime');
  const pool = revenuePool(base.db, await noahComputePoolConfig());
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
export async function tickRevenue() {
  await revenueTick(await service());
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
  const local =
    hasRockstarPasswordCookie(request) ||
    /(?:^|;\s*)(?:__Host-)?jennifer_access=/.test(
      request.headers.get('cookie') ?? '',
    );
  if (!local) return json({ error: 'account' }, 401);
  const owner = await requestUser(request, {
    allowDeviceSession: false,
    allowEsimCloudIdentity: false,
  }).catch(() => null);
  if (!owner) return json({ error: 'account' }, 401);
  if (!(await operator(owner))) return json({ error: 'forbidden' }, 403);
  try {
    const deps = await service(),
      row = await deps.read();
    if (row && row.value.owner !== owner)
      return json({ error: 'occupied' }, 409);
    const ownerScope = await ownerScopeFor(owner);
    const show = (s?: RevenueState, ready?: boolean) =>
      json({
        ownerScope,
        ready,
        priority: s?.priority,
        running: s?.running ?? false,
        state: s?.state ?? '停止中',
        turns: s?.turns ?? 0,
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
      row.value.state = '停止中';
      if (!(await deps.save(row.value, row.etag)))
        return json({ error: 'retry' }, 409);
      await deps.cancelPool?.(row.value.pool);
      return show(row.value);
    }
    if (
      input.action !== 'start' ||
      !noahCloudId(input.agentId) ||
      input.confirm !== true
    )
      return json({ error: 'request' }, 400);
    if (row?.value.running) return show(row.value);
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
      priority: input.priority,
      running: true,
      due: Date.now(),
      state: '開始待ち',
    };
    if (!(await deps.save(value, row?.etag ?? null)))
      return json({ error: 'retry' }, 409);
    return show(value);
  } catch {
    return json({ error: 'unavailable' }, 503);
  }
}
