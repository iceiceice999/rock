// Transport substitute for CI only. The hardware test is shared.py --serial ... trial.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {runSignature} from '../../../../../../public/noah-shared-compute/pool-programs.mjs';

for(const disconnect of [false,true]){
  const p=spawn(process.execPath,[fileURLToPath(new URL('../shared.mjs',import.meta.url)),'trial'],{env:{}});
  let summary='', count=0;
  const exit=once(p,'exit');
  p.stderr.on('data',buf=>summary+=buf);
  for await(const line of createInterface({input:p.stdout})){
    const msg=JSON.parse(line);
    let result=201;
    if(msg.docs){
      count+=msg.docs.length;
      result=disconnect?null:runSignature({docs:msg.docs}).signatures;
    } else if(msg.done){
      assert.match(msg.done,/^[a-f0-9]{8} 192 156$/);
      result=true;
    } else assert.match(msg.ask,/^[a-f0-9]{8}$/);
    p.stdin.write(JSON.stringify(result)+'\n');
  }
  const [code]=await exit;
  assert.equal(code,disconnect?1:0,summary);
  assert.equal(count,disconnect?24:54);
  assert.equal(summary.includes('isolated contribution quorum'),!disconnect);
  if(disconnect) assert.match(summary,/USB unavailable/);
}
console.log('isolated pool and disconnect OK');
