/**
 * Eye の段 2 の組み立て（作業票 304・docs/services/noah-eye.md の 5 章）。環境変数・D1・運営者の確かめをつなぐ。
 * 開いているのは、NOAH_EYE_PUBLISH === 'on' で、D1 がある時だけ。それ以外は closedNoahEye（D1 に触らない）。例外を外に出さない。
 */
import { env } from 'cloudflare:workers';
import { revenueAccount } from './eve-revenue-identity';
import { noahProfileStore } from './noah-profile-server';
import { noahIsOperator, type NoahOperatorConfig } from './noah-operator';
import { closedNoahEye, createNoahEyeService } from './noah-eye-api';
import { createNoahEyeStore } from './noah-eye-store';
import { eyeNeedResponse } from './noah-eye-need';

type Config = NoahOperatorConfig & { NOAH_EYE_PUBLISH?: string; DB?: D1Database };

/** 段 2 が開いているか（app/noah/layout.tsx が、開いている時だけ印 <meta name="noah-eye-publish"> を置く）。読めない時は閉じた物として扱う。 */
export function noahEyePublishOpen(): boolean {
  try { const config = env as unknown as Config; return config.NOAH_EYE_PUBLISH === 'on' && !!config.DB; } catch { return false; }
}

export function noahEyeService() {
  const config = env as unknown as Config;
  try {
    if (config.NOAH_EYE_PUBLISH !== 'on' || !config.DB) return closedNoahEye();
    return createNoahEyeService({
      open: true,
      store: createNoahEyeStore({ db: config.DB }),
      owner: async request => {
        // 運営者の画面（「運転」・/eye/operations）と同じ確かめ方（Noah と同じ本人。もう一度のログインは求めない）。
        const owner = await revenueAccount(request).catch(() => null);
        if (!owner || !(await noahIsOperator(owner, config).catch(() => false))) return null;
        let name: string | null = null;
        try { name = (await noahProfileStore().load(owner)).profile.fields.displayName?.trim() || null; } catch { name = null; }
        return { owner, name };
      },
    });
  } catch {
    return closedNoahEye();
  }
}

/** 負の解決の 4 つの数（lib/noah-eye-need.ts）。「運転」と同じ運営者の確かめを通った人だけに返す。 */
export function noahEyeNeed(request: Request): Promise<Response> {
  const config = env as unknown as Config;
  return eyeNeedResponse(request, { db: config.DB, account: revenueAccount, operator: owner => noahIsOperator(owner, config) });
}

/** 0093 の適用前後の照合専用。check-0093 の間も公開は閉。行、表名、SQL は返さない。 */
export async function eyeMigrationReceipt(): Promise<Response | null> {
  const config = env as unknown as Config;
  if (config.NOAH_EYE_PUBLISH !== 'check-0093' || !config.DB) return null;
  const result = await config.DB.prepare(
    "SELECT name, sql FROM sqlite_master WHERE type='table' ORDER BY name"
  ).all<{ name: string; sql: string | null }>();
  if (!result.success || !result.results.length) return new Response(null, { status: 503 });
  const digest = async (s: string) => {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
  };
  const targets = ['noah_eye_keys', 'noah_eye_ops'];
  const existing = result.results.filter(r => !targets.includes(r.name));
  return Response.json({
    open: false,
    eye: targets.map(name => result.results.some(r => r.name === name)),
    tables: await Promise.all(existing.map(r => digest(r.name))),
    definitions: await digest(JSON.stringify(existing.map(r => [r.name, r.sql]))),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
