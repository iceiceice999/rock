/**
 * Eye の段 2 の組み立て（作業票 304・docs/services/noah-eye.md の 5 章）。環境変数・D1・運営者の確かめをつなぐ。
 * 開いているのは、NOAH_EYE_PUBLISH === 'on' で、D1 がある時だけ。それ以外は closedNoahEye（D1 に触らない）。例外を外に出さない。
 */
import { env } from 'cloudflare:workers';
import { requestUser } from './request-auth';
import { noahProfileStore } from './noah-profile-server';
import { noahAccountCookie, noahIsOperator, type NoahOperatorConfig } from './noah-operator';
import { closedNoahEye, createNoahEyeService } from './noah-eye-api';
import { createNoahEyeStore } from './noah-eye-store';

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
        // 運営者の画面（「運転」）と同じ確かめ方。cookie が無い人は、本人を確かめに行かない。
        if (!noahAccountCookie(request)) return null;
        const owner = await requestUser(request, { allowDeviceSession: false, allowEsimCloudIdentity: false }).catch(() => null);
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
