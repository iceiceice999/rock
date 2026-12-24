import {poolApp} from '../../../../../../tests/fixtures/noah/compute-pool.mjs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';

const cleanup=[];
try {
  const pool=poolApp({after:fn=>cleanup.push(fn)},{newHostCanaries:0});
  const card=await pool.join('card'), a=await pool.join('a'), b=await pool.join('b');
  await pool.grant('card',10);
  await pool.grant('other',10);
  const id=crypto.randomUUID();
  const child=spawn(process.argv[2],[id,card.deviceId,card.deviceToken]);
  const done=once(child,'exit');
  let other;
  for await(const line of createInterface({input:child.stdout})){
    const body=JSON.parse(line);
    let answer;
    if(!body.action) answer=await pool.board('card',id);
    else if(body.action==='submit'){
      assert.equal(body.requestId,id);
      answer=await pool.ok('card',body);
      assert.equal(await a.work(),1);
      assert.equal(await b.work(),1);
    } else {
      if(body.action==='claim'){
        other=(await pool.request('other',[{docs:['Hello 海🌊','hello 海🌊','sea']}],
          'public-text-signature-v1')).requestId;
      }
      const response=await pool.wire(body);
      assert.equal(response.status,200);
      answer=response.data;
    }
    child.stdin.write(JSON.stringify(answer)+'\n');
  }
  assert.equal((await done)[0],0);
  assert.equal(await a.work(),1);
  assert.equal((await pool.board('other',other)).results[0].verifiedBy,'quorum');
  console.log('isolated direct API request and contribution OK');
} finally { for(const fn of cleanup.reverse()) fn(); }
