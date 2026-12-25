/**
 * Dove の応募を、本人のパソコンへ 1 回だけ渡す（作業票 350・docs/services/noah-dove.md）。
 * ここに、売り場へ送るコードは無い。する事は 4 つ: 箱に入れる・渡す・結果を受ける・期限を過ぎた物を閉じる。
 * 決まり:
 * - 渡す直前に、同じ 1 つの UPDATE 文で、手の記録が claimed・委任状が生きている・ブレーキが無い事を確かめる。
 * - 渡す直前に、登録エージェントが付いているかも読み直す（registered）。まだ出ていない応募は、新しい応募なので止める。渡した後の報告は、いつでも受ける。
 * - 結果が分からない物（unknown）は、送り直さない。
 * - 提案文は暗号だけ、端末の鍵は SHA-256 だけを置く。ログに、どちらも出さない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import type { HandExecutor } from './noah-hands-runner.ts';
import { NOAH_HAND_LEDGER, NOAH_HAND_SOURCES, NOAH_MANDATE_TEXT_VERSION, handEventKey, sha256, type ProposalSendArgs } from './noah-hands.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import { NoahHandsUnavailable } from './noah-hands-store.ts';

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

/** 渡してよいか。手の記録・委任状（今の版の文に同意した物だけ）・4 つの範囲のブレーキを、書き換えと同じ文で見る。bind は now の 1 つ。箱と、採点の途中の仕事（作業票 361）の両方が使う。 */
export const liveHandCall = (table: 'noah_hand_dispatches' | 'noah_proposal_scorings') => `EXISTS (SELECT 1 FROM noah_hand_calls c JOIN noah_mandates m ON m.id = c.mandate_id AND m.owner_id = c.owner_id
    WHERE c.id = ${table}.call_id AND c.owner_id = ${table}.owner_id AND c.state = 'claimed' AND m.revoked_at IS NULL AND m.expires_at > ? AND m.text_version = '${NOAH_MANDATE_TEXT_VERSION}'
      AND NOT EXISTS (SELECT 1 FROM noah_hand_brakes b WHERE b.cleared_at IS NULL
        AND b.scope IN ('all', 'destination:' || c.destination, 'owner:' || c.owner_id, 'pair:' || c.owner_id || ':' || c.destination)))`;
const LIVE = liveHandCall('noah_hand_dispatches');
/** 上に加えて、端末がまだ外されていない事。bind は now・端末の ID。 */
const PASS = `${LIVE}
  AND EXISTS (SELECT 1 FROM noah_hand_devices v WHERE v.id = ? AND v.owner_id = noah_hand_dispatches.owner_id AND v.revoked_at IS NULL)`;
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
     * 取り止め・期限切れ・ブレーキ・登録が外れた物は、渡さずに閉じて次を見る。登録の状態を読めない時は、渡さず、閉じもしない（次に来た時に見直す）。
     */
    async take(device: HandDevice, now: number, registered: HandDispatchRegistered): Promise<{ job: { callId: string; cipher: string; sha256: string } | null; closed: HandDispatchRef[] }> {
      const closed: HandDispatchRef[] = [];
      const allowed = (destination: string) => registered(device.ownerId, destination).catch(() => null);
      return guard(async () => {
        const held = await db.prepare(`SELECT call_id, payload_cipher, payload_sha256, (SELECT destination FROM noah_hand_calls WHERE id = call_id) AS destination FROM noah_hand_dispatches WHERE owner_id = ? AND device_id = ? AND state = 'taken' AND lease_until > ? AND ${PASS} ORDER BY taken_at LIMIT 1`)
          .bind(device.ownerId, device.id, now, now, device.id).first<Row>();
        if (held && !await allowed(str(held.destination))) return { job: null, closed };
        if (held) return { job: { callId: str(held.call_id), cipher: str(held.payload_cipher), sha256: str(held.payload_sha256) }, closed };
        if (await db.prepare(`SELECT 1 FROM noah_hand_dispatches WHERE owner_id = ? AND state = 'taken' LIMIT 1`).bind(device.ownerId).first()) return { job: null, closed };
        for (let i = 0; i < L.sweepRows; i += 1) {
          const next = await db.prepare(`SELECT ${REF} FROM noah_hand_dispatches d JOIN noah_hand_calls c ON c.id = d.call_id WHERE d.owner_id = ? AND d.state = 'waiting' AND d.device_id IS NOT NULL ORDER BY d.created_at, d.call_id LIMIT 1`).bind(device.ownerId).first<Row>();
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
          if (await close(callId, 'waiting', 'failed', now)) closed.push(refOf(next));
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
    /** 本人が送るのを待っている応募（生きている委任状の分だけ）。 */
    async ownerWaiting(ownerId: string, agentId: string, now: number): Promise<{ callId: string; destination: string; cipher: string; expiresAt: number }[]> {
      return guard(async () => {
        const rows = await db.prepare(`SELECT call_id, payload_cipher, expires_at, (SELECT destination FROM noah_hand_calls WHERE id = call_id) AS destination FROM noah_hand_dispatches
          WHERE owner_id = ? AND agent_id = ? AND state = 'waiting' AND device_id IS NULL AND expires_at > ? AND ${LIVE} ORDER BY created_at, call_id LIMIT 30`).bind(ownerId, agentId, now, now).all<Row>();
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

/** 応募の手の、実行する役。箱に入れるだけ（送るのは、本人のパソコンの dove.mjs）。 */
export function createProposalDispatchExecutor(deps: { store: NoahHandDispatchStore; cipher: NoahSnsCipher }): HandExecutor {
  return async (ctx, raw) => {
    const args = raw as ProposalSendArgs;
    // 本人の Mac が送るのは、送る部品がある売り場で、Mac がつながっている時だけ。ほかは、本人が募集の頁を開いて送る。
    const device = NOAH_HAND_SOURCES[args.source]?.send === 'device' ? await deps.store.device(ctx.ownerId) : null;
    const payload = device ? handDispatchPayload(args) : handOwnerPayload(args);
    if (!payload) return { state: 'failed', summary: '募集の番号を確かめられませんでした。' };
    const payloadSha256 = await sha256(JSON.stringify(payload));
    const payloadCipher = await deps.cipher.seal(ctx.ownerId, aad(ctx.callId), payload);
    const added = await deps.store.add({ callId: ctx.callId, deviceId: device?.id ?? null, payloadCipher, payloadSha256, now: ctx.now });
    if (added) return device ? { state: 'pending', summary: '応募を送るを本人のパソコンへ渡しました。結果は後で届きます。' }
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
export function createNoahHandDeviceApi(deps: { open: boolean; store: NoahHandDispatchStore; cipher: NoahSnsCipher; registered: HandDispatchRegistered } & HandDispatchAfter) {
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
