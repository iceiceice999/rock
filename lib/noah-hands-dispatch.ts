/**
 * Dove の応募を、本人のパソコンへ 1 回だけ渡す（作業票 350・docs/services/noah-dove.md）。
 * ここに、売り場へ送るコードは無い。する事は 4 つ: 箱に入れる・渡す・結果を受ける・期限を過ぎた物を閉じる。
 * 決まり:
 * - 渡す直前に、同じ 1 つの UPDATE 文で、手の記録が claimed・委任状が生きている・ブレーキが無い事を確かめる。
 * - 渡す直前に、登録エージェントが付いているかも読み直す（registered）。まだ出ていない応募は、新しい応募なので止める。渡した後の報告は、いつでも受ける。
 * - ブレーキが掛かっている間は、渡さないが、閉じもしない（待たせたまま。外れたら渡る。期限が来たら、今までどおり閉じる）。
 * - 結果が分からない物（unknown）は、送り直さない。
 * - 提案文は暗号だけ、端末の鍵は SHA-256 だけを置く。ログに、どちらも出さない。
 * - 送り方（本人の端末が送る・本人が自分で送る）は、lib/noah-hands-rule.ts の noahApplySendMode の 1 つで決める（W-noah-job-fetch-1）。
 *   売り場の表と売り場の印が違う時は、厳しい方。注意への同意は、その手の記録の委任状から読む。
 * - 委任状を延ばした時（W-noah-job-fetch-16）は、前の委任状の下で箱に入れた応募を、延ばした委任状の下で続ける。止めた時・出し直した時は、続けない。
 * - 本人が自分で送る応募（端末の無い行）だけは、同意し直した時も、一覧に残す。止めた時は、残さない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import type { HandExecutor } from './noah-hands-runner.ts';
import { NOAH_HAND_LEDGER, NOAH_HAND_SOURCES, NOAH_MANDATE_ACK_VERSION, NOAH_MANDATE_TEXT_VERSION, handEventKey, mandateAcked, sha256, type ProposalSendArgs, type VenueSend } from './noah-hands.ts';
import { noahApplySendMode } from './noah-hands-rule.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import { NoahHandsUnavailable, handBrakeOn } from './noah-hands-store.ts';

export const NOAH_HAND_DISPATCH_CIPHER_INFO = 'noah-hand-dispatch-v1';
export const NOAH_HAND_DISPATCH_LIMITS = Object.freeze({
  /** 箱で待つ時間（候補）。過ぎた応募は、送らずに閉じる。 */
  waitMs: 6 * 3_600_000,
  /** 本人が開いて送る応募が待つ時間（候補）。 */
  ownerWaitMs: 72 * 3_600_000,
  /** 渡してから、同じ端末にもう一度渡してよい時間。 */
  leaseMs: 10 * 60_000,
  /** 連絡が無いまま lease_until からこれだけ過ぎたら、結果不明にする。 */
  silentMs: 30 * 60_000,
  bodyBytes: 4000,
  sweepRows: 50,
  deviceNameChars: 40,
});
const L = NOAH_HAND_DISPATCH_LIMITS;

export type HandDispatchPayload = { kind: 'apply'; target: string; message: string; price: number; due: string };
/** 渡す中身。順番も決まり（toolkits/noah-coconala/jobs.mjs の actionInput('apply') と同じ形・同じ SHA-256 になる）。 */
export function handDispatchPayload(args: ProposalSendArgs): HandDispatchPayload | null {
  const target = args.posting.startsWith('coconala_') ? args.posting.slice('coconala_'.length) : '';
  const message = args.text.trim();
  return /^\d{1,20}$/u.test(target) && message ? { kind: 'apply', target, message, price: args.priceYen, due: args.dueOn } : null;
}
/** 本人が自分で送る応募の中身。url は、募集の頁。 */
export type HandOwnerPayload = { kind: 'owner'; url: string; message: string; price: number; due: string };
export function handOwnerPayload(args: ProposalSendArgs): HandOwnerPayload | null {
  const source = Object.hasOwn(NOAH_HAND_SOURCES, args.source) ? NOAH_HAND_SOURCES[args.source] : null;
  const message = args.text.trim();
  if (!source || !source.posting.test(args.posting) || !message) return null;
  return { kind: 'owner', url: source.page(args.posting.slice(args.posting.indexOf('_') + 1)), message, price: args.priceYen, due: args.dueOn };
}
const aad = (callId: string) => `dispatch:${callId}`;

export type HandDevice = { id: string; ownerId: string; name: string; createdAt: number; lastSeenAt: number | null };
export type HandDispatchRef = { callId: string; ownerId: string; agentId: string; runId: string; seq: number; destination: string; targetKey: string | null };
export type HandReportState = 'sent' | 'failed' | 'unknown';
type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown) => (typeof v === 'string' ? v : null);
const missing = (error: unknown) => error instanceof Error && /no such table: noah_hand_/u.test(error.message);
const changes = (r: { meta?: { changes?: number } } | undefined) => Number(r?.meta?.changes ?? 0);

