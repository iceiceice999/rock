import { emptyBook, readBook, type RecordBook } from './eve-creator-book.ts';
import { operating, revoke, type Editor } from './eve-creator-operator.ts';
import { readOwnerScope } from './owner-intent.ts';

// The device's own, opt-in schedule is separate from portable files. The latter
// cannot import a delegation, even if someone inserts an editor with the same ID.
export function deviceText(book:RecordBook,owner:string,now:number) {
  if (!readOwnerScope(owner)) throw Error('本人を確認できません。');
  const editions=book.editions.filter(e=>e.editor?.keptBy===owner).map(e=>operating(e,owner,now)?e:revoke(e));
  if (!editions.length) return '';
  const data=JSON.stringify({version:1, draft:emptyBook().draft, editions});
  if (data.length>4_000_000) throw Error('端末用の記録が大きすぎます。');
  return data;
}
export function deviceBook(text:string,owner:string,now:number):RecordBook {
  if (!text || !readOwnerScope(owner)) return emptyBook();
  const {editions}=readBook(text);
  const stored=JSON.parse(text).editions;
  return {draft:emptyBook().draft,editions:editions.flatMap((e,i)=>{
    const a:Editor=stored[i].editor;
    if (!a || !e.cash || a.id!==e.cash.editionId || ![a.task,a.original,a.revision,a.note,a.previous??''].every(v=>typeof v==='string'&&v.length<=3000)
      || !Number.isSafeInteger(a.reviews) || a.reviews<0 || a.keptBy!==owner || (a.until!==undefined && !Number.isSafeInteger(a.until))) return [];
    const editor:Editor={id:a.id,task:a.task,original:a.original,revision:a.revision,note:a.note,
      keptBy:owner,previous:a.previous,reviews:a.reviews,owner:a.owner,binding:a.binding,last:a.last,until:a.until};
    const entry={...e,editor};
    return [operating(entry,owner,now)?entry:revoke(entry)];
  })};
}
