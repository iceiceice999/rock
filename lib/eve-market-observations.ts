import { eveIndicator } from './eve-market-indicators.ts';
import { validKey, type Observation } from './eve-market-index.ts';

export async function observe(key:string, now:number, fetcher:typeof fetch):Promise<Observation> {
  if(!validKey(key)) throw Error();
  const values:[string,number][]=[];
  let label=key;
  if(key.startsWith('wb:')){
    const [,country,code]=key.split(':');
    const year=new Date(now).getUTCFullYear();
    const res=await fetcher('https://api.worldbank.org/v2/country/'+country+'/indicator/'+code+'?format=json&date='+(year-19)+':'+year+'&per_page=20',{redirect:'manual',signal:AbortSignal.timeout(12000)});
    if(!res.ok) throw Error();
    const rows=(await res.json() as unknown[])[1];
    if(!Array.isArray(rows)) throw Error();
    for(const row of rows){
      if(row?.indicator?.id!==code || row.countryiso3code!==country || !/^\d{4}$/u.test(row.date) || +row.date>year || +row.date<year-19 || !Number.isFinite(row.value)) continue;
      label='世界銀行 '+country+' · '+String(row.indicator.value).slice(0,140);
      values.push([row.date,row.value]);
    }
  } else {
    const prompt=key.startsWith('wiki:')?'Wikipedia「'+key.slice(5)+'」':key;
    const result=await eveIndicator(prompt,'',null,{fetcher,now,activity:async()=>[],single:true});
    label=result.sources[0]+' · '+result.text.split('\n')[0].slice(3);
    for(const line of result.text.split('\n').slice(1)){
      const [day,v]=line.split(',');
      if(v && Number.isFinite(+v)) values.push([day,+v]);
    }
  }
  values.sort(([a],[b])=>a.localeCompare(b));
  const numbers=values.map(v=>v[1]), min=Math.min(...numbers), max=Math.max(...numbers);
  if(!values.length || min===max) return {key,label,score:null,reason:'観測不足または変動なし'};
  const [date,last]=values[values.length-1];
  return {key,label,reason:values[0][0]+'〜'+date+' · 最新 '+last+'（最小 '+min+' / 最大 '+max+'）',score:100*(last-min)/(max-min)};
}