/** 今の時刻を 1 回だけ渡して、期限とブレーキの両方で読む（bind は 1 つ）。 */
const AT = 'JOIN (SELECT ? AS at) t';
/** 4 つの範囲のブレーキが、どれも掛かっていない（時間が過ぎて外れた物は、掛かっていないと読む）。今の時刻は、上の AT から読む。 */
const BRAKE_FREE = `
      AND NOT EXISTS (SELECT 1 FROM noah_hand_brakes b WHERE ${handBrakeOn('t.at')}
        AND b.scope IN ('all', 'destination:' || c.destination, 'owner:' || c.owner_id, 'pair:' || c.owner_id || ':' || c.destination))`;
/**
 * 渡してよいか。手の記録・委任状（今の版の文に同意した物だけ）・4 つの範囲のブレーキを、書き換えと同じ文で見る。bind は now の 1 つ。箱・採点の途中の仕事（作業票 361）・受注の後の返信と納品（lib/noah-hands-after-store.ts。Noah が自分で送る 1 件を足す時と、本人が送るのを待つ一覧）が使う。写しを作らない。
 * renewed: 委任状の範囲の表（drizzle/0140。noah_hand_mandate_scopes）がある時に渡す。その手の記録の委任状か、その委任状を延ばした物（同じ root_id）が、同じ本人・同じ Agent で生きていればよい。
 *   本人が止めた時と、出し直した時（別の root_id）は、渡さない。文の版と期限は、いつも、今生きている方（n）で見る。
 * brake: false は、ブレーキだけを見ない形（ブレーキのほかに、渡せない理由があるかを見る時）。
 * claimed: false は、手の記録の段を見ない形（返信と納品だけ。1 件を足す文は、段を自分で見る。一覧では、売り場が受け付けなかった後に本人へ回した物は、手の記録がもう failed になっている）。
 */
export const liveHandCall = (table: 'noah_hand_dispatches' | 'noah_proposal_scorings' | 'noah_hand_after_items', { renewed = false, brake = true, claimed = true }: { renewed?: boolean; brake?: boolean; claimed?: boolean } = {}) => `EXISTS (SELECT 1 FROM noah_hand_calls c JOIN noah_mandates m ON m.id = c.mandate_id AND m.owner_id = c.owner_id ${AT}
    WHERE c.id = ${table}.call_id AND c.owner_id = ${table}.owner_id${claimed ? " AND c.state = 'claimed'" : ''}
      AND EXISTS (SELECT 1 FROM noah_mandates n WHERE n.owner_id = m.owner_id AND n.agent_id = m.agent_id AND n.revoked_at IS NULL AND n.expires_at > t.at AND n.text_version = '${NOAH_MANDATE_TEXT_VERSION}'
        AND (n.id = m.id${renewed ? ' OR EXISTS (SELECT 1 FROM noah_hand_mandate_scopes a JOIN noah_hand_mandate_scopes b ON b.root_id = a.root_id WHERE a.mandate_id = m.id AND b.mandate_id = n.id)' : ''}))${brake ? BRAKE_FREE : ''})`;
/** 委任状の範囲の表があるか（1 回だけ見る）。上の renewed に渡す。 */
export function handRenewals(db: D1Database): () => Promise<boolean> {
  let known: boolean | null = null;
  return async () => {
    if (known === null) {
      try { await db.prepare('SELECT 1 FROM noah_hand_mandate_scopes LIMIT 1').first(); known = true; }
      catch (error) { if (!(error instanceof Error) || !/no such table: noah_hand_mandate_scopes/u.test(error.message)) throw error; known = false; }
    }
    return known;
  };
}
/**
 * 本人が自分で送る応募を、本人の一覧に出してよいか（範囲の表がある時だけ使う。端末へ渡す所では使わない）。bind は now の 1 つ。
 * 同じ本人・同じ Agent に、今の版の生きている委任状があり、その手の記録の委任状から今まで、本人が止めた所が無い。
 * 同意し直す・延ばす時は、前の委任状を止めた時刻と、次の委任状の同意の時刻が同じになる（lib/noah-hands-store.ts の agree・lib/noah-hand-terms.ts の extend）。
 * つながらない止め方が 1 つでもあれば、本人が止めたと読み、その後に同意しても、前の応募は出さない。
 */
