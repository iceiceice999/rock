import { valueLabels, type Perspective } from './eve-market-values.ts';

export type Formula = Perspective & { keys: string[] };
export type Observation = { key:string; label:string; reason:string; score:number|null };
export const validKey = (s:unknown):s is string => typeof s === 'string' && /^(?:wb:[A-Z]{3}:[A-Z][A-Z0-9_.]{2,49}|wiki:[\p{L}\p{N}・ー()_-]{1,40}|(?:東京|大阪|福岡|札幌|名古屋|仙台|広島|那覇|京都|横浜|熊本|神戸)(?:気温|降水量)|ドル円|ユーロ円)$/u.test(s) && !s.includes('..');
export function formulaOf(raw:unknown):Formula|null {
  const f = raw as Formula;
  if(typeof f?.title !== 'string' || !f.title.trim() || f.title.length>80 || /[\p{C}]/u.test(f.title)
    || !Array.isArray(f.keys) || f.keys.length>3 || !f.keys.every(validKey) || new Set(f.keys).size!==f.keys.length
    || !Array.isArray(f.weights) || f.weights.length!==valueLabels.length+f.keys.length
    || !f.weights.every(x=>Number.isInteger(x)&&Math.abs(x)<=100) || !f.weights.some(Boolean)) return null;
  return {title:f.title.trim(),weights:f.weights,keys:f.keys};
}
export function proposal(reply:string) {
  const parsed = JSON.parse(reply.replace(/^\s*```(?:json)?|\s*```\s*$/gu,'').trim());
  const weights:number[] = valueLabels.map(()=>0), keys:string[]=[];
  if(!Array.isArray(parsed?.items)||parsed.items.length>10||typeof parsed.reason!=='string') throw Error();
  for(const [key,w] of parsed.items) {
    const i = valueLabels.indexOf(key);
    if(i>=0 && i<7) weights[i]=w;
    else { keys.push(key); weights.push(w); }
  }
  const plan=formulaOf({title:parsed.title,keys,weights});
  if(!plan) throw Error();
  return {plan,reason:parsed.reason.slice(0,300)};
}
export function instruction(q:string){
  return '指数を設計。reply欄に次の形式のJSON文字列のみを出す。planはnull。{"title":"指数名","reason":"仮説と限界","items":[["wb:JPN:AG.YLD.CREL.KG",3],["利用実績",1]]}。項目は[キー,重み（整数-10〜10、小さい方を好む場合は負）]。Agent固有のキーは'+valueLabels.slice(0,7).join('、')+'。外部は最大3つ。世界銀行の実在する統計 wb:国コード3文字:指標コード、ドル円、ユーロ円、都市名に気温か降水量を連結（東京・大阪・福岡・札幌・名古屋・仙台・広島・那覇・京都・横浜・熊本・神戸）、関心度のみwiki:日本語記事名。個人情報を含めない。直接測れなければ代用せず質問を返す。希望 '+JSON.stringify(q);
}
export function localIndex(q:string):Formula|null {
  const keys:string[]=[], weights:number[]=valueLabels.map(()=>0);
  for(const [pattern,key] of [
    [/穀物.*(単収|収量)/u,'AG.YLD.CREL.KG'],[/食料生産指数/u,'AG.PRD.FOOD.XD'],[/平均寿命/u,'SP.DYN.LE00.IN'],
    [/再生可能エネルギー.*(比率|割合)/u,'EG.FEC.RNEW.ZS'],[/森林.*(比率|面積率|割合)/u,'AG.LND.FRST.ZS'],
    [/研究開発費.*GDP/iu,'GB.XPD.RSDV.GD.ZS'],[/インターネット普及/u,'IT.NET.USER.ZS']
  ] as const) {
    if(!pattern.test(q)||!/(日本|世界全体|米国)/u.test(q)) continue;
    keys.push('wb:'+ (q.includes('日本')?'JPN':q.includes('米国')?'USA':'WLD')+':'+key);
    weights.push(/低いほど|少ないほど/u.test(q)?-1:1);
  }
  return keys.length ? formulaOf({keys,weights,title:'外部統計による指数'}) : null;
}
