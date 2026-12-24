import assert from 'node:assert/strict';
import test from 'node:test';
import { replayTestEuicc } from '../toolkits/esim-bootstrap/euicc-replay.mjs';

const profile = { iccid: '0'.repeat(19), isdpAid: 'A0'.repeat(16), profileState: 'disabled', profileNickname: 'private' };
const trace = () => [[profile], [{...profile, profileState:'enabled'}], [profile], []];
const encode = lists => lists.map(data=>JSON.stringify({type:'lpa',payload:{code:0,data}})).join('\n');

void test('a single test card replays against the bootstrap fixture without exposing the original profile', async () => {
  assert.deepEqual(await replayTestEuicc(encode(trace())), {
    mode:'host-fixture-only',observed:['issued','enabled','disabled','deleted'],
    realEsimIssued:false,installProof:false,entitled:false,charged:false,
  });
});

void test('reject partial, reordered, substituted, multiple or failed records without reflecting input', async () => {
  const [first, active, disabled, end] = trace();
  for (const input of ['private', encode(trace()).replace('"code":0','"code":1'),
    encode([first,active,[{...profile,profileState:{toLowerCase:'x'}}],end]),
    encode([first, active, disabled]), encode([first, disabled, active, end]),
    encode([first,active,[{...profile,iccid:'1'.repeat(19)}],end]),
    encode([first,active,[{...profile,isdpAid:'AA'.repeat(16)}],end]),
    encode([first, active, disabled, disabled]), encode([first, active.concat(first), disabled, end])]) {
    await assert.rejects(replayTestEuicc(input), e=>!e.message.includes('private') && /試験用/.test(e.message));
  }
});
