/**
 * 受注の後の手の入口と見回り（W-noah-job-fetch-3。/api/noah/hands/after）。
 * GET: 本人が送る返信・納品の一覧（文は、ここで暗号を開く）と、照合が済んだ着金（何も変えない）。
 *   売り場の手がブレーキで止まっている間の物は、items ではなく stopped に入れる（在る時だけ付ける。一覧から、理由なしに消さない）。本人の答えは、どちらの物でも受ける。
 * POST: item.report（本人の「送った」「送らない」）。
 * 本人の確かめ・同じ Noah からの操作か・OWNER_SCOPE_HEADER・JSON だけは、lib/noah-hands-api.ts と同じ形。
 * 開いていない時は、GET が { open: false }、POST は 404。別の本人の物は、読めない（いつも本人で絞る）。
 * 着金として出すのは、照合が済んだ行だけ。見込み・試算・照合の前の額は、ここには 1 つも無い。
 * 見回り（noahAfterSweep）: 期限を過ぎた待ちを閉じる。結果が分からない物を、売り場の記録で確かめる（送り直さない。1 分・5 分・30 分の 3 回まで）。
 */
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { noahCloudId } from './noah-cloud-contract.ts';
import { AFTER_KIND_HAND, NOAH_AFTER_LIMITS as L, deskAnswer, type AfterDesk, type AfterWhy } from './noah-hands-after.ts';
import type { AfterItemRef, AfterItemRow, NoahHandsAfterStore } from './noah-hands-after-store.ts';
import { afterNoticeKey, afterPayloadAad, type AfterPayload } from './noah-hands-executors.ts';
import { NOAH_HANDS_LIMITS, NOAH_HAND_LEDGER, NOAH_HAND_SOURCES, NOAH_VENUES, handEventKey } from './noah-hands.ts';
import { HAND_UNSENT_REASON } from './noah-hands-store.ts';
import { handBrakeNoticeKey } from './noah-hands-runner.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

/** 結果が決まった後に、Agent と本人へ伝える役。 */
export type AfterTell = {
  /** 続けて任せるの箱に、出来事を足す（同じ鍵は 1 回だけ入る）。 */
  enqueue: (input: { ownerId: string; agentId: string; source: 'work_returned'; eventKey: string; payload: { at: number; text: string } }) => Promise<unknown>;
  /** 本人が送る物が一覧に入った事の知らせ（まとめて 1 回・夜は避ける。key は、どの 1 件の事か）。 */
  notice?: (ownerId: string, agentId: string, key: string) => Promise<void>;
  /** Noah が送った物が届いていた事の知らせ（まとめて 1 回・夜は避ける）。 */
  sent?: (ownerId: string, agentId: string) => Promise<void>;
  now: () => number;
};
/** 見回りが掛けるブレーキの理由（noah_hand_brakes の reason）。 */
export const AFTER_REST_REASON = 'after-unknown';
const RESULT_TEXT = Object.freeze({
  ownerSent: '本人が、自分で送ったと答えました。',
  ownerDeclined: '本人が、これは送らないと決めました。',
  // 本人が送って、押し忘れた事もある。届いていない、とは書かない。
  expired: '「送った」の返事がないまま、期限が来ました。相手に届いたかは、確かめていません。',
  seen: '売り場の記録で確かめました。相手に届いていました。',
  absent: '売り場の記録で、2 回確かめました。相手には届いていません。送り直していません。文は、本人が送る一覧に入れました。',
  rest: '3 回確かめましたが、結果が分かりません。送り直していません。この本人の、この売り場への手を休ませています。',
});
/** 後から決まった結果を、Agent の次の回へ渡す（手の結果と同じ形の文。相手の文・返信の文・納品物は入れない）。 */
export async function noahAfterSettled(deps: AfterTell, item: AfterItemRef, state: 'sent' | 'failed' | 'unknown', text: string, step: 'owner' | 'expired' | 'seen' | 'absent' | 'rest', reason: string | null = null): Promise<void> {
  const hand = AFTER_KIND_HAND[item.kind];
  await deps.enqueue({
    // 1 件につき、同じ段の出来事は 1 回だけ（届いていないと分かった後に、本人が送った、のように段が進む事はある）。
    ownerId: item.ownerId, agentId: item.agentId, source: 'work_returned', eventKey: `${handEventKey(item.runId, item.seq)}:${step}`,
    payload: { at: deps.now(), text: JSON.stringify({ hand, destination: item.source, target: `${item.order}:${item.kind === 'reply' ? 'm' : 'v'}:${item.item}`, state, reason, summary: `${NOAH_HAND_LEDGER[hand].label}: ${text}` }) },
  });
}

