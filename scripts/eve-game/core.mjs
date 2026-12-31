import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, writeFile, readFile, lstat, readdir } from 'node:fs/promises';
import { delimiter, join, resolve, sep } from 'node:path';
import { isWorld } from '../../lib/eve-game-world.ts';
import { gameStarter } from '../../lib/eve-game-starters.ts';
import { guardedStart, playablesPage, sdkStart } from './youtube.mjs';

const entries = {steam:'main.gd',ios:'EveGameApp.swift',android:'MainActivity.kt',roblox:'EveGame.client.lua',
  youtube:'index.html',switch:'EveGamePrototype.cs'};
const missing = {steam:'Godot 4 と対応する書き出し環境',ios:'macOS・Xcode・iOS Simulator',
  android:'Android SDK・JDK・Kotlin',roblox:'Luau CLI（luau と luau-compile）',
  youtube:'Google Chrome または Chromium',switch:'承認済みのUnity・Switch開発環境'};
const digest = text => createHash('sha256').update(text).digest('hex');
const keys = (obj,allowed) => obj && typeof obj==='object' && !Array.isArray(obj) && Object.keys(obj).every(key=>allowed.includes(key));

// Never accept source, target paths, SDK flags, log filters or executable names from the page.
export function validateJob(input) {
  if (!keys(input,['target','genre','spec']) || typeof input.target!=='string' || !Object.hasOwn(entries,input.target) ||
    (!['action','puzzle','adventure','rhythm'].includes(input.genre) && !isWorld(input.genre))) throw Error('invalid target');
  const {target,genre,spec}=input;
  if(!keys(spec,['title','hero','prize','palette','goal','pace','seed','choices','test']) ||
    ![1,2,3,4].includes(spec.palette) || !['restart','boundary'].includes(spec.test) ||
    !Array.isArray(spec.choices)||spec.choices.length!==6||
    spec.choices.some((word,i)=>i%2===0 && word===spec.choices[i+1])) throw Error('invalid game');
  // Reuse the exact validation used by the editor, including the Web export.
  gameStarter('steam',genre,spec);
  return {target,genre,spec:structuredClone(spec)};
}

export function inputFromManifest(data) {
  if(data?.format!=='eve-game/1' || !data.spec || data.source)throw Error('新規制作したゲームの eve-game.json を指定してください。');
  const {title,hero,prize,palette,goal,pace,seed,choices,test}=data.spec;
  return validateJob({target:data.target,genre:data.genre,spec:{title,hero,prize,palette,goal,pace,seed,choices,test}});
}

class Setup extends Error {}
function blocked(reason) {throw new Setup(reason)}
function command(dir,signal) {
  return async (program,args,options={})=>{
    const env={};
    for(const name of ['PATH','HOME','TMPDIR','TEMP','TMP','SystemRoot','ProgramFiles','LOCALAPPDATA','APPDATA','USERPROFILE',
      'LANG','LC_ALL','DEVELOPER_DIR','JAVA_HOME','ANDROID_HOME','ANDROID_SDK_ROOT','ANDROID_USER_HOME','XDG_RUNTIME_DIR','DISPLAY',
      'XDG_DATA_HOME','XDG_CONFIG_HOME','XDG_CACHE_HOME','UNITY_LICENSE_FILE','KOTLIN_HOME','USER','LOGNAME']) {
      if(process.env[name])env[name]=process.env[name];
    }
    if(env.JAVA_HOME)env.PATH=join(env.JAVA_HOME,'bin')+delimiter+(env.PATH||'');
    const opts={cwd:options.cwd||dir,shell:false,signal:options.cleanup?undefined:signal,timeout:options.timeout??120000,maxBuffer:8*1024*1024,
      windowsHide:true,encoding:options.encoding||'utf8',env:{...env,...options.env}};
    const result = await new Promise((ok,fail)=>{
      execFile(program,args,opts,(err,stdout,stderr)=>{
        if(err)fail(Object.assign(err,{stdout,stderr}));
        else ok({stdout,stderr});
      });
    });
    return result;
  };
}

