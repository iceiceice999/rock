// 本人確認の書類の「投函口の箱」の置き場所（作業票 292）。画面のサーバーが使う。
// 置くのは、封をした物（封筒と暗号文の部品）だけ。開ける鍵は持たない。値を返す道（読み戻し）は作らない。
// 封をした物は、登録情報と同じ R2 の入れ物の別の先頭 noah-seal/v1/<本人の digest>/<sealId>/ に置く。
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_PERMIT_AGENT_MS, permitShape, type NoahSealPermit } from './noah-identity-permit.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import {
  NOAH_SEAL_CONSENT_VERSION, NOAH_SEAL_LIMIT, sealBase64, sealEnvelopeValid, sealTotalBytes,
  type NoahSealEnvelope, type NoahSealPart, type NoahSealPublicKey,
} from './noah-identity-seal.ts';

export type SealBucket = Pick<R2Bucket, 'get' | 'put' | 'delete'>;
export type SealDb = Pick<D1Database, 'prepare'>;
export type NoahSealSummary = { id: string; kind: string; country: string; expiresOn: string; createdAt: number };
/** kind・country は、渡した書類の種類と国（封を消した後も、表の行は残るので分かる）。 */
export type NoahHandoverSummary = { id: string; destination: string; kind: string | null; country: string | null; level: string; fields: string[]; state: string; createdAt: number; settledAt: number | null };
export type NoahHandoverState = 'sent' | 'failed' | 'unknown';
type Pending = { items: { sealId: string; at: number }[] };