const OWNER_LISTED = `EXISTS (SELECT 1 FROM noah_hand_calls c JOIN noah_mandates m ON m.id = c.mandate_id AND m.owner_id = c.owner_id ${AT}
    WHERE c.id = noah_hand_dispatches.call_id AND c.owner_id = noah_hand_dispatches.owner_id AND c.state = 'claimed'
      AND EXISTS (SELECT 1 FROM noah_mandates n WHERE n.owner_id = m.owner_id AND n.agent_id = m.agent_id AND n.revoked_at IS NULL AND n.expires_at > t.at AND n.text_version = '${NOAH_MANDATE_TEXT_VERSION}')
      AND NOT EXISTS (SELECT 1 FROM noah_mandates x WHERE x.owner_id = m.owner_id AND x.agent_id = m.agent_id AND (x.id = m.id OR x.agreed_at > m.agreed_at) AND x.revoked_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM noah_mandates y WHERE y.owner_id = x.owner_id AND y.agent_id = x.agent_id AND y.id <> x.id AND y.agreed_at = x.revoked_at))${BRAKE_FREE})`;
/** 端末がまだ外されていない事。bind は端末の ID。 */
const DEVICE_LIVE = ' AND EXISTS (SELECT 1 FROM noah_hand_devices v WHERE v.id = ? AND v.owner_id = noah_hand_dispatches.owner_id AND v.revoked_at IS NULL)';
/**
 * その応募を端末へ渡す元になった注意への同意が、前の版でない事（bind は無い）。
 * 委任状を延ばす時は、前の版の同意を写さない（lib/noah-hand-terms.ts の extend）ので、手の記録の委任状だけを見ればよい。
 */
const ACK_CURRENT = ` AND NOT EXISTS (SELECT 1 FROM noah_hand_calls c JOIN noah_mandates m ON m.id = c.mandate_id JOIN json_each(m.acks) k
    WHERE c.id = noah_hand_dispatches.call_id AND json_extract(k.value, '$.destination') = c.destination AND json_extract(k.value, '$.version') <> '${NOAH_MANDATE_ACK_VERSION}')`;
const REF = `d.call_id, d.owner_id, d.agent_id, d.run_id, d.seq, c.destination, c.target_key`;
const refOf = (r: Row): HandDispatchRef => ({
  callId: str(r.call_id), ownerId: str(r.owner_id), agentId: str(r.agent_id), runId: str(r.run_id), seq: Number(r.seq), destination: str(r.destination), targetKey: strOrNull(r.target_key),
});

