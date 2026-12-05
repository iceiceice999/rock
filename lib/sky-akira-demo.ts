import { akiraRecipient } from './sky-akira-payments.ts';
import { verifySkyPurchaseAccess } from './sky-purchase-connection.ts';
import { canonicalSkyToolPackage, createSkyToolPackageDraft, skyToolPackageKey, skyToolPackageSha256 } from './sky-tool-package.ts';

export const AKIRA_DEMO_ORIGIN = 'https://avoado.si';
export const AKIRA_DEMO_ENDPOINT = AKIRA_DEMO_ORIGIN + '/api/sky/akira-demo/mcp';
const seller = 'akira-hosted-demo-seller';
const sellerId = 'akira-hosted-demo-recipient';
const termsUrl = 'https://github.com/iceiceice999/rock/blob/main/docs/services/noah-agent-purchase.md';
const manifest = createSkyToolPackageDraft({
  sourceKind: 'mcp', sourceUrl: AKIRA_DEMO_ENDPOINT, developerId: 'noah-akira',
  developerName: 'Nöah', name: '文字整形Agent（購入テスト）', license: 'MIT',
  summary: '文章の余分な空白を整えます。アキラ決済で300円のテスト購入と自動接続を試せます。',
});
manifest.pricing.model = 'external_contract';
export const AKIRA_DEMO_PACKAGE = skyToolPackageKey(manifest);

export function akiraDemoSecret(env: Record<string, unknown>) {
  const secret = env.SKY_AKIRA_DEMO_KEY;
  return env.SKY_AKIRA_HOSTED_TEST === 'true' && typeof secret === 'string' && /^[a-f0-9]{64}$/.test(secret) ? secret : null;
}

export async function seedAkiraDemo(db: Pick<D1Database, 'prepare' | 'batch'>) {
  const digest = await skyToolPackageSha256(manifest);
  const now = Date.now();
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO sky_tool_packages
      (package_key,tool_id,version,user_id,manifest,manifest_sha256,status,created_at,updated_at,published_at)
      VALUES (?,?,?,?,?,?,'verified',?,?,?)`)
      .bind(AKIRA_DEMO_PACKAGE, manifest.id, manifest.version, seller, canonicalSkyToolPackage(manifest), digest, now, now, now),
    db.prepare(`INSERT OR IGNORE INTO sky_tool_package_reviews
      (id,package_key,manifest_sha256,reviewer_id,decision,checks_json,evidence_json,notes,reviewed_at)
      SELECT ?,package_key,manifest_sha256,?,'verified','{}','[]',?,?
      FROM sky_tool_packages WHERE package_key=? AND user_id=? AND manifest_sha256=? AND status='verified'`)
      .bind('akira-demo-review:' + digest, 'akira-demo-internal-review', '固定版の読み取り専用テストAgent', now, AKIRA_DEMO_PACKAGE, seller, digest),
    db.prepare(`INSERT OR IGNORE INTO sky_commerce_sellers (id,user_id,mode,account_id,created_at)
      VALUES (?,?,'akira_test',?,?)`).bind(sellerId, seller, akiraRecipient(sellerId), now),
    db.prepare(`INSERT OR IGNORE INTO sky_commerce_offers
      (package_key,seller_user_id,mode,manifest_sha256,amount_minor,currency,revision,active,terms_url,refund_policy,updated_at)
      SELECT package_key,user_id,'akira_test',manifest_sha256,300,'jpy',1,1,?,?,?
      FROM sky_tool_packages WHERE package_key=? AND user_id=? AND manifest_sha256=? AND status='verified'`)
      .bind(termsUrl, 'テスト注文です。実際の請求はありません。接続できない場合は仮売上を取り消します。', now, AKIRA_DEMO_PACKAGE, seller, digest),
  ]);
  return AKIRA_DEMO_PACKAGE;
}

export async function akiraDemoMcp(request: Request, secret: string) {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const token = request.headers.get('x-noah-managed-agent') ?? '';
  const expected = { endpoint: AKIRA_DEMO_ENDPOINT, packageKey: AKIRA_DEMO_PACKAGE, digest: await skyToolPackageSha256(manifest), mode: 'akira_test' as const };
  const use = await verifySkyPurchaseAccess(token, secret, { ...expected, phase: 'use' });
  if (!use && !await verifySkyPurchaseAccess(token, secret, { ...expected, phase: 'probe' })) return new Response(null, { status: 401 });
  const body = await request.json() as { id: number | string; method: string; params?: { protocolVersion?: string; name?: string; arguments?: { text?: unknown } } };
  if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
  let result;
  if (body.method === 'initialize') {
    result = { protocolVersion: body.params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'noah-akira-demo', version: manifest.version } };
  } else if (body.method === 'tools/list') {
    result = { tools: [{ name: 'normalize_text', description: '余分な空白を整える', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, annotations: { readOnlyHint: true } }] };
  } else if (body.method === 'tools/call' && use && body.params?.name === 'normalize_text' && typeof body.params.arguments?.text === 'string') {
    const text = body.params.arguments.text.trim().replace(/\s+/gu, ' ');
    result = { content: [{ type: 'text', text }] };
  } else return new Response(null, { status: 403 });
  return Response.json({ jsonrpc: '2.0', id: body.id, result });
}