/** 仮の印（begin の後、commit の前）の寿命。過ぎた物は、次の begin の時に消す。 */
export const NOAH_SEAL_PENDING_MS = 60 * 60 * 1000;
/** 封 1 つの、R2 の物の名前（先頭は noahSealRoot）。消す時は、この全部を消す。 */
export const NOAH_SEAL_OBJECTS = ['envelope.json', 'consent.json', 'part-number'] as const;
export const noahSealRoot = async (owner: string) => `noah-seal/v1/${await sha256Hex(owner)}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const fail = (message: string, status = 400): never => { throw new NoahAgentError(message, status); };
const today = (now: number) => new Date(now).toISOString().slice(0, 10);
const httpMetadata = { contentType: 'application/octet-stream', cacheControl: 'private, no-store' };

/** 渡した記録（足すだけの表）。値は入れない。項目の名前だけ。 */
export function createNoahIdentityHandovers(db: SealDb | undefined, now: () => number = Date.now) {
  return {
    available: Boolean(db),
    /**
     * 渡す直前に started の行を足す。同じ本人・同じ登録先・同じ封に、started か unknown の行が既にあれば足さない（false）。
     * 結果が分からなかった封は、同じ登録先へ二度と自動では渡さない。
     */
    async start(input: { id: string; ownerId: string; sealId: string | null; destination: string; revision: number; fields: string[]; mandateId?: string | null }): Promise<boolean> {
      if (!db) return false;
      const result = await db.prepare(`INSERT OR IGNORE INTO noah_identity_handovers(id,owner_id,seal_id,destination,destination_revision,level,fields,mandate_id,state,created_at)
        SELECT ?,?,?,?,?,'document',?,?,'started',?
        WHERE NOT EXISTS (SELECT 1 FROM noah_identity_handovers WHERE owner_id=? AND destination=? AND seal_id IS ? AND state IN ('started','unknown'))
          AND NOT EXISTS (SELECT 1 FROM noah_identity_handovers WHERE id=?)`)
        .bind(input.id, input.ownerId, input.sealId, input.destination, input.revision, JSON.stringify(input.fields), input.mandateId ?? null, now(),
          input.ownerId, input.destination, input.sealId, input.id).run();
      return result.meta.changes === 1;
    },
    /** started の行を、sent・failed・unknown のどれかにする。started 以外は変えない（trigger も止める）。 */
    async settle(id: string, ownerId: string, state: NoahHandoverState): Promise<boolean> {
      if (!db) return false;
      const result = await db.prepare("UPDATE noah_identity_handovers SET state=?, settled_at=? WHERE id=? AND owner_id=? AND state='started'")
        .bind(state, now(), id, ownerId).run();
      return result.meta.changes === 1;
    },
    /** 1 つの仕事の渡した記録（本人のものだけ）。値は入っていない。 */
    async get(id: string, ownerId: string): Promise<{ sealId: string | null; state: string } | null> {
      if (!db) return null;
      const row = await db.prepare('SELECT seal_id, state FROM noah_identity_handovers WHERE id=? AND owner_id=?').bind(id, ownerId).first<{ seal_id: string | null; state: string }>();
      return row ? { sealId: row.seal_id, state: row.state } : null;
    },
    async recent(ownerId: string, limit = 20): Promise<NoahHandoverSummary[]> {
      if (!db) return [];
      const rows = await db.prepare(`SELECT h.id, h.destination, h.level, h.fields, h.state, h.created_at, h.settled_at, s.kind, s.country
        FROM noah_identity_handovers h LEFT JOIN noah_identity_seals s ON s.id = h.seal_id AND s.owner_id = h.owner_id
        WHERE h.owner_id=? ORDER BY h.created_at DESC, h.id DESC LIMIT ?`)
        .bind(ownerId, limit).all<{ id: string; destination: string; kind: string | null; country: string | null; level: string; fields: string; state: string; created_at: number; settled_at: number | null }>();
      return rows.results.map(row => ({ id: row.id, destination: row.destination, kind: row.kind, country: row.country, level: row.level, fields: JSON.parse(row.fields) as string[], state: row.state, createdAt: row.created_at, settledAt: row.settled_at }));
    },
  };
}
export type NoahIdentityPermitView = { sealId: string; destination: string; revision: number; expiresAt: number };
/** 1 人が先に出しておける許可の数（候補）。 */
export const NOAH_PERMIT_LIMIT = 40;
/** Agent のために、本人が先に署名した許可の置き場所（W-noah-registration-agent-10）。1 つの許可は、1 つの仕事にだけ渡る。中身を確かめるのは Worker。 */
export function createNoahIdentityPermits(db: SealDb | undefined, now: () => number = Date.now) {
  const live = 'owner_id=? AND used_job IS NULL AND expires_at>?';
  return {
    async list(owner: string): Promise<NoahIdentityPermitView[]> {
      if (!db) return [];
      const rows = await db.prepare(`SELECT seal_id, destination, destination_revision, MAX(expires_at) AS expires_at FROM noah_identity_permits WHERE ${live} GROUP BY seal_id, destination, destination_revision ORDER BY destination, seal_id`)
        .bind(owner, now()).all<{ seal_id: string; destination: string; destination_revision: number; expires_at: number }>();
      return rows.results.map(row => ({ sealId: row.seal_id, destination: row.destination, revision: row.destination_revision, expiresAt: row.expires_at }));
    },
    async add(owner: string, input: { sealId: string; destination: string; revision: number; permit: NoahSealPermit }): Promise<boolean> {
      if (!db) return false;
      const result = await db.prepare(`INSERT OR IGNORE INTO noah_identity_permits(nonce,owner_id,seal_id,destination,destination_revision,signature,expires_at,created_at)
        SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM noah_identity_permits WHERE ${live}) < ?`)
        .bind(input.permit.nonce, owner, input.sealId, input.destination, input.revision, input.permit.signature, input.permit.expiresAt, now(), owner, now(), NOAH_PERMIT_LIMIT).run();
      return result.meta.changes === 1;
    },
    /** 仕事 1 つに、許可を 1 つだけ渡す。同時に来た 2 つの仕事が、同じ許可を取る事は無い。無い時は null。 */
    async claim(owner: string, input: { sealId: string; destination: string; revision: number; job: string }): Promise<NoahSealPermit | null> {
      if (!db) return null;
      const row = await db.prepare(`UPDATE noah_identity_permits SET used_job=?, used_at=? WHERE nonce=(SELECT nonce FROM noah_identity_permits WHERE ${live} AND seal_id=? AND destination=? AND destination_revision=? ORDER BY created_at DESC, nonce LIMIT 1) AND used_job IS NULL
        RETURNING nonce, signature, expires_at`).bind(input.job, now(), owner, now(), input.sealId, input.destination, input.revision).first<{ nonce: string; signature: string; expires_at: number }>();
      return row ? { nonce: row.nonce, signature: row.signature, expiresAt: row.expires_at } : null;
    },
  };
}
export type NoahIdentityHandovers = ReturnType<typeof createNoahIdentityHandovers>;

export function createNoahIdentitySealStore(deps: { bucket?: SealBucket; db?: SealDb; keys: NoahSealPublicKey[]; now?: () => number }) {
  const now = deps.now ?? Date.now;
  const available = Boolean(deps.bucket && deps.db && deps.keys.length);
  const handovers = createNoahIdentityHandovers(deps.db, now);
  const permits = createNoahIdentityPermits(deps.db, now);
  const need = () => { if (!deps.bucket || !deps.db || !deps.keys.length) fail('本人確認の書類の箱は準備中です。', 503); return { bucket: deps.bucket!, db: deps.db! }; };
  const root = noahSealRoot;
  const at = async (owner: string, sealId: string, name: string) => `${await root(owner)}/${sealId}/${name}`;
  const sealIdOf = (value: unknown): string => (typeof value === 'string' && UUID.test(value) ? value : fail('書類を選び直してください。'));

  async function readPending(owner: string): Promise<{ pending: Pending; etag: string | null }> {
    const item = await need().bucket.get(`${await root(owner)}/pending.json`);
    if (!item) return { pending: { items: [] }, etag: null };
    const pending = JSON.parse(await item.text()) as Pending;
    if (!Array.isArray(pending?.items)) fail('箱の状態を確かめられません。', 503);
    return { pending, etag: item.etag };
  }
  async function writePending(owner: string, pending: Pending, etag: string | null) {
    const result = await need().bucket.put(`${await root(owner)}/pending.json`, JSON.stringify(pending), { onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' }, httpMetadata });
    if (!result) fail('別の画面で箱が変わりました。読み直してください。', 409);
  }
  async function removeObjects(owner: string, sealId: string) {
    const { bucket } = need();
    for (const name of NOAH_SEAL_OBJECTS) await bucket.delete(await at(owner, sealId, name));
  }
  async function liveRow(owner: string, sealId: string) {
    return need().db.prepare('SELECT id,kind,country,expires_on,created_at,deleted_at FROM noah_identity_seals WHERE id=? AND owner_id=?')
      .bind(sealId, owner).first<{ id: string; kind: string; country: string; expires_on: string; created_at: number; deleted_at: number | null }>();
  }
  async function envelopeOf(owner: string, sealId: string): Promise<NoahSealEnvelope> {
    const item = await need().bucket.get(await at(owner, sealId, 'envelope.json'));
    if (!item) return fail('書類が見つかりません。', 404);
    const envelope = JSON.parse(await item.text()) as unknown;
    return sealEnvelopeValid(envelope) && envelope.sealId === sealId ? envelope : fail('書類を確かめられません。', 503);
  }

  async function list(owner: string): Promise<NoahSealSummary[]> {
    const rows = await need().db.prepare('SELECT id,kind,country,expires_on,created_at FROM noah_identity_seals WHERE owner_id=? AND deleted_at IS NULL ORDER BY created_at, id')
      .bind(owner).all<{ id: string; kind: string; country: string; expires_on: string; created_at: number }>();
    return rows.results.map(row => ({ id: row.id, kind: row.kind, country: row.country, expiresOn: row.expires_on, createdAt: row.created_at }));
  }

  /** 封筒を受ける。形・鍵・期限・数を確かめて、仮の印で置く。1 時間たっても commit されない仮の物は、ここで消す。 */
  async function begin(owner: string, envelope: unknown, consentVersion: unknown) {
    const { bucket } = need();
    if (consentVersion !== NOAH_SEAL_CONSENT_VERSION) fail('説明が更新されました。画面を読み直してください。', 409);
    if (!sealEnvelopeValid(envelope)) fail('封をした書類の形を確かめてください。');
    const sealed = envelope as NoahSealEnvelope;
    if (!deps.keys.some(key => key.kid === sealed.kid)) fail('封の鍵が古くなりました。画面を読み直してください。', 409);
    if (sealed.expiresOn < today(now())) fail('有効期限が過ぎた書類は預かれません。');
    if (await liveRow(owner, sealed.sealId)) fail('同じ書類は、もう預かっています。', 409);
    const { pending, etag } = await readPending(owner);
    // 仮の印の掃除。表に生きている行がある封（commit は済んだが、仮の印から外し損ねた物）は、消さずに仮の印から外すだけ。
    const fresh: Pending['items'] = [];
    for (const item of pending.items) {
      if (await liveRow(owner, item.sealId)) continue;
      if (now() - item.at < NOAH_SEAL_PENDING_MS) fresh.push(item);
      else await removeObjects(owner, item.sealId);
    }
    if (fresh.some(item => item.sealId === sealed.sealId)) fail('同じ書類を、もう受け付けています。', 409);
    // 表と仮の印の両方に在る封は、上で仮の印から外したので、二重には数えない。
    if ((await list(owner)).length + fresh.length >= NOAH_SEAL_LIMIT) fail(`本人確認の書類は ${NOAH_SEAL_LIMIT} 件まで預かれます。古い物を消してから入れてください。`, 409);
    // 先に仮の印を書く（CAS）。同時の begin は、どちらか 1 つだけが通る。
    await writePending(owner, { items: [...fresh, { sealId: sealed.sealId, at: now() }] }, etag);
    await bucket.put(await at(owner, sealed.sealId, 'envelope.json'), JSON.stringify(sealed), { httpMetadata });
    await bucket.put(await at(owner, sealed.sealId, 'consent.json'), JSON.stringify({ version: NOAH_SEAL_CONSENT_VERSION, at: now() }), { httpMetadata });
  }
  async function pendingOf(owner: string, sealId: string) {
    const { pending } = await readPending(owner);
    return pending.items.some(item => item.sealId === sealId && now() - item.at < NOAH_SEAL_PENDING_MS);
  }
  /** 部品 1 つ（暗号文）。大きさは封筒の bytes と同じでなければ受けない。 */
  async function part(owner: string, sealIdValue: unknown, name: unknown, bytes: Uint8Array) {
    const sealId = sealIdOf(sealIdValue);
    if (!await pendingOf(owner, sealId)) fail('受け付けの期限が過ぎました。もう一度入れてください。', 409);
    const envelope = await envelopeOf(owner, sealId);
    const spec = envelope.parts.find(item => item.name === name);
    if (!spec || spec.bytes !== bytes.length) fail('部品の大きさが封筒と合いません。');
    await need().bucket.put(await at(owner, sealId, `part-${spec!.name}`), bytes, { httpMetadata });
  }
  /** 全部そろっていたら、表に 1 行足す。同じ commit を 2 回送っても、行は 1 つ。 */
  async function commit(owner: string, sealIdValue: unknown) {
    const sealId = sealIdOf(sealIdValue);
    const existing = await liveRow(owner, sealId);
    if (existing) return existing.deleted_at === null ? undefined : fail('この書類は消しました。', 409);
    // 同じ id を、ほかの本人が先に使っている時は、成功を返さない。
    const owned = async () => (await need().db.prepare('SELECT owner_id FROM noah_identity_seals WHERE id=?').bind(sealId).first<{ owner_id: string }>())?.owner_id;
    const holder = await owned();
    if (holder !== undefined && holder !== owner) fail('書類を選び直してください。', 409);
    if (!await pendingOf(owner, sealId)) fail('受け付けの期限が過ぎました。もう一度入れてください。', 409);
    const envelope = await envelopeOf(owner, sealId);
    for (const spec of envelope.parts) {
      const item = await need().bucket.get(await at(owner, sealId, `part-${spec.name}`));
      if (!item || item.size !== spec.bytes) fail('まだ届いていない部品があります。', 409);
    }
    try {
      await need().db.prepare('INSERT INTO noah_identity_seals(id,owner_id,kid,kind,country,bytes,expires_on,created_at) VALUES (?,?,?,?,?,?,?,?)')
        .bind(sealId, owner, envelope.kid, envelope.kind, envelope.country, sealTotalBytes(envelope), envelope.expiresOn, now()).run();
    } catch {
      // trigger（1 人 2 件まで・同じ id）か、同じ commit の同時の 2 回目。自分の生きた行が在れば成功と同じに扱う。
      const row = await liveRow(owner, sealId);
      if (!row || row.deleted_at !== null) fail(`本人確認の書類は ${NOAH_SEAL_LIMIT} 件まで預かれます。`, 409);
    }
    if (await owned() !== owner) fail('書類を選び直してください。', 409);
    // 仮の印から外す。ぶつかったら 1 回だけやり直す。それでもだめでも、掃除が表の行を見て外すので、壊れない。
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const { pending, etag } = await readPending(owner);
        await writePending(owner, { items: pending.items.filter(item => item.sealId !== sealId) }, etag);
        break;
      } catch { /* 次の 1 回か、次の begin の掃除 */ }
    }
  }
  /** R2 の物を消し、表に deleted_at を付ける。 */
  async function remove(owner: string, sealIdValue: unknown) {
    const sealId = sealIdOf(sealIdValue);
    const row = await liveRow(owner, sealId);
    const pendingHere = await pendingOf(owner, sealId);
    if (!row && !pendingHere) fail('書類が見つかりません。', 404);
    await removeObjects(owner, sealId);
    if (row && row.deleted_at === null) await need().db.prepare('UPDATE noah_identity_seals SET deleted_at=? WHERE id=? AND owner_id=? AND deleted_at IS NULL').bind(now(), sealId, owner).run();
    if (pendingHere) { const { pending, etag } = await readPending(owner); await writePending(owner, { items: pending.items.filter(item => item.sealId !== sealId) }, etag); }
  }
  /**
   * 登録を実行する Worker へ、封をしたまま渡す物。生きていて、期限が過ぎていない封だけ。
   * 返すのは暗号文（base64）と封筒。ここでは開けない。画面への返事には使わない。
   */
  async function sealedFor(owner: string, sealIdValue: unknown): Promise<{ envelope: NoahSealEnvelope; parts: Partial<Record<NoahSealPart, string>> } | null> {
    const sealId = sealIdOf(sealIdValue);
    const row = await liveRow(owner, sealId);
    if (!row || row.deleted_at !== null || row.expires_on < today(now())) return null;
    const envelope = await envelopeOf(owner, sealId);
    const parts: Partial<Record<NoahSealPart, string>> = {};
    for (const spec of envelope.parts) {
      const item = await need().bucket.get(await at(owner, sealId, `part-${spec.name}`));
      if (!item || item.size !== spec.bytes) return null;
      parts[spec.name] = sealBase64(new Uint8Array(await item.arrayBuffer()));
    }
    return { envelope, parts };
  }
  /** 本人が先に出しておく許可を置く。自分の生きた封にだけ。 */
  async function permit(owner: string, input: { sealId: unknown; destination: unknown; revision: unknown; permit: unknown }) {
    const sealId = sealIdOf(input.sealId), row = await liveRow(owner, sealId);
    if (!row || row.deleted_at !== null) fail('書類が見つかりません。', 404);
    if (typeof input.destination !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(input.destination) || !Number.isSafeInteger(input.revision) || Number(input.revision) < 1
      || !permitShape(input.permit) || input.permit.expiresAt <= now() || input.permit.expiresAt > now() + NOAH_PERMIT_AGENT_MS + 60_000) fail('許可を確かめられません。もう一度お試しください。');
    if (!await permits.add(owner, { sealId, destination: input.destination as string, revision: input.revision as number, permit: input.permit as NoahSealPermit })) fail('先に出しておける許可の数を超えています。', 409);
  }
  return { available, list, begin, part, commit, remove, sealedFor, handovers, permits, permit };
}
export type NoahIdentitySealStore = ReturnType<typeof createNoahIdentitySealStore>;
