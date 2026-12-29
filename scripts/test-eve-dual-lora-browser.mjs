/** CPU-only real browser check with the two trained parts (design and extraction). Never trains or publishes. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {mkdir,readFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve,join,basename} from 'node:path';
import {build} from 'esbuild';
import {EVE_BROWSER_BASE,EVE_BROWSER_SKILL,EVE_BROWSER_EXTRACTION_SKILL} from '../lib/eve-in-browser.ts';

const output=process.env.EVE_BROWSER_TEST_OUTPUT;
const base=process.env.EVE_BROWSER_TEST_BASE;
const parts=process.env.EVE_BROWSER_TEST_PARTS;
assert.ok(output&&base&&parts,'Set EVE_BROWSER_TEST_OUTPUT, EVE_BROWSER_TEST_BASE (public base GGUF) and EVE_BROWSER_TEST_PARTS (folder with the two trained parts)');
const out=resolve(output);await mkdir(out,{recursive:true});
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.NOAH_PLAYWRIGHT_PACKAGE||'playwright');
const digest=async file=>{const h=createHash('sha256');for await(const data of createReadStream(file))h.update(data);return h.digest('hex');};
const design=resolve(parts,basename(EVE_BROWSER_SKILL.url)),extraction=resolve(parts,basename(EVE_BROWSER_EXTRACTION_SKILL.url));
for(const [file,part] of [[base,EVE_BROWSER_BASE],[design,EVE_BROWSER_SKILL],[extraction,EVE_BROWSER_EXTRACTION_SKILL]])assert.equal(await digest(file),part.digest,`wrong file: ${file}`);

const sample={
  old:'665ed6a5f1de2a234f225f4c2cb25d50a9c638ec813562e5d16ec8f9066d4fda',
  chat:'こんにちは。何を手伝えますか？',
  design:'お茶の産地を調べて、紹介文を書いて。SNSには投稿しないで。',
  receipts:['レシート りんご 298円 牛乳 210円','レシート\nりんご 298円\n牛乳 210円'],
  ask:{find:'買った物',fields:['品物','値段']},
};
const bundle=join(out,'trial.js');
await build({stdin:{contents:"export * from './lib/eve-in-browser.ts';export {phonePrompt,phoneGrammar} from './lib/eve-phone.ts';export {extractPrompt,extractGrammar} from './lib/eve-extract.ts';export {browserModelStore} from './toolkits/noah-llm-trial/store.mjs';",resolveDir:process.cwd(),loader:'ts'},outfile:bundle,bundle:true,format:'esm',platform:'browser',target:'safari16.4',plugins:[{name:'local-test-base-only',setup(b){b.onLoad({filter:/eve-in-browser\.ts$/},async args=>({contents:(await readFile(args.path,'utf8')).replace(/https:\/\/huggingface\.co\/[^']+\.gguf/,'/base.gguf'),loader:'ts'}));}}]});

const files=new Map([['/trial.js',bundle],['/base.gguf',base],['/noah-offline.html',resolve('public/noah-offline.html')],['/noah/engineering',resolve('public/noah-offline.html')],['/noah-sw.js',resolve('public/noah-sw.js')],[EVE_BROWSER_SKILL.url,design],[EVE_BROWSER_EXTRACTION_SKILL.url,extraction],...['engine.js','wllama.wasm','wllama-compat.wasm'].map(name=>['/eve-local/'+name,resolve('public/eve-local',name)])]);
let serveExtraction=false;
const served=[];
const server=createServer(async(req,res)=>{try{
  if(req.url==='/'){res.setHeader('content-type','text/html');return res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Eve parts · local test</title><h1>設計／抜き出しの切り替え試験</h1>');}
  const pathname=new URL(req.url,'http://localhost').pathname;
  served.push(pathname);
  const file=pathname===EVE_BROWSER_EXTRACTION_SKILL.url&&!serveExtraction?undefined:files.get(pathname);
  if(!file){res.writeHead(404);return res.end();}
  const size=(await stat(file)).size;res.setHeader('content-length',size);
  res.setHeader('content-type',pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.wasm')?'application/wasm':pathname.endsWith('.html')||pathname==='/noah/engineering'?'text/html':'application/octet-stream');createReadStream(file).pipe(res);
}catch(error){res.writeHead(500);res.end(String(error));}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const profile=join(out,'chrome-profile');
const context=await chromium.launchPersistentContext(profile,{executablePath:process.env.NOAH_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:process.env.EVE_BROWSER_TEST_HEADFUL!=='1',viewport:{width:390,height:844},locale:'ja-JP',args:['--disable-gpu','--disable-extensions','--disable-background-networking']});
const report={scope:'CPU-only Chromium with the real design and extraction parts; not iPhone acceptance',origin,samples:[],requests:[],errors:[]};
const run=promisify(execFile);
async function memory(label,page){
  const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');const perf=await cdp.send('Performance.getMetrics');await cdp.detach();
  let sample={};
  if(process.platform==='win32'){
    const ps=`$all=@(Get-CimInstance Win32_Process);$ids=@($all | Where-Object {$_.CommandLine -like '*${profile.replaceAll("'","''")}*'} | ForEach-Object {$_.ProcessId});do {$before=$ids.Count;$ids=@($ids+@($all | Where-Object {$ids -contains $_.ParentProcessId} | ForEach-Object {$_.ProcessId}) | Sort-Object -Unique)} while ($ids.Count -ne $before);$p=@(Get-Process -Id $ids -ErrorAction SilentlyContinue);@{processes=$p.Count;privateBytes=($p|Measure-Object PrivateMemorySize64 -Sum).Sum;workingSetBytes=($p|Measure-Object WorkingSet64 -Sum).Sum}|ConvertTo-Json -Compress`;
    sample=JSON.parse((await run('powershell.exe',['-NoProfile','-Command',ps],{windowsHide:true})).stdout);
  }
  report.samples.push({label,...sample,jsHeapUsedBytes:perf.metrics.find(m=>m.name==='JSHeapUsedSize')?.value});
}
try{
  const page=await context.newPage();page.on('pageerror',error=>report.errors.push(String(error)));page.on('request',request=>{if(request.method()==='POST')report.requests.push({url:request.url(),method:'POST'});});
  await page.goto(origin);
  // 1. 抜き出しの部品がサイトに無い時: 相談と設計は動き、抜き出しはわけを出して止まる。前の版の部品は消える。
  report.missing=await page.evaluate(async({old,chat,design,receipts,ask})=>{
    const t=window.trial=await import('/trial.js');
    const retired=await t.browserModelStore(old);if(!await retired.size())await retired.append(0,new Uint8Array([1,2,3]));
    await t.prepareEveBrowser();t.rememberEveBrowser(true);
    const eve=new t.EveInBrowser();
    const result={ready:await t.eveBrowserReady(),extractReady:await t.eveBrowserExtractReady(),retiredBytes:await retired.size(),
      chat:(await eve.talk([{role:'user',content:chat}])).reply,
      design:(await eve.runSkill('design',t.phonePrompt(design),{grammar:t.phoneGrammar(design),maxTokens:64})).text};
    try{await eve.extract(receipts[0],ask.find,ask.fields);result.extract='(no error)';}catch(error){result.extract=error.message;}
    await eve.close();return result;
  },sample);
  console.log('without extraction file',JSON.stringify(report.missing));
  assert.deepEqual([report.missing.ready,report.missing.extractReady,report.missing.retiredBytes],[true,false,0]);
  assert.match(report.missing.extract,/抜き出しの部品が、まだこの端末にありません/u);
  assert.ok(report.missing.chat.trim());
  // 2. 部品を置くと、足りない分だけを受け取り、2本を読み込んで依頼ごとに片方だけ使う。
  serveExtraction=true;const before=served.length;
  report.dual=await page.evaluate(async({chat,design,receipts,ask})=>{
    const t=window.trial;await t.prepareEveBrowser();
    const eve=window.eve=new t.EveInBrowser(),diagnostics=await eve.diagnostics();
    const engine=eve.engine,scales=[],raw=[];
    for(const name of ['createCompletion','createChatCompletion']){const real=engine[name].bind(engine);engine[name]=async options=>{scales.push(options.lora.map(item=>item.scale));const result=await real(options);if(name==='createCompletion')raw.push(result.choices[0].text);return result;};}
    const timed=async work=>{const start=performance.now();return {value:await work(),seconds:+((performance.now()-start)/1000).toFixed(1)};};
    const talk=()=>timed(async()=>(await eve.talk([{role:'user',content:chat}])).reply);
    const labels=()=>timed(async()=>(await eve.runSkill('design',t.phonePrompt(design),{grammar:t.phoneGrammar(design),maxTokens:64})).text);
    const steps={chat:await talk(),designLabels:await labels(),designPlan:await timed(()=>eve.design(design)),extract:[]};
    for(const receipt of receipts){steps.extract.push(await timed(()=>eve.extract(receipt,ask.find,ask.fields)));steps.extract.at(-1).raw=raw.at(-1);}
    steps.chatAgain=await talk();steps.designAgain=await labels();
    const used=scales.slice(),off={};
    // 同じ入力を、育てた分を両方切って書かせる。切り替えが効いていれば、違う答えになる。
    for(const [name,options] of [['design',{prompt:t.phonePrompt(design),grammar:t.phoneGrammar(design)}],['extract',{prompt:t.extractPrompt(ask,receipts[0]),grammar:t.extractGrammar(ask)}]])
      off[name]=(await engine.createCompletion({...options,temperature:0,max_tokens:200,lora:[{id:0,scale:0},{id:1,scale:0}]})).choices[0].text;
    await eve.close();return {diagnostics,scales:used,steps,off};
  },sample);
  report.downloadedForExtraction=served.slice(before).filter(path=>path.endsWith('.gguf'));
  console.log('two parts',JSON.stringify(report.dual));
  assert.deepEqual(report.downloadedForExtraction,[EVE_BROWSER_EXTRACTION_SKILL.url]);
  assert.deepEqual(report.dual.diagnostics.adapterFileBytes,[EVE_BROWSER_SKILL.bytes,EVE_BROWSER_EXTRACTION_SKILL.bytes]);
  assert.deepEqual(report.dual.scales,[[0,0],[1,0],[1,0],[0,1],[0,1],[0,0],[1,0]]);
  assert.equal(report.dual.steps.designLabels.value,report.missing.design,'design with two parts loaded must match design alone');
  assert.equal(report.dual.steps.designAgain.value,report.dual.steps.designLabels.value);
  await memory('two-parts-closed',page);
  // 3. 抜き出しの部品だけを読み込んだ時と、同じ答えになる。
  report.extractionAlone=await page.evaluate(async({receipts,ask})=>{
    const t=window.trial,r=await import('/eve-local/engine.js'),blob=async part=>(await t.browserModelStore(part.digest)).blob();
    const engine=new r.Wllama({default:'/eve-local/wllama.wasm'},{logger:r.LoggerWithoutDebug,suppressNativeLog:true,cacheManager:{}});engine.setCompat({wasm:'/eve-local/wllama-compat.wasm'});
    await engine.loadModel([await blob(t.EVE_BROWSER_BASE)],{n_ctx:2048,n_batch:64,n_threads:1,n_gpu_layers:0,lora_adapters:[{blob:await blob(t.EVE_BROWSER_EXTRACTION_SKILL),scale:0}],lora_init_without_apply:true});
    const text=(await engine.createCompletion({prompt:t.extractPrompt(ask,receipts[0]),grammar:t.extractGrammar(ask),temperature:0,max_tokens:200,lora:[{id:0,scale:1}]})).choices[0].text;
    await engine.exit();return text;
  },sample);
  assert.equal(report.dual.steps.extract[0].raw,report.extractionAlone,'extraction with two parts loaded must match extraction alone');
  // 4. The real self-contained offline entry, without Vite's reconnect/reload behavior.
  await page.goto(origin+'/noah/engineering');
  await page.getByRole('textbox',{name:'Eveに相談する',exact:true}).waitFor({timeout:30000});
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await context.setOffline(true);await page.reload({waitUntil:'domcontentloaded'});
  const input=page.getByRole('textbox',{name:'Eveに相談する',exact:true});
  await input.waitFor({timeout:30000});await input.fill('Say hello in one short sentence.');
  await page.getByRole('button',{name:'送る',exact:true}).click();
  await page.locator('[data-role="assistant"]').waitFor({timeout:120000});
  report.offlineReloadTalk=await page.locator('[data-role="assistant"]').innerText();assert.ok(report.offlineReloadTalk.trim());
  await page.getByRole('button',{name:'Agentを作る',exact:true}).click();await input.fill(sample.design);
  await page.getByRole('button',{name:'送る',exact:true}).click();
  await page.locator('[data-role="assistant"]').nth(1).waitFor({timeout:120000});
  report.offlineReloadDesign=await page.locator('[data-role="assistant"]').nth(1).innerText();assert.ok(report.offlineReloadDesign.trim());
  await page.screenshot({path:join(out,'offline-reload.png'),fullPage:true});
  assert.equal(report.requests.length,0);assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');await context.close();await new Promise(resolve=>server.close(resolve));}
console.log('CPU browser check passed; report:',join(out,'report.json'));
