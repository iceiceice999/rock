/** Local extraction. Only the aggregate and one suggested format leave this function.
 * A request can mention a budget without being an order. Never infer the buyer or rights. */
const kinds = [
  {label:'短編動画', pattern:/ショート|動画|予告編|リール|映像/, format:'短編動画（MP4）', role:'動画制作', sample:'最初のカットだけで意図が伝わるか確かめる'},
  {label:'紹介漫画', pattern:/コミック|マンガ|漫画|コマ/, format:'漫画（PNG）', role:'漫画制作', sample:'一コマ分のラフを用意して絵柄を確認する'},
  {label:'ゲームの試作', pattern:/遊びたい|ゲーム|体験版/, format:'遊べる試作と説明書', role:'ゲーム制作', sample:'一回の操作で遊べる場面を試す'},
  {label:'読み物', pattern:/小説|続き|続編|記事|コラム|読みたい|ブログ/, format:'原稿（テキスト）', role:'執筆', sample:'冒頭の一段落と想定読者をまとめる'},
] as const;
export function inspectInterest(input:string) {
  const lines = [...new Set(input.slice(0,8000).normalize('NFKC').split(/\r?\n/).map(s=>s.trim()).filter(Boolean))];
  const suggestions = kinds.map(({label,pattern,format,role,sample})=>{
    const matched = lines.filter(s=>pattern.test(s) && !/いらない|不要|やめて|お断り|ほしくない|必要ない|興味ない/.test(s));
    const asks = matched.filter(s=>/依頼|発注|お願い|作って|描いて|募集|予算/.test(s));
    const amounts = asks.flatMap(line=>[...line.replaceAll(',','').matchAll(/(?:予算|報酬|発注額)\s*[は:が]?\s*(\d+(?:\.\d+)?)\s*(万?)円/g)]
      .map(m=>Number(m[1])*(m[2]?10000:1))).filter(n=>Number.isSafeInteger(n)&&n>0&&n<=999999999);
    // Multiple lines can refer to different buyers. Never mix their terms.
    return {label,format,role,sample,count:matched.length,requests:asks.length,amount:asks.length===1&&amounts.length===1?amounts[0]:null};
  }).filter(s=>s.count).sort((a,b)=>b.requests-a.requests || b.count-a.count);
  return {total:lines.length, suggestions};
}
