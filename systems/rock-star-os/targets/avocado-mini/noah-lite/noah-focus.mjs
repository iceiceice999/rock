// A local Noah workspace for the bounded, offline voice timer tool.
import {mkdir, readFile, writeFile, rename, mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {intent} from './route.mjs';
import {randomUUID} from 'node:crypto';
import {parseWorkspaceContent, validateWorkspaceFiles, workspaceChecks, workspaceDigest,
        workspaceUuid} from '../../../../../lib/noah-workspace.ts';

export async function focus(root, request, allowEdit = true) {
  if (intent(request) === 'agent') return null;
  const text = request.normalize('NFKC').replace(/[\s、。]/g,'');
  const create = /タイマー?/.test(text) && /海|集中/.test(text) && /作|つく|生成|開発|お願い/.test(text);
  const dark = /ダーク|夜間/.test(text);
  const ring = /円形|円型|円グラフ|リング|丸く|円で/.test(text);
  const duration = text.match(/(\d+)分/);
  if (/しない|やめ|削除|消して|解除|いらない|不要|戻して|教えて|とは|方法|翻訳/.test(text)) return null;
  if (!create && !(allowEdit && (dark || ring || (duration && /分に/.test(text))) &&
      /追加|変え|変更|表示|して|つけ/.test(text))) return null;

  const base = join(root,'Noah-Focus');
  await mkdir(base,{recursive:true,mode:0o700});
  const index = join(base,'current.json');
  let prior;
  if (!create) {
    try { prior = JSON.parse(await readFile(index,'utf8')); }
    catch(e) { if(e.code==='ENOENT') return null; throw e; }
    if (!workspaceUuid(prior.id) || !Number.isSafeInteger(prior.revision) || prior.revision<1)
      throw Error('Invalid revision');
    const old = await readFile(join(base,prior.id,String(prior.revision),'index.html'));
    if (await workspaceDigest(old)!==prior.sha256) throw Error('Previous version changed');
  }
  const minutes = duration ? Number(duration[1]) : prior?.minutes ?? 25;
  if (!Number.isInteger(minutes) || minutes<1 || minutes>180) throw Error('Invalid duration');
  const id = prior?.id ?? randomUUID(), revision=(prior?.revision??0)+1;
  const state={id, revision, minutes, dark:dark||prior?.dark===true, ring:ring||prior?.ring===true};
  const job=await parseWorkspaceContent({
    title:'海辺の集中タイマー', brief:request, facts:JSON.stringify(state),unknowns:'',
    criteria:[{kind:'file',value:'index.html'}, {kind:'includes',value:'total='+minutes+'*60000'},
      {kind:'includes',value:'id="start"'},{kind:'includes',value:'id="reset"'}],materials:[]
  });
  const spec=JSON.parse(job.facts);
  const html=(await readFile(new URL('./focus-template.html',import.meta.url),'utf8'))
    .replace('@STYLE@',[spec.dark?'dark':'',spec.ring?'ring':''].join(' ').trim())
    .replace('@HIDDEN@',spec.dark?'':'hidden').replace('@MINUTES@',String(spec.minutes));
  const bytes=Buffer.from(html),sha256=await workspaceDigest(bytes);
  const files=await validateWorkspaceFiles([{name:'index.html',base64:bytes.toString('base64'),bytes:bytes.length,sha256}]);
  const checks=workspaceChecks(job,{text:html,files});
  if(checks.some(c=>!c.passed)) throw Error('Workspace check failed');
  const dir=join(base,id), target=join(dir,String(revision));
  await mkdir(dir,{recursive:true,mode:0o700});
  const tmp=await mkdtemp(join(dir,'.draft-'));
  const record={...state,sha256,previous:prior?.sha256??null,job,checks};
  try {
    await writeFile(join(tmp,'index.html'),bytes,{mode:0o600});
    await writeFile(join(tmp,'job.json'),JSON.stringify(record),{mode:0o600});
    await rename(tmp,target);
    const next=join(base,randomUUID()+'.tmp');
    await writeFile(next,JSON.stringify({...state,sha256}),{mode:0o600,flag:'wx'});
    await rename(next,index);
  } finally { await rm(tmp,{recursive:true,force:true}); }
  return {...state,path:join(target,'index.html')};
}
