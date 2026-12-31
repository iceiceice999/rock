// Run in the scratch working directory: node --experimental-strip-types audit-steps.mjs [checkout]
// Read-only snapshot. No network, model calls, user prompt, response text or private identifier export.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2] || 'liveEve2/.sites-checkout');
const moduleOf=relative=>import(pathToFileURL(resolve(root,relative)).href);
const {eveRunInputHash}=await moduleOf('lib/eve-combination-run.ts');
const {eveCheckAccept}=await moduleOf('lib/eve-combination.ts');
const {eveStableJson}=await moduleOf('lib/eve-glue.ts');
const read=path=>JSON.parse(readFileSync(resolve(root,path),'utf8'));
const sha=x=>createHash('sha256').update(eveStableJson(x)).digest('hex');
const src='data/eve-runs/a8-20261125.json';
const planPath='data/eve-combinations/affiliate-ai-agent-cloud-blog-a8.json';
const run=read(src),plan=read(planPath);
assert(run.schema==='eve-run/1' && run.combinationId===plan.id && run.version===plan.version);
assert(Object.keys(run.steps).length===plan.steps.length && plan.steps.length===17);
const rows=[],seen=new Set(),counts={};
for(const [index,step] of plan.steps.entries()){
 const r=run.steps[step.id];
 assert(r && step.id===r.id && ['done','owner','waiting'].includes(r.state));
 counts[r.state]=(counts[r.state]||0)+1;
 if(!r.part)continue;
 assert(r.state==='done'&&step.accept && r.part.ref===step.agent.ref && r.part.version===step.agent.version);
 assert((await eveRunInputHash(step,run))===r.inputSha256 && sha(r.output)===r.outputSha256);
 const a=step.accept,v=eveCheckAccept(a,r.output);
 assert(v.ok && v.reason===r.reason && ['json','text','file'].includes(a.type));
 const pair=r.inputSha256+':'+r.outputSha256;
 let accept={kind:a.type};
 for (const k of ['minItems','minLength','maxLength','maxBytes']) if(a[k]!==undefined){
   assert(Number.isSafeInteger(a[k]) && a[k]>=0);accept[k]=a[k];
 }
 for(const k of ['required','mustBeTrue','mustInclude','mime'])if(a[k]!==undefined){
   assert(Array.isArray(a[k])); accept[k+'Count']=a[k].length;
 }
 if(a.type==='file' && a.mime.length===1 && a.mime[0]==='image/png')accept.mime='image/png';
 rows.push({stepIndex:index+1,accept,passed:v.ok,inputHashChecked:true,outputHashChecked:true,partVersionChecked:true,reasonChecked:true,duplicate:seen.has(pair)});
 seen.add(pair);
}
assert(rows.length===7 && seen.size===7);
const samples=[],samplePairs=new Set(),sampleInputs=new Set();
for(const day of ['2026-11-24','2026-11-25','2026-12-28']){
 const source='data/eve-verifications/'+day+'-parts.json',raw=read(source);
 assert(raw.schema==='eve-verifications/1'&&raw.kind==='eve-parts');
 let ok=0,failed=0,sampleHashMatches=0,duplicatePasses=0;
 for (const round of raw.runs)for(const p of round.parts){
   const v=p.verification;
   assert(typeof v.ok==='boolean' && v.capability===p.capability && v.ref===p.ref && v.version===p.version);
   if(!v.ok){failed++;continue}
   ok++;
   assert(v.inputHash && v.outputHash);
   if(p.sample!=null && sha(p.sample)===v.outputHash)sampleHashMatches++;
   const pair=v.inputHash+':'+v.outputHash;
   if(samplePairs.has(pair))duplicatePasses++;
   samplePairs.add(pair);sampleInputs.add(v.inputHash);
 }
 samples.push({source,rounds:raw.runs.length,ok,failed,sampleHashMatches,duplicatePasses});
}
const toolsPath='data/eve-verifications/2026-11-24.json',tools=read(toolsPath).candidates;
const audit={schema:'eve-step-audit/1',source:src,planSource:planPath,planCount:1,fullPlanVerdict:'not_recorded',completeTrainingPairs:0,stepCount:plan.steps.length,states:counts,stepIndexBase:1,verdictFunction:'eveCheckAccept',judgedSteps:rows.length,uniqueJudgedPairs:seen.size,steps:rows,sampleVerification:{excludedFromTraining:true,sources:samples,uniquePassedPairs:samplePairs.size,uniquePassedInputs:sampleInputs.size},toolVerification:{source:toolsPath,excludedFromTraining:true,total:tools.length,failed:tools.filter(x=>x.verification?.ok===false).length,skipped:tools.filter(x=>x.status==='skipped').length,passed:tools.filter(x=>x.verification?.ok===true).length}};
writeFileSync('audit-steps.json',JSON.stringify(audit,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({verified:rows.length,states:counts,samples,samplePairs:samplePairs.size,tools:audit.toolVerification}));
