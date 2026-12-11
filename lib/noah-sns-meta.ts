const encoder = new TextEncoder();

export function sameSnsText(a: string, b: string): boolean {
  const left = encoder.encode(a), right = encoder.encode(b);
  let difference = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    difference |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return difference === 0;
}

export async function snsHmac(secret: string, body: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {
    name: 'HMAC', hash: 'SHA-256',
  }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new Uint8Array(body)));
}

export function noahMetaChallenge(url: URL, expected: string | undefined): string | null {
  const mode = url.searchParams.get('hub.mode');
  const challenge = url.searchParams.get('hub.challenge') ?? '';
  const token = url.searchParams.get('hub.verify_token') ?? '';
  return expected && mode === 'subscribe' && /^[A-Za-z0-9_-]{1,200}$/u.test(challenge) &&
    sameSnsText(token, expected) ? challenge : null;
}

export async function verifyNoahMetaSignature(
  raw: Uint8Array, headers: Headers, secret: string | undefined,
): Promise<boolean> {
  const header = headers.get('x-hub-signature-256')?.trim().toLowerCase() ?? '';
  const match = /^sha256=([a-f0-9]{64})$/u.exec(header);
  if (!secret || !match) return false;
  const actual = Array.from(await snsHmac(secret, raw), byte => byte.toString(16).padStart(2, '0')).join('');
  return sameSnsText(actual, match[1]);
}