/**
 * 見回り。1 回の合図で 50 行まで。進めた行の数を返す。
 * rest は、3 回確かめても分からない時に、その本人の、その売り場だけを休ませる（ブレーキ pair:<本人>:<売り場>）。ほかの本人と、ほかの売り場は続く。
 * restVenue は、売り場そのものが止まっていそうな時（store.venueDown）だけ、その売り場の全員を休ませる（destination:<売り場>。時間が過ぎたら自動で外れる）。
 */
export async function noahAfterSweep(deps: AfterTell & {
  store: NoahHandsAfterStore; desk: (source: string) => AfterDesk | null;
  rest?: (ownerId: string, source: string, now: number) => Promise<boolean>;
  restVenue?: (source: string, now: number) => Promise<boolean>;
  /** 本人の手を休ませた事を、その本人に知らせる（知らせの符号は hands:brake。同じ鍵は 1 回だけ）。 */
  rested?: (ownerId: string, agentId: string, key: string) => Promise<void>;
  /** 確かめ切れずに、結果が分からないまま終わった事を、本人に知らせる（まとめて 1 回・夜は避ける）。手を休ませた時も、もう休んでいた時も、1 件ごとに呼ぶ（黙って終わる物を無くす）。 */
  unsure?: (ownerId: string, agentId: string) => Promise<void>;
  /** 記録の 1 行。owner は、どの本人の事かの印（本人の ID ではなく、OWNER_SCOPE_HEADER と同じ形）。1 人の事の時だけ渡す。 */
  log?: (line: Record<string, unknown>, owner?: string) => void;
  /** 売り場の口の返事を待つ時間（省くと NOAH_AFTER_LIMITS.deskTimeoutMs）。 */
  deskTimeoutMs?: number;
}): Promise<number> {
  const now = deps.now();
  const due = await deps.store.due(now);
  const tell = (item: AfterItemRow, state: 'sent' | 'failed' | 'unknown', text: string, step: 'expired' | 'seen' | 'absent' | 'rest', reason: string | null = null) => noahAfterSettled(deps, item, state, text, step, reason).catch(() => undefined);
  let moved = 0;
  for (const item of due.expired) {
    if (!await deps.store.finish(item.callId, ['waiting_owner'], 'expired', now)) continue;
    moved += 1;
    await tell(item, 'failed', RESULT_TEXT.expired, 'expired', HAND_UNSENT_REASON.expired);
  }
  // 送っている途中のまま残った行（受ける途中で落ちた）は、送り直さずに、次の合図で売り場の記録を確かめる。
  for (const item of due.stale) if (await deps.store.staleToUnknown(item.callId, now)) moved += 1;
  const ask = async (item: AfterItemRow): Promise<'sent' | 'absent' | 'unknown'> => {
    try {
      const desk = deps.desk(item.source);
      const answer = desk?.receipt ? await deskAnswer(() => desk.receipt!({ ownerId: item.ownerId, kind: item.kind, order: item.order, item: item.item, key: item.callId }), deps.deskTimeoutMs) : 'unknown';
      return answer === 'sent' || answer === 'absent' ? answer : 'unknown';
    } catch { return 'unknown'; }
  };
  // 確かめる（送らない）のは、いくつか同時に。1 件が返らなくても、時間で切って、残りを進める。
  const answers: ('sent' | 'absent' | 'unknown')[] = [];
  for (let at = 0; at < due.checks.length; at += L.deskParallel) answers.push(...await Promise.all(due.checks.slice(at, at + L.deskParallel).map(ask)));
  for (const [index, item] of due.checks.entries()) {
    const seen = answers[index];
    if (seen === 'sent') {
      if (await deps.store.finish(item.callId, ['unknown'], 'sent', now)) { moved += 1; await tell(item, 'sent', RESULT_TEXT.seen, 'seen'); await deps.sent?.(item.ownerId, item.agentId).catch(() => undefined); }
      continue;
    }
    // 「無い」は、2 回続いた時だけ信じる。1 回目の後に、遅れて届く事がある（本人も送ると、相手に 2 回届く）。
    if (seen === 'absent' && item.why === 'not_delivered') {
      // 確かに届いていない。Noah は送り直さない（門を通るのは 1 回だけ）。文は、本人が送る一覧へ回す。
      if (await deps.store.toOwner(item.callId, ['unknown'], 'not_delivered')) {
        moved += 1;
        await tell(item, 'failed', RESULT_TEXT.absent, 'absent');
        await deps.notice?.(item.ownerId, item.agentId, afterNoticeKey(item.callId)).catch(() => undefined);
      }
      continue;
    }
    const checks = item.checks + 1;
    if (!await deps.store.checked(item.callId, checks, checks < L.checkDelaysMs.length ? now + L.checkDelaysMs[checks] : null, now, seen === 'absent')) continue;
    moved += 1;
    if (checks >= L.checkDelaysMs.length) {
      // 3 回だめ: その本人の、その売り場だけ休ませて、本人に知らせる。1 人の 1 件は、売り場が止まった証拠にならない（ほかの本人は止めない）。
      const rested = await Promise.resolve(deps.rest?.(item.ownerId, item.source, now)).catch(() => false);
      deps.log?.({ stage: 'owner-rest', source: item.source, outcome: rested ? 'rested' : 'kept' }, await ownerScopeFor(item.ownerId));
      await tell(item, 'unknown', RESULT_TEXT.rest, 'rest');
      if (rested) await deps.rested?.(item.ownerId, item.agentId, handBrakeNoticeKey(item.source, now)).catch(() => undefined);
      await deps.unsure?.(item.ownerId, item.agentId).catch(() => undefined);
      // 違う本人でも続いて、届いた物が 0 の時だけ、売り場の全員を休ませる。運営には、範囲と理由の付いた記録の 1 行で知らせる。
      if (await deps.store.venueDown(item.source, now)) {
        const all = await Promise.resolve(deps.restVenue?.(item.source, now)).catch(() => false);
        if (all) deps.log?.({ stage: 'venue-rest', source: item.source, scope: `destination:${item.source}`, reason: AFTER_REST_REASON, outcome: 'rested', until: now + NOAH_HANDS_LIMITS.venueRestMs });
      }
    }
  }
  for (const item of due.lapsed) if (await deps.store.dropLapsed(item.callId, now)) moved += 1;
  return moved;
}

