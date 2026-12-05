import { env } from 'cloudflare:workers';
import { requestUser } from './request-auth';
import { profileKeys } from './noah-profile-store';
import { configuredIdentityProviders, createNoahIdentityFill } from './noah-identity-fill';

/**
 * 登録の 1 ボタン自動入力。鍵は 3 つ:
 * NOAH_IDENTITY_APPLE_CLIENT_ID（Apple の Services ID）、NOAH_IDENTITY_GOOGLE_CLIENT_ID（Google の OAuth クライアント ID）、
 * 封をする鍵として今ある NOAH_PROFILE_KEYS。クライアント ID が無い提供元のボタンは出さない。
 */
export function noahIdentityFill() {
  const config = env as unknown as {
    NOAH_PROFILE_KEYS?: string;
    NOAH_IDENTITY_APPLE_CLIENT_ID?: string;
    NOAH_IDENTITY_GOOGLE_CLIENT_ID?: string;
  };
  return createNoahIdentityFill({
    providers: configuredIdentityProviders(config),
    keys: profileKeys(config.NOAH_PROFILE_KEYS),
    authenticate: requestUser,
  });
}