/** その本人の応募を、今も出してよいか（登録エージェントが付いていて、項目がそろっている。lib/noah-hands-server.ts の registrationNeeds）。読めない時は投げる。 */
export type HandDispatchRegistered = (ownerId: string, destination: string) => Promise<boolean>;
export type NoahHandDispatchStore = ReturnType<typeof createNoahHandDispatchStore>;
export function createNoahHandDispatchStore(deps: { db: D1Database }) {
  const { db } = deps;
  const guard = async <T>(work: () => Promise<T>): Promise<T> => {
    try { return await work(); } catch (error) { if (missing(error)) throw new NoahHandsUnavailable(); throw error; }
  };
  const renewals = handRenewals(db);
  const liveSql = async (brake = true): Promise<string> => liveHandCall('noah_hand_dispatches', { renewed: await renewals(), brake });
  /** 箱の行を閉じ、手の記録も同じまとまりで進める。1 回だけ true。 */
  async function close(callId: string, from: 'waiting' | 'taken', state: 'failed' | 'unknown', now: number, where = '', args: unknown[] = []): Promise<boolean> {
    const [, row] = await db.batch([
      db.prepare(`UPDATE noah_hand_calls SET state = ?, settled_at = ? WHERE id = ? AND state = 'claimed'
        AND EXISTS (SELECT 1 FROM noah_hand_dispatches WHERE call_id = ? AND state = ?${where})`).bind(state, now, callId, callId, from, ...args),
      db.prepare(`UPDATE noah_hand_dispatches SET state = 'expired', payload_cipher = NULL, finished_at = ? WHERE call_id = ? AND state = ?${where}`).bind(now, callId, from, ...args),
    ]);
    return changes(row) > 0;
  }
  return {
    async device(ownerId: string): Promise<HandDevice | null> {
      const r = await guard(() => db.prepare('SELECT id, owner_id, name, created_at, last_seen_at FROM noah_hand_devices WHERE owner_id = ? AND revoked_at IS NULL').bind(ownerId).first<Row>());
      return r ? { id: str(r.id), ownerId: str(r.owner_id), name: str(r.name), createdAt: Number(r.created_at), lastSeenAt: r.last_seen_at === null ? null : Number(r.last_seen_at) } : null;
    },
    async deviceByKey(keySha256: string): Promise<HandDevice | null> {
      const r = await guard(() => db.prepare('SELECT id, owner_id, name, created_at, last_seen_at FROM noah_hand_devices WHERE key_sha256 = ? AND revoked_at IS NULL').bind(keySha256).first<Row>());
      return r ? { id: str(r.id), ownerId: str(r.owner_id), name: str(r.name), createdAt: Number(r.created_at), lastSeenAt: r.last_seen_at === null ? null : Number(r.last_seen_at) } : null;
    },
    /** 端末を足す。前の端末は取り消す（1 つのまとまり）。 */
    async addDevice(input: { id: string; ownerId: string; name: string; keySha256: string; now: number }): Promise<void> {
      await guard(() => db.batch([
        db.prepare('UPDATE noah_hand_devices SET revoked_at = ? WHERE owner_id = ? AND revoked_at IS NULL').bind(input.now, input.ownerId),
        db.prepare('INSERT INTO noah_hand_devices (id, owner_id, name, key_sha256, created_at) VALUES (?, ?, ?, ?, ?)').bind(input.id, input.ownerId, input.name, input.keySha256, input.now),
      ]));
    },
    /** 端末を外し、待っている応募を全部閉じる。外した時 true。 */
    async revokeDevice(ownerId: string, deviceId: string, now: number): Promise<boolean> {
      return guard(async () => {
        const [device] = await db.batch([
          db.prepare('UPDATE noah_hand_devices SET revoked_at = ? WHERE id = ? AND owner_id = ? AND revoked_at IS NULL').bind(now, deviceId, ownerId),
          db.prepare(`UPDATE noah_hand_calls SET state = 'failed', settled_at = ? WHERE owner_id = ? AND state = 'claimed'
            AND id IN (SELECT call_id FROM noah_hand_dispatches WHERE owner_id = ? AND state = 'waiting' AND device_id IS NOT NULL)
            AND NOT EXISTS (SELECT 1 FROM noah_hand_devices WHERE owner_id = ? AND revoked_at IS NULL)`).bind(now, ownerId, ownerId, ownerId),
          db.prepare(`UPDATE noah_hand_dispatches SET state = 'expired', payload_cipher = NULL, finished_at = ? WHERE owner_id = ? AND state = 'waiting' AND device_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM noah_hand_devices WHERE owner_id = ? AND revoked_at IS NULL)`).bind(now, ownerId, ownerId),
        ]);
        return changes(device) > 0;
      });
    },
    /** その手の記録の委任状で、本人がその売り場の注意に、今の版の文で同意しているか（門と同じ関数 mandateAcked）。 */
    async acked(ownerId: string, callId: string): Promise<boolean> {
      const r = await guard(() => db.prepare('SELECT c.destination, m.acks FROM noah_hand_calls c JOIN noah_mandates m ON m.id = c.mandate_id AND m.owner_id = c.owner_id WHERE c.id = ? AND c.owner_id = ?').bind(callId, ownerId).first<Row>());
      let acks: unknown = [];
      try { acks = JSON.parse(str(r?.acks)); } catch { acks = []; }
      return !!r && mandateAcked(acks, str(r.destination));
    },
    async seen(deviceId: string, now: number): Promise<void> {
      await db.prepare('UPDATE noah_hand_devices SET last_seen_at = ? WHERE id = ? AND revoked_at IS NULL').bind(now, deviceId).run();
    },
    /** 箱に入れる。手の記録が claimed の時だけ。deviceId が無い行は、本人が自分で開いて送る（端末には渡さない）。 */
    async add(input: { callId: string; deviceId: string | null; payloadCipher: string; payloadSha256: string; now: number }): Promise<boolean> {
      return guard(async () => changes(await db.prepare(`INSERT INTO noah_hand_dispatches (call_id, owner_id, agent_id, run_id, seq, hand, payload_cipher, payload_sha256, state, device_id, created_at, expires_at)
        SELECT id, owner_id, agent_id, run_id, seq, hand, ?, ?, 'waiting', ?, ?, ? FROM noah_hand_calls WHERE id = ? AND state = 'claimed' AND hand = 'earn.proposal.send'
        ON CONFLICT DO NOTHING`).bind(input.payloadCipher, input.payloadSha256, input.deviceId, input.now, input.now + (input.deviceId ? L.waitMs : L.ownerWaitMs), input.callId).run()) > 0);
    },
    /**
     * 1 件渡す。取ったまま報告の無い物があれば、それだけをもう一度渡す（次の物は渡さない）。
     * 取り止め・期限切れ・登録が外れた物は、渡さずに閉じて次を見る。登録の状態を読めない時は、渡さず、閉じもしない（次に来た時に見直す）。
     * ブレーキだけが理由の物は、閉じずに待たせて、次を見る（閉じると、同じ募集へ二度と出せなくなる。ブレーキが外れたら渡り、期限が来たら閉じる）。
     */
    async take(device: HandDevice, now: number, registered: HandDispatchRegistered): Promise<{ job: { callId: string; cipher: string; sha256: string } | null; closed: HandDispatchRef[] }> {
      const closed: HandDispatchRef[] = [];
      const allowed = (destination: string) => registered(device.ownerId, destination).catch(() => null);
      return guard(async () => {
        const PASS = `${await liveSql()}${ACK_CURRENT}${DEVICE_LIVE}`;
        const held = await db.prepare(`SELECT call_id, payload_cipher, payload_sha256, (SELECT destination FROM noah_hand_calls WHERE id = call_id) AS destination FROM noah_hand_dispatches WHERE owner_id = ? AND device_id = ? AND state = 'taken' AND lease_until > ? AND ${PASS} ORDER BY taken_at LIMIT 1`)
          .bind(device.ownerId, device.id, now, now, device.id).first<Row>();
        if (held && !await allowed(str(held.destination))) return { job: null, closed };
        if (held) return { job: { callId: str(held.call_id), cipher: str(held.payload_cipher), sha256: str(held.payload_sha256) }, closed };
        if (await db.prepare(`SELECT 1 FROM noah_hand_dispatches WHERE owner_id = ? AND state = 'taken' LIMIT 1`).bind(device.ownerId).first()) return { job: null, closed };
        /** ブレーキと端末のほかは、渡してよい形。 */
        const ALIVE = `${await liveSql(false)}${ACK_CURRENT}`;
        /** 今回、閉じずに待たせた物。 */
        const parked: string[] = [];
        for (let i = 0; i < L.sweepRows; i += 1) {
          const next = await db.prepare(`SELECT ${REF} FROM noah_hand_dispatches d JOIN noah_hand_calls c ON c.id = d.call_id WHERE d.owner_id = ? AND d.state = 'waiting' AND d.device_id IS NOT NULL
            ${parked.length ? `AND d.call_id NOT IN (${parked.map(() => '?').join(', ')}) ` : ''}ORDER BY d.created_at, d.call_id LIMIT 1`).bind(device.ownerId, ...parked).first<Row>();
          if (!next) return { job: null, closed };
          const callId = str(next.call_id), ok = await allowed(str(next.destination));
          if (ok === null) return { job: null, closed };
          if (!ok) { if (await close(callId, 'waiting', 'failed', now)) closed.push(refOf(next)); continue; }
          const taken = await db.prepare(`UPDATE noah_hand_dispatches SET state = 'taken', device_id = ?, taken_at = ?, lease_until = ? WHERE call_id = ? AND state = 'waiting' AND expires_at > ?
            AND NOT EXISTS (SELECT 1 FROM noah_hand_dispatches o WHERE o.owner_id = noah_hand_dispatches.owner_id AND o.state = 'taken') AND ${PASS}`)
            .bind(device.id, now, now + L.leaseMs, callId, now, now, device.id).run();
          if (changes(taken) > 0) {
            const row = await db.prepare('SELECT payload_cipher, payload_sha256 FROM noah_hand_dispatches WHERE call_id = ?').bind(callId).first<Row>();
            return { job: { callId, cipher: str(row?.payload_cipher), sha256: str(row?.payload_sha256) }, closed };
          }
          // 同時に来た別の取り出しが先に取った・端末が外された時は、閉じない。
          const busy = await db.prepare(`SELECT 1 FROM noah_hand_dispatches WHERE owner_id = ? AND state = 'taken' LIMIT 1`).bind(device.ownerId).first();
          const live = await db.prepare('SELECT 1 FROM noah_hand_devices WHERE id = ? AND revoked_at IS NULL').bind(device.id).first();
          if (busy || !live) return { job: null, closed };
          // 閉じる文の中で、ブレーキのほかに渡せない理由（取り止め・期限）があるかを見る。先に読んでから閉じると、間にブレーキが外れた物を閉じてしまう。
          if (await close(callId, 'waiting', 'failed', now, ` AND (expires_at <= ? OR NOT (${ALIVE}))`, [now, now])) closed.push(refOf(next));
          else parked.push(callId);
        }
        return { job: null, closed };
      });
    },
    /** 端末の報告。first: 今回進めた。same: 同じ結果の 2 回目。conflict: 違う結果。none: その端末が取った行ではない。 */
    async report(device: HandDevice, callId: string, state: HandReportState, now: number): Promise<{ outcome: 'first' | 'same' | 'conflict' | 'none'; ref: HandDispatchRef | null }> {
      return guard(async () => {
        const row = await db.prepare(`SELECT ${REF} FROM noah_hand_dispatches d JOIN noah_hand_calls c ON c.id = d.call_id WHERE d.call_id = ? AND d.owner_id = ? AND d.device_id = ?`).bind(callId, device.ownerId, device.id).first<Row>();
        if (!row) return { outcome: 'none', ref: null };
        const [, moved] = await db.batch([
          db.prepare(`UPDATE noah_hand_calls SET state = ?, settled_at = ? WHERE id = ? AND state = 'claimed' AND EXISTS (SELECT 1 FROM noah_hand_dispatches WHERE call_id = ? AND device_id = ? AND state = 'taken')`).bind(state, now, callId, callId, device.id),
          db.prepare(`UPDATE noah_hand_dispatches SET state = 'done', payload_cipher = NULL, finished_at = ? WHERE call_id = ? AND device_id = ? AND state = 'taken'`).bind(now, callId, device.id),
        ]);
        const settled = str((await db.prepare('SELECT state FROM noah_hand_calls WHERE id = ?').bind(callId).first<Row>())?.state);
        return { outcome: settled !== state ? 'conflict' : changes(moved) > 0 ? 'first' : 'same', ref: refOf(row) };
      });
    },
    /** 本人が送るのを待っている応募（生きている委任状の分だけ。同意し直した時は、前の委任状の分も残る）。 */
    async ownerWaiting(ownerId: string, agentId: string, now: number): Promise<{ callId: string; destination: string; cipher: string; expiresAt: number }[]> {
      return guard(async () => {
        const rows = await db.prepare(`SELECT call_id, payload_cipher, expires_at, (SELECT destination FROM noah_hand_calls WHERE id = call_id) AS destination FROM noah_hand_dispatches
          WHERE owner_id = ? AND agent_id = ? AND state = 'waiting' AND device_id IS NULL AND expires_at > ? AND ${await renewals() ? OWNER_LISTED : await liveSql()} ORDER BY created_at, call_id LIMIT 30`).bind(ownerId, agentId, now, now).all<Row>();
        return (rows.results ?? []).map((r) => ({ callId: str(r.call_id), destination: str(r.destination), cipher: str(r.payload_cipher), expiresAt: Number(r.expires_at) }));
      });
    },
    /** 本人の「送った」「送らない」。待っている本人の行だけ、1 回だけ進む。 */
    async ownerReport(ownerId: string, agentId: string, callId: string, state: 'sent' | 'failed', now: number): Promise<HandDispatchRef | null> {
      return guard(async () => {
        const row = await db.prepare(`SELECT ${REF} FROM noah_hand_dispatches d JOIN noah_hand_calls c ON c.id = d.call_id WHERE d.call_id = ? AND d.owner_id = ? AND d.agent_id = ? AND d.device_id IS NULL`).bind(callId, ownerId, agentId).first<Row>();
        if (!row) return null;
        const [, moved] = await db.batch([
          db.prepare(`UPDATE noah_hand_calls SET state = ?, settled_at = ? WHERE id = ? AND state = 'claimed' AND EXISTS (SELECT 1 FROM noah_hand_dispatches WHERE call_id = ? AND device_id IS NULL AND state = 'waiting')`).bind(state, now, callId, callId),
          db.prepare(`UPDATE noah_hand_dispatches SET state = 'done', payload_cipher = NULL, finished_at = ? WHERE call_id = ? AND device_id IS NULL AND state = 'waiting'`).bind(now, callId),
        ]);
        return changes(moved) > 0 ? refOf(row) : null;
      });
    },
    /** 期限を過ぎた物を閉じる。待っていた物は failed（送っていない）、渡した後に連絡が無い物は unknown。 */
    async sweep(now: number): Promise<{ ref: HandDispatchRef; state: 'failed' | 'unknown' }[]> {
      const out: { ref: HandDispatchRef; state: 'failed' | 'unknown' }[] = [];
      try {
        const late = await db.prepare(`SELECT ${REF} FROM noah_hand_dispatches d JOIN noah_hand_calls c ON c.id = d.call_id WHERE d.state = 'waiting' AND d.expires_at <= ? ORDER BY d.expires_at LIMIT ?`).bind(now, L.sweepRows).all<Row>();
        for (const r of late.results ?? []) if (await close(str(r.call_id), 'waiting', 'failed', now, ' AND expires_at <= ?', [now])) out.push({ ref: refOf(r), state: 'failed' });
        const silent = await db.prepare(`SELECT ${REF} FROM noah_hand_dispatches d JOIN noah_hand_calls c ON c.id = d.call_id WHERE d.state = 'taken' AND d.lease_until <= ? ORDER BY d.lease_until LIMIT ?`).bind(now - L.silentMs, L.sweepRows).all<Row>();
        for (const r of silent.results ?? []) if (await close(str(r.call_id), 'taken', 'unknown', now, ' AND lease_until <= ?', [now - L.silentMs])) out.push({ ref: refOf(r), state: 'unknown' });
      } catch (error) { if (!missing(error)) throw error; }
      return out;
    },
    /** 画面の数（本人の Agent 1 つ分）。 */
    async counts(ownerId: string, agentId: string, sentSince: number): Promise<{ waiting: number; unknown: number; sentToday: number }> {
      const r = await guard(() => db.prepare(`SELECT
        (SELECT count(*) FROM noah_hand_dispatches WHERE owner_id = ? AND agent_id = ? AND state IN ('waiting', 'taken')) AS waiting,
        (SELECT count(*) FROM noah_hand_calls WHERE owner_id = ? AND agent_id = ? AND hand = 'earn.proposal.send' AND state = 'unknown') AS unknown,
        (SELECT count(*) FROM noah_hand_calls WHERE owner_id = ? AND agent_id = ? AND hand = 'earn.proposal.send' AND state = 'sent' AND settled_at > ?) AS sent`)
        .bind(ownerId, agentId, ownerId, agentId, ownerId, agentId, sentSince).first<Row>());
      return { waiting: Number(r?.waiting ?? 0), unknown: Number(r?.unknown ?? 0), sentToday: Number(r?.sent ?? 0) };
    },
  };
}

