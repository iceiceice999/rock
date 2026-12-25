import { NoahAgentError } from './noah-agent-upload.ts';
import { OWNER_SCOPE_HEADER,ownerScopeFor } from './owner-intent.ts';
import { canonicalJson,sha256Hex } from './noah-connect-requirements.ts';
import type { NoahExternalAccountStore } from './noah-external-account-store.ts';
import type { ConfiguredRegistration,RegistrationExecutor } from './noah-registration.ts';
import type { RegistrationState } from './noah-registration-contract.ts';
import { boundedJson,headSignature,signature,validInput } from '../services/noah-registration-browser/protocol.mjs';
import type { NoahIdentityHandovers, NoahHandoverState, NoahIdentitySealStore } from './noah-identity-seal-store.ts';
import { permitShape, type NoahSealPermit } from './noah-identity-permit.ts';
import { sealDeliverable, type SealedRegistration } from './noah-registration-profile.ts';

type SealOutcome='filled'|'after_submit'|'pending'|'withheld'|'cleared'|'rejected'|'permit'|'host'|'form';
type BrowserReply={id:string;state:RegistrationState;expiresAt?:number;sequence?:number;requiresReview?:boolean;image?:string;width?:number;height?:number;verified?:{credential:string;externalId:string};seal?:SealOutcome;reason?:string;sealEntered?:boolean;ended?:boolean};
type Dependencies={url?:string;key?:string;store:NoahExternalAccountStore;providers:ConfiguredRegistration[];authenticate:(r:Request)=>Promise<string>;fetcher?:typeof fetch;handovers?:NoahIdentityHandovers;seals?:Pick<NoahIdentitySealStore,'sealedFor'>;now?:()=>number};
/** Worker が仕事を受ける前に断った（混雑・根拠・ホスト・大きさなど）。封は開いていないので、渡した記録は failed にしてよい。 */
export class NoahBrowserRejected extends NoahAgentError { readonly reason:string; constructor(message:string,status:number,reason:string){super(message,status);this.reason=reason;} }
/**
 * Worker の返事から、渡した記録の終わりの状態を決める。
 * - pending（本人の「続ける」待ち）と withheld（この要求では封を使わなかった）は、記録を変えない（null）。
 * - filled（送れた）は sent。
 * - failed にしてよいのは、Worker が「封の値を 1 つも入れていない」（sealEntered === false）とはっきり言い、
 *   開ける前・入れる前に止まった時（rejected・permit＝本人の署名が合わない・host・form）だけ。
 * - 値を入れた後の終わり方（cleared・2 回目の host・after_submit）と、印が無い・読めない返事は、全部 unknown（送り直さない）。
 */
