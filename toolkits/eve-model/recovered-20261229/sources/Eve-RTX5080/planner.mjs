import { model,safeText } from './runtime.mjs';
import { designTeam } from './scripts/eve-team-design.mjs';
import { compileTeam } from './lib/eve-team.ts';
import { CREW_WORK_LABEL } from './lib/eve-crew.ts';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
export const example='会議メモから担当と期限を抜き出し、その結果を使って確認文の下書きを作る。期限が不明なら未定とし、送信しない。';
export async function plan(goal,rt){
 const started=Date.now();
 const source=await designTeam(goal,undefined,{
  crew:{seats:{design:model.file}},verified:rt.verified,consent:rt.consent,
  chat:()=>rt.ask
 });
 const team=compileTeam(source);
 const work=team.children.filter(c=>c.scheme==='think');
 if(!work.length||team.goal!==goal.trim())throw Error('設計を確認できません。');
 const lines=['依頼　'+team.goal,''];
 for(const c of work){
   lines.push(c.name+'　'+c.role+'  /  '+CREW_WORK_LABEL[c.work],
     '  入力　'+c.inputs.join('、'),'  成果　'+c.goal,'  確認　'+c.expect,'');
 }
 return {source,taskCount:work.length,text:safeText(lines.join('\n')),ms:Date.now()-started};
}
export function savePlan(dir,result){
 if(!result?.source)throw Error('保存できる設計はまだありません。');
 const folder=join(dir,'plans',new Date().toISOString().replace(/[:.]/g,'-'));
 mkdirSync(folder,{recursive:true});
 writeFileSync(join(folder,'plan.eve'),result.source+'\n',{flag:'wx'});
 writeFileSync(join(folder,'plan.txt'),'\uFEFF'+result.text.replaceAll('\n','\r\n'),{flag:'wx'});
 return folder;
}
