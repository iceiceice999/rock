import { MEMBER_KEY_LABEL } from './jennifer-passkey.ts';
import { handleSimProof, type SimProofEnvironment } from './sim-proof-http.ts';
import { verifySimProof } from './sim-proof.ts';

/** Adding a member key stays closed unless this is exactly "true". Stopping one is always possible. */
export function esimMemberKeyEnabled(env: {
  ESIM_MEMBER_KEY_ENABLED?: string;
}) {
  return env.ESIM_MEMBER_KEY_ENABLED === 'true';
}

/**
 * Anyone signed in can bind their own SIM, and sim_bindings holds no order or
 * entitlement. So a SIM may act on member keys only if the account has been
 * without an active member key at some moment since that SIM was bound: a SIM
 * bound beside an existing key never counts, even after the older key is stopped.
 *
 * BEFORE OPENING ESIM_MEMBER_KEY_ENABLED: tie the binding to an active eSIM
 * entitlement. Until then, a stolen session plus any SIM can still add the first
 * key of an account that has none, and a SIM bound before that key keeps working.
 * esim_device_entitlements cannot close this today: it identifies the line by an
 * ICCID digest under another secret, while a SIM proof carries only IMSI and IMEI.
 */
async function boundBeforeMemberKeys(
  env: SimProofEnvironment,
  token: string,
  owner: string,
): Promise<boolean> {
  if (!env.DB) return false;
  // handleSimProof has just accepted this token with the same configuration.
  const keys = JSON.parse(env.SIM_PROOF_PUBLIC_KEYS_JSON!) as Record<string, string>;
  const proof = await verifySimProof(token, {
    publicKeys: new Map(Object.entries(keys).map(([kid, key]) => [kid, key.trim()])),
    hashSecret: env.SIM_PROOF_HASH_SECRET!,
    now: Date.now(),
    maxAgeMs: 600_000,
  });
  if (!proof) return false;
  const row = await env.DB.prepare(`WITH binding AS (
      SELECT bound_at FROM sim_bindings WHERE owner_user_id = ? AND sim_digest = ?
        AND device_digest = ? AND revoked_at IS NULL
    ), member_keys AS (
      SELECT created_at, revoked_at FROM jennifer_passkey_credentials WHERE user_id = ? AND label = ?
    ), moments AS (
      SELECT bound_at AS moment FROM binding UNION ALL
      SELECT member_keys.revoked_at FROM member_keys JOIN binding ON member_keys.revoked_at >= binding.bound_at
    )
    SELECT 1 AS allowed FROM moments WHERE NOT EXISTS (SELECT 1 FROM member_keys
      WHERE created_at <= moment AND (revoked_at IS NULL OR revoked_at > moment)) LIMIT 1`)
    .bind(owner, proof.simDigest, proof.deviceDigest, owner, MEMBER_KEY_LABEL)
    .first();
  return row !== null;
}

/**
 * Verifies a SIM proof through the existing sim-proof handler for the owner of
 * this request. Returns only the digest used to make the proof single-use.
 */
export async function verifiedSimProofDigest(
  request: Request,
  env: SimProofEnvironment,
  token: unknown,
  owner: string | null,
): Promise<string | null> {
  if (token === undefined) return null;
  if (typeof token !== 'string' || !token) throw new Error('PASSKEY_INVALID');
  const headers = new Headers(request.headers);
  headers.delete('content-length');
  const response = await handleSimProof(
    new Request(request.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ token }),
    }),
    'verify',
    env,
  );
  const result = (await response.json()) as { verification?: string };
  if (
    result.verification !== 'sim_verified' ||
    !owner ||
    !(await boundBeforeMemberKeys(env, token, owner))
  )
    throw new Error('MEMBER_KEY_PROOF_REQUIRED');
  return [
    ...new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)),
    ),
  ]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
