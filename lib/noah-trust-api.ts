/**
 * 任せ方の入口と、仕組みの側が呼ぶ関数（作業票 298・docs/services/noah-trust.md の「入口」）。
 * 本人の確かめ・同じ Noah からの操作か・OWNER_SCOPE_HEADER・JSON だけ・Cache-Control・body の大きさは、/api/noah/standing と同じ形。
 * 開いていない時（open: false）は、GET が { open: false }、POST が 404。request は work に trust、ほかに ask（via: 'screen-only'）を返し、D1 に触らない。
 * 他人の行の id は 404（あるか無いかを教えない）。版（revision）が合わない時と、待ちでない物に答えた時は 409。
 */
import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { noahCloudId } from './noah-cloud-contract.ts';
import type { DelegationMode } from './noah-profile-contract.ts';
import {
  NOAH_TRUST_BODY_BYTES, NOAH_TRUST_CATEGORIES, NOAH_TRUST_RECENT, NOAH_TRUST_TELL_PUSHES_PER_DAY, NOAH_TRUST_WAIT_MS,
  noahTrustCapProblem, noahTrustCategory, noahTrustClosedDecision, noahTrustDay, noahTrustDayStart, noahTrustDecide, noahTrustItems,
  noahTrustLevel, noahTrustLevelProblem, noahTrustMoreSource, noahTrustPushSource, noahTrustRef, noahTrustSource, noahTrustTarget,
  type NoahTrustCategory, type NoahTrustLevel, NOAH_TRUST_SCREEN_ONLY,
} from './noah-trust.ts';
import type { NoahTrustStore, TrustRequestRow, TrustVia } from './noah-trust-store.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

const DAY = 24 * 60 * 60 * 1000;

/** 仕組みの側が request に渡す物。値そのもの（名前・口座番号・書類）は渡さない。 */
export type NoahTrustRequestInput = {
  category: NoahTrustCategory;
  /** 呼んだ仕組みの名前（例: reward-scout）。 */
  source: string;
  /** 呼んだ仕組みの中の番号（ID の形だけ）。 */
  sourceRef: string;
  /** 動き 1 つの鍵。同じ鍵の 2 回目は、前の行の答えを返す（行を増やさない・知らせを重ねない）。 */
  actionKey: string;
  /** 送り先の名前（ドメインかサービス名。80 字まで）。 */
  target: string;
  /** 項目の種類の名前（lib/noah-trust.ts の NOAH_TRUST_ITEM_KINDS）。 */
  items?: string[];
  /** 額（最小単位）。money_out で上限額と比べる。 */
  amountMinor?: number | null;
  currency?: string | null;
  /** 今ある「接続ごとの任せる範囲」で見る接続と操作（lib/noah-profile-store.ts の authorize と同じ 3 つ）。無ければ範囲は見ない。 */
  connection?: { target: string; action: string; digest: string };
};
export type NoahTrustRequestView = {
  id: string; category: NoahTrustCategory; kind: 'ask' | 'tell'; state: TrustRequestRow['state']; source: string; target: string; items: string[];
  amountMinor: number | null; currency: string | null; createdAt: number; expiresAt: number; decidedAt: number | null; decidedVia: TrustVia | null;
  usedAt: number | null; revision: number;
};
export type NoahTrustOutcome =
  | { decision: 'trust' }
  | { decision: 'tell'; request: NoahTrustRequestView }
  | { decision: 'ask'; request: NoahTrustRequestView }
  | { decision: 'ask'; via: typeof NOAH_TRUST_SCREEN_ONLY }
  | { decision: 'deny'; reason: 'delegation' | 'denied' | 'expired' | 'used'; request?: NoahTrustRequestView };

export type NoahTrustServiceDeps = {
  /** 開いているか（NOAH_TRUST === 'on' で、D1 がある）。偽なら D1 にも本人の確かめにも触らない。 */
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  store: NoahTrustStore;
  /** 知らせの口（lib/noah-push.ts の notifyOwner）。source は行の id と日付と数だけ。失敗しても行は残す。 */
  notify: (owner: string, source: string) => Promise<void>;
  /** 接続ごとの任せる範囲を読む（lib/noah-trust.ts の noahTrustDelegationOf）。読めない時は 'deny' を返す事（止めを飛ばさない）。 */
  delegation?: (owner: string, connection: { target: string; action: string; digest: string }) => Promise<DelegationMode | null>;
  now?: () => number;
  uuid?: () => string;
};

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' } });
const fail = (message: string, status = 400): never => { throw new NoahAgentError(message, status); };
const KEYS: Record<string, string[]> = {
  set: ['category', 'level', 'capMinor', 'revision'],
  decide: ['requestId', 'answer', 'via', 'revision'],
};
const VIAS: readonly TrustVia[] = ['screen', 'device', 'push'];

function viewOf(row: TrustRequestRow, now: number): NoahTrustRequestView {
  return {
    id: row.id, category: row.category, kind: row.kind, state: row.state === 'waiting' && row.expiresAt <= now ? 'expired' : row.state,
    source: row.source, target: row.target, items: row.items, amountMinor: row.amountMinor, currency: row.currency,
    createdAt: row.createdAt, expiresAt: row.expiresAt, decidedAt: row.decidedAt, decidedVia: row.decidedVia, usedAt: row.usedAt, revision: row.revision,
  };
}

