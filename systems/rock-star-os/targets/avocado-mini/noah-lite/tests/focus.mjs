import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {focus} from '../noah-focus.mjs';
const dir=await mkdtemp(join(tmpdir(),'test-mii-'));
try{
  const edit='ダークモードを追加して、残り時間を円形で表示して';
  assert.equal(await focus(dir,edit),null);
  assert.equal(await focus(dir,'青い海の画像を生成して'),null);
  const first=await focus(dir,'青い海を背景にした、集中時間を管理できるタイマーアプリを作って');
  assert.equal(first.minutes,25);
  assert.equal(await focus(dir,edit,false),null);
  const next=await focus(dir,edit);
  assert.equal(first.id,next.id);
  assert.equal(next.revision,2);
  assert.match(await readFile(next.path,'utf8'),/class="dark ring"/);
  assert.equal((await focus(dir,'１５分に変更して')).minutes,15);
  await assert.rejects(focus(dir,'200分に変更して'));
  await writeFile(join(dir,'Noah-Focus',first.id,'3','index.html'),'tamper');
  await assert.rejects(focus(dir,edit),/Previous version/);
  console.log('Noah focus tests passed');
}finally{await rm(dir,{recursive:true,force:true})}
