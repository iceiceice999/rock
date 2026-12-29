export const workLabel={design:'設計',code:'実装',write:'執筆',chores:'整理・抽出',search:'調査'};
export const needsLabel={request:'依頼から開始',previous:'直前の成果を使用',all:'先行する全成果を使用'};
// Keep draft data separate from any capability, tool dispatch or model choice.
export function checkDraft(obj, request){
 if(!Array.isArray(obj?.agents)||!obj.agents.length||obj.agents.length>6)throw Error('形式が不完全です。依頼を短くして再度お試しください。');
 const seen=new Set(), changes=new Set();
 const agents=obj.agents.map((a,i)=>{
   if(!a||!['role','goal','needs','expect','keyword','work'].every(k=>typeof a[k]==='string')||typeof a.quote!=='boolean'||!Object.hasOwn(workLabel,a.work)||!Object.hasOwn(needsLabel,a.needs)||!a.goal.trim()||!a.expect.trim())throw Error('担当の条件を読み取れません。別の表現で試してください。');
   let {role,goal,needs,expect,keyword,quote,work}=a;
   role=role.trim();keyword=keyword.trim();
   if(!role||seen.has(role)||/^(?:eve|eva|エヴァ|chatgpt|gpt|claude|gemini|codex|html|email|search|design|code|chores|write)$/i.test(role)){
     role=workLabel[work]+'担当';let suffix=1;
     const base=role;while(seen.has(role))role=base+(++suffix);changes.add('役名');
   }
   seen.add(role);
   if(!i&&needs!=='request'){needs='request';changes.add('先頭の作業順')}
   if(i===1&&needs==='all'){needs='previous';changes.add('作業順の表記')}
   if(keyword&&!request.includes(keyword)){keyword='';changes.add('依頼にない語句')}
   if(quote&&(!keyword||work==='search')){quote=false;changes.add('原文抽出の指定')}
   return {role,goal,needs,expect,keyword,quote,work};
 });
 return {plan:{agents},adjustments:[...changes]};
}
