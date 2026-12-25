import {noahOAuthService} from './noah-oauth-server';
import {createRegistrationAccountStates} from './noah-registration-availability';
import { env } from 'cloudflare:workers';
import { requestUser } from './fund-store';
import { profileKeys } from './noah-profile-store';
import { createNoahExternalAccountStore } from './noah-external-account-store';
import { AGENTBOARD_PROVIDER,createNoahNativeRegistration } from './noah-registration-native';
import { createNoahRegisteredMcpFetch } from './noah-registered-mcp';
import { createNoahBrowserRegistration } from './noah-browser-registration';
import { parseRegistrationProviders } from './noah-registration';
import { createNoahIdentityHandovers } from './noah-identity-seal-store';
import { noahIdentitySealEnabled, noahIdentitySealStore } from './noah-identity-seal-server';
/** authenticate: Agent の手が、サーバーの中から本人として頼む時だけ渡す（lib/noah-hands-server.ts）。省くと、今までどおり要求から本人を読む。 */
export function noahRegistrationRuntime(authenticate:(request:Request)=>Promise<string>=requestUser){
  const config=env as unknown as {BUCKET?:R2Bucket;DB?:D1Database;NOAH_PROFILE_KEYS?:string;NOAH_REGISTRATION_NATIVE?:string;NOAH_REGISTRATION_PROVIDERS?:string;NOAH_REGISTRATION_BROWSER_URL?:string;NOAH_REGISTRATION_BROWSER_KEY?:string};
  const store=createNoahExternalAccountStore(config.BUCKET,profileKeys(config.NOAH_PROFILE_KEYS));
  const enabled=config.NOAH_REGISTRATION_NATIVE==='agentboard'&&store.available;
  const configured=parseRegistrationProviders(config.NOAH_REGISTRATION_PROVIDERS);
  const browser=createNoahBrowserRegistration({url:config.NOAH_REGISTRATION_BROWSER_URL,key:config.NOAH_REGISTRATION_BROWSER_KEY,providers:configured,store,authenticate,handovers:noahIdentitySealEnabled()?createNoahIdentityHandovers(config.DB):undefined,seals:noahIdentitySealEnabled()?noahIdentitySealStore():undefined});
  const native=enabled?createNoahNativeRegistration({store,authenticate,recoverUnsentLegacy:true,observe:event=>console.info('noah_registration_native',event)}):undefined;
  const accountStates=createRegistrationAccountStates({store,authenticate});
  return {accountStates,providers:[...(enabled?[AGENTBOARD_PROVIDER]:[]),...configured.filter(p=>p.execution==='browser'&&browser.available&&p.executorUrl===config.NOAH_REGISTRATION_BROWSER_URL)],executor:async(request:Request,provider:import('./noah-registration').ConfiguredRegistration)=>(await browser.executor(request,provider))??(await native?.(request,provider)),
    browserControl:browser.control,
    ownerFetch:async(owner:string,url:string)=>noahOAuthService().ownerFetch(owner,url)??browser.ownerFetch(owner,url)??(enabled?createNoahRegisteredMcpFetch({owner,url,store,fetcher:fetch}):fetch)};
}
