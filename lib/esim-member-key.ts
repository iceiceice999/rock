import { MEMBER_KEY_LABEL } from './jennifer-passkey.ts';
import { handleSimProof, type SimProofEnvironment } from './sim-proof-http.ts';
import { verifySimProof, type SimProof } from './sim-proof.ts';

/**
 * A candidate only: it stays closed until the owner has seen a prototype and
 * chosen it (R-esim-design-08, W-esim-design-10). Adding a member key needs this
 * to be exactly "true"; stopping one does not depend on it.
 */
export function esimMemberKeyEnabled(env: {
  ESIM_MEMBER_KEY_ENABLED?: string;
}) {
  return env.ESIM_MEMBER_KEY_ENABLED === 'true';
}

type EntitledSim = (owner: string, proof: SimProof) => Promise<boolean>;
/**
 * Always refuses. Anyone signed in can bind their own SIM, and nothing stored
 * ties a binding to an eSIM entitlement: esim_device_entitlements identifies the
 * line by an ICCID digest under another secret, while a SIM proof carries only
 * IMSI and IMEI. Accepting it would let a stolen session plus any SIM add the
 * first key. Replace this only with a check against a stored tie.
 */
const noEntitledSim: EntitledSim = async () => false;

/**
 * A second condition, for a SIM that is tied to an entitlement: the account must
 * have been without an active member key at some moment since that SIM was bound.
 * A SIM bound beside an existing key never counts, even after that key is stopped.
 */
async function boundBeforeMemberKeys(
  env: SimProofEnvironment,
  owner: string,
  proof: SimProof,
): Promise<boolean> {
  if (!env.DB) return false;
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
  entitledSim: EntitledSim = noEntitledSim,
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
  if (result.verification !== 'sim_verified' || !owner)
    throw new Error('MEMBER_KEY_PROOF_REQUIRED');
  // handleSimProof has just accepted this token with the same configuration.
  const keys = JSON.parse(env.SIM_PROOF_PUBLIC_KEYS_JSON!) as Record<string, string>;
  const proof = await verifySimProof(token, {
    publicKeys: new Map(Object.entries(keys).map(([kid, key]) => [kid, key.trim()])),
    hashSecret: env.SIM_PROOF_HASH_SECRET!,
    now: Date.now(),
    maxAgeMs: 600_000,
  });
  if (
    !proof ||
    !(await entitledSim(owner, proof)) ||
    !(await boundBeforeMemberKeys(env, owner, proof))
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