export const handoverState=(reply:BrowserReply):NoahHandoverState|null=>{
  if(reply.seal==='pending'||reply.seal==='withheld')return null;
  if(reply.seal==='filled')return 'sent';
  if(reply.sealEntered===false&&(reply.seal==='rejected'||reply.seal==='permit'||reply.seal==='host'||reply.seal==='form'))return 'failed';
  return 'unknown';
};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
export function createNoahBrowserRegistration(deps:Dependencies){
  const fetcher=deps.fetcher??fetch;
  let endpoint:URL|null=null;try{const u=new URL(deps.url!);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/v1/session')endpoint=u;}catch{/* unconfigured */}
  const available=Boolean(endpoint&&deps.key&&deps.key.length>=32&&deps.store.available);
  const digest=(p:ConfiguredRegistration)=>sha256Hex(canonicalJson(p));
  const matches=(p:ConfiguredRegistration)=>p.execution==='browser'&&p.executorUrl===endpoint?.href;
  async function owner(request:Request){let user:string;try{user=await deps.authenticate(request);}catch{throw new NoahAgentError('Noahにサインインしてください。',401);}
    if(request.method==='POST'&&request.headers.get(OWNER_SCOPE_HEADER)!==await ownerScopeFor(user))throw new NoahAgentError('アカウントが変わりました。画面を開き直してください。',409);return user;}
  /**
   * 封の値を入れる前に session が終わった（本人が「続ける」を押さなかった・時間切れ・取り消し・開ける前の断り）と Worker が言う時は、
   * started の渡した記録を failed にする（次の依頼を止め続けないため）。Worker に聞けない時は、変えない。
   */
  async function notFilled(user:string,id:string,reply:{id?:unknown;ended?:unknown;sealEntered?:unknown}){
    if(!deps.handovers?.available||reply.id!==id||reply.ended!==true||reply.sealEntered!==false)return;
    const row=await deps.handovers.get(id,user).catch(()=>null);
    if(row?.state==='started')await deps.handovers.settle(id,user,'failed').catch(()=>{});
  }
  async function call(user:string,provider:ConfiguredRegistration,id:string,action:string,extra:Record<string,unknown>={}):Promise<BrowserReply>{
    if(!available||!matches(provider))throw new NoahAgentError('登録の実行環境は準備中です。',503);
    const sealed=extra.sealed!==undefined;
    // 封つきの要求は、Worker が根拠・版・封の欄を自分で照らすので、版と封の欄の名前（値は無い）も送る。
    const body=JSON.stringify({id,owner:await sha256Hex(user),providerId:provider.id,action,...extra,...(sealed?{revision:provider.revision,sealFields:provider.fields.filter(f=>f.seal).map(f=>({key:f.key,seal:f.seal}))}:{})}),time=String(Date.now());
    const headers:Record<string,string>={'Content-Type':'application/json','Content-Length':String(new TextEncoder().encode(body).length),'X-Noah-Time':time,'X-Noah-Signature':await signature(deps.key!,time,body)};
    if(sealed){headers['X-Noah-Sealed']='1';headers['X-Noah-Head-Signature']=await headSignature(deps.key!,time,headers['Content-Length'],true,'POST',endpoint!.pathname);}
    const response=await fetcher(endpoint!,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(sealed?60000:20000),headers,body});
    if(!response.ok){
      const message=response.status===429?'登録用ブラウザが混み合っています。時間をおいて確認してください。':'登録の状態を確認できません。同じ仕事を開き直してください。';
      const refused=await boundedJson(response,2048).catch(()=>null) as (Omit<BrowserReply,'state'>&{state?:unknown;reason?:unknown})|null;
      if(refused?.state==='rejected'&&typeof refused.reason==='string'&&/^[a-z_]{1,20}$/.test(refused.reason))throw new NoahBrowserRejected(message,response.status===429?429:503,refused.reason);
      if(refused)await notFilled(user,id,refused);
      throw new NoahAgentError(message,response.status===429?429:503);
    }
    const reply=await boundedJson(response,1_048_576) as BrowserReply;
    if(reply.id!==id||!['running','needs_user','completed','failed','unknown'].includes(reply.state))throw new NoahAgentError('登録の応答を確認できません。',503);
    await notFilled(user,id,reply);
    return reply;
  }
  async function finish(user:string,provider:ConfiguredRegistration,id:string,reply:BrowserReply):Promise<RegistrationState>{
    // A browser's success text never grants a connection. Only its fixed identity endpoint can verify it.
    if(!reply.verified)return reply.state==='completed'?'unknown':reply.state;
    const {credential,externalId}=reply.verified;
    if(typeof credential!=='string'||!credential||credential.length>2048||/\s/.test(credential)||Array.from(credential).some(c=>c.charCodeAt(0)<32)||typeof externalId!=='string'||!externalId||externalId.length>160)return 'unknown';
    const slot=await deps.store.load(user,provider.id);if(slot.account?.job!==id||slot.account.configurationDigest!==await digest(provider))return 'unknown';
    await deps.store.save(user,provider.id,slot,{...slot.account,state:'ready',credential,externalId});
    await call(user,provider,id,'cancel').catch(()=>{});return 'completed';
  }
  async function executor(request:Request,provider:ConfiguredRegistration):Promise<RegistrationExecutor|undefined>{
    if(provider.execution!=='browser')return undefined;
    if(!available||!matches(provider))throw new NoahAgentError('登録の実行環境は準備中です。',503);
    const user=await owner(request);
    return async(id,values,documents,sealed?:SealedRegistration)=>{
      if(documents&&Object.keys(documents).length)throw new NoahAgentError('この登録先は書類の自動提出にまだ対応していません。');
      let slot=await deps.store.load(user,provider.id);
      if(slot.account&&slot.account.configurationDigest!==await digest(provider))return 'unknown';
      if(slot.account?.state==='ready')return 'completed';
      if(values){
        if(slot.account)return slot.account.job===id?finish(user,provider,id,await call(user,provider,id,'resume')):'unknown';
        slot=await deps.store.save(user,provider.id,slot,{version:1,job:id,state:'registering',configurationDigest:await digest(provider),updatedAt:Date.now()});
        // 封（投函口の箱）: 本人・登録先・根拠の日付を確かめ、渡す直前に started の行を足す。足せない（前の結果が不明など）時は、封を渡さない。
        let handover=false;
        if(sealed&&sealed.ownerId===user&&sealed.fields.length&&deps.handovers?.available&&sealDeliverable(provider,(deps.now??Date.now)()))
          handover=await deps.handovers.start({id,ownerId:user,sealId:sealed.envelope.sealId,destination:provider.id,revision:provider.revision,fields:sealed.fields});
        let reply:BrowserReply;
        try{reply=await call(user,provider,id,'register',{revision:provider.revision,values,...(handover&&sealed?{sealed:{ownerScope:sealed.ownerScope,envelope:sealed.envelope,parts:sealed.parts,permit:sealed.permit}}:{})});}
        catch(e){if(handover)await deps.handovers!.settle(id,user,e instanceof NoahBrowserRejected?'failed':'unknown').catch(()=>{});throw e;}
        if(handover){const state=handoverState(reply);if(state)await deps.handovers!.settle(id,user,state);}
        return finish(user,provider,id,reply);
      }
      if(slot.account?.job!==id||slot.account.configurationDigest!==await digest(provider))return 'unknown';
      const status=await call(user,provider,id,'status');
      return status.state==='needs_user'?finish(user,provider,id,await call(user,provider,id,'resume')):finish(user,provider,id,status);
    };
  }
  async function control(request:Request){try{
    const url=new URL(request.url);
    if(!['GET','POST'].includes(request.method))return json({error:'対応しない操作です。'},405);
    if(request.method==='POST'&&request.headers.get('origin')!==url.origin)return json({error:'Noahから操作してください。'},403);
    const user=await owner(request),id=url.searchParams.get('job'),provider=deps.providers.find(p=>p.id===url.searchParams.get('provider'));
    if(!id||!/^[a-f0-9-]{36}$/.test(id)||!provider||!matches(provider))return json({error:'登録先が見つかりません。'},404);
    const slot=await deps.store.load(user,provider.id);if(slot.account?.job!==id||slot.account.configurationDigest!==await digest(provider))return json({error:'この登録は開けません。'},404);
    if(slot.account.state==='ready')return json({id,state:'completed'});
    // 封を待っている仕事: 本人の画面が、「確認できた」を押す時に署名する物の名前（値は無い）。
    const waiting=deps.handovers?.available&&deps.seals&&sealDeliverable(provider,(deps.now??Date.now)())?await deps.handovers.get(id,user):null;
    const sealWaiting=waiting?.state==='started'&&waiting.sealId?{sealId:waiting.sealId,revision:provider.revision}:null;
    let permit:NoahSealPermit|null=null;
    let action='frame',extra:Record<string,unknown>={};
    if(request.method==='POST'){
      if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'入力形式を確認してください。'},415);
      const data=await boundedJson(request,8192) as {action?:string;input?:unknown;permit?:unknown};
      if(!data||!['input','resume','cancel'].includes(data.action??''))return json({error:'操作を確認してください。'},400);
      action=data.action!;if(action==='input'){if(!validInput(data.input))return json({error:'入力を確認してください。'},400);extra={input:data.input};}
      if(action==='resume'&&permitShape(data.permit))permit=data.permit;
    }
    // 本人が「続ける」を押した時だけ、本人の鍵の署名と一緒に、まだ終わっていない封の渡しを、封をしたまま、もう 1 回送る（状態の確かめの自動の resume では送らない）。
    let handover=false;
    if(action==='resume'&&sealWaiting&&permit){
      const found=await deps.seals!.sealedFor(user,sealWaiting.sealId).catch(()=>null);
      if(found){handover=true;extra={sealed:{ownerScope:await ownerScopeFor(user),envelope:found.envelope,parts:found.parts,permit}};}
    }
    let reply:BrowserReply;
    try{reply=await call(user,provider,id,action,extra);}
    catch(e){if(handover)await deps.handovers!.settle(id,user,e instanceof NoahBrowserRejected?'failed':'unknown').catch(()=>{});throw e;}
    if(handover){const settled=handoverState(reply);if(settled)await deps.handovers!.settle(id,user,settled);}
    const state=action==='resume'?await finish(user,provider,id,reply):reply.state;
    // Never return the service credential, remote session ID, target URLs, or internal verification reply.
    return json({id,state,expiresAt:reply.expiresAt,sequence:reply.sequence,requiresReview:Boolean(reply.requiresReview),...(sealWaiting&&!handover&&reply.ended!==true?{sealWaiting}:{}),...(reply.reason==='after_submit'||reply.seal==='after_submit'?{reason:'after_submit'}:{}),...(action==='frame'&&reply.image&&reply.image.length<=900_000?{image:reply.image,width:390,height:640}:{})});
  }catch(e){return json({error:e instanceof NoahAgentError?e.message:'登録の画面を確認できません。'},e instanceof NoahAgentError?e.status:503);}}
  function ownerFetch(user:string,url:string):typeof fetch|undefined{
    const provider=deps.providers.find(p=>matches(p)&&p.mcpUrl===url);if(!provider)return undefined;
    return async(input,init)=>{
      const target=input instanceof Request?input.url:String(input);if(target!==url)throw new NoahAgentError('接続先が変わりました。',409);
      const {account}=await deps.store.load(user,provider.id);if(account?.state!=='ready'||!account.credential||account.configurationDigest!==await digest(provider))throw new NoahAgentError('登録してから接続してください。',401);
      const headers=new Headers(init?.headers??(input instanceof Request?input.headers:undefined));headers.set('Authorization',`Bearer ${account.credential}`);
      const response=await fetcher(input,{...init,headers,redirect:'manual'});
      if(!response.ok){await response.body?.cancel();return new Response(null,{status:response.status});}
      // Bounded MCP replies; exact credential echo is stripped before Work or UI sees it.
      const reader=response.body?.getReader();let length=0,body='';const decoder=new TextDecoder();
      try{if(reader)for(;;){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>1_048_576)throw Error('response_size');body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{await reader?.cancel().catch(()=>{});}
      const output=new Headers(response.headers);output.delete('Content-Length');output.delete('Content-Encoding');output.delete('Set-Cookie');return new Response(body.split(account.credential).join('[保護された接続情報]'),{status:response.status,headers:output});
    };
  }
  return {available,executor,control,ownerFetch};
}
