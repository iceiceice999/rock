import { jenniferPasskeyStore, MEMBER_KEY_LABEL } from './jennifer-passkey.ts';

export { MEMBER_KEY_LABEL };

type Database = Pick<D1Database, 'prepare' | 'batch'>;
type Mode = 'signup' | 'add' | 'recover' | 'login';
type Flow = {
  id: string;
  userId: string | null;
  mode: Mode;
  binding: string;
  origin: string;
  recoveryHash: string | null;
  expectedRevision: number;
  expiresAt: number;
  consumedAt: number | null;
};
const TTL = 300_000;
/** 候補: eSIM の会員 1 人が同時に持てる現物の鍵の数（R-esim-design-08。本人の決定ではない）。 */
export const MEMBER_KEY_LIMIT = 3;
const CODE = /^rock_recovery_[A-Za-z0-9_-]{43}$/;
const cookieName = (request: Request) =>
  new URL(request.url).protocol === 'https:'
    ? '__Host-rockstar_enrollment'
    : 'rockstar_enrollment';
const changed = (result: D1Result | undefined) =>
  Number(result?.meta?.changes ?? 0);

function token(prefix = '') {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return (
    prefix +
    btoa(String.fromCharCode(...bytes))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '')
  );
}
async function hash(value: string) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)),
    ),
  ]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}