// Repairs only change generated source. The build target, compiler constraints, original spec,
// success checks and the user's source files cannot be edited by the recovery path.
export function repair(target,files,log) {
  const name=entries[target], code=files[name];
  const rules = [
    ['steam',/EVE_GODOT_FAIL action_score/,'taps += 2','taps += 1','タップごとの得点を1点に修正'],
    ['steam',/identifier .?size|size.*not declared/i,'Rect2(Vector2.ZERO, size)','Rect2(Vector2.ZERO, get_viewport_rect().size)','描画領域をビューポートから取得'],
    ['steam',/inferred from a Variant|cannot infer the type|inferred type/i,/^(\s*var \w+) := /gm,'$1 = ','ローカル変数の型推論を調整'],
    ['ios',/ambiguous use of .*sin|cannot convert value of type .*CGFloat/i,'0.42 * sin(','0.42 * Foundation.sin(','三角関数の型を明示'],
    ['ios',/cannot find .* in scope.*(Foundation|Date)|cannot find type .Date/i,'import SwiftUI','import Foundation\nimport SwiftUI','日付型の依存を追加'],
    ['ios',/cannot find .*GridItem|ambiguous use of .*flexible/i,'GridItem(.flexible())','GridItem(GridItem.Size.flexible())','グリッドの型を明示'],
    ['android',/EVE_PROGRESS/,'taps += 2','taps += 1','タップごとの得点を1点に修正'],
    ['android',/unresolved reference.*abs/i,/(?<!\.)\babs\(/g,'kotlin.math.abs(','Kotlinの数値関数を明示'],
    ['android',/unresolved reference.*sin/i,/(?<!\.)\bsin\(/g,'kotlin.math.sin(','Kotlinの三角関数を明示'],
    ['roblox',/EVE_ENDING\b/,'if adventureCorrect >= 0 then PRIZE','if adventureCorrect >= 2 then PRIZE','宝物の判定を3問中2問の正解に修正'],
    ['roblox',/EVE_RHYTHM_DUPLICATE\b/,'if halfIndex < rhythmLastHit then return end','if halfIndex == rhythmLastHit then return end','同じ往路・復路での二重加点を防止'],
    ['roblox',/EVE_SCORE|EVE_WIN/,'taps += 2','taps += 1','タップごとの得点を1点に修正'],
    ['roblox',/expected.*expression|unexpected.*[+=]/i,/(\b\w+) \+= (\d+)/g,'$1 = $1 + $2','Luauの加算を互換表記に変換'],
    ['roblox',/EVE_REPLAY/i,'local function reset()\n','local function reset()\n    cleared = false\n    taps = 0\n    rhythmHits = 0\n    adventureStep = 0\n    adventureCorrect = 0\n    rhythmLastHit = -1\n    matched = {}\n','再開時に進行状態を初期化'],
    ['youtube',/EVE_SDK_INIT|(?:ReferenceError|TypeError):[^\n]*ytgame[^\n]*(?:undefined|function|not defined)/i,sdkStart,guardedStart,'SDK初期化の例外をゲーム操作から分離'],
    ['switch',/CS0104.*Random/i,/(?<!System\.)\bRandom rng;/g,'System.Random rng;','乱数型の宣言を修正'],
    ['switch',/CS0104.*Random/i,/new Random\(/g,'new System.Random(','乱数型を完全修飾'],
  ];
  for(const [kind,pattern,from,to,label] of rules) {
    if(target!==kind||!pattern.test(log))continue;
    const next=code.replaceAll(from,to);
    if(next!==code)return {files:{...files,[name]:next},label};
  }
  return null;
}

export async function executeGame(input,{outputRoot,adapters,onUpdate=()=>{},signal}) {
  const {target,genre,spec}=validateJob(input);
  const source=target==='youtube'?{'index.html':playablesPage(genre,spec)}:gameStarter(target,genre,spec);
  const name=entries[target];
  await mkdir(outputRoot,{recursive:true,mode:0o700});
  const root=await mkdtemp(join(resolve(outputRoot),target+'-'));
  const history=[];
  const report={target,genre,title:spec.title,folder:root,history};
  await writeFile(join(root,'eve-game.json'),JSON.stringify({format:'eve-game/1',target,genre,spec},null,2),{mode:0o600});
  const send=(phase,detail)=>onUpdate({phase,detail,attempt:history.length,history:structuredClone(history)});
  const finish=async(phase,detail,extra={})=>{
    const result={...report,phase,detail,...extra};
    await writeFile(join(root,'result.json'),JSON.stringify(result,null,2));
    onUpdate(result);
    return result;
  };
  let files=source;
  const used=new Set();
  for(let n=1;n<=3;n++) {
    if(signal?.aborted)return finish('cancelled','停止しました。');
    const dir=join(root,'attempt-'+n);
    await mkdir(dir,{mode:0o700});
    for(const [file,content] of Object.entries(files))await writeFile(join(dir,file),content);
    const started=Date.now();
    const attempt={number:n,source:digest(files[name]),stage:'build'};
    history.push(attempt);
    send('build',target+' のビルド中');
    const progress=phase=>{
      if(phase==='test'){attempt.stage='test';send('test','生成物をテスト中');}
    };
    try {
      const result=await adapters[target]({dir,spec,genre,run:command(dir,signal),blocked,progress,signal});
      if(signal?.aborted)return finish('cancelled','停止しました。');
      const artifact=resolve(dir,result.artifact);
      if(!artifact.startsWith(dir+sep)||attempt.stage!=='test')throw Error('missing test evidence');
      const meta=await lstat(artifact);
      if(meta.isDirectory()?!(await readdir(artifact)).length:(!meta.isFile()||!meta.size))throw Error('missing artifact');
      if(await readFile(join(dir,name),'utf8')!==files[name])throw Error('source changed');
      attempt.elapsedMs=Date.now()-started;
      attempt.stage='done';
      return finish('done',result.detail,{level:result.level||'runtime',artifact:'attempt-'+n+'/'+result.artifact});
    } catch(error) {
      if(signal?.aborted)return finish('cancelled','停止しました。');
      attempt.elapsedMs=Date.now()-started;
      const log=[error.message,error.stderr,error.stdout].filter(Boolean).join('\n').slice(-32000);
      await writeFile(join(dir,'diagnostic.txt'),log,{mode:0o600});
      attempt.diagnostic='attempt-'+n+'/diagnostic.txt';
      const evidence={version:2,target,genre,seed:spec.seed,pace:spec.pace,check:spec.test,
        step:attempt.stage,source:attempt.source,input:'../eve-game.json',
        failure:log.match(/EVE_[A-Z0-9_]+[^\n]{0,140}/)?.[0]||'see diagnostic.txt'};
      await writeFile(join(dir,'failure.json'),JSON.stringify(evidence,null,2),{mode:0o600});
      if(error instanceof Setup)return finish('blocked',error.message);
      if(error.code==='ENOENT'||error.code==='EACCES'||/license agreement|license.*not accepted|no such SDK|unable to find utility/i.test(log))
        return finish('blocked',missing[target]+' の導入と実行権限を確認してください。');
      const current=await readFile(join(dir,name),'utf8').catch(()=>'');
      // Chrome's stdout is a complete HTML snapshot, not a compiler diagnostic.
      const diagnostic=target==='youtube'?[error.message,error.stderr].filter(Boolean).join('\n'):log;
      let fix=repair(target,files,diagnostic);
      if(target==='youtube'&&/Teardown watchdog expired/i.test(diagnostic)){
        fix={files,label:'Chromeの終了エラーを検出し、新しいプロファイルで再実行'};
      }
      if(current!==files[name])fix={files,label:'欠落・変更されたソースを検証済みの定義から再生成'};
      if(!fix||used.has(fix.label)||n===3) {
        const stage=attempt.stage==='test'?'テスト':'ビルド';
        return finish('failed',stage+'が失敗しました。'+(n===3?'自動修正の上限です。':'安全に適用できる追加の修正はありません。')+'診断はPCの diagnostic.txt に保存しました。');
      }
      used.add(fix.label);
      attempt.repair=fix.label;
      files=fix.files;
      send('repair',fix.label);
    }
  }
  throw Error('unreachable');
}
