import { remoteMcpUrl } from './mcp-inspection.ts';
import { createNoahGuardedFetch, noahMcpCall, noahMcpClose, noahMcpHandshake } from './noah-mouth-mcp-remote.ts';
import type { CommerceMode, CommerceOrder } from './sky-commerce-store.ts';

type ConnectionConfig = { endpoint: string; secret: string; fetcher: typeof fetch };
type Access = {
  v: 'akira-managed-agent/1';
  aud: string;
  order: string;
  package: string;
  digest: string;
  mode: CommerceMode;
  phase: 'probe' | 'use';
  exp: number;
};

const text = new TextEncoder();
const base64 = (data: Uint8Array) => btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '');
const bytes = (data: string) => Uint8Array.from(atob(data.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
const key = (secret: string) => crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const proof = (part: string) => text.encode(`akira-managed-agent/1.${part}`);

export function skyPurchaseConnection(env: Record<string, unknown>, fetcher = fetch): ConnectionConfig | undefined {
  const endpoint = env.SKY_AKIRA_AGENT_ENDPOINT, secret = env.SKY_AKIRA_AGENT_SECRET;
  if (endpoint === undefined && secret === undefined) return;
  if (typeof endpoint !== 'string' || typeof secret !== 'string' || secret.length < 32)
    throw new Error('Invalid Akira connection configuration');
  return { endpoint: remoteMcpUrl(endpoint).href, secret, fetcher };
}

// The provider validates the exact audience, package, fixed version and phase;
// a successful connection probe never grants permission to run a tool.
export async function verifySkyPurchaseAccess(token: string, secret: string, expected: {
  endpoint: string; packageKey: string; digest: string; mode: Access['mode']; phase: Access['phase'];
}, now = Date.now()): Promise<Access | null> {
  if (token.length > 3_000 || secret.length < 32 || !/^[\w-]+\.[\w-]+$/u.test(token)) return null;
  try {
    const [part, signature] = token.split('.');
    if (!await crypto.subtle.verify('HMAC', await key(secret), bytes(signature), proof(part))) return null;
    const claim = JSON.parse(new TextDecoder().decode(bytes(part))) as Access;
    return claim.v === 'akira-managed-agent/1' && claim.aud === expected.endpoint &&
      claim.package === expected.packageKey && claim.digest === expected.digest &&
      claim.mode === expected.mode && claim.phase === expected.phase &&
      typeof claim.order === 'string' && /^[a-f0-9-]{36}$/u.test(claim.order) &&
      Number.isSafeInteger(claim.exp) && claim.exp > now && claim.exp <= now + 60_000 ? claim : null;
  } catch { return null; }
}

export async function connectSkyPurchaseAgent(
  config: ConnectionConfig, order: CommerceOrder, action?: { name: string; args: Record<string, unknown> },
) {
  const access: Access = {
    v: 'akira-managed-agent/1', aud: config.endpoint, order: order.id, package: order.packageKey,
    digest: order.manifestSha256, mode: order.mode, phase: action ? 'use' : 'probe', exp: Date.now() + 60_000,
  };
  const part = base64(text.encode(JSON.stringify(access)));
  const token = `${part}.${base64(new Uint8Array(await crypto.subtle.sign('HMAC', await key(config.secret), proof(part))))}`;
  const ctx = {
    fetch: createNoahGuardedFetch(config.fetcher, { sameHost: true, redirects: 0 }),
    signal: AbortSignal.timeout(12_000),
    headers: async () => ({ 'x-noah-managed-agent': token }),
  };
  const handshake = await noahMcpHandshake(config.endpoint, ctx);
  try {
    const tools = handshake.tools.filter(tool => tool.readOnly);
    if (!tools.length) throw new Error('No read-only tool');
    if (!action) return null;
    if (!tools.some(tool => tool.name === action.name)) throw new Error('Tool unavailable');
    return await noahMcpCall(handshake.session, action.name, action.args, ctx);
  } finally {
    await noahMcpClose(handshake.session, ctx);
  }
}
