import { cleanWord, type GameSpec } from './eve-game-engine.ts';
import { games, genreKeys, type Genre, type Target } from './eve-game-project.ts';
import { createWorld, isWorld } from './eve-game-world.ts';

const preferred: Record<Target, Genre> = {
  steam:'rpg', roblox:'rpg', ios:'jump', android:'chain', youtube:'chain', switch:'jump',
};
const hints: [Genre,RegExp][] = [
  ['rpg',/rpg|冒険|探索|世界|ロールプレイ|地図|クエスト|配達|角色扮演/i],
  ['jump',/足場|跳|ジャンプ|飛び|jump/i],
  ['chain',/連鎖|落ち物|落下|ブロック|消除|chain/i],
  ['rhythm',/リズム|音楽|拍子|rhythm/i],
  ['puzzle',/パズル|カード|ペア|神経衰弱|puzzle/i],
  ['adventure',/アドベンチャー|物語|分岐|adventure/i],
  ['action',/アクション|集め|タップ|action/i],
];
export function chooseGenre(target:Target,idea:string,explicit?:Genre):Genre {
  return explicit ?? hints.find(([,pattern])=>pattern.test(idea))?.[0] ?? preferred[target];
}

// Offline use never evaluates a prompt. Identical input recreates the same save slot.
export function localGame(target:Target,kind:Genre,idea:string):GameSpec {
  let value=0;
  for(const ch of target+'|'+kind+'|'+idea.trim().slice(0,180))value=(Math.imul(value,31)+ch.charCodeAt(0))>>>0;
  return {
    title:games[kind].title,hero:['ユイ','ナギ','ミオ','ソラ'][value%4],
    prize:/宝石|ダイヤ/.test(idea)?'宝石':/森|葉/.test(idea)?'銀の葉':'星のかけら',
    palette:/夜/.test(idea)?4:/海/.test(idea)?2:/森/.test(idea)?3:1+value%4,
    goal:5+value%3,pace:1600+value%601,seed:1+value%9999,
    choices:['森に入る','川を渡る','丘を登る','道を下る','星を拾う','塔に登る'],
    test:'boundary',models:[],
  };
}

// Read a fixed list of inert fields only. Imported code, model names and test reports are untrusted.
export function restoreEveSpec(raw:string):GameSpec|undefined {
  if(raw.length>16384)throw Error('manifest size');
  const data=JSON.parse(raw);
  if(data?.format!=='eve-game/1'||!genreKeys.includes(data.genre))throw Error('manifest');
  if(!Object.hasOwn(data,'spec'))return;
  const s=data.spec;
  if(data.source||!s||!Array.isArray(s.choices)||s.choices.length!==6||!['boundary','restart'].includes(s.test))throw Error('invalid spec');
  const number=(n:number,lo:number,hi:number)=>{
    if(!Number.isInteger(n)||n<lo||n>hi)throw Error('invalid number');
    return n;
  };
  const choices:string[]=s.choices.map((c:unknown)=>cleanWord(c,12));
  if(choices.some((word,i)=>i%2===0&&word===choices[i+1]))throw Error('invalid choices');
  const title=cleanWord(s.title,16);
  if(data.title!==undefined&&title!==data.title)throw Error('title');
  return {title,hero:cleanWord(s.hero,10),prize:cleanWord(s.prize,10),choices,
    goal:number(s.goal,3,9),seed:number(s.seed,1,9999),pace:number(s.pace,900,2400),
    palette:number(s.palette,1,4),test:s.test,models:[]};
}

export type Attempt = {seed:number; passed:boolean; rank?:number; adjustment?:string};
export type Trials = {passing:GameSpec[]; attempts:Attempt[]};
// Prefer varied jumps and a short introductory walk. A finished puzzle has to be solvable.
function rank(kind:Genre,spec:GameSpec){
  if(!isWorld(kind))return 0;
  const {nodes,solution}=createWorld(kind,spec);
  if(kind==='jump')return new Set(solution).size*10+solution.filter((x,i)=>i&&x!==solution[i-1]).length;
  if(kind==='rpg'){
    const goal=nodes.find(n=>n.tile!==undefined)?.landmark??0;
    return 14-(goal%8+Math.floor(goal/8));
  }
  return nodes.filter(n=>n.win).length;
}

export async function playTrials(kind:Genre,base:GameSpec,exact:boolean,signal:AbortSignal,
  test:(kind:Genre,spec:GameSpec,signal:AbortSignal)=>Promise<void>,progress:(attempt:number,total:number)=>void):Promise<Trials>{
  const attempts:Attempt[]=[],ok:{spec:GameSpec;rank:number}[]=[];
  const compare=isWorld(kind)&&!exact;
  const limit=exact?1:3;
  for(let i=0;i<limit;i++){
    signal.throwIfAborted();
    const spec=i===0?base:{...base,seed:(base.seed-1+i*2371)%9999+1};
    const attempt:Attempt={seed:spec.seed,passed:false};
    if(i&&!attempts[i-1].passed)attempt.adjustment='配置を作り直して再試験';
    attempts.push(attempt);progress(i+1,compare?limit:1);
    try{
      const score=rank(kind,spec);
      await test(kind,spec,signal);
      signal.throwIfAborted();
      attempt.passed=true;attempt.rank=score;
      ok.push({spec,rank:score});
      if(!compare)break;
    }catch{signal.throwIfAborted()}
  }
  if(!ok.length)throw Error(exact?'元のルールでは操作テストが通りません。設定は変更していません。':'操作テストが通りません。配置を変えて再試験しましたが、保存とPCビルドを停止しました。');
  return {passing:ok.sort((a,b)=>b.rank-a.rank).map(x=>x.spec),attempts};
}
