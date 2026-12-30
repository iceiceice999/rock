/**
 * 手の入口（作業票 293 の 3.7。/api/noah/hands）。
 * GET: 台帳・自分の委任状・自分の最近の手の記録 30 件（何も変えない）。
 * POST: mandate.agree・mandate.revoke（本人）。proposal.choose・proposal.outcome（本人。採点の設定が開いている時だけ）。brake.set・brake.clear（運営だけ）。
 * 本人の確かめ・同じ Noah からの操作か・OWNER_SCOPE_HEADER・JSON だけは、lib/noah-standing-api.ts と同じ形。
 * 開いていない時（NOAH_HANDS が閉）は、GET が { open: false }、POST は 404。別の本人の委任状と記録は、読めない（いつも本人で絞る）。
 * 委任状の範囲と期限（W-noah-job-fetch-16）: 範囲の表（drizzle/0140）がある時だけ、同意に「仕事の種類」と「1 件の金額の上限」を受け、
 * mandate.extend（本人が 1 回押して期限を延ばす）を受け、返事に scope と、委任状ごとの範囲を足す。表が無い時の返事は、前と 1 文字も変わらない。
 */
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { noahCloudId } from './noah-cloud-contract.ts';
import type { HandRuleVerdict } from './noah-hand-gate.ts';
import {
  HAND_DESTINATION, NOAH_AFTER_DAY_LIMITS, NOAH_HANDS_LIMITS as L, NOAH_HAND_LEDGER, NOAH_HAND_NAMES, NOAH_HAND_SOURCES, NOAH_MANDATE_ACK_TEXT, NOAH_MANDATE_ACK_VERSION,
  NOAH_MANDATE_TEXT, NOAH_MANDATE_TEXT_VERSION, NOAH_MANDATE_UNTIL_REVOKED, designHands, handDesignDigest, handMonthsLater, handWindows, sha256, isHandLevel, isHandName, noahVenue, type HandConnected, type HandLevel, type HandName,
} from './noah-hands.ts';
import { NOAH_HAND_DISPATCH_LIMITS, newHandDeviceKey, openOwnerProposals, type HandDispatchRef, type NoahHandDispatchStore } from './noah-hands-dispatch.ts';
import type { HandRegistration } from './noah-hands-registration.ts';
import type { RegistrationHandoff } from './noah-hands-executors.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import type { NoahHandsStore } from './noah-hands-store.ts';
import type { NoahProposalScoringRun } from './noah-proposal-scoring-run.ts';
import { NOAH_EARN_CAPS } from './noah-hand-caps.ts';
import { NOAH_MANDATE_TERMS, mandateNeedsReagree, mandateRenewable, mandateScopeInput, mandateWorkKinds, type NoahHandTerms, type ScopedMandate } from './noah-hand-terms.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

