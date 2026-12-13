import { instruction, proposal } from './eve-market-index.ts';
import { OWNER_SCOPE_HEADER } from './owner-intent.ts';
export async function consultCloud(question:string,signal:AbortSignal){
  const url='/api/noah/eve-chat';
  const info=await (await fetch(url,{signal})).json() as {ownerScope:string;available:boolean;error?:string};
  if(!info.available||!info.ownerScope) throw Error(info.error||'Eveのクラウドは現在利用できません。日本の平均寿命など、対応する公開統計は「Eveで分析」で取得できます。');
  const id=crypto.randomUUID();
  async function send(confirm:boolean){
    const res=await fetch(url,{method:'POST',signal,headers:{'Content-Type':'application/json',[OWNER_SCOPE_HEADER]:info.ownerScope},
      body:JSON.stringify({id,confirm,messages:[{role:'user',content:instruction(question)}]})});
    return res.json() as Promise<{reply?:string;confirmationRequired?:boolean;error?:string}>;
  }
  let answer=await send(false);
  if(answer.confirmationRequired && window.confirm(answer.error)) answer=await send(true);
  if(!answer.reply) throw Error(answer.error||'回答を読み取れませんでした');
  try {return proposal(answer.reply);}
  catch {throw Error(answer.reply.includes('{')?'検証できる式を作れませんでした。国・測りたい数値・望ましい方向を指定してください。':answer.reply);}
}
