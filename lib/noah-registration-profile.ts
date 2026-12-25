import { NoahAgentError } from './noah-agent-upload.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';
import { canonicalJson, sha256Hex } from './noah-connect-requirements.ts';
import { hasCurrentProfileConsent, profileField } from './noah-profile-contract.ts';
import { toBase64, type NoahProfileStore } from './noah-profile-store.ts';
import type { ConfiguredRegistration } from './noah-registration.ts';
import { sealBasisFresh, type NoahSealEnvelope, type NoahSealPart } from './noah-identity-seal.ts';
import { permitShape, type NoahSealPermit } from './noah-identity-permit.ts';
import type { NoahIdentitySealStore } from './noah-identity-seal-store.ts';
export type RegistrationDocument={name:string;type:string;base64:string};
/** 投函口の箱（作業票 292）の封。封をしたまま、登録を実行する Worker に渡す。ここでは開けない。 */
export type SealedRegistration={ownerId:string;ownerScope:string;envelope:NoahSealEnvelope;parts:Partial<Record<NoahSealPart,string>>;permit:NoahSealPermit;fields:string[]};
export type ResolvedRegistration={values:Record<string,string>;documents:Record<string,RegistrationDocument>;sealed?:SealedRegistration;beforeSend:()=>Promise<void>};
/**
 * 封を渡してよい登録先か。execution: 'browser'・seal の項目がある・根拠の文が 90 日以内。
 * どれかが欠けたら、封の項目を渡さない（本人が画面で入れる）。
 */
export const sealDeliverable=(provider:ConfiguredRegistration,now:number)=>provider.execution==='browser'&&provider.fields.some(f=>f.seal)&&sealBasisFresh(provider.identityBasis,now);
export function registrationProfileResolver(store:NoahProfileStore,authenticate:(request:Request)=>Promise<string>,confirmed=true,seals?:NoahIdentitySealStore,now:()=>number=Date.now){
  return async(request:Request,provider:ConfiguredRegistration,reuse:unknown):Promise<ResolvedRegistration>=>{
    let owner:string|null=null;
    try {owner=await authenticate(request);}catch(e){if(!(e instanceof Error && e.message==='UNAUTHORIZED'))throw e;}
    if(!owner){if(reuse!==undefined)throw new NoahAgentError('保存情報を使うにはサインインしてください。',401);return {values:{},documents:{},beforeSend:async()=>{}};}
    if(request.headers.get(OWNER_SCOPE_HEADER)!==await ownerScopeFor(owner))throw new NoahAgentError('アカウントが変わりました。画面を開き直してください。',409);
    const user=owner,digest=await sha256Hex(canonicalJson(provider)),target=`registration:${provider.id}`;
    await store.authorize(user,target,'register',digest,confirmed);
    const profile=(await store.load(user)).profile;
    const values:Record<string,string>={},documents:Record<string,RegistrationDocument>={};let sealed:SealedRegistration|undefined;
    if(reuse!==undefined){
      if(!profile.reuseEnabled)throw new NoahAgentError('登録情報の再利用は停止中です。保存情報の設定から再開できます。',403);
      if(!hasCurrentProfileConsent(profile))throw new NoahAgentError('保存・再利用の説明が更新されました。登録情報で内容を確認して同意し直してください。',409);
      const v=reuse as {revision?:unknown;fields?:unknown;documentId?:unknown;sealId?:unknown;permit?:unknown};
      if(!v || typeof v!=='object' || Array.isArray(v) || Object.keys(v).some(k=>!['revision','fields','documentId','sealId','permit'].includes(k)) || v.revision!==profile.revision || !Array.isArray(v.fields) || v.fields.length>16 || new Set(v.fields).size!==v.fields.length)throw new NoahAgentError('保存情報が更新されました。使う項目を確認し直してください。',409);
      for(const key of v.fields){
        const field=provider.fields.find(f=>f.key===key);
        if(!field || field.type==='password' || !field.profileField)throw new NoahAgentError('この項目は保存情報から渡せません。');
        if(field.profileField==='identityDocument'){
          if(typeof v.documentId!=='string' || !profile.documents.some(d=>d.id===v.documentId))throw new NoahAgentError('渡す本人確認書類を選んでください。');
          if(profile.fields.identityExpiry && profile.fields.identityExpiry < new Date().toISOString().slice(0,10))throw new NoahAgentError('本人確認書類の期限を確認してください。');
          const file=await store.document(user,v.documentId);documents[field.key]={name:file.meta.name,type:file.meta.type,base64:toBase64(file.bytes)};values[field.key]=file.meta.name;
        } else if(profileField(field.profileField)){
          const value=profile.fields[field.profileField];if(!value)throw new NoahAgentError('保存情報に必要な項目がありません。');values[field.key]=value;
        }
      }
      if(v.sealId!==undefined){
        if(typeof v.sealId!=='string'||!seals?.available)throw new NoahAgentError('本人確認の書類の箱は準備中です。',503);
        // 本人の鍵の署名が無い時は、封を渡さない。署名の中身を確かめるのは、登録を実行する Worker。
        if(!permitShape(v.permit)||v.permit.expiresAt<=now())throw new NoahAgentError('この端末の署名を確かめられません。番号を預けた端末で、もう一度選んでください。',409);
        if(sealDeliverable(provider,now())){
          const found=await seals.sealedFor(user,v.sealId);
          if(!found)throw new NoahAgentError('預けた本人確認の書類を選び直してください。',409);
          sealed={ownerId:user,ownerScope:await ownerScopeFor(user),envelope:found.envelope,parts:found.parts,permit:v.permit,fields:provider.fields.filter(f=>f.seal&&(f.seal==='number'||found.parts[f.seal])).map(f=>f.key)};
        }
      }
    }
    return {values,documents,...(sealed?{sealed}:{}),beforeSend:async()=>{
      if(await authenticate(request)!==user)throw new NoahAgentError('アカウントが変わりました。',409);
      await store.authorize(user,target,'register',digest,confirmed);
      if((await store.load(user)).profile.revision!==profile.revision)throw new NoahAgentError('保存情報が更新されました。送信を止めました。',409);
    }};
  };
}
