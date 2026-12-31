// Eve Game runner. No network listeners except the loopback port. No remote command input.
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gameServer } from './server.mjs';
import { inputFromManifest, executeGame } from './core.mjs';
import { ios } from './ios.mjs';
import { android } from './android.mjs';
import { roblox } from './roblox.mjs';
import { steam } from './steam.mjs';
import { youtube } from './youtube.mjs';
import { switchBuild } from './switch.mjs';

const outputRoot=resolve('Eve-Builds');
const adapters={ios,android,roblox,steam,youtube,switch:switchBuild};
async function main() {
  if(Number(process.versions.node.split('.')[0])<22)throw Error('Node.js 22以降が必要です。');
  if(process.argv[2]==='--build') {
    const file=process.argv[3];
    if(!file||!(await stat(file)).isFile()||(await stat(file)).size>65536)throw Error('ゲーム定義を確認してください。');
    const input=inputFromManifest(JSON.parse(await readFile(file,'utf8')));
    const result=await executeGame(input,{adapters,outputRoot,onUpdate:s=>console.log(s.phase,s.detail)});
    console.log(result.folder,result.artifact||'');
    if(result.phase!=='done')process.exitCode=result.phase==='blocked'?2:1;
    return;
  }
  let code,ready=false;
  const server=gameServer({outputRoot,adapters,issue:value=>{
    code=value;
    if(ready)console.log('新しい接続コード（10分）',code);
  }});
  function show(){
    console.log('Eve ゲーム開発  |  https://avoado.si だけから接続できます。');
    console.log('保存先',outputRoot);
    console.log('接続コード（10分）',code);
    console.log('制作画面で一度入力します。接続は30分間です。終了は Ctrl+C。');
  }
  server.on('error',()=>{console.error('ポート48329を使用できません。起動済みのEveビルド用プログラムをご確認ください。');process.exitCode=1});
  server.listen(48329,'127.0.0.1',()=>{ready=true;show()});
  const shutdown=()=>{
    server.close();
    server.closeAllConnections();
  };
  process.once('SIGINT',shutdown);
  process.once('SIGTERM',shutdown);
}
void main().catch(error=>{console.error('Eve:',error.message);process.exitCode=1});
