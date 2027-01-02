import { OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { NOAH_CLOUD_REASONING_MODEL } from './noah-cloud-contract.ts';
import type { Story } from './eve-studio.ts';
import { parseSceneReply, validBrief } from './eve-story-director.ts';

export type StoryAccess={owner:string; allowed:()=>boolean; remaining:()=>boolean; refused:(reason:string)=>void};
export function screenplayInstruction(input:string) {
  return [
    'あなたは日本の恋愛短編の脚本家です。登場人物は30代の架空の大人。テーマは「'+validBrief(input)+'」。',
    '四コマの台詞を作ってください。一人一言ずつ交互に話す。最初は質問。次はその返事。次は隠していた本心。最後は一言で気持ちを伝えて。日本で普段使う話し言葉で各18文字以内。情景描写、解説、ポエム、夢オチ、話者名は禁止。',
    'replyの中身は次の9項目を半角の | で区切った1行。日本語の題名|場所|時間|天気|小道具|一言目|二言目|三言目|四言目。場所はplatform beach rooftop cafe forest room city snow、時間はdawn day sunset night、天気はclear rain snow stars、小道具はletter key flower camera ring book umbrella noneから一つずつ。planはnull。'
  ].join('\n');
}
export async function cloudStory(brief:string,settings:Pick<Story,'destination'|'format'>,access:StoryAccess,signal:AbortSignal,request:typeof fetch=fetch) {
  const check=()=>{
    signal.throwIfAborted();
    if (!access.owner || !access.allowed()) throw Error('利用者または端末の設定が変わりました。制作を停止しました。');
  };
  check();
  if(!access.remaining()) throw Error('エヴァの無料枠が足りません。');
  const instruction=screenplayInstruction(brief);
  for(let pass=0;pass<2;pass++){
  check();
  if(!access.remaining()) break;
  const content=pass ? instruction+'\n形式を短くします。replyには題名と4つの台詞だけを | で区切って1行で回答。全5項目です。他の項目不要。' : instruction;
  const response=await request('/api/noah/eve-chat',{method:'POST',headers:{'Content-Type':'application/json',[OWNER_SCOPE_HEADER]:access.owner},
    body:JSON.stringify({id:crypto.randomUUID(),model:NOAH_CLOUD_REASONING_MODEL,consult:true,confirm:true,messages:[{role:'user',content}]}),
    signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])});
  check();
  const result=await response.json() as {ownerScope?:unknown;reply?:unknown;refused?:unknown;refusal?:unknown;error?:unknown};
  check();
  if (!response.ok) {
    if (response.status===429) access.refused(typeof result.error==='string'?result.error:'エヴァの無料枠が足りません。');
    throw Error('エヴァの無料クラウドから台本を受け取れませんでした。');
  }
  if(result.ownerScope!==access.owner||typeof result.reply!=='string'||result.refused||result.refusal)
    throw Error('エヴァから有効な台本を受け取れませんでした。');
  if (/拒否|お断り|申し訳|できません|できかね|cannot|can.t assist|refus/i.test(result.reply)) throw Error('エヴァがこの依頼を引き受けなかったため停止しました。');
  const seed=crypto.getRandomValues(new Uint32Array(1))[0]||1;
  try {
    return {story:parseSceneReply(result.reply,brief,seed,settings.destination,settings.format),model:'無料クラウド'};
  } catch(error) {
    if (pass || !/台本が4場面|構図を読み取れません|同じ台詞|元の依頼を繰り返し/.test(String(error))) throw error;
  }
  }
  throw Error('無料枠を確認して再開してください。');
}
