/** CPU-only real browser check. Uses approved existing weights; never trains or publishes. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {mkdir,readFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve,join} from 'node:path';
import {build} from 'esbuild';
import {EVE_BROWSER_SKILL} from '../lib/eve-browser-design-artifact.mjs';

const output=process.env.EVE_BROWSER_TEST_OUTPUT;
const base=process.env.EVE_BROWSER_TEST_BASE;
const lora=process.env.EVE_BROWSER_TEST_LORA;
assert.ok(output&&base&&lora,'Set EVE_BROWSER_TEST_OUTPUT, EVE_BROWSER_TEST_BASE and EVE_BROWSER_TEST_LORA');
const out=resolve(output);await mkdir(out,{recursive:true});
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.NOAH_PLAYWRIGHT_PACKAGE||'playwright');
const digest=async file=>{const h=createHash('sha256');for await(const data of createReadStream(file))h.update(data);return h.digest('hex');};
assert.equal(await digest(base),'411e0f945a5d57c63f33bcb5bfa4d5c2711d1ce28cb7635201ac0c311a7dfdf0');
assert.equal(await digest(lora),EVE_BROWSER_SKILL.digest);
const bundle=join(out,'trial.js');
await build({stdin:{contents:"export * from './lib/eve-in-browser.ts';export {phonePrompt,phoneGrammar} from './lib/eve-phone.ts';export {browserModelStore} from './toolkits/noah-llm-trial/store.mjs';",resolveDir:process.cwd(),loader:'ts'},outfile:bundle,bundle:true,format:'esm',platform:'browser',target:'safari16.4',plugins:[{name:'local-test-base-only',setup(b){b.onLoad({filter:/eve-in-browser\.ts$/},async args=>({contents:(await readFile(args.path,'utf8')).replace(/https:\/\/huggingface\.co\/[^']+\.gguf/,'/base.gguf'),loader:'ts'}));}}]});
const files=new Map([['/trial.js',bundle],['/base.gguf',base],['/noah-offline.html',resolve('public/noah-offline.html')],['/noah/engineering',resolve('public/noah-offline.html')],['/noah-sw.js',resolve('public/noah-sw.js')],[EVE_BROWSER_SKILL.url,lora],...['engine.js','wllama.wasm','wllama-compat.wasm'].map(name=>['/eve-local/'+name,resolve('public/eve-local',name)])]);
const server=createServer(async(req,res)=>{try{
  if(req.url==='/'){res.setHeader('content-type','text/html');return res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Eve adapter switching · local test</title><h1>設計／抜き出し枠の切り替え試験</h1><p>2本目は設計用と同じ重み。抽出精度の試験ではありません。</p><pre id="status">CPU only</pre>');}
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=files.get(pathname);if(!file){res.writeHead(404);return res.end();}
  const size=(await stat(file)).size;res.setHeader('content-length',size);
  res.setHeader('content-type',pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.wasm')?'application/wasm':pathname.endsWith('.html')||pathname==='/noah/engineering'?'text/html':'application/octet-stream');createReadStream(file).pipe(res);
}catch(error){res.writeHead(500);res.end(String(error));}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const profile=join(out,'chrome-profile');
const context=await chromium.launchPersistentContext(profile,{executablePath:process.env.NOAH_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:process.env.EVE_BROWSER_TEST_HEADFUL!=='1',viewport:{width:390,height:844},args:['--disable-gpu','--disable-extensions','--disable-background-networking']});
const report={scope:'CPU-only Chromium, same approved LoRA in two slots; switching and memory, not extraction accuracy or iPhone acceptance',origin,samples:[],requests:[],errors:[]};
const run=promisify(execFile);
async function memory(label,page){
  const ps=`$all=@(Get-CimInstance Win32_Process);$ids=@($all | Where-Object {$_.CommandLine -like '*${profile.replaceAll("'","''")}*'} | ForEach-Object {$_.ProcessId});do {$before=$ids.Count;$ids=@($ids+@($all | Where-Object {$ids -contains $_.ParentProcessId} | ForEach-Object {$_.ProcessId}) | Select-Object -Unique)}while($ids.Count -ne $before);$p=@($ids | ForEach-Object {Get-Process -Id $_ -ErrorAction SilentlyContinue});[pscustomobject]@{processCount=$p.Count;privateBytes=($p | Measure-Object PrivateMemorySize64 -Sum).Sum;workingSetBytes=($p | Measure-Object WorkingSet64 -Sum).Sum}|ConvertTo-Json -Compress`;
  const {stdout}=await run('powershell.exe',['-NoProfile','-Command',ps],{windowsHide:true});
  const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');const perf=await cdp.send('Performance.getMetrics');await cdp.detach();
  const sample={label,...JSON.parse(stdout),jsHeapUsedBytes:perf.metrics.find(m=>m.name==='JSHeapUsedSize')?.value};report.samples.push(sample);console.log(JSON.stringify(sample));
}
try{
  const page=await context.newPage();page.on('pageerror',error=>report.errors.push(String(error)));page.on('request',request=>{if(request.method()==='POST')report.requests.push({url:request.url(),method:'POST'});});
  await page.goto(origin);await page.evaluate(async()=>{window.trial=await import('/trial.js');await trial.prepareEveBrowser();trial.rememberEveBrowser(true);document.querySelector('#status').textContent='準備完了';});
  await memory('stored-before-model-load',page);
  report.single=await page.evaluate(async()=>{const t=window.trial,r=await import('/eve-local/engine.js');const engine=new r.Wllama({default:'/eve-local/wllama.wasm'},{logger:r.LoggerWithoutDebug,suppressNativeLog:true,cacheManager:{}});engine.setCompat({wasm:'/eve-local/wllama-compat.wasm'});await engine.loadModel([await(await t.browserModelStore(t.EVE_BROWSER_BASE.digest)).blob()],{n_ctx:2048,n_batch:64,n_threads:1,n_gpu_layers:0,lora_adapters:[{blob:await(await t.browserModelStore(t.EVE_BROWSER_SKILL.digest)).blob(),scale:0}],lora_init_without_apply:true});window.single=engine;const raw='Research tea.';return {completion:(await engine.createCompletion({prompt:t.phonePrompt(raw),grammar:t.phoneGrammar(raw),max_tokens:32,temperature:0,lora:[{id:0,scale:1}]})).choices[0].text};});
  await memory('single-adapter-loaded',page);await page.evaluate(async()=>{await window.single.exit();window.single=null;});
  const gc=await context.newCDPSession(page);await gc.send('HeapProfiler.collectGarbage');await gc.detach();
  await memory('single-adapter-closed',page);
  report.dual=await page.evaluate(async()=>{window.eve=new trial.EveInBrowser();const raw='Research tea.';const first=await eve.runSkill('design',trial.phonePrompt(raw),{grammar:trial.phoneGrammar(raw),maxTokens:32});return {first,diagnostics:await eve.diagnostics()};});
  assert.equal(report.dual.first.text,report.single.completion);
  await memory('two-adapters-loaded',page);
  report.switches=await page.evaluate(async()=>{const result=[];for(const skill of ['extract','design','extract','design','extract','design']){const start=performance.now();const answer=await eve.runSkill(skill,trial.phonePrompt('Research tea.'),{grammar:trial.phoneGrammar('Research tea.'),maxTokens:32});result.push({...answer,seconds:(performance.now()-start)/1000});}return result;});
  for(const result of report.switches){assert.equal(result.text,report.single.completion);assert.equal(result.trial,result.skill==='extract');}
  await memory('after-six-switches',page);
  await context.setOffline(true);report.offline=await page.evaluate(async()=>eve.runSkill('extract',trial.phonePrompt('Research tea.'),{grammar:trial.phoneGrammar('Research tea.'),maxTokens:32}));
  assert.equal(report.offline.text,report.single.completion);
  await page.evaluate(()=>{document.querySelector('#status').textContent='設計→仮の抜き出し枠の切り替え成功。通信なしでも成功。2本目は同じ重みの試験用。';});
  await page.screenshot({path:join(out,'switching-390.png'),fullPage:true});
  await page.setViewportSize({width:1280,height:844});await page.screenshot({path:join(out,'switching-1280.png'),fullPage:true});
  await page.evaluate(async()=>{await eve.close();});await memory('two-adapters-closed',page);
  // The real self-contained offline entry, without Vite's reconnect/reload behavior.
  await context.setOffline(false);
  await page.goto(origin+'/noah/engineering?eveAdapterTrial=1');
  await page.getByRole('textbox',{name:'Eveに相談する',exact:true}).waitFor({timeout:30000});
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});
  const input=page.getByRole('textbox',{name:'Eveに相談する',exact:true});
  await input.waitFor({timeout:30000});await input.fill('Say hello in one short sentence.');
  await page.getByRole('button',{name:'送る',exact:true}).click();
  await page.locator('[data-role="assistant"]').waitFor({timeout:60000});
  report.offlineReloadTalk=await page.locator('[data-role="assistant"]').innerText();assert.ok(report.offlineReloadTalk.trim());
  await page.getByRole('button',{name:'Agentを作る',exact:true}).click();await input.fill('Research tea.');
  await page.getByRole('button',{name:'送る',exact:true}).click();
  await page.locator('[data-role="assistant"]').nth(1).waitFor({timeout:60000});
  report.offlineReloadDesign=await page.locator('[data-role="assistant"]').nth(1).innerText();assert.ok(report.offlineReloadDesign.trim());
  await page.screenshot({path:join(out,'offline-reload.png'),fullPage:true});
  assert.equal(report.requests.length,0);assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');await context.close();await new Promise(resolve=>server.close(resolve));}
console.log('CPU browser switching check passed; report:',join(out,'report.json'));