/**
 * 箱の中の道。device: 本人のパソコンへ渡す。owner: 本人が募集の頁を開いて送る。
 * 送り方（noahApplySendMode の答え）から決める。api と api-confirm は、クラウドから送る部品（W-noah-job-fetch-4）がつながるまで、本人が送る側に倒す。
 */
export function handDispatchRoute(mode: VenueSend, connected: boolean): 'device' | 'owner' {
  switch (mode) {
    case 'owner-device': return connected ? 'device' : 'owner';
    case 'api': case 'api-confirm': case 'owner-manual': return 'owner';
  }
}

/**
 * その応募が、本人が自分で送る道へ入るか（下の実行する役と同じ決め方）。その道では、本人が 1 件ずつ押すので、任せ方の「たずねる」を重ねない（lib/noah-hands-runner.ts）。
 * 売り場の表に無い相手は false。
 */
export const handOwnerSends = (store: Pick<NoahHandDispatchStore, 'device'>) => async (ownerId: string, destination: string, today: string, acked: boolean): Promise<boolean> => {
  const mode = noahApplySendMode(destination, today, acked);
  return mode !== null && handDispatchRoute(mode, mode === 'owner-device' && await store.device(ownerId) !== null) === 'owner';
};

/**
 * 応募の手の、実行する役。箱に入れるだけ（送るのは、本人のパソコンの dove.mjs）。
 * sendMode は、送り方を決める関数（省くと noahApplySendMode。試験で、作り物の売り場の表を渡す時だけ替える）。
 */
