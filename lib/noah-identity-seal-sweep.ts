/**
 * 封（預けた番号）の、期限の知らせと自動の掃除（W-noah-registration-agent-1 の (e)。R-noah-registration-agent-10 の (3)。設計書 5.6）。
 * 毎分の合図（app/api/noah/automation/tick）から呼ぶ。設定 NOAH_IDENTITY_SEAL が閉じている間は、D1 にも R2 にも触らない。
 * 1. 期限が過ぎた封を消す。 2. 委任が切れて 90 日たった封を消す。 3. 期限の 30 日前から、期限ごとに 1 回だけ知らせる。
 * - 消し方は、本人の「消す」と同じ（R2 の物を消してから、表に deleted_at）。R2 で失敗した封は、表に生きたまま残るので、次の合図でまた消す。
 * - 知らせは、今ある画面外の知らせ（lib/noah-push.ts の notifyWithRetry）。中身の無い合図で、印（source）に入れるのは封の ID だけ。
 *   封の期限は書き換えられない（表の trigger）ので、封の ID 1 つが、期限 1 つに当たる。
 * - 順番は毎回変える（いつも失敗する封が前にあっても、後ろの封に届く）。ログには数だけを出す。
 */
import { NOAH_SEAL_DAY_MS, NOAH_SEAL_MANDATE_KEEP_DAYS, NOAH_SEAL_NOTICE_DAYS, sealDate } from './noah-identity-seal-expiry.ts';
import type { NoahIdentitySealStore } from './noah-identity-seal-store.ts';
import type { PushRetry } from './noah-push.ts';

/** 1 回の合図で消す封の数（期限切れと、委任切れの、それぞれ）と、知らせる数。候補の数。 */
export const NOAH_SEAL_SWEEP_BATCH = 20;
/** 1 回の合図で、掃除と知らせのそれぞれに使う時間の上限。候補の数。 */
export const NOAH_SEAL_SWEEP_BUDGET_MS = 15_000;
/** 知らせの送り先に断られた時に、合わせて何回まで試すかと、その間。候補の数。 */
export const NOAH_SEAL_NOTICE_ATTEMPTS = 3;
export const NOAH_SEAL_NOTICE_GAP_MS = 10 * 60_000;
/** lib/noah-push.ts の片付け（8 日）は、この印の記録を残す。消すと、期限までの間に 2 回目が鳴る。 */
export const noahSealNoticeSource = (sealId: string) => `seal-expiry:${sealId}`;

type Notify = (owner: string, source: string, retry: PushRetry) => Promise<'closed' | 'done' | 'later'>;
type Target = { id: string; owner_id: string };
export type NoahSealSweepResult = { expired: number; delegation: number; failed: number; notified: number };

// 仮の決め: 封の「委任」は、Agent への委任状（noah_mandates）のうち、本人確認の段（level='document'）の物。番号を出せるのは、この段だけ。
// 終わりは、止めた時刻と期限の早い方。封がある間に生きていた委任状が 1 つ以上あり、その本人の document の委任状の全部が
// 終わってから 90 日たった封だけを消す。委任状を出した事が無い封と、全部が終わった後に預けた封は、ここでは消さない（期限切れで消える）。
const END = 'MIN(COALESCE(m.revoked_at, m.expires_at), m.expires_at)';
const MANDATE_ENDED = `s.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM noah_mandates m WHERE m.owner_id = s.owner_id AND m.level = 'document' AND ${END} >= s.created_at)
  AND NOT EXISTS (SELECT 1 FROM noah_mandates m WHERE m.owner_id = s.owner_id AND m.level = 'document' AND ${END} > ?1)`;