export type NoahHandsApiDeps = {
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  store: NoahHandsStore;
  /** 本人の自分用 Agent（lib/noah-personal-agents.ts の personalAgents）。本人の物でなければ null。 */
  agents: { get(owner: string, agentId: string): Promise<{ plan: Record<string, unknown> } | null> };
  /** その手が、今つながっているか（lib/noah-hands-server.ts の noahHandConnected）。省くと、全部つながっている物として読む。 */
  connected?: HandConnected;
  /** 確かめた登録先（ID と要る段）。 */
  destinations: () => { id: string; level: HandLevel }[];
  /** 本人ごとの、売り場の状態（登録を頼んだ売り場だけ。VenueState）。無い時・読めない時は、画面に出さない。 */
  venues?: (owner: string) => Promise<Record<string, string>>;
  /** 本人がする登録に渡す物（登録先の名前・登録の画面・そろえてある項目の名前。値は入れない）。無い時は、画面に出さない。 */
  handoff?: (destination: string) => RegistrationHandoff | null;
  /** 登録情報が足りずに止まった手の、今足りない項目の名前（値は入れない）。無い時は、画面に出さない。 */
  registration?: (owner: string, hand: HandName, destination: string) => Promise<HandRegistration>;
  /** 手が頼んだ登録の、仕事ごとの受付の鍵（lib/noah-hands-server.ts）。無い時は registration.open が 404。 */
  registrationKey?: (owner: string, jobId: string) => Promise<string>;
  /** 運営か（brake.set・brake.clear）。 */
  isOperator: (owner: string) => Promise<boolean>;
  /** 相手の決まり（作業票 296 がつなぐ）。渡さない間、acks には何も入れられない。 */
  rule?: (hand: HandName, destination: string) => HandRuleVerdict;
  /** 応募を渡す本人のパソコン（作業票 350。NOAH_DOVE が開いている時だけ渡す。無い時は、画面にも入口にも出ない）。 */
  dispatch?: NoahHandDispatchStore;
  dispatchCipher?: NoahSnsCipher;
  /** 納品の検収が、設計の合格の条件を機械で読めるか（lib/noah-hands-after-server.ts）。渡さない間は、注意を出さない。 */
  acceptanceReadable?: (plan: Record<string, unknown> | undefined) => boolean;
  /** 本人が「送った」「送らない」を押した後の仕事（Agent への出来事）。 */
  settled?: (ref: HandDispatchRef, state: 'sent' | 'failed') => Promise<void>;
  /** 応募の採点（作業票 361。NOAH_DOVE_SCORING が開いている時だけ渡す。無い時は、画面にも入口にも出ない）。 */
  scoring?: () => Promise<Pick<NoahProposalScoringRun, 'choices' | 'choose' | 'outcomes' | 'outcome'> | null>;
  /** 委任状の範囲と期限（lib/noah-hand-terms.ts）。渡さない時と、表がまだ無い時は、前と同じ形で動く。 */
  terms?: NoahHandTerms;
  now?: () => number;
  uuid?: () => string;
};
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' } });
const fail = (message: string, status = 400): never => { throw new NoahAgentError(message, status); };
const KEYS: Record<string, string[]> = {
  'mandate.agree': ['agentId', 'hands', 'level', 'destinations', 'future', 'sendsPerDay', 'signupsPerMonth', 'months', 'mode', 'acks', 'textVersion'],
  'mandate.revoke': ['agentId'],
  'mandate.extend': ['agentId', 'mandateId'],
  'registration.open': ['callId'],
  'device.add': ['agentId', 'name'],
  'device.revoke': ['agentId', 'deviceId'],
  'proposal.report': ['agentId', 'callId', 'result'],
  'proposal.choose': ['agentId', 'callId', 'label'],
  'proposal.outcome': ['agentId', 'callId', 'result'],
  'brake.set': ['scope', 'reason'],
  'brake.clear': ['scope'],
};
/** 範囲の表がある時だけ受ける鍵。その時は、2 つとも要る（省いた同意は 409。表を当てる前に開いた画面から来るので、読み直してもらう）。 */
const SCOPE_KEYS: Record<string, string[]> = { 'mandate.agree': ['workKinds', 'priceCapYen'] };
const OPTIONAL_KEYS: Record<string, string[]> = { 'mandate.agree': ['permanent'] };
/** 範囲の表がある時だけ在る操作。 */
const SCOPE_ACTIONS = ['mandate.extend'];
/** 採点の設定が開いている時だけ在る操作。 */
const SCORING_ACTIONS = ['proposal.choose', 'proposal.outcome'];
/**
 * ブレーキの範囲。本人 ID は `:` を含む（例: `sites-email-sha256:<hex>`）ので、本人の部分は `:` を許す。
 * pair: は、最後の `:` の後ろを相手とみなす（相手 ID は HAND_DESTINATION の形で、`:` を含まない）。
 */
const BRAKE_SCOPE = /^(?:all|destination:[a-z0-9][a-z0-9_-]{0,79}|owner:[^\s]{1,200}|pair:[^\s]{1,200}:[a-z0-9][a-z0-9_-]{0,79})$/u;
/** 手が頼んだ登録を開ける時間（登録の入口の仕事の期限と同じ 1 日）。 */
const REGISTRATION_OPEN_MS = 86_400_000;
const int = (value: unknown, min: number, max: number, message: string) => (Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max ? value as number : fail(message));