export function createProposalDispatchExecutor(deps: { store: NoahHandDispatchStore; cipher: NoahSnsCipher; sendMode?: (destination: string, today: string, acked: boolean) => VenueSend | null }): HandExecutor {
  const sendMode = deps.sendMode ?? noahApplySendMode;
  return async (ctx, raw) => {
    const args = raw as ProposalSendArgs;
    // 送り方は、1 つの関数で決める。本人の Mac が送るのは、その答えが owner-device で、Mac がつながっている時だけ。ほかは、本人が募集の頁を開いて送る。
    const mode = sendMode(args.source, ctx.today, await deps.store.acked(ctx.ownerId, ctx.callId));
    if (!mode) return { state: 'failed', summary: '売り場を確かめられませんでした。送っていません。' };
    // 任せ方を聞かずに通した応募（ownerSends）は、後からパソコンがつながっても、パソコンへは渡さない。
    const device = mode === 'owner-device' && !ctx.ownerSends ? await deps.store.device(ctx.ownerId) : null;
    const target = device && handDispatchRoute(mode, true) === 'device' ? device : null;
    const payload = target ? handDispatchPayload(args) : handOwnerPayload(args);
    if (!payload) return { state: 'failed', summary: '募集の番号を確かめられませんでした。' };
    const payloadSha256 = await sha256(JSON.stringify(payload));
    const payloadCipher = await deps.cipher.seal(ctx.ownerId, aad(ctx.callId), payload);
    const added = await deps.store.add({ callId: ctx.callId, deviceId: target?.id ?? null, payloadCipher, payloadSha256, now: ctx.now });
    if (added) return target ? { state: 'pending', summary: '応募を送るを本人のパソコンへ渡しました。結果は後で届きます。' }
      : { state: 'pending', waitsOwner: true, summary: '応募の文を作りました。本人が募集の頁を開いて送ります。結果は後で届きます。' };
    return { state: 'failed', summary: '応募を箱に入れられませんでした。送っていません。' };
  };
}

