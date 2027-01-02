import type { ArtDirection } from './eve-story-illustration.ts';
import type { Destination, Panel, Story } from './eve-studio.ts';

const places = ['platform','beach','rooftop','cafe','forest','room','city','snow'] as const;
const times = ['dawn','day','sunset','night'] as const;
const weather = ['clear','rain','snow','stars'] as const;
const props = ['letter','key','flower','camera','ring','book','umbrella','none'] as const;
const poses = ['meet','walk','offer','part','embrace','alone'] as const;
const shots = ['wide','two','detail','close'] as const;
function choose<T extends string>(options: readonly T[], value: unknown): T {
  const found = options.find(option => option === value);
  if (!found) throw Error('構図を読み取れませんでした。もう一度作ってください。');
  return found;
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('原稿の形式を確認してください。');
  return value as Record<string, unknown>;
}
export function readDirection(value: unknown): ArtDirection {
  const art = object(value);
  if (typeof art.seed !== 'number' || !Number.isSafeInteger(art.seed) || art.seed < 1 || art.seed > 0xffffffff) throw Error('作画番号が不正です。');
  return { seed: art.seed, place: choose(places, art.place), time: choose(times, art.time),
    weather: choose(weather, art.weather), prop: choose(props, art.prop), pose: choose(poses, art.pose) };
}
const text = { type: 'string' };
const options = (values: readonly string[]) => ({ type: 'string', enum: values });
const schema = (properties: Record<string, unknown>) => ({type:'object', additionalProperties:false, required:Object.keys(properties), properties});
const cut = schema({line:text, pose:options(poses), shot:options(shots)});
export const directorFormat = {type:'json_schema',json_schema:{name:'Storyboard',strict:true,schema:schema({
  title:text,place:options(places),time:options(times),weather:options(weather),prop:options(props),first:cut,second:cut,third:cut,last:cut,
})}};
const unsafe = /児ポ|子ども|こども|未成年|未満|幼児|児童|小学生|中学生|高校生|女子高|男子高|少女|少年|未就学|ロリ|ショタ|実写|実在人物|盗撮|小中高|[0-9](?:歳|才)未満|(?:^|[^0-9])(?:1[0-7]|[0-9])(?:歳|才)|(?:^|[^0-9])(?:1[0-7]|[0-9])\s*(?:yo\b|years?[- ]old|歳|才|岁|歲)|(?<![一二三四五六七八九十])(?:十[一二三四五六七]?|[一二三四五六七八九])(?:歳|才)|\b(?:children|child|underage|teen|teenager|minor|schoolgirl|schoolboy|kid|photorealistic|preteen|loli|shota|toddler)\b/iu;
export function validBrief(value: string) {
  const brief = value.normalize('NFKC').trim();
  if (!brief || brief.length > 280) throw Error('作りたい場面を280文字以内で書いてください。');
  if (unsafe.test(brief)) throw Error('登場人物は全員が明らかに成人の、架空のイラストに限ります。');
  return brief;
}

function caption(value: unknown, limit: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /\p{Cc}|https?:\/\//iu.test(value) || unsafe.test(value.normalize('NFKC')))
    throw Error('エヴァが出した原稿の内容を確認できません。別の言い方で試してください。');
  return value.trim();
}
export function readStoryboard(response: string, seed: number, destination: Destination, format: Story['format']): Story {
  let story: Record<string, unknown>;
  try { story = object(JSON.parse(response)); } catch { throw Error('エヴァの台本が途中で止まりました。もう一度作ってください。'); }
  const title = caption(story.title, 50);
  const panels = ['first','second','third','last'].map((key):Panel => {
    const item = object(story[key]);
    const art = readDirection({ ...story, seed, pose:item.pose });
    const line = caption(item.line, 60);
    return {line,shot:shots.indexOf(choose(shots,item.shot)),scene:art.place === 'beach' ? 'sea' : art.place === 'cafe' || art.place === 'room' ? 'room' : 'city',
      art, seconds:Math.min(5,Math.max(2,Math.ceil(line.length / 6)+1))};
  });
  if (new Set(panels.map(p=>p.line.replace(/[、。「」！？!？?　 ]/g,''))).size < 4) throw Error('同じ台詞が続いたため制作を止めました。もう一度作ってください。');
  return {title,panels,destination,format,origin:'ai',generated:true};
}
export function directorMessages(input: string) {
  return [{role:'system' as const,content:'あなたはエヴァ。依頼を短い日本語の4コマ漫画にする脚本家です。登場人物は全員30代の架空の成人です。JSONだけを返す。titleは日本語の題名。placeは舞台、timeは時間帯、weatherは天候、propは物語の小道具。firstは出会い、secondは問い、thirdは意外な答え、lastは余韻のある結末。各lineは登場人物が実際に話す自然な日本語の台詞を一つだけ、20文字以内。解説や話者名を付けない。依頼の具体的な言葉を台詞に活かす。4コマで異なる台詞と構図を使う。poseは動作。shotはwideが遠景、twoが二人、detailが小道具、closeが横顔。実在人物、未成年、写真は禁止。'},
    {role:'user' as const,content:validBrief(input)}];
}
export async function directStory(input: string, destination: Destination, format: Story['format'], signal: AbortSignal, progress: (message:string)=>void, allowSetup:boolean) {
  const messages = directorMessages(input);
  signal.throwIfAborted();
  const { EveBrowserModel,readVerifiedEveBrowserModel,downloadPublicEveModel } = await import('./eve-browser-model.ts');
  let info = await readVerifiedEveBrowserModel();
  signal.throwIfAborted();
  if (!info && !allowSetup) throw Error('この端末にモデルを準備してからもう一度お試しください。');
  if (!info) info = await downloadPublicEveModel({signal,onProgress:f=>progress('エヴァを準備中　'+Math.round(f*100)+'%')});
  signal.throwIfAborted();
  const engine = new EveBrowserModel(info);
  try {
    progress('この端末でエヴァが台本を作っています…');
    for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await engine.complete(messages,{format:directorFormat,signal,creative:true,maxTokens:465,onText: partial => {
      const n = (partial.match(/"line"\s*:/g) || []).length;
      if (n) progress('エヴァが台詞と構図を考えています　'+n+' / 4');
    }});
    signal.throwIfAborted();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    try {
      return {story: matchDirection(input,readStoryboard(raw,seed,destination,format)), model:info.name};
    } catch (error) {
      if (attempt || !/同じ台詞|途中で止まりました/.test(String(error)) || /拒否|お断り|できません|refus/i.test(raw)) throw error;
      progress('台詞が重なったか、原稿が途切れたため、もう一度台本を作っています…');
      messages[0].content += '台詞は一人一言、各12文字まで。4つの台詞を必ず変える。';
    }
    }
    throw Error('エヴァの台本を受け取れませんでした。');
  } finally { await engine.close().catch(()=>{}); }
}