// ---------------- 入口 ----------------
export type NoahHandsAfterApiDeps = {
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  store: NoahHandsAfterStore;
  /** 閉じている時は null でよい。 */
  cipher: NoahSnsCipher | null;
  /** 本人が「送った」「送らない」を押した後の仕事（Agent への出来事）。 */
  settled?: (item: AfterItemRef, result: 'sent' | 'declined') => Promise<void>;
  now?: () => number;
};
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization' } });
const fail = (message: string, status = 400): never => { throw new NoahAgentError(message, status); };
const venueLabel = (source: string) => NOAH_HAND_SOURCES[source]?.label ?? (Object.hasOwn(NOAH_VENUES, source) ? NOAH_VENUES[source].label : source);
/** 本人が開く頁（応募した募集の頁）。形の合わない番号では、作らない。 */
const venuePage = (source: string, order: string): string | null => {
  const venue = Object.hasOwn(NOAH_HAND_SOURCES, source) ? NOAH_HAND_SOURCES[source] : null;
  return venue && venue.posting.test(order) ? venue.page(order.slice(order.indexOf('_') + 1)) : null;
};
/**
 * 本人に見せる、短い理由（文は画面の辞書に置く）。rule: 売り場の決まりで、本人が送る。unread: 自動で送ってよいかを、決まりでまだ確かめられていない。desk: 自動で送る道（公式の口）が、まだ無い。
 */
