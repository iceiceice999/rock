import { NoahAgentError } from './noah-agent-upload.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';
import { canonicalJson, sha256Hex } from './noah-connect-requirements.ts';
import { hasCurrentProfileConsent, profileField } from './noah-profile-contract.ts';
import type { NoahProfileStore } from './noah-profile-store.ts';
import type { ConfiguredRegistration } from './noah-registration.ts';
import { sealBasisFresh, type NoahSealEnvelope, type NoahSealPart } from './noah-identity-seal.ts';
import { sealSignValid, type NoahSealSign } from './noah-identity-sign.ts';
import type { NoahIdentitySealStore } from './noah-identity-seal-store.ts';
import { noahTrustDay, noahTrustDecide, noahTrustTarget, type NoahTrustLevel } from './noah-trust.ts';
import type { NoahTrustService } from './noah-trust-api.ts';
export type RegistrationDocument={name:string;type:string;base64:string};
/** 投函口の箱（作業票 292）の封。封をしたまま、登録を実行する Worker に渡す。ここでは開けない。 */
export type SealedRegistration={ownerId:string;ownerScope:string;envelope:NoahSealEnvelope;parts:Partial<Record<NoahSealPart,string>>;fields:string[];sign:NoahSealSign};
export type ResolvedRegistration={values:Record<string,string>;documents:Record<string,RegistrationDocument>;sealed?:SealedRegistration;beforeSend:()=>Promise<void>};
/**
 * 封を渡してよい登録先か。execution: 'browser'・seal の項目がある・根拠の文が 90 日以内。
 * どれかが欠けたら、封の項目を渡さない（本人が画面で入れる）。
 */
export const sealDeliverable=(provider:ConfiguredRegistration,now:number)=>provider.execution==='browser'&&provider.fields.some(f=>f.seal)&&sealBasisFresh(provider.identityBasis,now);
/** 預けた番号を入れる時に見る、任せ方の「身分証」の段（R-noah-registration-agent-07、W-noah-registration-agent-3）。 */
export type RegistrationIdentityTrust={
  /** 読めない時・任せ方が閉じている時は ask（たずねる）。 */
  level:(owner:string)=>Promise<NoahTrustLevel>;
  /** 入れる直前に、入れる事を知らせる。記録できなかった時は false。 */
  tell:(owner:string,provider:Pick<ConfiguredRegistration,'id'|'name'|'providerOrigin'>,sealId:string)=>Promise<boolean>;
};
/**
 * 段は lib/noah-trust.ts の式で決める。「任せる」を選んでも、この種類の床（知らせる）が効くので、必ず知らせる。
 * 仮の決め: 任せ方の設定（NOAH_TRUST）が閉じている間は、たずねると読む（聞かずに入れない）。
 */
export function registrationIdentityTrust(deps:{service:Pick<NoahTrustService,'open'|'request'>;setting:(owner:string)=>Promise<{level:NoahTrustLevel}|null>;now?:()=>number}):RegistrationIdentityTrust{
  const now=deps.now??Date.now;
  return {
    level:async owner=>{
      if(!deps.service.open)return 'ask';
      try{const decision=noahTrustDecide({category:'identity',level:(await deps.setting(owner))?.level??null});return decision==='deny'?'ask':decision;}catch{return 'ask';}
    },
    tell:async(owner,provider,sealId)=>{
      try{
        const target=noahTrustTarget(provider.name)??noahTrustTarget(new URL(provider.providerOrigin).hostname)??provider.id;
        // 鍵は、登録先・封・日。同時に 2 つ頼んでも、知らせは 1 つ。
        const outcome=await deps.service.request(owner,{category:'identity',source:'noah-registration',sourceRef:sealId,actionKey:`identity-seal:${provider.id}:${sealId}:${noahTrustDay(now())}`,target,items:['identityDocument']});
        return outcome.decision==='tell'||outcome.decision==='trust';
      }catch{return false;}
    },
  };
}
/**
 * confirmed: 本人が登録の画面で頼んだ時は true、Agent の手が頼んだ時は false。
 * 封を渡すのは、本人のブラウザが作った署名（sealSign）が付いていて（中身を確かめるのは、登録を実行する Worker）、本人が選んだ時（画面で sealAuto が無い）か、段が「知らせる」「任せる」の時だけ。渡さない時も登録は進み、番号は本人が登録先の画面で入れる。
 * 仮の決め: 手は本人の署名の鍵を持たないので、手からの登録では、どの段でも封を渡さない（ほかの欄を入れた画面を本人に渡す）。
 */