const RESULT_TEXT: Record<HandReportState, string> = {
  sent: '本人のパソコンが、売り場の応募の一覧で確かめました。', failed: '送る前に止まりました。応募は出ていません。', unknown: '結果を確かめられませんでした。送り直していません。',
};
export type HandDispatchAfter = {
  /** 続けて任せるの箱に、出来事を足す（同じ鍵は 1 回だけ入る）。 */
  enqueue: (input: { ownerId: string; agentId: string; source: 'work_returned'; eventKey: string; payload: { at: number; text: string } }) => Promise<unknown>;
  /** 失敗か結果不明が続いた時のブレーキ（lib/noah-hands-runner.ts の noahHandHarm）。 */
  harm: (ref: HandDispatchRef) => Promise<void>;
  /** 応募が「送った」になった時、採点の台帳に送った時刻を入れる（作業票 361）。採点の設定が閉じている間は渡さない。 */
  markSent?: (ref: HandDispatchRef) => Promise<void>;
  now: () => number;
};
/** 結果が決まった後の仕事。報告と、期限の見回りの両方から呼ぶ。 */
export async function noahHandDispatchSettled(deps: HandDispatchAfter, ref: HandDispatchRef, state: HandReportState, options: { first: boolean; harm: boolean; by?: 'owner' }): Promise<void> {
  await deps.enqueue({
    ownerId: ref.ownerId, agentId: ref.agentId, source: 'work_returned', eventKey: `${handEventKey(ref.runId, ref.seq)}:done`,
    payload: { at: deps.now(), text: JSON.stringify({ hand: 'earn.proposal.send', destination: ref.destination, target: ref.targetKey, state, reason: null, summary: `${NOAH_HAND_LEDGER['earn.proposal.send'].label}: ${options.by === 'owner' ? (state === 'sent' ? '本人が、自分で送ったと答えました。' : '本人が、この募集には送らないと決めました。') : RESULT_TEXT[state]}` }) },
  });
  if (options.first && options.harm && state !== 'sent') await deps.harm(ref);
  // 台帳に書けなくても、応募の結果は変えない（合図の見回りが、手の記録を見て入れ直す）。
  if (state === 'sent') await deps.markSent?.(ref).catch(() => undefined);
}

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Authorization' } });
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
/** 端末の口（POST /api/noah/hands/device）。鍵だけで見分ける。Cookie は読まない。 */
export function createNoahHandDeviceApi(deps: { open: boolean; store: NoahHandDispatchStore; cipher: NoahSnsCipher; registered: HandDispatchRegistered;
  /** 続けて任せるを人で限っている時だけ渡る。鍵の持ち主に開いていない時は、渡す物が無い時と同じに答える（もう渡した応募の結果は、記録を失わないように受け取る）。 */
  allows?: (owner: string) => Promise<boolean>;
} & HandDispatchAfter) {
  return async (request: Request): Promise<Response> => {
    if (!deps.open) return json({ error: 'not_found' }, 404);
    try {
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      const key = /^Bearer ([0-9a-f]{64})$/u.exec(request.headers.get('authorization') ?? '')?.[1];
      const device = key ? await deps.store.deviceByKey(await sha256(key)) : null;
      if (!device) return json({ error: 'unauthorized' }, 401);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      const body = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, L.bodyBytes))) as Record<string, unknown> | null;
      const keys = body && typeof body === 'object' ? Object.keys(body).sort().join() : '';
      const now = deps.now();
      await deps.store.seen(device.id, now);
      if (body?.action === 'take' && keys === 'action') {
        if (deps.allows && !await deps.allows(device.ownerId)) return json({ job: null });
        const { job, closed } = await deps.store.take(device, now, deps.registered);
        for (const ref of closed) await noahHandDispatchSettled(deps, ref, 'failed', { first: true, harm: false }).catch(() => undefined);
        if (!job) return json({ job: null });
        const action = await deps.cipher.open(device.ownerId, aad(job.callId), job.cipher);
        return json({ job: { callId: job.callId, action, sha256: job.sha256 } });
      }
      if (body?.action === 'report' && keys === 'action,callId,result' && typeof body.callId === 'string' && UUID.test(body.callId) && ['sent', 'failed', 'unknown'].includes(body.result as string)) {
        const state = body.result as HandReportState;
        const { outcome, ref } = await deps.store.report(device, body.callId, state, now);
        if (outcome === 'none') return json({ error: '渡した応募が見つかりません。' }, 404);
        if (outcome === 'conflict') return json({ error: 'この応募の結果は、もう決まっています。' }, 409);
        // 1 回目の後で出来事を入れる前に落ちても、同じ報告の 2 回目で入る（同じ鍵は 1 回だけ）。
        await noahHandDispatchSettled(deps, ref!, state, { first: outcome === 'first', harm: true });
        return json({ ok: true });
      }
      return json({ error: '操作を確認してください。' }, 400);
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: '応募の受け渡しができませんでした。' }, 503);
    }
  };
}

/** 本人の画面に出す、送るのを待っている応募。開けない行（鍵が替わった時）は出さない。 */
export async function openOwnerProposals(store: NoahHandDispatchStore, cipher: NoahSnsCipher, ownerId: string, agentId: string, now: number) {
  const out: { callId: string; venue: string; url: string; message: string; price: number; due: string; expiresAt: number }[] = [];
  for (const row of await store.ownerWaiting(ownerId, agentId, now)) {
    const p = await cipher.open(ownerId, aad(row.callId), row.cipher).catch(() => null) as HandOwnerPayload | null;
    if (p?.kind === 'owner') out.push({ callId: row.callId, venue: NOAH_HAND_SOURCES[row.destination]?.label ?? row.destination, url: p.url, message: p.message, price: p.price, due: p.due, expiresAt: row.expiresAt });
  }
  return out;
}

/** 端末の鍵（32 byte の乱数。16 進 64 文字）。 */
export const newHandDeviceKey = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