export function createNoahIdentitySealSweep(deps: {
  db: Pick<D1Database, 'prepare'>; store: Pick<NoahIdentitySealStore, 'expire'>; notify: Notify; now: () => number;
  log?: (line: Record<string, unknown>) => void;
  /** かかった時間を測る時計（試験で差し替える）。 */
  clock?: () => number;
}) {
  const clock = deps.clock ?? Date.now;
  const log = deps.log ?? ((line: Record<string, unknown>) => console.info(JSON.stringify({ event: 'noah-seal-sweep', ...line })));

  /** 封を 1 つずつ消す。still は、消す直前にもう一度確かめる条件。 */
  async function discard(targets: Target[], until: number, still: (id: string) => Promise<boolean>) {
    let removed = 0, failed = 0;
    for (const target of targets) {
      if (clock() >= until) break;
      try { if (await still(target.id) && await deps.store.expire(target.owner_id, target.id)) removed += 1; }
      catch { failed += 1; /* 表に生きたまま残る。次の合図でまた消す。 */ }
    }
    return { removed, failed };
  }
  async function expired(until: number) {
    const rows = await deps.db.prepare('SELECT id, owner_id FROM noah_identity_seals WHERE deleted_at IS NULL AND expires_on < ?1 ORDER BY random() LIMIT ?2')
      .bind(sealDate(deps.now()), NOAH_SEAL_SWEEP_BATCH).all<Target>();
    return discard(rows.results, until, async () => true);
  }
  async function delegation(until: number) {
    const cutoff = deps.now() - NOAH_SEAL_MANDATE_KEEP_DAYS * NOAH_SEAL_DAY_MS;
    const rows = await deps.db.prepare(`SELECT s.id, s.owner_id FROM noah_identity_seals s WHERE ${MANDATE_ENDED} ORDER BY random() LIMIT ?2`)
      .bind(cutoff, NOAH_SEAL_SWEEP_BATCH).all<Target>();
    // 選んだ後に、本人が委任し直しているかもしれない。
    return discard(rows.results, until, async (id) =>
      Boolean(await deps.db.prepare(`SELECT 1 AS live FROM noah_identity_seals s WHERE s.id = ?2 AND ${MANDATE_ENDED}`).bind(cutoff, id).first()));
  }
  async function notices(until: number) {
    const now = deps.now();
    // 画面外の知らせを受け取る端末がある人だけ。端末が無い人には、預けた書類の一覧に 1 行を出す（components/noah-identity-seal.tsx）。
    const rows = await deps.db.prepare(`SELECT s.id, s.owner_id FROM noah_identity_seals s
      WHERE s.deleted_at IS NULL AND s.expires_on BETWEEN ?1 AND ?2
        AND EXISTS (SELECT 1 FROM work_jobs d WHERE d.user_id = s.owner_id AND json_extract(d.payload,'$.noahAutomation.kind') = 'push'
          AND json_extract(d.payload,'$.noahAutomation.value.state') = 'enabled')
        AND NOT EXISTS (SELECT 1 FROM work_jobs n WHERE n.user_id = s.owner_id AND json_extract(n.payload,'$.noahAutomation.kind') = 'notice'
          AND json_extract(n.payload,'$.noahAutomation.value.source') = 'seal-expiry:' || s.id
          AND (json_extract(n.payload,'$.noahAutomation.value.done') = 1 OR json_extract(n.payload,'$.noahAutomation.value.retryAt') > ?3))
      ORDER BY random() LIMIT ?4`)
      .bind(sealDate(now), sealDate(now + NOAH_SEAL_NOTICE_DAYS * NOAH_SEAL_DAY_MS), now, NOAH_SEAL_SWEEP_BATCH).all<Target>();
    let notified = 0;
    for (const row of rows.results) {
      if (clock() >= until) break;
      try {
        const result = await deps.notify(row.owner_id, noahSealNoticeSource(row.id), { attempts: NOAH_SEAL_NOTICE_ATTEMPTS, gapMs: NOAH_SEAL_NOTICE_GAP_MS, until });
        if (result === 'closed') break;
        if (result === 'done') notified += 1;
      } catch { /* 同時の合図とぶつかった時など。次の合図で、続きから。 */ }
    }
    return notified;
  }

  return {
    async tick(): Promise<NoahSealSweepResult> {
      const result: NoahSealSweepResult = { expired: 0, delegation: 0, failed: 0, notified: 0 };
      // 1 つの段が失敗しても（委任状の表がまだ無い時など）、ほかの段は動かす。
      const stage = async (name: string, run: () => Promise<void>) => { try { await run(); } catch { log({ stage: name, outcome: 'error' }); } };
      const until = clock() + NOAH_SEAL_SWEEP_BUDGET_MS;
      await stage('expired', async () => { const done = await expired(until); result.expired = done.removed; result.failed += done.failed; });
      await stage('delegation', async () => { const done = await delegation(until); result.delegation = done.removed; result.failed += done.failed; });
      await stage('notice', async () => { result.notified = await notices(clock() + NOAH_SEAL_SWEEP_BUDGET_MS); });
      if (Object.values(result).some(Boolean)) log(result);
      return result;
    },
  };
}

/** 設定から組み立てる。閉じている時・公開鍵や置き場所が無い時は、何も呼ばずに { disabled: true }。 */
export function noahIdentitySealSweepFrom(enabled: boolean, open: () => Omit<Parameters<typeof createNoahIdentitySealSweep>[0], 'store'> & { store: Pick<NoahIdentitySealStore, 'expire' | 'available'> }) {
  const closed = { tick: async () => ({ disabled: true as const }) };
  if (!enabled) return closed;
  const deps = open();
  return deps.store.available ? createNoahIdentitySealSweep(deps) : closed;
}