export function registrationProfileResolver(store:NoahProfileStore,authenticate:(request:Request)=>Promise<string>,confirmed=true,seals?:NoahIdentitySealStore,now:()=>number=Date.now,identity?:RegistrationIdentityTrust){
  return async(request:Request,provider:ConfiguredRegistration,reuse:unknown):Promise<ResolvedRegistration>=>{
    let owner:string|null=null;
    try {owner=await authenticate(request);}catch(e){if(!(e instanceof Error && e.message==='UNAUTHORIZED'))throw e;}
    if(!owner){if(reuse!==undefined)throw new NoahAgentError('保存情報を使うにはサインインしてください。',401);return {values:{},documents:{},beforeSend:async()=>{}};}
    if(request.headers.get(OWNER_SCOPE_HEADER)!==await ownerScopeFor(owner))throw new NoahAgentError('アカウントが変わりました。画面を開き直してください。',409);
    const user=owner,digest=await sha256Hex(canonicalJson(provider)),target=`registration:${provider.id}`;
    await store.authorize(user,target,'register',digest,confirmed);
    const profile=(await store.load(user)).profile;
    const values:Record<string,string>={},documents:Record<string,RegistrationDocument>={};let sealed:SealedRegistration|undefined,pressed=false;
    if(reuse!==undefined){
      if(!profile.reuseEnabled)throw new NoahAgentError('登録情報の再利用は停止中です。保存情報の設定から再開できます。',403);
      if(!hasCurrentProfileConsent(profile))throw new NoahAgentError('保存・再利用の説明が更新されました。登録情報で内容を確認して同意し直してください。',409);
      const v=reuse as {revision?:unknown;fields?:unknown;sealId?:unknown;sealAuto?:unknown;sealSign?:unknown};
      if(!v || typeof v!=='object' || Array.isArray(v) || Object.keys(v).some(k=>!['revision','fields','sealId','sealAuto','sealSign'].includes(k)) || v.revision!==profile.revision || !Array.isArray(v.fields) || v.fields.length>16 || new Set(v.fields).size!==v.fields.length)throw new NoahAgentError('保存情報が更新されました。使う項目を確認し直してください。',409);
      for(const key of v.fields){
        const field=provider.fields.find(f=>f.key===key);
        if(!field || field.type==='password' || !field.profileField)throw new NoahAgentError('この項目は保存情報から渡せません。');
        // 書類・画像の欄には、Noah は何も入れない（本人が登録先の画面で出す。R-noah-registration-agent-07）。
        if(field.profileField==='identityDocument')throw new NoahAgentError('この項目は保存情報から渡せません。');
        if(profileField(field.profileField)){
          const value=profile.fields[field.profileField];if(!value)throw new NoahAgentError('保存情報に必要な項目がありません。');values[field.key]=value;
        }
      }
      if(v.sealId!==undefined){
        if(typeof v.sealId!=='string'||!seals?.available)throw new NoahAgentError('本人確認の書類の箱は準備中です。',503);
        // 本人の生きた封でなければ断る（ほかの人の封・消した封）。
        if(!(await seals.list(user)).some(s=>s.id===v.sealId))throw new NoahAgentError('預けた本人確認の書類を選び直してください。',409);
        pressed=confirmed&&v.sealAuto!==true;
        if(sealSignValid(v.sealSign)&&sealDeliverable(provider,now())&&(pressed||(await identity?.level(user)??'ask')!=='ask')){
          // 封が読めない・期限が過ぎた時は、渡さずに進む（登録先の画面を本人に渡す）。画像の欄には、何も入れない。
          const found=await seals.sealedFor(user,v.sealId).catch(()=>null);
          if(found)sealed={ownerId:user,ownerScope:await ownerScopeFor(user),envelope:found.envelope,parts:found.parts,fields:provider.fields.filter(f=>f.seal==='number').map(f=>f.key),sign:v.sealSign};
        }
      }
    }
    const resolved:ResolvedRegistration={values,documents,...(sealed?{sealed}:{}),beforeSend:async()=>{
      if(await authenticate(request)!==user)throw new NoahAgentError('アカウントが変わりました。',409);
      await store.authorize(user,target,'register',digest,confirmed);
      if((await store.load(user)).profile.revision!==profile.revision)throw new NoahAgentError('保存情報が更新されました。送信を止めました。',409);
      // 送る直前に、段をもう 1 回読む。聞かずに入れる時は、知らせを残せた時だけ渡す。呼び手は、この後の sealed を使う。
      if(resolved.sealed){
        const told=identity&&await identity.level(user)!=='ask'?await identity.tell(user,provider,resolved.sealed.envelope.sealId):false;
        if(!told&&!pressed)delete resolved.sealed;
      }
    }};
    return resolved;
  };
}
