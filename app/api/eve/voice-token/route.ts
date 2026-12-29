import { env } from 'cloudflare:workers';
import { requestUser } from '@/lib/fund-store';

const json = (value: unknown, status = 200) => Response.json(value, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

/** Mint one short-lived, single-use Soniox credential after authenticating the Eve user. */
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return json({ error: 'この画面から音声を開始してください。' }, 403);

  try { await requestUser(request); }
  catch { return json({ error: 'サインインしてから音声を開始してください。' }, 401); }

  const apiKey = (env as unknown as { SONIOX_API_KEY?: string }).SONIOX_API_KEY?.trim();
  if (!apiKey) return json({ error: 'オンライン音声認識の接続がまだ設定されていません。' }, 503);

  try {
    const response = await fetch('https://api.soniox.com/v1/auth/temporary-api-key', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        usage_type: 'transcribe_websocket',
        expires_in_seconds: 60,
        max_session_duration_seconds: 45,
        single_use: true,
        client_reference_id: crypto.randomUUID(),
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return json({ error: 'オンライン音声認識へ接続できません。設定と利用上限を確認してください。' }, 503);
    const payload = await response.json() as { api_key?: unknown };
    if (typeof payload.api_key !== 'string' || !payload.api_key)
      return json({ error: 'オンライン音声認識の接続情報を受け取れませんでした。' }, 502);
    return json({ api_key: payload.api_key });
  } catch {
    return json({ error: 'オンライン音声認識へ接続できません。通信を確認してください。' }, 503);
  }
}
