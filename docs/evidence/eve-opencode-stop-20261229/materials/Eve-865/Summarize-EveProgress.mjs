import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export function summarize(books,sources){
 const ids=new Set();for(const b of books){if(!b.id||ids.has(b.id))throw Error('書誌IDの欠落または重複');ids.add(b.id);}
 const pages=new Set();const seenBooks=new Set();for(const s of sources){if(!ids.has(s.bookId))throw Error('未登録の本');if(pages.has(s.id))throw Error('単元IDの重複');pages.add(s.id);seenBooks.add(s.bookId);}
 return {catalogBooks:ids.size,introductionSummaries:books.filter(b=>b.status==='公開紹介の要約済み').length,booksWithVerifiedExcerpts:seenBooks.size,verifiedExcerptUnits:pages.size,fullBookReadingConfirmed:0,modelTrainingConfirmed:0,note:'書誌、紹介要約、本文の一部、全巻、追加学習を別々に数える。工程の件数は足さない。全巻と追加学習は確認できた証拠がない。'};
}
const root=path.dirname(fileURLToPath(import.meta.url));
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const books=fs.readFileSync(path.join(root,'book-summary-progress.jsonl'),'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(JSON.parse);
 const sources=JSON.parse(fs.readFileSync(path.join(root,'deep-reading','verified-sources.json'),'utf8').replace(/^\uFEFF/,''));
 const output={checkedAt:new Date().toISOString(),...summarize(books,sources)};
 fs.writeFileSync(path.join(root,'deep-reading','verified-progress.json'),JSON.stringify(output,null,2));console.log(JSON.stringify(output));
}