export type AfterWhyGroup = 'rule' | 'unread' | 'desk' | 'ask' | 'look' | 'failed';
const WHY_GROUP: Readonly<Record<AfterWhy, AfterWhyGroup>> = Object.freeze({
  rule_forbidden: 'rule', rule_unknown: 'unread', rule_silent: 'rule', venue_manual: 'rule', owner_confirm: 'rule', owner_device: 'rule', no_desk: 'desk',
  ask_price: 'ask', ask_due: 'ask', ask_personal: 'ask', ask_person: 'ask', not_plain: 'look', reply_waiting: 'look', unanswered: 'look', attachment: 'look', message_unread: 'ask', send_failed: 'failed', not_delivered: 'failed',
});
/** 売り場の表が「本人が送る」でも、その理由が「決まりを読めていない」（terms: unknown）なら、決まりのせいにしない。 */
export function afterWhyGroup(why: AfterWhy | null, source: string): AfterWhyGroup {
  if (why === 'venue_manual' && Object.hasOwn(NOAH_VENUES, source) && NOAH_VENUES[source].terms.state === 'unknown') return 'unread';
  return why && Object.hasOwn(WHY_GROUP, why) ? WHY_GROUP[why] : 'rule';
}

export function createNoahHandsAfterApi(deps: NoahHandsAfterApiDeps) {
  const now = deps.now ?? Date.now;

  async function view(owner: string, ownerScope: string, agentId: string) {
    const shown: { stopped: boolean; item: Record<string, unknown> }[] = [];
    for (const row of await deps.store.ownerWaiting(owner, agentId, now())) {
      // 開けない行（鍵が替わった時）は出さない。
      const p = row.cipher && deps.cipher ? await deps.cipher.open(owner, afterPayloadAad(row.callId), row.cipher).catch(() => null) as AfterPayload | null : null;
      if (!p || typeof p.text !== 'string') continue;
      shown.push({ stopped: row.stopped, item: { callId: row.callId, kind: row.kind, venue: venueLabel(row.source), url: venuePage(row.source, row.order), order: row.order, item: row.item, why: row.why, group: afterWhyGroup(row.why, row.source), text: p.text, expiresAt: row.expiresAt } });
    }
    const payments = (await deps.store.payments(owner, { agentId })).map((p) => ({ id: p.id, venue: venueLabel(p.source), order: p.order, bankYen: p.bankYen, postedOn: p.postedOn, reconciledAt: p.reconciledAt }));
    const pick = (stopped: boolean) => shown.filter((s) => s.stopped === stopped).map((s) => s.item);
    return { open: true, ownerScope, items: pick(false), ...(shown.some((s) => s.stopped) ? { stopped: pick(true) } : {}), payments };
  }

  return async (request: Request) => {
    try {
      const url = new URL(request.url);
      if (!deps.open) return request.method === 'GET' ? json({ open: false }) : json({ error: 'not_found' }, 404);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner);
      if (request.method === 'GET') {
        const agentId = url.searchParams.get('agentId');
        if (!noahCloudId(agentId)) fail('Agent を確認してください。');
        return json(await view(owner, ownerScope, agentId as string));
      }
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') fail('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) fail('利用者が変わりました。読み直してください。', 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) fail('JSONで操作してください。', 415);
      const b = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 2000))) as Record<string, unknown> | null;
      const keys = b && typeof b === 'object' && !Array.isArray(b) ? Object.keys(b).sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)).join() : '';
      if (b?.action !== 'item.report' || keys !== 'action,agentId,callId,result') fail('操作を確認してください。');
      const body = b as Record<string, unknown>;
      const agentId = noahCloudId(body.agentId) ? body.agentId as string : fail('Agent を確認してください。');
      const result = body.result === 'sent' || body.result === 'declined' ? body.result : fail('結果を確認してください。');
      const item = typeof body.callId === 'string' ? await deps.store.ownerReport(owner, agentId, body.callId, result, now()) : null;
      if (!item) fail('待っている返信・納品が見つかりません。', 404);
      // 結果はもう決まっている。Agent へ伝えられなくても、本人の答えは失わない。
      await deps.settled?.(item as AfterItemRow, result).catch(() => undefined);
      return json(await view(owner, ownerScope, agentId));
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message, ...('code' in error ? { code: (error as { code?: string }).code } : {}) }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'Noahを読み直して利用を開始してください。' }, 401);
      return json({ error: '返信・納品・着金を読み書きできませんでした。' }, 503);
    }
  };
}
/** 本人の答えを、Agent の次の回へ渡す。 */
export const noahAfterOwnerSettled = (deps: AfterTell, item: AfterItemRef, result: 'sent' | 'declined') =>
  noahAfterSettled(deps, item, result === 'sent' ? 'sent' : 'failed', result === 'sent' ? RESULT_TEXT.ownerSent : RESULT_TEXT.ownerDeclined, 'owner', result === 'sent' ? null : HAND_UNSENT_REASON.declined);
