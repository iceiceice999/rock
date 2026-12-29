import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const out=path.join(root,'source-audit');
fs.mkdirSync(path.join(out,'books'),{recursive:true});
const rows=fs.readFileSync(path.join(root,'book-summary-progress.jsonl'),'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(JSON.parse);
const dec=s=>s.replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"');
const clean=s=>dec(s.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim());
const atomic=(p,v)=>{const t=p+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(t,JSON.stringify(v,null,2));fs.renameSync(t,p);};
const cache=new Map(); let done=0;
async function get(url){
  if(cache.has(url))return cache.get(url);
  const promise=(async()=>{
    try{
      const r=await fetch(url,{signal:AbortSignal.timeout(Number(process.env.EVE_FETCH_TIMEOUT || 4000)),headers:{'User-Agent':'Eve-Source-Verification/1.0'}});
      const type=r.headers.get('content-type')||'';
      const record={requestedUrl:url,url:r.url,http:r.status,contentType:type};
      if(!type.match(/html|text|xml|json/i)){await r.body?.cancel();return {...record,text:'',binary:true};}
      const buffer=Buffer.from(await r.arrayBuffer());
      if(buffer.length>6*1024*1024)return {...record,text:'',error:'page_too_large'};
      const charset=(type.match(/charset=([^; ]+)/i)||buffer.toString('ascii',0,5000).match(/charset=["']?([\w-]+)/i)||[])[1]||'utf-8';
      let text;try{text=new TextDecoder(charset).decode(buffer);}catch{text=buffer.toString('utf8');}
      return {...record,text};
    }catch(e){return {requestedUrl:url,url,http:null,error:e.message,text:''};}
  })();cache.set(url,promise);return promise;
}
function links(doc){
 const result=[];
 for(const m of doc.text.matchAll(/<a\b([^>]*?)href\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi)){
  try{const url=new URL(dec(m[2]),doc.url);if(!['http:','https:'].includes(url.protocol))continue;
   if(url.username||url.password)continue;
   const label=clean(m[4])||clean(m[1]+' '+m[3]);result.push({url:url.href,label});
  }catch{}
 }
 return [...new Map(result.map(x=>[x.url,x])).values()];
}
function documentEvidence(doc){
 const {text,...meta}=doc;
 const title=clean((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||'');
 const candidates=links(doc).filter(x=>!/help\/|#main|login|cart|password/i.test(x.url)&& /試し読み|立ち読み|サンプル|ためし読み|sample|preview|本文を読む|全文|pdf|電子書籍を読む|インターネット公開|dl\.ndl\.go\.jp\/(pid|info)|archive\.org\/details|aozora\.gr\.jp/i.test(x.label+' '+x.url));
 const images=[...text.matchAll(/href=["']([^"']*\/api\/bookimages\/[^"']+)["']/gi)].map(m=>({url:new URL(dec(m[1]),doc.url).href,label:'出版社公開サンプル画像'}));
 const accessNotes=[...new Set((clean(text).match(/.{0,35}(?:国立国会図書館内限定|図書館・個人送信|送信サービス|ログイン|インターネット公開|閲覧制限|購入).{0,50}/g)||[]))].slice(0,6);
 return {...meta,title,accessNotes,candidates:[...candidates,...images]};
}
async function inspect(row){
 const saved=path.join(out,'books',row.id+'.json');
 if(fs.existsSync(saved)){try{const r=JSON.parse(fs.readFileSync(saved));if(r.schema===1&&r.id===row.id&&r.primary===row.url&&!r.retryNeeded&&!(process.argv.includes('--retry-sources')&&r.documents?.some(d=>d.error)))return;}catch{}}
 const primary=await get(row.url);const plinks=links(primary);
 const sources=new Set(row.source?[row.source]:[]);
 for(const l of plinks){
  if(/books\.or\.jp\/book-details\/|doi\.org\/|dl\.ndl\.go\.jp\/(pid|info)|archive\.org\/details|aozora\.gr\.jp/.test(l.url))sources.add(l.url);
 }
 const documents=[documentEvidence(primary)];
 const followup=[];
 for(const url of sources){
  const doc=await get(url);documents.push(documentEvidence(doc));
  if(/books\.or\.jp/.test(url)){
   const publishers=links(doc).filter(l=>/出版社|書籍詳細|詳しく|公式|詳細情報/.test(l.label)&&!/(books\.or\.jp|jpo\.or\.jp|twitter|facebook|instagram|youtube|google|amazon)/.test(l.url));
   for(const p of publishers.slice(0,2)){const pd=await get(p.url);documents.push(documentEvidence(pd));}
   followup.push(...publishers.slice(2));
  }
 }
 const candidates=[...new Map(documents.flatMap(d=>d.candidates||[]).map(x=>[x.url,x])).values()];
 const probes=[];
 for(const c of candidates.slice(0,8)){
  const doc=await get(c.url);const ev=documentEvidence(doc);
  probes.push({...c,http:doc.http,finalUrl:doc.url,contentType:doc.contentType,error:doc.error||null,requiresVisualOrTextVerification:true});
  if(!doc.binary&&doc.http===200)documents.push(ev);
 }
 const publicSamples=probes.filter(p=>p.http===200&&(/image\//.test(p.contentType)|| /試し|立ち読み|サンプル|sample|preview/i.test(p.label+' '+p.url)));
 const record={schema:1,id:row.id,title:row.title,isbn:row.isbn,primary:row.url,checkedAt:new Date().toISOString(),
  status:primary.http!==200?'リンク取得失敗':publicSamples.length?'公開サンプル到達・ページ判読待ち':candidates.length?'本文候補あり・アクセスと範囲の確認待ち':'書誌・紹介のみ確認',
  fullBookVerified:false,readingCompleted:false,documents,probes,unvisitedCandidates:[...candidates.slice(8),...followup],
  retryNeeded:primary.http!==200,notes:['HTTP 200は本文を読めた証拠ではない。画像、PDF、ビューアはページと本文の判読が別途必要。','探索したリンクと未確認リンクを分けて保存。記載のない経路からの全文入手は未確認。']};
 atomic(saved,record);
}
function report(){
 const records=fs.readdirSync(path.join(out,'books')).filter(n=>n.endsWith('.json')).map(n=>JSON.parse(fs.readFileSync(path.join(out,'books',n))));
 const counts={};for(const r of records)counts[r.status]=(counts[r.status]||0)+1;
 atomic(path.join(out,'progress.json'),{checkedAt:new Date().toISOString(),total:rows.length,checked:records.length,counts,fullBooksVerified:records.filter(r=>r.fullBookVerified).length,readingCompleted:records.filter(r=>r.readingCompleted).length});
 fs.writeFileSync(path.join(out,'READABLE-CANDIDATES.md'),'# 本文・試し読み候補\n\nHTTP到達と本文判読は別。全巻確認済み0件。\n\n'+records.filter(r=>r.probes.some(p=>p.http===200)).map(r=>'## '+r.id+' '+r.title+'\n\n'+r.probes.filter(p=>p.http===200).map(p=>'- ['+p.label.replace(/[\[\]]/g,'')+']('+p.url+') — '+p.contentType).join('\n')).join('\n\n'));
 return {checked:records.length,total:rows.length,counts};
}
let index=0;
async function worker(){while(index<rows.length){const row=rows[index++];try{await inspect(row);}catch(e){atomic(path.join(out,'books',row.id+'.json'),{schema:1,id:row.id,primary:row.url,status:'処理失敗',error:e.message,retryNeeded:true,probes:[]});}done++;if(done%25===0)console.log(JSON.stringify(report()));await new Promise(r=>setTimeout(r,250));}}
await Promise.all(Array.from({length:8},()=>worker()));console.log(JSON.stringify(report()));
