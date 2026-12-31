import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { projectZip } from '../../lib/eve-game-package.ts';
import { previewGame } from '../../lib/eve-game-preview.ts';

const sdk='https://www.youtube.com/game_api/v1';
export const sdkStart=`if(typeof ytgame!=='undefined'&&ytgame.game){
  ytgame.game.firstFrameReady();
  ytgame.game.gameReady();
  document.documentElement.dataset.sdkReady="true";
}`;
export const guardedStart='try { '+sdkStart+' } catch { document.documentElement.dataset.sdkReady="false" }';
export function playablesPage(genre,spec,guard=false) {
  return previewGame(genre,spec)
    .replace("script-src 'unsafe-inline'", "script-src 'unsafe-inline' " + sdk)
    .replace('<title>', '<script src="'+sdk+'"></script><title>')
    .replace('/*EVE_READY*/',guard?guardedStart:sdkStart);
}

export async function youtube({dir,spec,genre,run,progress}) {
  const html = await readFile(join(dir,'index.html'),'utf8');
  // Only the two exact pages built by this version may enter the package or browser.
  const guarded=html===playablesPage(genre,spec,true);
  if(!guarded&&html!==playablesPage(genre,spec))throw Error('Unexpected Playables page');
  const zip = new Uint8Array(await projectZip({'index.html':html}).arrayBuffer());
  await writeFile(join(dir,'Playables.zip'),zip);
  progress('test');
  const saved = await readFile(join(dir,'Playables.zip'));
  // Read back the store-mode ZIP member. Exercise that page with the same deterministic controls.
  if (saved.readUInt32LE(0)!==0x04034b50 || saved.readUInt16LE(8)!==0 || saved.subarray(30,40).toString()!=='index.html' ||
    saved.subarray(40,40+saved.readUInt32LE(18)).toString()!==html) throw Error('Playables archive error');
  const id = randomUUID();
  const harness = previewGame(genre,spec,id).split('/*EVE_TEST*/')[1].split('</script>')[0];
  const observe = '<script>window.addEventListener("error",e=>{if(/ytgame/i.test(e.message)) document.documentElement.dataset.sdkError="true"})</script>';
  const listener = `<script>window.addEventListener("message", e => {
    if(e.source===window && e.data?.eveTest==="${id}" && e.data.ok)document.documentElement.dataset.evePassed="true"
  });${harness}</script>`;
  const driver = join(dir,'playtest.html');
  // The distributable keeps the SDK URL. This probe stays offline and checks
  // just the two integration calls, in order, against a local test double.
  const stub='<script>const calls=[];const ytgame={game:{firstFrameReady:()=>calls.push(1),gameReady:()=>calls.push(2)}}</script>';
  // Construct a network-free document from the canonical source. The parsed
  // archive member above is byte-for-byte identical to the matching export.
  const offline=previewGame(genre,spec)
    .replace('/*EVE_READY*/',guarded?guardedStart:sdkStart)
    .replace('<title>',stub+observe+'<title>').replace('</html>',listener+
      '<script>if(calls.join(",")==="1,2")document.documentElement.dataset.eveNotifications="ordered"</script></html>');
  if(/<script\b[^>]*\bsrc\s*=/iu.test(offline)||!offline.includes("script-src 'unsafe-inline'"))throw Error('EVE_SDK_INIT');
  await writeFile(driver,offline);
  const chrome = process.env.EVE_CHROME || (process.platform==='darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : process.platform==='win32' ? join(process.env.ProgramFiles || 'C:\\Program Files','Google','Chrome','Application','chrome.exe')
      : existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : 'google-chrome');
  const {stdout} = await run(chrome,['--headless=new','--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking','--no-first-run',
    '--disable-extensions','--disable-sync','--no-default-browser-check','--user-data-dir='+join(dir,'test-profile'),
    '--virtual-time-budget=3000','--dump-dom',pathToFileURL(driver).href],{timeout:60000});
  if (!/<html[^>]*data-eve-passed="true"/i.test(stdout)) {
    if(/<html[^>]*data-sdk-error="true"/i.test(stdout))throw Error('EVE_SDK_INIT');
    throw Error('EVE_WEB_PLAYTEST');
  }
  if (!/<html[^>]*data-eve-notifications="ordered"/i.test(stdout)) throw Error('EVE_SDK_INIT');
  return {artifact:'Playables.zip',level:'logic',detail:'Playables ZIPを作成。Chromeで操作・クリア・再開と起動通知の順序をオフラインで確認しました。公式SDKへの接続とYouTube内の動作は未確認です。'};
}
