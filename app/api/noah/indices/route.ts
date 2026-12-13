import { database, requestUser } from '@/lib/fund-store';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '@/lib/owner-intent';
import { boundedNoahBody } from '@/lib/noah-bounded-body';
import { formulaOf } from '@/lib/eve-market-index';

const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'}});
async function handle(request:Request){
  const url=new URL(request.url), agent=url.searchParams.get('agent');
  if(!agent || agent.length>400 || /[\p{C}\s]/u.test(agent)) return json({error:'Agentを確認してください'},400);
  try {
    let owner='';
    try { owner=await requestUser(request); }
    catch(e){ if(!(e instanceof Error && e.message==='UNAUTHORIZED')) throw e; }
    const scope=owner?await ownerScopeFor(owner):null;
    const db=database();
    if(request.method==='POST'){
      if(!owner) return json({error:'Noahでログインしてください'},401);
      if(request.headers.get('origin')!==url.origin || request.headers.get('sec-fetch-site')==='cross-site'
        || request.headers.get(OWNER_SCOPE_HEADER)!==scope || !request.headers.get('content-type')?.startsWith('application/json'))
        return json({error:'本人を確認できません。再読み込みしてください'},403);
      let b;
      try { b=JSON.parse(new TextDecoder().decode(await boundedNoahBody(request,4096))); } catch { return json({},400); }
      const id=b?.id, action=b?.action;
      if(action==='publish'){
        const formula=formulaOf(b.formula);
        if(!formula || b.confirm!==true || !['関係あり','関係なし'].includes(b.interest)) return json({error:'公開内容を確認してください'},400);
        const result=await db.prepare(`INSERT OR IGNORE INTO noah_indices(id,agent,owner,formula,created_at)
          SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM noah_indices WHERE agent=? AND owner=?)<20`)
          .bind(crypto.randomUUID(),agent,owner,JSON.stringify({...formula,version:1,interest:b.interest}),Date.now(),agent,owner).run();
        if(!result.meta.changes) return json({error:'同じ指数が公開済みか、公開上限20件に達しました'},409);
      } else {
        if(typeof id!=='string'||id.length!==36) return json({},400);
        if(action==='withdraw'){
          const result=await db.prepare('DELETE FROM noah_indices WHERE id=? AND agent=? AND owner=?').bind(id,agent,owner).run();
          if(!result.meta.changes) return json({},404);
        } else if(action==='follow'){
          const result=await db.prepare('INSERT OR IGNORE INTO noah_index_follows SELECT id,? FROM noah_indices WHERE id=? AND agent=? AND owner<>?').bind(owner,id,agent,owner).run();
          if(!result.meta.changes) return json({error:'公開状態が変わりました。再読み込みしてください'},409);
        } else if(action==='unfollow'){
          await db.prepare('DELETE FROM noah_index_follows WHERE follower=? AND index_id IN (SELECT id FROM noah_indices WHERE id=? AND agent=?)').bind(owner,id,agent).run();
        } else return json({},400);
      }
    }
    const rows=await db.prepare(`SELECT i.id,i.created_at,i.formula,i.owner=? AS mine,f.index_id IS NOT NULL AS following
      FROM noah_indices i LEFT JOIN noah_index_follows f ON f.index_id=i.id AND f.follower=?
      WHERE i.agent=? ORDER BY mine DESC,following DESC,i.created_at DESC,i.id LIMIT 101 OFFSET ?`)
      .bind(owner,owner,agent,request.method==='GET'?Math.max(0,Math.min(100000,parseInt(url.searchParams.get('offset')||'0',10)||0)):0)
      .all<{id:string;created_at:number;formula:string;mine:number;following:number}>();
    return json({scope,more:rows.results.length>100,items:rows.results.slice(0,100).map(row=>({...row,formula:JSON.parse(row.formula)}))});
  } catch {return json({error:'公開指数を読み込めません。後でもう一度お試しください'},503);}
}
export const GET=handle;
export const POST=handle;
