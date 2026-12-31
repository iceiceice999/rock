// Eve Game runner. No network listeners except the loopback port. No remote command input.
import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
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
async function readManifest(file) {
  const invalid='ゲーム定義を確認してください。';
  if(!file)throw Error(invalid);
  const handle=await open(file,constants.O_RDONLY | (constants.O_NONBLOCK??0));
  try {
    const meta=await handle.stat();
    if(!meta.isFile()||meta.size<1||meta.size>65536)throw Error(invalid);
    const bytes=Buffer.alloc(meta.size+1);
    let length=0;
    while(length<bytes.length){
      const {bytesRead}=await handle.read(bytes,length,bytes.length-length,length);
      if(!bytesRead)break;
      length+=bytesRead;
    }
    if(length!==meta.size)throw Error(invalid);
    return inputFromManifest(JSON.parse(bytes.toString('utf8',0,length)));
  } finally {
    await handle.close();
  }
}
async function main() {
  if(Number(process.versions.node.split('.')[0])<22)throw Error('Node.js 22以降が必要です。');
  if(process.argv[2]==='--build') {
    const input=await readManifest(process.argv[3]);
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
