import { env, waitUntil } from 'cloudflare:workers';
import { noahProfileStore } from './noah-profile-server';
import { registrationIdentityTrust, registrationProfileResolver } from './noah-registration-profile';
import { database, requestUser } from './fund-store';
import { createNoahRegistrationApi, parseRegistrationProviders } from './noah-registration';
import { noahRegistrationRuntime } from './noah-registration-runtime-server';
import { noahIdentitySealEnabled, noahIdentitySealStore } from './noah-identity-seal-server';
import { noahTrustService } from './noah-trust-server';
import { createNoahTrustStore } from './noah-trust-store';
/** 任せ方の「身分証」の段と知らせ（登録の画面と、Agent の手の両方が使う）。 */
export const noahRegistrationIdentityTrust=()=>registrationIdentityTrust({service:noahTrustService(),setting:owner=>createNoahTrustStore({db:database()}).setting(owner,'identity')});
export function noahRegistrationApi() {
  const config = env as unknown as Record<string, string | undefined>;
  const runtime=noahRegistrationRuntime();
  return createNoahRegistrationApi({ db: database(), providers: [...parseRegistrationProviders(config.NOAH_REGISTRATION_PROVIDERS).filter(p=>p.execution!=='browser'&&!runtime.providers.some(v=>v.id===p.id)),...runtime.providers], executor:runtime.executor, accountStates:runtime.accountStates, token: config.NOAH_REGISTRATION_AGENT_TOKEN, waitUntil, resolveProfile:registrationProfileResolver(noahProfileStore(),requestUser,true,noahIdentitySealEnabled()?noahIdentitySealStore():undefined,Date.now,noahRegistrationIdentityTrust()) });
}