function origin(request: Request) {
  const url = new URL(request.url);
  const allowed =
    url.origin === 'https://avoado.si' ||
    (['localhost', '127.0.0.1'].includes(url.hostname) &&
      url.protocol === 'http:');
  if (!allowed) throw new Error('PASSKEY_HOST_INVALID');
  if (request.headers.get('origin') !== url.origin) throw new Error('ORIGIN');
  return url.origin;
}
function cookie(request: Request, value: string, age = 300) {
  return `${cookieName(request)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
}
function binding(request: Request) {
  const prefix = cookieName(request) + '=';
  return (
    (request.headers.get('cookie') ?? '')
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(prefix))
      ?.slice(prefix.length) ?? ''
  );
}

/** Uses the existing owner namespace and passkey verification. No client-selected owner or email merging. */
export function rockstarAccountStore(db: Database) {
  const passkeys = jenniferPasskeyStore(db);
  async function throttle(request: Request, now: number) {
    const key = await hash(
      (request.headers.get('cf-connecting-ip') ?? 'local') +
        '\n' +
        (request.headers.get('user-agent') ?? '').slice(0, 256),
    );
    const window = Math.floor(now / 60_000);
    const result = await db
      .prepare(`INSERT INTO rockstar_account_rate_limits(request_key, window, attempts)
      VALUES (?, ?, 1) ON CONFLICT(request_key, window) DO UPDATE SET attempts = attempts + 1
      RETURNING attempts`)
      .bind(key, window)
      .first<{ attempts: number }>();
    if (!result || result.attempts > 20)
      throw new Error('PASSKEY_RATE_LIMITED');
    await db
      .prepare(`DELETE FROM rockstar_account_rate_limits WHERE window < ?`)
      .bind(window - 10)
      .run();
  }
  async function activeMemberKeys(owner: string) {
    const row = await db
      .prepare(`SELECT COUNT(*) AS count FROM jennifer_passkey_credentials
      WHERE user_id = ? AND label = ? AND revoked_at IS NULL`)
      .bind(owner, MEMBER_KEY_LABEL)
      .first<{ count: number }>();
    return Number(row?.count ?? 0);
  }
  async function isLastMemberKey(owner: string, id: string) {
    const { results } = await db
      .prepare(`SELECT credential_id AS id FROM jennifer_passkey_credentials
      WHERE user_id = ? AND label = ? AND revoked_at IS NULL LIMIT 2`)
      .bind(owner, MEMBER_KEY_LABEL)
      .all<{ id: string }>();
    return results.length === 1 && results[0].id === id;
  }
  /**
   * simProof is the SHA-256 of a SIM proof already verified for this owner.
   * Without it, the request needs a session opened moments ago by another
   * active member key. An ordinary passkey or password session is not enough.
   */
  async function requireMemberProof(
    request: Request,
    owner: string,
    simProof: string | null,
    now: number,
    stopping?: string,
  ): Promise<'sim' | 'key'> {
    if (simProof !== null) {
      if (!/^[0-9a-f]{64}$/.test(simProof)) throw new Error('PASSKEY_INVALID');
      // The primary key makes each SIM proof usable once, including in a race.
      const used = await db
        .prepare(`INSERT INTO jennifer_passkey_events(id,user_id,event_type,credential_id,details_json,created_at)
        VALUES (?,?,'member_key_sim_proof_used','','{}',?) ON CONFLICT(id) DO NOTHING`)
        .bind('sim-proof:' + simProof, owner, now)
        .run();
      if (changed(used) !== 1) throw new Error('MEMBER_KEY_PROOF_REQUIRED');
      return 'sim';
    }
    if ((await passkeys.requireMemberKeySession(request, owner, now)) === stopping)
      throw new Error('MEMBER_KEY_PROOF_REQUIRED');
    return 'key';
  }
  async function flow(
    request: Request,
    body: Record<string, unknown>,
    now: number,
  ) {
    const currentOrigin = origin(request);
    if (
      typeof body.challengeId !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(body.challengeId)
    )
      throw new Error('PASSKEY_CHALLENGE_INVALID');
    const row = await db
      .prepare(`SELECT id, user_id AS userId, mode, binding_sha256 AS binding, origin,
      recovery_sha256 AS recoveryHash, expected_revision AS expectedRevision, expires_at AS expiresAt, consumed_at AS consumedAt
      FROM rockstar_account_enrollments WHERE id = ?`)
      .bind(body.challengeId)
      .first<Flow>();
    const proof = binding(request);
    if (
      !row ||
      row.consumedAt !== null ||
      row.expiresAt <= now ||
      row.origin !== currentOrigin ||
      !/^[A-Za-z0-9_-]{43}$/.test(proof) ||
      (await hash(proof)) !== row.binding
    )
      throw new Error('PASSKEY_CHALLENGE_INVALID');
    return row;
  }
  return {
    async begin(
      request: Request,
      body: Record<string, unknown>,
      authenticatedOwner: string | null,
      now = Date.now(),
      simProof: string | null = null,
    ) {
      const currentOrigin = origin(request);
      await throttle(request, now);
      const mode = body.mode as Mode;
      if (!['signup', 'add', 'recover', 'login'].includes(mode))
        throw new Error('PASSKEY_INVALID');
      if (mode === 'signup' && authenticatedOwner)
        throw new Error('ACCOUNT_ALREADY_SIGNED_IN');
      if (mode === 'add' && !authenticatedOwner)
        throw new Error('UNAUTHORIZED');
      const memberKey = body.memberKey === true;
      if (memberKey && mode !== 'add') throw new Error('PASSKEY_INVALID');
      let memberProof: 'sim' | 'key' | null = null;
      if (mode === 'add') {
        const keys = await activeMemberKeys(authenticatedOwner!);
        if (memberKey && keys >= MEMBER_KEY_LIMIT)
          throw new Error('MEMBER_KEY_LIMIT');
        // Once a member key exists, no other passkey may be added around it.
        if (memberKey || keys > 0)
          memberProof = await requireMemberProof(
            request,
            authenticatedOwner!,
            simProof,
            now,
          );
      }
      let userId =
        mode === 'signup'
          ? 'rockstar:' + crypto.randomUUID()
          : mode === 'add' || mode === 'login'
            ? authenticatedOwner
            : null;
      let recoveryHash: string | null = null;
      if (mode === 'recover') {
        if (
          typeof body.recoveryCode !== 'string' ||
          !CODE.test(body.recoveryCode)
        )
          throw new Error('UNAUTHORIZED');
        recoveryHash = await hash(body.recoveryCode);
        const account = await db
          .prepare(`SELECT user_id AS userId FROM rockstar_accounts
          WHERE recovery_sha256 = ?`)
          .bind(recoveryHash)
          .first<{ userId: string }>();
        if (!account || body.confirmRevoke !== true)
          throw new Error('UNAUTHORIZED');
        userId = account.userId;
      }
      const revision = userId
        ? await db
            .prepare('SELECT revision FROM rockstar_accounts WHERE user_id = ?')
            .bind(userId)
            .first<{ revision: number }>()
        : null;
      const options =
        mode === 'login'
          ? await passkeys.authenticationOptions(request, now)
          : await passkeys.registrationOptions(
              userId!,
              request,
              now,
              'RockstarOS',
            );
      if (memberKey) {
        const { publicKey } = options as Awaited<
          ReturnType<typeof passkeys.registrationOptions>
        >;
        publicKey.authenticatorSelection = {
          ...publicKey.authenticatorSelection,
          authenticatorAttachment: 'cross-platform',
        };
        publicKey.hints = ['security-key'];
        // Written before the enrollment so finish never trusts a client flag.
        await db
          .prepare(`INSERT INTO jennifer_passkey_events(id,user_id,event_type,credential_id,details_json,created_at)
          VALUES (?,?,'member_key_authorized','',?,?)`)
          .bind(
            'member-key:' + options.challengeId,
            userId,
            JSON.stringify({ proof: memberProof }),
            now,
          )
          .run();
      }
      if (memberProof && !memberKey)
        // finish accepts an ordinary addition beside a member key only with this row.
        await db
          .prepare(`INSERT INTO jennifer_passkey_events(id,user_id,event_type,credential_id,details_json,created_at)
          VALUES (?,?,'passkey_add_authorized','',?,?)`)
          .bind(
            'passkey-add:' + options.challengeId,
            userId,
            JSON.stringify({ proof: memberProof }),
            now,
          )
          .run();
      const browserBinding = token();
      await db
        .prepare(
          `DELETE FROM rockstar_account_enrollments WHERE expires_at < ?`,
        )
        .bind(now - TTL)
        .run();
      await db
        .prepare(`INSERT INTO rockstar_account_enrollments
        (id, user_id, mode, binding_sha256, origin, recovery_sha256, expected_revision, created_at, expires_at, consumed_at, completion_nonce)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)`)
        .bind(
          options.challengeId,
          userId,
          mode,
          await hash(browserBinding),
          currentOrigin,
          recoveryHash,
          revision?.revision ?? 0,
          now,
          now + TTL,
        )
        .run();
      return { ...options, mode, cookie: cookie(request, browserBinding) };
    },

    async finish(
      request: Request,
      body: Record<string, unknown>,
      authenticatedOwner: string | null,
      now = Date.now(),
    ) {
      origin(request);
      await throttle(request, now);
      const pending = await flow(request, body, now);
      if (
        pending.mode === 'add' &&
        (!authenticatedOwner || authenticatedOwner !== pending.userId)
      )
        throw new Error('UNAUTHORIZED');
      if (pending.mode === 'signup' && authenticatedOwner)
        throw new Error('ACCOUNT_ALREADY_SIGNED_IN');
      if (pending.mode === 'login') {
        if (pending.userId && authenticatedOwner !== pending.userId)
          throw new Error('UNAUTHORIZED');
        // The WebAuthn verifier consumes its one-use challenge before issuing a session.
        const session = await passkeys.authenticatePasskey(
          request,
          body,
          now,
          pending.userId ?? authenticatedOwner ?? undefined,
        );
        await db
          .prepare(
            `UPDATE rockstar_account_enrollments SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL`,
          )
          .bind(now, pending.id)
          .run();
        return {
          ...session,
          recoveryCode: null,
          clearBinding: cookie(request, '', 0),
        };
      }
      const userId = pending.userId!;
      const credential = await passkeys.prepareCredentialEnrollment(
        userId,
        request,
        body,
        now,
      );
      const memberKey =
        pending.mode === 'add' &&
        (await db
          .prepare(`SELECT id FROM jennifer_passkey_events
          WHERE id = ? AND user_id = ? AND event_type = 'member_key_authorized'`)
          .bind('member-key:' + pending.id, userId)
          .first()) !== null;
      // Synced and built-in passkeys are not a key the member can hold.
      if (
        memberKey &&
        (credential.deviceType !== 'singleDevice' ||
          credential.backedUp !== 0 ||
          /"(?:internal|hybrid)"/.test(credential.transportsJson))
      )
        throw new Error('MEMBER_KEY_NOT_PHYSICAL');
      const nonce = token();
      const recoveryCode = token('rock_recovery_');
      const nextRecoveryHash = await hash(recoveryCode);
      const fence = `EXISTS (SELECT 1 FROM rockstar_account_enrollments WHERE id = ? AND completion_nonce = ?)`;
      const args = [pending.id, nonce];
      const accountFence =
        pending.mode === 'recover'
          ? `${fence} AND EXISTS (SELECT 1 FROM rockstar_accounts WHERE user_id = ? AND recovery_sha256 = ?)`
          : fence;
      const gatedArgs =
        pending.mode === 'recover' ? [...args, userId, nextRecoveryHash] : args;
      const statements = [
        db
          .prepare(`UPDATE rockstar_account_enrollments SET consumed_at = ?, completion_nonce = ?
          WHERE id = ? AND consumed_at IS NULL AND expires_at > ? AND binding_sha256 = ?
          AND EXISTS (SELECT 1 FROM jennifer_passkey_challenges WHERE id = ? AND consumed_at IS NULL AND expires_at > ?)
          AND (? = 'recover' OR (SELECT COUNT(*) FROM jennifer_passkey_credentials WHERE user_id = ? AND revoked_at IS NULL) < 20)
          AND (? != 'add' OR COALESCE((SELECT revision FROM rockstar_accounts WHERE user_id = ?), 0) = ?)
          AND (? = 0 OR (SELECT COUNT(*) FROM jennifer_passkey_credentials WHERE user_id = ? AND label = ? AND revoked_at IS NULL) < ?)
          AND (? = 0 OR NOT EXISTS (SELECT 1 FROM jennifer_passkey_credentials WHERE user_id = ? AND label = ? AND revoked_at IS NULL)
            OR EXISTS (SELECT 1 FROM jennifer_passkey_events WHERE id = ? AND user_id = ? AND event_type = 'passkey_add_authorized'))`)
          .bind(
            now,
            nonce,
            pending.id,
            now,
            pending.binding,
            pending.id,
            now,
            pending.mode,
            userId,
            pending.mode,
            userId,
            pending.expectedRevision,
            memberKey ? 1 : 0,
            userId,
            MEMBER_KEY_LABEL,
            MEMBER_KEY_LIMIT,
            pending.mode === 'add' && !memberKey ? 1 : 0,
            userId,
            MEMBER_KEY_LABEL,
            'passkey-add:' + pending.id,
            userId,
          ),
        pending.mode === 'recover'
          ? db
              .prepare(`UPDATE rockstar_accounts SET recovery_sha256 = ?, revision = revision + 1, updated_at = ?
              WHERE user_id = ? AND recovery_sha256 = ? AND ${fence}`)
              .bind(
                nextRecoveryHash,
                now,
                userId,
                pending.recoveryHash,
                ...args,
              )
          : db
              .prepare(`INSERT INTO rockstar_accounts(user_id, recovery_sha256, revision, created_at, updated_at)
              SELECT ?, ?, 1, ?, ? WHERE ${fence} ON CONFLICT(user_id) DO NOTHING`)
              .bind(userId, nextRecoveryHash, now, now, ...args),
      ];
      if (pending.mode === 'recover') {
        for (const table of [
          'jennifer_passkey_credentials',
          'jennifer_passkey_sessions',
          'rockstar_device_sessions',
        ])
          statements.push(
            db
              .prepare(
                `UPDATE ${table} SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND ${accountFence}`,
              )
              .bind(now, userId, ...gatedArgs),
          );
        statements.push(
          db
            .prepare(`UPDATE rockstar_device_authorizations SET status = 'denied'
          WHERE user_id = ? AND status = 'approved' AND ${accountFence}`)
            .bind(userId, ...gatedArgs),
        );
      }
      const credentialIndex = statements.length;
      statements.push(
        db
          .prepare(`INSERT INTO jennifer_passkey_credentials
        (credential_id,user_id,public_key_cose,sign_count,transports_json,label,device_type,backed_up,rp_id,created_at,last_used_at,revoked_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,NULL,NULL WHERE ${accountFence}
        AND (SELECT COUNT(*) FROM jennifer_passkey_credentials WHERE user_id = ? AND revoked_at IS NULL) < 20`)
          .bind(
            credential.credentialId,
            userId,
            credential.publicKeyCose,
            credential.counter,
            credential.transportsJson,
            memberKey ? MEMBER_KEY_LABEL : 'RockstarOS passkey',
            credential.deviceType,
            credential.backedUp,
            credential.rpId,
            now,
            ...gatedArgs,
            userId,
          ),
      );
      statements.push(
        db
          .prepare(
            `UPDATE jennifer_passkey_challenges SET consumed_at = ? WHERE id = ? AND ${accountFence}`,
          )
          .bind(now, pending.id, ...gatedArgs),
      );
      statements.push(
        db
          .prepare(`INSERT INTO jennifer_passkey_events(id,user_id,event_type,credential_id,details_json,created_at)
        SELECT ?,?,?,?,'{}',? WHERE ${accountFence}`)
          .bind(
            crypto.randomUUID(),
            userId,
            pending.mode === 'recover'
              ? 'account_recovery'
              : pending.mode === 'add'
                ? memberKey
                  ? 'member_key_added'
                  : 'credential_added'
                : 'independent_signup',
            credential.credentialId,
            now,
            ...gatedArgs,
          ),
      );
      if (memberKey)
        // Additions begun before this key existed must be started again.
        statements.push(
          db
            .prepare(`UPDATE rockstar_account_enrollments SET consumed_at = ?
            WHERE user_id = ? AND mode = 'add' AND consumed_at IS NULL AND ${fence}`)
            .bind(now, userId, ...args),
        );
      const results = await db.batch(statements);
      if (memberKey && changed(results[0]) !== 1 && (await activeMemberKeys(userId)) >= MEMBER_KEY_LIMIT)
        throw new Error('MEMBER_KEY_LIMIT');
      if (changed(results[0]) !== 1 || changed(results[credentialIndex]) !== 1)
        throw new Error('PASSKEY_CHALLENGE_INVALID');
      const session = await passkeys.issueEnrollmentSession(
        userId,
        credential.credentialId,
        request,
        now,
      );
      return {
        ...session,
        recoveryCode: changed(results[1]) === 1 ? recoveryCode : null,
        clearBinding: cookie(request, '', 0),
      };
    },

    async listCredentials(owner: string) {
      return (
        await db
          .prepare(`SELECT credential_id AS id,label,created_at AS createdAt,last_used_at AS lastUsedAt,
        device_type AS deviceType,backed_up AS backedUp FROM jennifer_passkey_credentials
        WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 20`)
          .bind(owner)
          .all<{
            id: string;
            label: string;
            createdAt: number;
            lastUsedAt: number | null;
            deviceType: string;
            backedUp: number;
          }>()
      ).results;
    },

    async revokeCredential(
      request: Request,
      owner: string,
      id: unknown,
      now = Date.now(),
    ) {
      origin(request);
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{16,1400}$/.test(id))
        throw new Error('PASSKEY_INVALID');
      const result = await db
        .prepare(`UPDATE jennifer_passkey_credentials SET revoked_at = ?
        WHERE credential_id = ? AND user_id = ? AND label != ? AND revoked_at IS NULL
        AND (SELECT COUNT(*) FROM jennifer_passkey_credentials WHERE user_id = ? AND revoked_at IS NULL) > 1`)
        .bind(now, id, owner, MEMBER_KEY_LABEL, owner)
        .run();
      if (changed(result) !== 1) throw new Error('CREDENTIAL_NOT_REMOVABLE');
      await db
        .prepare(
          `UPDATE jennifer_passkey_sessions SET revoked_at = ? WHERE user_id = ? AND credential_id = ? AND revoked_at IS NULL`,
        )
        .bind(now, owner, id)
        .run();
    },

    /**
     * Stops a lost member key. The row stays, with the time it was stopped.
     * The last one needs confirmLast, so the screen can warn once beforehand.
     */
    async stopMemberKey(
      request: Request,
      owner: string,
      id: unknown,
      simProof: string | null = null,
      now = Date.now(),
      confirmLast = false,
    ) {
      origin(request);
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{16,1400}$/.test(id))
        throw new Error('PASSKEY_INVALID');
      await throttle(request, now);
      // Asked before a single-use SIM proof is spent, so the same proof can be sent again.
      if (simProof !== null && !confirmLast && (await isLastMemberKey(owner, id)))
        throw new Error('MEMBER_KEY_LAST_CONFIRM');
      const proof = await requireMemberProof(request, owner, simProof, now, id);
      const nonce = 'member-key-stop:' + crypto.randomUUID();
      const fence = `EXISTS (SELECT 1 FROM jennifer_passkey_events WHERE id = ?)`;
      const results = await db.batch([
        db
          .prepare(`INSERT INTO jennifer_passkey_events(id,user_id,event_type,credential_id,details_json,created_at)
          SELECT ?,?,'member_key_stopped',?,?,? WHERE EXISTS (SELECT 1 FROM jennifer_passkey_credentials
          WHERE credential_id = ? AND user_id = ? AND label = ? AND revoked_at IS NULL)
          AND (? = 1 OR (SELECT COUNT(*) FROM jennifer_passkey_credentials
            WHERE user_id = ? AND label = ? AND revoked_at IS NULL) > 1)`)
          .bind(
            nonce,
            owner,
            id,
            JSON.stringify({ proof }),
            now,
            id,
            owner,
            MEMBER_KEY_LABEL,
            confirmLast ? 1 : 0,
            owner,
            MEMBER_KEY_LABEL,
          ),
        db
          .prepare(`UPDATE jennifer_passkey_credentials SET revoked_at = ?
          WHERE credential_id = ? AND user_id = ? AND revoked_at IS NULL AND ${fence}`)
          .bind(now, id, owner, nonce),
        db
          .prepare(`UPDATE jennifer_passkey_sessions SET revoked_at = ?
          WHERE credential_id = ? AND user_id = ? AND revoked_at IS NULL AND ${fence}`)
          .bind(now, id, owner, nonce),
        // The holder of the lost key may have started adding another key.
        db
          .prepare(`UPDATE rockstar_account_enrollments SET consumed_at = ?
          WHERE user_id = ? AND consumed_at IS NULL AND ${fence}`)
          .bind(now, owner, nonce),
      ]);
      if (changed(results[0]) !== 1)
        throw new Error(
          !confirmLast && (await isLastMemberKey(owner, id))
            ? 'MEMBER_KEY_LAST_CONFIRM'
            : 'MEMBER_KEY_NOT_FOUND',
        );
    },
  };
}
