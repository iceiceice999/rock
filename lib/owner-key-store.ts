// 包んだ DEK の置き場（作業票 104）。受け取るのは OwnerKeyWrap だけ。DEK・PRF の値・復旧コードを受け取る口は無い。
// owner は、呼ぶ側が本人確認（requestUser）で得た値を渡す。
import { ownerKeyWrapValid, type OwnerKeyWrap } from './owner-key.ts';

/** 1 人が置ける包みの数（候補）。復旧コード 1 つと、パスキー 9 つまで。 */
export const OWNER_KEY_WRAP_LIMIT = 10;
export type StoredOwnerKeyWrap = { wrap: OwnerKeyWrap; revision: number; createdAt: number; updatedAt: number };
export type OwnerKeySaveResult = { state: 'saved'; stored: StoredOwnerKeyWrap } | { state: 'conflict' | 'invalid' | 'limit' };
type Row = {
  method: OwnerKeyWrap['method']; credential_id: string; key_id: string; version: 1; salt: string; nonce: string; wrapped_key: string;
  revision: number; created_at: number; updated_at: number;
};
const COLUMNS = 'method, credential_id, key_id, version, salt, nonce, wrapped_key, revision, created_at, updated_at';
const stored = (row: Row): StoredOwnerKeyWrap => ({
  wrap: { version: row.version, method: row.method, credentialId: row.credential_id, keyId: row.key_id, salt: row.salt, nonce: row.nonce, wrappedKey: row.wrapped_key },
  revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at,
});

export function ownerKeyStore(db: Pick<D1Database, 'prepare'>, now: () => number = Date.now) {
  async function list(owner: string): Promise<StoredOwnerKeyWrap[]> {
    const { results } = await db.prepare(`SELECT ${COLUMNS} FROM noah_owner_key_wraps WHERE owner_id = ? ORDER BY method DESC, credential_id`).bind(owner).all<Row>();
    return results.map(stored);
  }

  /**
   * 包みを 1 つ置く。revision は、初めてなら 0、置き換えなら今の版。
   * - 同じ包み方（同じパスキー）は 1 行のまま、版を 1 つ上げて置き換える。
   * - 1 人の DEK は 1 つ。2 台の端末が同時に別の DEK を作った時は、先に置いた方だけが残り、後の方は conflict になる
   *   （混ざると、片方で暗号にした物が開けなくなる）。
   * - 同じ物をもう一度送った時は、行も版も変えずに saved を返す。
   */
  async function save(owner: string, value: unknown, revision: number): Promise<OwnerKeySaveResult> {
    if (!owner || !ownerKeyWrapValid(value) || !Number.isSafeInteger(revision) || revision < 0) return { state: 'invalid' };
    const wrap = value, at = now();
    const written = revision === 0
      ? await db.prepare(`INSERT INTO noah_owner_key_wraps (owner_id, ${COLUMNS}) SELECT ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM noah_owner_key_wraps WHERE owner_id = ? AND key_id <> ?)
            AND (SELECT COUNT(*) FROM noah_owner_key_wraps WHERE owner_id = ?) < ?
          ON CONFLICT(owner_id, method, credential_id) DO NOTHING`)
        .bind(owner, wrap.method, wrap.credentialId, wrap.keyId, wrap.version, wrap.salt, wrap.nonce, wrap.wrappedKey, at, at, owner, wrap.keyId, owner, OWNER_KEY_WRAP_LIMIT).run()
      : await db.prepare(`UPDATE noah_owner_key_wraps SET version = ?, salt = ?, nonce = ?, wrapped_key = ?, revision = revision + 1, updated_at = ?
          WHERE owner_id = ? AND method = ? AND credential_id = ? AND key_id = ? AND revision = ?`)
        .bind(wrap.version, wrap.salt, wrap.nonce, wrap.wrappedKey, at, owner, wrap.method, wrap.credentialId, wrap.keyId, revision).run();
    const all = await list(owner);
    const current = all.find(item => item.wrap.method === wrap.method && item.wrap.credentialId === wrap.credentialId);
    const same = current?.wrap.keyId === wrap.keyId && current.wrap.salt === wrap.salt && current.wrap.nonce === wrap.nonce && current.wrap.wrappedKey === wrap.wrappedKey;
    if (current && same) return { state: 'saved', stored: current };
    if (!written.meta.changes && !current && all.length >= OWNER_KEY_WRAP_LIMIT && all.every(item => item.wrap.keyId === wrap.keyId)) return { state: 'limit' };
    return { state: 'conflict' };
  }
  return { list, save };
}
