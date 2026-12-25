import { handleSimProof, type SimProofEnvironment } from './sim-proof-http.ts';

/** Adding a member key stays closed unless this is exactly "true". Stopping one is always possible. */
export function esimMemberKeyEnabled(env: {
  ESIM_MEMBER_KEY_ENABLED?: string;
}) {
  return env.ESIM_MEMBER_KEY_ENABLED === 'true';
}

/**
 * Verifies a SIM proof through the existing sim-proof handler for the owner of
 * this request. Returns only the digest used to make the proof single-use.
 */
export async function verifiedSimProofDigest(
  request: Request,
  env: SimProofEnvironment,
  token: unknown,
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
  if (result.verification !== 'sim_verified')
    throw new Error('MEMBER_KEY_PROOF_REQUIRED');
  return [
    ...new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)),
    ),
  ]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