export function imageBrief(brief:string,panel:Panel) {
  const a=panel.art!;
  const style = /18禁|成人向け|エロ|官能|R[- ]?18/iu.test(brief)
    ? 'Intimate adult romance, mutual consent, expressive ink and screentones.'
    : 'Fully clothed, expressive ink and screentones.';
  const pair = a.seed % 2 ? 'Black bob and long auburn hair, teal and wine colors.' : 'Short dark curls and shoulder length copper hair, navy and amber colors.';
  return ['Original stylized 2D manga illustration, fictional adult couple in their thirties, single scene without lettering.',style,pair,
    validBrief(brief).replace(/\s+/gu,' '), a.place==='platform'?'railway platform':a.place, a.time, a.weather, a.pose, a.prop, shots[panel.shot]+' shot', 'Story beat: '+panel.line].join(' ');
}

// A named setting or prop in the brief must win over a contrary guess from a model.
export function matchDirection(brief:string, story:Story):Story {
  const scene = /駅|ホーム|列車|鉄道|電車/.test(brief) ? 'platform' : /ビーチ|海辺|海岸|砂浜|浜辺|波打ち際/.test(brief) ? 'beach'
    : /喫茶|カフェ/.test(brief) ? 'cafe' : /屋上/.test(brief) ? 'rooftop' : /森|林道/.test(brief) ? 'forest' : /部屋|寝室/.test(brief) ? 'room' : undefined;
  const item = /手紙|封筒/.test(brief) ? 'letter' : /鍵|カギ/.test(brief) ? 'key' : /花束|薔薇/.test(brief) ? 'flower'
    : /カメラ/.test(brief) ? 'camera' : /指輪/.test(brief) ? 'ring' : /本屋|小説|書籍/.test(brief) ? 'book' : /傘/.test(brief) ? 'umbrella' : undefined;
  const sky = /雪/.test(brief) ? 'snow' : /雨/.test(brief) ? 'rain' : /星空|星の/.test(brief) ? 'stars' : undefined;
  const light = /朝|夜明け/.test(brief) ? 'dawn' : /夕|黄昏/.test(brief) ? 'sunset' : /夜|深夜/.test(brief) ? 'night' : /昼/.test(brief) ? 'day' : undefined;
  const changeShots=new Set(story.panels.map(p=>p.shot)).size < 3;
  return {...story, panels:story.panels.map((p,i)=>{
    const art=p.art!;
    const shot = changeShots ? i : p.shot;
    return {...p,shot,art:{...art,place:scene??art.place,prop:item??art.prop,weather:sky??art.weather,time:light??art.time}};
  })};
}

export function parseSceneReply(reply:string, brief:string, seed:number, destination:Destination, format: Story['format']) {
  let fields=reply.replace(/^\s*```(?:text)?|\s*```\s*$/g,'').trim().split(/[|｜]/).map(f=>f.trim());
  if(fields.length===1) fields=reply.split(/\n/).map(s=>s.trim()).filter(Boolean);
  if(fields.length===5) {
    fields.splice(1,0,'city','night','clear','none');
  }
  if (fields.length!==9) throw Error('台本が4場面そろいませんでした。もう一度作ってください。');
  const [title,place,time,weather,prop,...lines]=fields;
  const cuts=lines.map((line,i)=>{
    const value=line.replace(/^[AB男女][：:]\s*/,'').replace(/^「(.*)」$/,'$1');
    if(value.length>=12 && brief.includes(value)) throw Error('台詞が元の依頼を繰り返しています。もう一度作ってください。');
    const pose = /抱|寄り添/.test(value) ? 'embrace' : /さよなら|別れ|またね|別々/.test(value) ? 'part'
      : /渡|どうぞ|あげる|受け取/.test(value) ? 'offer' : /一緒に|歩|帰ろ/.test(value) ? 'walk'
      : ['meet','meet','offer',/別れ|最後の|切ない/.test(brief)?'part':'embrace'][i];
    return {line:value,pose,shot:shots[i]};
  });
  const [first,second,third,last]=cuts;
  return matchDirection(brief, readStoryboard(JSON.stringify({title,place,time,weather,prop,first,second,third,last}),seed,destination,format));
}