const venueOf = (id: string, venues: Record<string, string>): string | undefined => { const venue = noahVenue(id)?.id; return venue && Object.hasOwn(venues, venue) ? venues[venue] : undefined; };
export function createNoahHandsApi(deps: NoahHandsApiDeps) {
  const now = deps.now ?? Date.now, uuid = deps.uuid ?? (() => crypto.randomUUID());
  const connected: HandConnected = deps.connected ?? (() => true);
  const known = () => new Map<string, HandLevel>([...Object.keys(NOAH_HAND_SOURCES).map((id) => [id, 'none'] as const), ...deps.destinations().map((d) => [d.id, d.level] as const)]);
  /** 決まりに何も書いていない相手（本人が注意に同意した時だけ応募できる）。 */
  const silent = (id: string) => !!deps.rule && NOAH_HAND_NAMES.some((h) => deps.rule!(h, id) === 'silent');
  /** reagree: 出し直しが要る（文の版・設計・範囲の行のどれかが今と合わない）。その時は、延ばせるとは言わない。 */
  const mandateView = (m: ScopedMandate, scoped: boolean, reagree: boolean) => ({
    id: m.id, agentId: m.agentId, hands: m.hands, level: m.level, destinations: m.destinations, sendsPerDay: m.sendsPerDay, signupsPerMonth: m.signupsPerMonth,
    mode: m.mode, future: m.future, acks: m.acks.map((a) => a.destination), agreedAt: m.agreedAt, expiresAt: m.expiresAt, permanent: m.permanent === true, revokedAt: m.revokedAt,
    // 範囲の行がある委任状だけ: 仕事の種類・1 件の金額の上限・何期目か・今 1 回押して延ばせるか。
    ...(scoped && m.scope ? { workKinds: m.scope.workKinds, priceCapYen: m.scope.priceCapYen, term: m.scope.term, renewable: !reagree && mandateRenewable(m, now()) } : {}),
    ...(reagree ? { reagree } : {}),
  });

  async function view(owner: string, ownerScope: string, agentId: string | null, scoped: boolean) {
    const plan = agentId ? (await deps.agents.get(owner, agentId).catch(() => null))?.plan : undefined;
    // 前の版の文への同意は、もう使えない。範囲の表がある時は、出し直しが要る印（reagree）を付けて返す。無い時は、生きている委任状として見せない。どちらも、画面は同意し直す欄を出す。
    const mandates = (await deps.store.mandates(owner)).filter((m) => (!agentId || m.agentId === agentId) && (scoped || m.revokedAt !== null || m.textVersion === NOAH_MANDATE_TEXT_VERSION));
    const recent = await deps.store.recent(owner, L.recentCalls, agentId ?? undefined), missing = await missingItems(owner, recent);
    const venues = await deps.venues?.(owner).catch(() => ({})) as Record<string, string> | undefined ?? {};
    // 範囲の外が続いた時は、範囲を広げる案を 1 つだけ出す（今の委任状の下の、新しい方から続けて n 回。n は候補）。
    // 読むだけの手は、範囲の外にならないので、数えない（読む手が間に入っても、続きは切れない）。
    const live = agentId ? mandates.find((m) => m.revokedAt === null && m.expiresAt > now()) : undefined;
    const streak = recent.filter((c) => !isHandName(c.hand) || NOAH_HAND_LEDGER[c.hand].kind !== 'read').slice(0, NOAH_MANDATE_TERMS.widenStreak);
    const widen = !!live && streak.length === NOAH_MANDATE_TERMS.widenStreak && streak.every((c) => c.reason === 'out_of_scope' && c.mandateId === live.id);
    // 止めていない委任状ごとに、今の設計と比べて、出し直しが要るかを見る（範囲の表がある時だけ。無い時の返事は、前と同じ）。
    const standing = scoped ? [...new Set(mandates.filter((m) => m.revokedAt === null).map((m) => m.agentId))] : [];
    const digests = new Map(await Promise.all(standing.map(async (id) => {
      const design = id === agentId ? plan : (await deps.agents.get(owner, id).catch(() => null))?.plan;
      return [id, design ? await handDesignDigest(design) : null] as const;
    })));
    const reagree = (m: ScopedMandate) => scoped && m.revokedAt === null && mandateNeedsReagree(m, digests.get(m.agentId) ?? null);
    return {
      open: true, ownerScope,
      ledger: NOAH_HAND_NAMES.map((name) => ({ name, kind: NOAH_HAND_LEDGER[name].kind, status: NOAH_HAND_LEDGER[name].status, label: NOAH_HAND_LEDGER[name].label, summary: NOAH_HAND_LEDGER[name].summary, connected: connected(name) })),
      ...(agentId ? { agentHands: designHands(plan?.hands) ?? [] } : {}),
      ...(deps.acceptanceReadable && plan && designHands(plan.hands)?.includes('earn.delivery.submit') && !deps.acceptanceReadable(plan) ? { acceptanceUnread: true } : {}),
      destinations: [...known()].map(([id, level]) => ({ id, level, label: NOAH_HAND_SOURCES[id]?.label ?? id, ...(silent(id) ? { needsAck: true } : {}), ...(venueOf(id, venues) ? { venue: venueOf(id, venues) } : {}) })),
      mandate: { text: NOAH_MANDATE_TEXT, textVersion: NOAH_MANDATE_TEXT_VERSION, ackText: NOAH_MANDATE_ACK_TEXT },
      // 初めの値は、上限の表（lib/noah-hand-caps.ts。数字は候補）から引く。上の端は、表の CHECK と同じ lib/noah-hands.ts の数。
      limits: {
        sendsPerDayDefault: NOAH_EARN_CAPS.applications.perWindow, sendsPerDayMax: L.sendsPerDayMax, signupsPerMonthDefault: NOAH_EARN_CAPS.signupsPerMonth,
        signupsPerMonthMax: L.signupsPerMonthMax, repliesPerDay: NOAH_AFTER_DAY_LIMITS['earn.reply.send'], deliveriesPerDay: NOAH_AFTER_DAY_LIMITS['earn.delivery.submit'], monthsDefault: NOAH_EARN_CAPS.mandateMonths, monthsMax: L.monthsMax,
      },
      ...(scoped ? { scope: {
        workKinds: mandateWorkKinds(), priceCapYenDefault: NOAH_MANDATE_TERMS.priceCapYenDefault, priceCapYenMax: L.priceMaxYen,
        noticeDays: [...NOAH_EARN_CAPS.mandateNoticeDays], firstDays: NOAH_EARN_CAPS.applications.rampDays, firstPerDay: NOAH_EARN_CAPS.applications.rampPerWindow, widen,
      } } : {}),
      mandates: mandates.map((m) => mandateView(m, scoped, reagree(m))),
      // 1 日のまとめの中身（手ごとの数だけ）。任せ方の画面が閉じている間も、ここで見える。
      summary: await deps.store.lastSends(owner, now(), agentId ?? undefined),
      ...(deps.dispatch ? await dove(owner, agentId, designHands(plan?.hands) ?? []) : {}),
      calls: recent.map((c) => ({
        id: c.id, agentId: c.agentId, hand: c.hand, destination: c.destination, target: c.targetKey, decision: c.decision, reason: c.reason, state: c.state, createdAt: c.createdAt, settledAt: c.settledAt, ...(c.after ? { after: c.after } : {}),
        ...(c.reason === 'person_only' && deps.handoff?.(c.destination) ? { handoff: deps.handoff(c.destination) } : {}),
        ...(missing(c) ? { missing: missing(c) } : {}),
      })),
    };
  }

  /** 足りない項目は記録に残さず、見る時に今の登録情報から出す（そろったら空になる）。同じ手・同じ相手は 1 回だけ調べる。 */
  async function missingItems(owner: string, calls: readonly { hand: string; destination: string; reason: string | null }[]) {
    const found = new Map<string, string[]>();
    if (deps.registration) for (const c of calls) {
      const key = `${c.hand}:${c.destination}`;
      if (c.reason !== 'registration_missing' || found.has(key)) continue;
      const need = await deps.registration(owner, c.hand as HandName, c.destination).catch(() => null);
      if (need) found.set(key, need.missing);
    }
    return (c: { hand: string; destination: string; reason: string | null }) => (c.reason === 'registration_missing' ? found.get(`${c.hand}:${c.destination}`) : undefined);
  }

  async function dove(owner: string, agentId: string | null, hands: readonly HandName[]) {
    const device = await deps.dispatch!.device(owner);
    return {
      device: device && { id: device.id, name: device.name, lastSeenAt: device.lastSeenAt },
      ...(agentId && hands.includes('earn.proposal.send') ? {
        dove: await deps.dispatch!.counts(owner, agentId, handWindows(now()).sendsSince),
        proposals: deps.dispatchCipher ? await openOwnerProposals(deps.dispatch!, deps.dispatchCipher, owner, agentId, now()) : [],
        ...await scored(owner, agentId),
      } : {}),
    };
  }

  /** 割れた物と、送った応募の結果。採点が閉じている時は、何も足さない。読めない時は空にして、ほかの欄は出す。 */
  async function scored(owner: string, agentId: string) {
    const scoring = await deps.scoring?.().catch(() => null);
    return scoring ? { choices: await scoring.choices(owner, agentId).catch(() => []), outcomes: await scoring.outcomes(owner, agentId).catch(() => []) } : {};
  }

  async function agree(owner: string, b: Record<string, unknown>, scoped: boolean) {
    const agentId = noahCloudId(b.agentId) ? b.agentId as string : fail('Agent を確認してください。');
    const record = await deps.agents.get(owner, agentId);
    if (!record) fail('自分のAgentが見つかりません。', 404);
    const designed = designHands(record!.plan.hands) ?? [];
    if (!Array.isArray(b.hands) || !b.hands.length || new Set(b.hands).size !== b.hands.length || !b.hands.every((h) => designed.includes(h as HandName))) fail('この Agent が持つ手から選んでください。');
    const hands = NOAH_HAND_NAMES.filter((h) => (b.hands as unknown[]).includes(h));
    if (!hands.every(connected)) fail('まだつながっていない手は、任せられません。');
    if (!isHandLevel(b.level)) fail('本人情報の段を確認してください。');
    const table = known();
    // 相手は、同意した時の一覧で固める（後から広がる値は受けない）。
    const listed = Array.isArray(b.destinations) && b.destinations.length >= 1 && b.destinations.length <= L.destinationsPerMandate
      && new Set(b.destinations).size === b.destinations.length && b.destinations.every((d) => typeof d === 'string' && HAND_DESTINATION.test(d) && table.has(d));
    const destinations: string[] = listed ? [...b.destinations as string[]].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)) : fail('相手を確認してください。');
    if (b.future !== 'ask' && b.future !== 'auto') fail('後から足された相手の扱いを確認してください。');
    const sendsPerDay = int(b.sendsPerDay, 0, L.sendsPerDayMax, `24 時間の数は 0〜${L.sendsPerDayMax} にしてください。`);
    const signupsPerMonth = int(b.signupsPerMonth, 0, L.signupsPerMonthMax, `30 日の登録の数は 0〜${L.signupsPerMonthMax} にしてください。`);
    const months = int(b.months, 1, L.monthsMax, `期限は 1〜${L.monthsMax} か月にしてください。`);
    if (b.permanent !== undefined && typeof b.permanent !== 'boolean') fail('期限を確認してください。');
    const permanent = b.permanent === true;
    if (b.mode !== 'auto' && b.mode !== 'confirm') fail('進め方を確認してください。');
    if (b.textVersion !== NOAH_MANDATE_TEXT_VERSION) fail('委任状の文が更新されました。読み直して同意してください。', 409);
    // acks に入れられるのは、決まりが「何も書いていない」（silent）相手だけ。禁じる相手は入れられない。
    if (!Array.isArray(b.acks) || b.acks.length > L.acksPerMandate || new Set(b.acks).size !== b.acks.length) fail('注意を読んだ相手を確認してください。');
    for (const d of b.acks as unknown[]) {
      if (typeof d !== 'string' || !table.has(d) || !deps.rule || !hands.some((h) => deps.rule!(h, d) === 'silent')) fail('注意に同意できるのは、決まりに何も書いていない相手だけです。');
    }
    // 範囲の残りの 2 つ（仕事の種類・1 件の金額の上限）。範囲の表がある時だけ、委任状と同じまとまりで置く。
    // 省いた同意は受けない。本人に見せていない範囲を、黙って当てないため。
    if (scoped && (b.workKinds === undefined || b.priceCapYen === undefined)) fail('委任状の文が更新されました。読み直して同意してください。', 409);
    const scope = scoped ? mandateScopeInput(b.workKinds, b.priceCapYen) ?? fail('仕事の種類と、1 件の金額の上限を確かめてください。') : null;
    const at = now(), id = uuid();
    await deps.store.agree({
      id, ownerId: owner, agentId, designDigest: await handDesignDigest(record!.plan), hands, level: b.level as HandLevel, destinations, future: b.future as 'ask' | 'auto',
      sendsPerDay, signupsPerMonth, mode: b.mode as 'auto' | 'confirm', acks: (b.acks as string[]).map((destination) => ({ destination, version: NOAH_MANDATE_ACK_VERSION })),
      textVersion: NOAH_MANDATE_TEXT_VERSION, agreedAt: at, expiresAt: permanent ? NOAH_MANDATE_UNTIL_REVOKED : handMonthsLater(at, months), permanent,
    }, scope && deps.terms ? [deps.terms.scopeStatement({ mandateId: id, scope, months, now: at })] : []);
    return agentId;
  }

  return async (request: Request) => {
    try {
      const url = new URL(request.url);
      if (!deps.open) return request.method === 'GET' ? json({ open: false }) : json({ error: 'not_found' }, 404);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner);
      // 範囲の表（drizzle/0140）がある時だけ true。無い時は、下の全部が前と同じ形で動く。
      const scoped = deps.terms ? await deps.terms.ready() : false;
      const show = (agentId: string | null) => view(owner, ownerScope, agentId, scoped);
      if (request.method === 'GET') {
        const agentId = url.searchParams.get('agentId');
        if (agentId !== null && !noahCloudId(agentId)) fail('Agent を確認してください。');
        return json(await show(agentId));
      }
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') fail('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) fail('利用者が変わりました。読み直してください。', 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) fail('JSONで操作してください。', 415);
      const b = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 8000))) as Record<string, unknown>;
      const action = typeof b?.action === 'string' ? b.action : '';
      // 範囲の表が無い時の延ばす操作と、採点が閉じている時の 2 つの操作は、無い操作と同じに答える。
      const absent = (!scoped && SCOPE_ACTIONS.includes(action)) || (!deps.scoring && SCORING_ACTIONS.includes(action));
      const keys = absent ? undefined : KEYS[action];
      const optional = [...(scoped ? SCOPE_KEYS[action] ?? [] : []), ...(OPTIONAL_KEYS[action] ?? [])];
      if (!keys || Object.keys(b).some((k) => k !== 'action' && !keys.includes(k) && !optional.includes(k)) || keys.some((k) => !Object.hasOwn(b, k))) fail('操作を確認してください。');
      if (action === 'mandate.agree') return json(await show(await agree(owner, b, scoped)));
      if (action === 'mandate.revoke') {
        const agentId = noahCloudId(b.agentId) ? b.agentId as string : fail('Agent を確認してください。');
        if (!await deps.store.revoke(owner, agentId, now())) fail('止めていない委任状が見つかりません。', 404);
        return json(await show(agentId));
      }
      if (action === 'mandate.extend') {
        // 期限を 1 期ぶん延ばす（本人が 1 回押す）。同じ委任状に 2 回押しても、延びるのは 1 回分（2 回目は、今の様子を返すだけ）。
        const agentId = noahCloudId(b.agentId) ? b.agentId as string : fail('Agent を確認してください。');
        const mandateId = noahCloudId(b.mandateId) ? b.mandateId as string : fail('委任状を確認してください。');
        const record = await deps.agents.get(owner, agentId);
        if (!record) fail('自分のAgentが見つかりません。', 404);
        const outcome = await deps.terms!.extend({ ownerId: owner, agentId, mandateId, newId: uuid(), textVersion: NOAH_MANDATE_TEXT_VERSION, designDigest: await handDesignDigest(record!.plan), now: now() });
        if (outcome === 'none') fail('延ばせる委任状が見つかりません。', 404);
        if (outcome === 'early') fail('まだ延ばせません。期限が近づくと、延ばせます。', 409);
        if (outcome === 'text') fail('委任状の文が更新されました。読み直して同意してください。', 409);
        if (outcome === 'design') fail('Agent の設計が変わりました。委任状を出し直してください。', 409);
        return json(await show(agentId));
      }
      if (action === 'proposal.report') {
        if (!deps.dispatch) fail('not_found', 404);
        const agentId = noahCloudId(b.agentId) ? b.agentId as string : fail('Agent を確認してください。');
        const result = b.result === 'sent' || b.result === 'failed' ? b.result : fail('結果を確認してください。');
        const ref = typeof b.callId === 'string' ? await deps.dispatch!.ownerReport(owner, agentId, b.callId, result, now()) : null;
        if (!ref) fail('待っている応募が見つかりません。', 404);
        // 結果はもう決まっている。Agent へ伝えられなくても、本人の答えは失わない。
        await deps.settled?.(ref!, result).catch(() => undefined);
        return json(await show(agentId));
      }
      if (action === 'proposal.choose' || action === 'proposal.outcome') {
        const agentId = noahCloudId(b.agentId) ? b.agentId as string : fail('Agent を確認してください。');
        const scoring = await deps.scoring!();
        if (!scoring || typeof b.callId !== 'string') fail('その応募が見つかりません。', 404);
        if (action === 'proposal.choose') {
          const done = typeof b.label === 'string' ? await scoring!.choose(owner, agentId, b.callId as string, b.label) : 'label';
          if (done === 'none') fail('その応募が見つかりません。', 404);
          if (done === 'label') fail('見せた文の中から選んでください。');
        } else {
          const result = b.result === 'replied' || b.result === 'hired' || b.result === 'none' ? b.result : fail('結果を確認してください。');
          const done = await scoring!.outcome(owner, agentId, b.callId as string, result);
          if (done === 'none') fail('その応募が見つかりません。', 404);
          if (done === 'not-allowed') fail('この応募の結果は、今はそう変えられません。', 409);
        }
        return json(await show(agentId));
      }
      if (action === 'device.add' || action === 'device.revoke') {
        if (!deps.dispatch) fail('not_found', 404);
        const agentId = noahCloudId(b.agentId) ? b.agentId as string : fail('Agent を確認してください。');
        if (action === 'device.revoke') {
          if (typeof b.deviceId !== 'string' || !await deps.dispatch!.revokeDevice(owner, b.deviceId, now())) fail('つないだパソコンが見つかりません。', 404);
          return json(await show(agentId));
        }
        const name = typeof b.name === 'string' && b.name.trim() && Array.from(b.name.trim()).length <= NOAH_HAND_DISPATCH_LIMITS.deviceNameChars ? b.name.trim() : fail('パソコンの名前は 1〜40 文字にしてください。');
        const key = newHandDeviceKey();
        await deps.dispatch!.addDevice({ id: uuid(), ownerId: owner, name, keySha256: await sha256(key), now: now() });
        // 鍵を返すのは、この 1 回だけ（表には SHA-256 だけ）。
        return json({ ...await show(agentId), deviceKey: key });
      }
      if (action === 'registration.open') {
        // 手が頼んだ登録を、本人が今ある登録の画面で開くための、その仕事だけの鍵（本人の行だけ。別の本人には、あるか無いかも教えない）。
        const call = typeof b.callId === 'string' ? await deps.store.call(owner, b.callId) : null;
        if (!call || call.hand !== 'registration.start' || call.state !== 'sent' || now() - call.createdAt > REGISTRATION_OPEN_MS || !deps.registrationKey) fail('開ける登録が見つかりません。', 404);
        return json({ jobId: call!.id, providerId: call!.destination, key: await deps.registrationKey!(owner, call!.id), expiresAt: call!.createdAt + REGISTRATION_OPEN_MS });
      }
      // ブレーキは運営だけ（本人でない人には、あるか無いかも教えない）。
      if (!await deps.isOperator(owner).catch(() => false)) fail('not_found', 404);
      const scope = typeof b.scope === 'string' && BRAKE_SCOPE.test(b.scope) ? b.scope : fail('範囲を確認してください。');
      if (action === 'brake.set') {
        const reason = typeof b.reason === 'string' && b.reason.trim() && b.reason.length <= 200 ? b.reason.trim() : fail('理由を書いてください。');
        return json({ ok: true, set: await deps.store.setBrake({ id: uuid(), scope, reason, setBy: 'operator', now: now() }) });
      }
      return json({ ok: true, cleared: await deps.store.clearBrake(scope, now()) });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message, ...('code' in error ? { code: (error as { code?: string }).code } : {}) }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'Noahを読み直して利用を開始してください。' }, 401);
      return json({ error: '手を読み書きできませんでした。' }, 503);
    }
  };
}
