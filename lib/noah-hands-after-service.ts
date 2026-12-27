/**
 * 受注の後の手の、入口と見回りの組み立て（W-noah-job-fetch-3）。環境変数と D1 の読み方は lib/noah-hands-server.ts と同じ。
 * 開いているのは、手（NOAH_HANDS）と Dove（NOAH_DOVE・手の鍵）と、続けて任せる（NOAH_STANDING）が開いている時だけ。
 * 閉じている時は、入口は GET { open: false }・POST 404、見回りは D1 に触らない。
 */
import { database, requestUser } from './fund-store';
import { AFTER_REST_REASON, createNoahHandsAfterApi, noahAfterOwnerSettled, noahAfterSweep, type AfterTell } from './noah-hands-after-api';
import { NOAH_AFTER_NOTICE, NOAH_AFTER_SENT_NOTICE, NOAH_AFTER_UNSURE_NOTICE, noahAfterDesk } from './noah-hands-after-server';
import { createNoahHandsAfterStore } from './noah-hands-after-store';
import { noahDoveParts, noahHandsOpen } from './noah-hands-server';
import { createNoahHandsStore } from './noah-hands-store';
import { noahStandingService } from './noah-standing-server';

function parts() {
  if (!noahHandsOpen()) return null;
  const db = database(), dove = noahDoveParts(db), standing = noahStandingService();
  if (!dove || !standing.open) return null;
  const tell: AfterTell = { now: Date.now, enqueue: standing.enqueue, notice: (owner, agentId) => standing.gatherNotice(owner, agentId, NOAH_AFTER_NOTICE), sent: (owner, agentId) => standing.gatherNotice(owner, agentId, NOAH_AFTER_SENT_NOTICE) };
  return { allows: 'allows' in standing ? standing.allows : undefined, db, cipher: dove.cipher, store: createNoahHandsAfterStore({ db }), tell, handNotice: standing.handNotice, gatherNotice: standing.gatherNotice };
}
const closed = () => createNoahHandsAfterApi({ open: false, authenticate: requestUser, store: createNoahHandsAfterStore({ db: null }), cipher: null });

/** 入口（/api/noah/hands/after）。 */
export async function noahHandsAfterRoute(request: Request): Promise<Response> {
  let service: ReturnType<typeof parts> = null;
  try { service = parts(); } catch { service = null; }
  if (!service) return closed()(request);
  const { store, cipher, tell, allows } = service;
  const api = (authenticate: (input: Request) => Promise<string>) => createNoahHandsAfterApi({ open: true, authenticate, store, cipher, settled: (item, result) => noahAfterOwnerSettled(tell, item, result) });
  if (!allows) return api(requestUser)(request);
  // 人を限っている時（作業票 412 の D7）: 開いていない人への返事は、閉じている時と同じ。
  const { noahScopedEntry } = await import('./noah-setting-scope');
  return noahScopedEntry({ authenticate: requestUser, allows, closed: closed(), open: (owner) => api(async () => owner) })(request);
}

/** 毎分の合図から呼ぶ見回り。進めた行の数を返す。閉じている時・組み立てられない時は 0（D1 に触らない）。 */
export async function sweepNoahHandsAfter(): Promise<number> {
  let service: ReturnType<typeof parts> = null;
  try { service = parts(); } catch { service = null; }
  if (!service) return 0;
  const hands = createNoahHandsStore({ db: service.db }), { handNotice, gatherNotice } = service;
  const brake = (scope: string, now: number) => hands.setBrake({ id: crypto.randomUUID(), scope, reason: AFTER_REST_REASON, setBy: 'auto', now });
  return noahAfterSweep({
    ...service.tell, store: service.store, desk: noahAfterDesk,
    rest: (owner, source, now) => brake(`pair:${owner}:${source}`, now),
    restVenue: (source, now) => brake(`destination:${source}`, now),
    // 害の合図で止めた時と同じ知らせ（同じ相手・同じ日は 1 回）。
    rested: (owner, agentId, key) => handNotice(owner, agentId, 'hands:brake', key),
    unsure: (owner, agentId) => gatherNotice(owner, agentId, NOAH_AFTER_UNSURE_NOTICE),
    // 記録には、段・売り場・結果と、どの本人の事かの印（owner-v1:…）だけを出す（本人の id・文は出さない）。
    log: (line, owner) => console.info(JSON.stringify({ event: 'noah-hands-after', ...line, ...(owner ? { owner } : {}) })),
  });
}
