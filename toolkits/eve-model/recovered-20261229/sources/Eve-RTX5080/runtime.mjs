import { createHash,randomBytes } from 'node:crypto';
import { spawn,execFileSync } from 'node:child_process';
import { createReadStream,existsSync,statSync,statfsSync,mkdirSync,mkdtempSync,renameSync,rmSync,readdirSync } from 'node:fs';
import { join,resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';

export const root=dirname(fileURLToPath(import.meta.url));
const modelName='Huihui-Qwen3.5-9B-abliterated.Q6_K.gguf';
export const model=Object.freeze({
 file:modelName, bytes:7359260032, sha:'c57ef5dc56ead87f054e808c14e4edbd4be60b3a32717cc38ea54e90dc296d2c',
 url:'https://huggingface.co/mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF/resolve/72b59c53830374ec9b1268cdd422d8d086017952/'+modelName
});
const runtime=Object.freeze({
 file:'llama-b13759-bin-win-vulkan-x64.zip',bytes:31213082,sha:'fd87831806e9cfb0287c46d0d923fd31fc040abbc57b0e3c72177a800963d8b8',
 url:'https://github.com/ggml-org/llama.cpp/releases/download/b13759/llama-b13759-bin-win-vulkan-x64.zip'
});
const sys=join(process.env.SystemRoot||'C:\\Windows','System32');
export const ps=join(sys,'WindowsPowerShell','v1.0','powershell.exe');
export const data=join(root,'Eve-data');
export function safeText(t){return String(t).replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,'');}
export function safeEnv(){
 return Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^((LLAMA|GGML|HF|HUGGINGFACE|VK|NODE|CURL|SSLKEYLOGFILE|OPENAI|ANTHROPIC)(_|$)|.*_PROXY$)/i.test(k)));
}
export async function verify(file,asset){
 if(statSync(file).size!==asset.bytes)throw Error('容量が一致しません。 '+asset.file);
 const hash=createHash('sha256');
 for await(const b of createReadStream(file))hash.update(b);
 if(hash.digest('hex')!==asset.sha)throw Error('SHA-256 が一致しません。使用せず、対象ファイルだけを確認してください。 '+asset.file);
 return file;
}
async function acquire(a){
 const dest=join(data,a.file);
 for(const p of [dest,join(root,a.file)])if(existsSync(p)){
   console.log('既存ファイルを照合中  '+a.file);return verify(p,a);
 }
 const tmp=dest+'.part';
 const bytes=existsSync(tmp)?statSync(tmp).size:0;
 if(bytes>a.bytes)throw Error('途中ファイルが想定より大きいため停止しました。 '+tmp);
 const {bavail,bsize}=statfsSync(data);
 if(bavail*bsize<a.bytes-bytes+350*1024*1024)throw Error('保存先の空き容量が不足しています。空き9GB以上の場所を推奨します。');
 if(bytes<a.bytes){
   console.log('取得中  '+a.file);
   const c=spawn(join(sys,'curl.exe'),['-q','--fail','--location','--proto','=https','--proto-redir','=https','--retry','2','--connect-timeout','20','--speed-limit','1024','--speed-time','90','--progress-bar','--continue-at','-','--output',tmp,a.url],{stdio:'inherit',env:safeEnv()});
   const [code]=await once(c,'close');
   if(code!==0)throw Error('ダウンロード停止 (curl '+code+')。許可された接続と空き容量を確認後、START.cmdを再実行してください。');
 }
 console.log('SHA-256 照合中  '+a.file);
 try {await verify(tmp,a);} catch(e){
  if(existsSync(tmp)&&statSync(tmp).size>=a.bytes)renameSync(tmp,tmp+'.rejected-'+Date.now());
  throw e;
 }
 renameSync(tmp,dest);
 return dest;
}
export function pick5080(s){
 const match=String(s).match(/^\s*(Vulkan\d+)\s*:\s*[^\r\n]*?\bRTX\s*5080\b[^\r\n]*/im);
 if(!match)throw Error('Vulkan デバイス一覧に RTX 5080 が見つかりません。取得前に停止しました。席とGPUの利用可否を確認してください。');
 return match[1];
}
export function offload(log){
 const m=String(log).match(/offloaded\s+(\d+)\s*\/\s*(\d+)\s+layers? to GPU/i);
 return m&&+m[1]>0&&+m[1]<=+m[2]?m[1]+'/'+m[2]:null;
}
async function portNumber(){
 const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');
 const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
function bin(folder){
 const a=readdirSync(folder,{recursive:true}).filter(p=>/(^|[\\/])llama-server\.exe$/i.test(p));
 if(a.length!==1)throw Error('実行ファイル llama-server.exe が見つかりません。');
 return resolve(folder,a[0]);
}
export async function openRuntime(consent){
 if(process.platform!=='win32'||process.arch!=='x64')throw Error('Windows x64 専用です。');
 if(consent!==model.sha)throw Error('利用の同意を確認できません。');
 mkdirSync(data,{recursive:true});
 const archive=await acquire(runtime);
 const dir=mkdtempSync(join(data,'session-'));
 let child,log='',startError;
 const stop=()=>{if(child?.exitCode===null&&!child.killed)child.kill();};
 const close=async()=>{
   stop();
   if(child?.exitCode===null&&child.signalCode===null)await Promise.race([once(child,'exit').catch(()=>{}),delay(2300)]);
   try{rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:250});}catch{console.warn('終了後、Eve-data の session フォルダーが残る場合があります。');}
 };
 process.once('exit',stop);
 try{
   const env=safeEnv();
   execFileSync(ps,['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($env:EVE_ARCHIVE,$env:EVE_SESSION)"],{env:{...env,EVE_ARCHIVE:archive,EVE_SESSION:dir},timeout:90000});
   const exe=bin(dir), cwd=dirname(exe);
   const list=spawnAndRead(exe,['--list-devices'],cwd,env);
   const device=pick5080(list);
   console.log('RTX 5080 を検出  '+device+'（Vulkan）');
   const gguf=await acquire(model);
   const key=randomBytes(32).toString('hex'), port=await portNumber();
   console.log('モデルを GPU に読み込んでいます。');
   child=spawn(exe,['-m',gguf,'--host','127.0.0.1','--port',String(port),'--offline','--no-webui','--no-slots','--device',device,'-ngl','all','-c','8192','-np','1','--reasoning','off'],{
     cwd,env:{...env,LLAMA_API_KEY:key,LLAMA_CACHE:join(dir,'cache')},stdio:['ignore','pipe','pipe']});
   const collect=c=>{log=(log+c.toString()).slice(-50000);};
   child.stderr.on('data',collect);child.stdout.on('data',collect);
   child.once('error',e=>{startError=e;});
   const url='http://127.0.0.1:'+port;
   const headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'};
   const end=Date.now()+180000;
   while(Date.now()<end){
    if(startError)throw startError;
    if(child.exitCode!==null||child.signalCode!==null)throw Error('モデルサーバーが起動できませんでした。'+safeText(log.replaceAll(key,'***').slice(-650)));
    let ok=false;
    try{const r=await fetch(url+'/health',{headers,signal:AbortSignal.timeout(1200),redirect:'error'});ok=r.ok&&(await r.json()).status==='ok';}catch{}
    if(ok){
      const locked=await fetch(url+'/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(5000),redirect:'error'});
      if(![401,403].includes(locked.status))throw Error('端末内サーバーの認証を確認できません。');
      const layers=offload(log);
      if(!layers)throw Error('GPUへのレイヤー転送を確認できません。CPUだけでの実行を避けて停止します。');
      console.log('RTX 5080  GPU転送 '+layers+' 層');
      return {device,layers,verified:model.sha,consent,close,ask:client(url,headers)};
    }
    await delay(600);
   }
   throw Error('起動の制限時間を超えました。');
 }catch(e){await close();throw e;}
}
import { spawnSync } from 'node:child_process';
function spawnAndRead(exe,args,cwd,env){
 const r=spawnSync(exe,args,{cwd,env,timeout:30000,encoding:'utf8'});
 if(r.error)throw r.error;
 if(r.status!==0)throw Error('Vulkan の確認に失敗しました。ドライバーや店の設定は変更しないでください。');
 return (r.stdout||'')+'\n'+(r.stderr||'');
}
export function client(url,headers){
 if(!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(url))throw Error('接続先が不正です。');
 return async(messages,schema)=>{
   const body={model:'local',messages,temperature:0.2,max_tokens:2600,stream:false,
     ...(schema?{response_format:{type:'json_schema',json_schema:{name:'eve',strict:true,schema}}}:{})};
   const r=await fetch(url+'/v1/chat/completions',{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(150000)});
   if(!r.ok)throw Error('端末内の生成エラー HTTP '+r.status+'。入力を短くしてください。');
   const d=await r.json(),choice=d.choices?.[0],t=choice?.message?.content;
   if(choice?.message?.refusal||choice?.finish_reason==='content_filter')throw Error('モデルが応答を保留しました。ほかへ転送しません。');
   if(choice?.finish_reason==='length')throw Error('出力上限に達しました。依頼を短くしてください。');
   if(typeof t!=='string'||!t.trim())throw Error('モデルから本文が返りませんでした。');
   if(!schema)return safeText(t.trim());
   try{return JSON.parse(t);}catch{throw Error('設計結果をJSONとして読み取れませんでした。');}
 };
}