/** 閉じている時の形（D1 に触らない）。 */
export function closedNoahTrust() {
  return {
    open: false as const,
    handle: async (request: Request) => (request.method === 'GET' ? json({ open: false }) : json({ error: 'not_found' }, 404)),
    request: async (_owner: string, input: Pick<NoahTrustRequestInput, 'category'>): Promise<NoahTrustOutcome> => {
      if (!noahTrustCategory(input?.category)) fail('種類を確認してください。');
      return noahTrustClosedDecision(input.category);
    },
    consume: async (_owner: string, _requestId: string) => false,
    tick: async () => ({ disabled: true as const }),
  };
}
export type NoahTrustService = ReturnType<typeof closedNoahTrust> | ReturnType<typeof createNoahTrustService>;

export function createNoahTrustService(deps: NoahTrustServiceDeps) {
  if (!deps.open) return closedNoahTrust();
  const now = deps.now ?? Date.now, uuid = deps.uuid ?? (() => crypto.randomUUID());
  const { store } = deps;
  const notify = async (owner: string, source: string) => { try { await deps.notify(owner, source); } catch { /* 知らせが届かなくても、行（記録）は残っている。 */ } };

  /** その鍵の行が、もうある時の答え。 */
  function outcomeOf(row: TrustRequestRow, at: number): NoahTrustOutcome {
    const view = viewOf(row, at);
    if (view.state === 'told') return { decision: 'tell', request: view };
    if (view.state === 'waiting' || view.state === 'approved') return { decision: 'ask', request: view };
    return { decision: 'deny', reason: view.state === 'used' ? 'used' : view.state === 'denied' ? 'denied' : 'expired', request: view };
  }

  /** 仕組みの側が、動きの前に呼ぶ（HTTP ではない）。 */
  async function request(owner: string, input: NoahTrustRequestInput): Promise<NoahTrustOutcome> {
    if (typeof owner !== 'string' || !owner || owner.length > 200) fail('本人を確認してください。');
    if (!input || typeof input !== 'object') fail('依頼を確認してください。');
    if (!noahTrustCategory(input.category)) fail('種類を確認してください。');
    if (!noahTrustSource(input.source)) fail('仕組みの名前を確認してください。');
    if (!noahTrustRef(input.sourceRef)) fail('仕組みの番号を確認してください。');
    if (!noahTrustRef(input.actionKey, 160)) fail('動きの鍵を確認してください。');
    const target = noahTrustTarget(input.target);
    if (!target) fail('送り先の名前を確認してください（値は入れません）。');
    const items = noahTrustItems(input.items);
    if (!items) fail('項目の種類を確認してください（値は入れません）。');
    const amount = input.amountMinor ?? null;
    if (amount !== null && (!Number.isSafeInteger(amount) || amount < 0)) fail('額を確認してください。');
    const currency = amount === null ? null : (input.currency ?? 'JPY');
    if (currency !== null && !/^[A-Z]{3}$/.test(currency)) fail('通貨を確認してください。');
    const at = now();
    await store.expire(owner, at);
    const existing = await store.byAction(owner, input.actionKey);
    if (existing) {
      if (existing.category !== input.category) fail('同じ動きの鍵が、別の種類で使われています。', 409);
      return outcomeOf(existing, at);
    }
    const setting = await store.setting(owner, input.category);
    let delegation: DelegationMode | null = null;
    if (input.connection) {
      const c = input.connection;
      if (typeof c.target !== 'string' || typeof c.action !== 'string' || typeof c.digest !== 'string') fail('接続を確認してください。');
      delegation = deps.delegation ? await deps.delegation(owner, c).catch(() => 'deny' as const) : 'deny';
    }
    const decision = noahTrustDecide({ category: input.category, level: setting?.level ?? null, capMinor: setting?.capMinor ?? null, delegation, amountMinor: amount });
    if (decision === 'deny') return { decision: 'deny', reason: 'delegation' };
    if (decision === 'trust') return { decision: 'trust' };
    const { row, inserted } = await store.insertRequest({
      id: uuid(), ownerId: owner, category: input.category, kind: decision, state: decision === 'tell' ? 'told' : 'waiting',
      source: input.source, sourceRef: input.sourceRef, actionKey: input.actionKey, target: target!, items: items!, amountMinor: amount, currency,
      createdAt: at, expiresAt: at + NOAH_TRUST_WAIT_MS,
    });
    if (!inserted) {
      if (row.category !== input.category) fail('同じ動きの鍵が、別の種類で使われています。', 409);
      return outcomeOf(row, at);
    }
    if (decision === 'ask') await notify(owner, noahTrustPushSource(row.id));
    else {
      const start = noahTrustDayStart(at);
      if (await store.countTells(owner, start, start + DAY) <= NOAH_TRUST_TELL_PUSHES_PER_DAY) await notify(owner, noahTrustPushSource(row.id));
    }
    return outcomeOf(row, at);
  }

  /** 許可を 1 回だけ使う（approved → used）。真なら進めてよい。2 回目・期限の後・他人の行は偽。 */
  async function consume(owner: string, requestId: string): Promise<boolean> {
    if (!noahCloudId(requestId)) return false;
    return store.consume(owner, requestId, now());
  }

  /** 前の日に「知らせる」の push が上限を超えた人へ、「ほか n 件」を 1 回（source が同じなら push の側で 2 回目は送らない）。 */
  async function tick() {
    const at = now(), to = noahTrustDayStart(at), from = to - DAY, day = noahTrustDay(from);
    let processed = 0;
    for (const { ownerId, count } of await store.tellOverflow(from, to, NOAH_TRUST_TELL_PUSHES_PER_DAY)) {
      await notify(ownerId, noahTrustMoreSource(day, count - NOAH_TRUST_TELL_PUSHES_PER_DAY));
      processed += 1;
    }
    return { processed };
  }

  async function view(owner: string, ownerScope: string) {
    const at = now();
    const saved = new Map((await store.settings(owner)).map((row) => [row.category, row]));
    return {
      open: true, ownerScope,
      categories: NOAH_TRUST_CATEGORIES.map((rule) => {
        const row = saved.get(rule.category);
        return { category: rule.category, level: row?.level ?? rule.defaultLevel, defaultLevel: rule.defaultLevel, floor: rule.floor, trustNeedsCap: rule.trustNeedsCap, capMinor: row?.capMinor ?? null, revision: row?.revision ?? 0 };
      }),
      waiting: (await store.waiting(owner, at)).map((row) => viewOf(row, at)),
      recent: (await store.recent(owner, NOAH_TRUST_RECENT)).map((row) => viewOf(row, at)),
    };
  }

  async function post(owner: string, b: Record<string, unknown>) {
    const at = now();
    if (b.action === 'set') {
      if (!noahTrustCategory(b.category)) fail('種類を確認してください。');
      if (!noahTrustLevel(b.level)) fail('段を確認してください。');
      if (!Number.isSafeInteger(b.revision) || (b.revision as number) < 0) fail('版を確認してください。');
      const category = b.category as NoahTrustCategory, level = b.level as NoahTrustLevel;
      const capProblem = noahTrustCapProblem(category, b.capMinor);
      if (capProblem) fail(capProblem);
      const capMinor = (b.capMinor ?? null) as number | null;
      const levelProblem = noahTrustLevelProblem(category, level, capMinor);
      if (levelProblem) fail(levelProblem);
      const current = await store.setting(owner, category);
      if ((current?.revision ?? 0) !== b.revision) fail('他の所で変わりました。読み直してください。', 409);
      if (!await store.putSetting({ ownerId: owner, category, level, capMinor, revision: b.revision as number, now: at })) fail('他の所で変わりました。読み直してください。', 409);
      return;
    }
    // decide
    if (!noahCloudId(b.requestId)) fail('許可を待っている事を確認してください。');
    if (b.answer !== 'approve' && b.answer !== 'deny') fail('答えを確認してください。');
    if (!VIAS.includes(b.via as TrustVia)) fail('どこで答えたかを確認してください。');
    if (!Number.isSafeInteger(b.revision) || (b.revision as number) < 1) fail('版を確認してください。');
    const row = await store.request(owner, b.requestId as string);
    if (!row) fail('許可を待っている事が見つかりません。', 404);
    await store.expire(owner, at);
    if (row!.state !== 'waiting' || row!.expiresAt <= at) fail('この事には、もう答えられません。', 409);
    if (row!.revision !== b.revision) fail('他の所で変わりました。読み直してください。', 409);
    if (!await store.decide({ ownerId: owner, id: row!.id, revision: row!.revision, answer: b.answer as 'approve' | 'deny', via: b.via as TrustVia, now: at })) fail('この事には、もう答えられません。', 409);
  }

  async function handle(request: Request): Promise<Response> {
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner), url = new URL(request.url);
      if (request.method === 'GET') return json(await view(owner, ownerScope));
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') fail('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) fail('アカウントが変わりました。', 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) fail('JSONで操作してください。', 415);
      const b = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, NOAH_TRUST_BODY_BYTES))) as Record<string, unknown>;
      if (!b || typeof b !== 'object' || Array.isArray(b) || typeof b.action !== 'string' || !Object.hasOwn(KEYS, b.action)
        || Object.keys(b).some((k) => k !== 'action' && !KEYS[b.action as string].includes(k))) fail('操作を確認してください。');
      await post(owner, b);
      return json(await view(owner, ownerScope));
    } catch (e) {
      return json(
        { error: e instanceof NoahAgentError ? e.message : e instanceof Error && e.message === 'UNAUTHORIZED' ? '本人の接続を確認してください。' : '任せ方を保存できません。' },
        e instanceof NoahAgentError ? e.status : e instanceof SyntaxError || e instanceof TypeError ? 400 : e instanceof Error && e.message === 'UNAUTHORIZED' ? 401 : 503,
      );
    }
  }

  return { open: true as const, handle, request, consume, tick };
}
