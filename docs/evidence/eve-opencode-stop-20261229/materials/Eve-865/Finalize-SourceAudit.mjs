import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const dir=path.join(root,'source-audit');
const records=fs.readdirSync(path.join(dir,'books')).filter(n=>n.endsWith('.json')).map(n=>JSON.parse(fs.readFileSync(path.join(dir,'books',n))));
for(const r of records){
 for(const d of r.documents||[])for(const c of d.candidates||[])c.label=c.label.slice(0,160);
 for(const p of r.probes||[])p.label=p.label.slice(0,160);
 const notes=r.documents?.flatMap(d=>d.accessNotes||[]).join(' ')||'';
 r.status=r.documents?.[0]?.http!==200?'書誌リンク取得失敗':
  /図書館・個人送信対象|図書館・個人送信サービス|国立国会図書館内限定公開/.test(notes)?'デジタル資料あり・登録または館内利用条件あり':
  ['B0001','B0380'].includes(r.id)?'公開サンプル指定箇所判読済み・全巻未確認':
  ['B0380','B0386'].includes(r.id)?'出版社公開試し読み候補・ページ判読待ち':
  (r.probes||[]).some(p=>p.http===200&&/dl\.ndl\.go\.jp/.test(p.url))?'デジタル資料候補・公開範囲未確認':'書誌・紹介確認・本文入手未確認';
 r.followupRequired=!!(r.unvisitedCandidates?.length||r.documents?.some(d=>d.error));
 fs.writeFileSync(path.join(dir,'books',r.id+'.json'),JSON.stringify(r,null,2));
}
const counts={};for(const r of records)counts[r.status]=(counts[r.status]||0)+1;
const progress={checkedAt:new Date().toISOString(),total:865,checked:records.length,primaryHttp200:records.filter(r=>r.documents?.[0]?.http===200).length,counts,fullBooksVerified:0,followupRequired:records.filter(r=>r.followupRequired).length,scope:'全865件の台帳URLをGET。到達ページの資料リンクと既知の出版社紹介先を調査。公開サンプルのページ判読は別記録。探索外の経路と取得失敗のリンクは未確認。'};
fs.writeFileSync(path.join(dir,'progress.json'),JSON.stringify(progress,null,2));
fs.writeFileSync(path.join(dir,'SUMMARY.md'),'# 書籍リンク調査結果\n\n'+Object.entries(progress.counts).map(([k,v])=>'- '+k+' '+v+'件').join('\n')+'\n\n'+progress.scope+'\n\n全巻の本文を取得した確認は0件。登録や購入が必要な経路は、利用権限と実際のアクセスの確認後に進める。\n');
console.log(JSON.stringify(progress));
