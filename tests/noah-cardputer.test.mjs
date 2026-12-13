import test from 'node:test';
import assert from 'node:assert/strict';

void test('registration approval never sends field values and fails closed', async () => {
  const settings = {enabled:true,consented:true,globalAutofillConsent:true,cardputer:true,reviewFields:['email']};
  const calls = [];
  let action = 'ALLOW';
  globalThis.chrome = {
    storage: {local: {get: async () => ({settings:{...settings},vault:{email:'person@example.test', fullName:'Sample Name'}})},
      session: {get: async () => ({vault:{bankNumber:'0000123',passportNumber:'TS1234567'}})}},
    runtime: {sendNativeMessage:async (_,message) => {
      calls.push(message);
      if (action === 'offline') throw Error();
      if (action === 'disable') settings.enabled = false;
      return {nonce: action === 'stale' ? 'other' : message.nonce,allow:action!=='deny'};
    }}
  };
  const {planForm} = await import('../toolkits/noah-autofill-extension/src/engine.ts');
  const {isPageRegistration} = await import('../toolkits/noah-autofill-extension/src/page-registration.ts');
  const origin = 'https://demo.example';
  const fields = [{tag:'input',visible:true,type:'text',label:'口座番号',value:''}];
  assert.equal(isPageRegistration(fields),false);
  assert.equal(isPageRegistration(fields,true),true);
  const auto = () => planForm(origin,fields,'basic','auto',new Set(['fullName','email']));
  assert.deepEqual((await auto()).fills,[{index:0,value:'0000123'}]);
  assert.deepEqual(Object.keys(calls[0]).sort(),['field','host','nonce']);
  assert.equal(calls[0].field,'口座番号');
  for (action of ['deny','stale','offline']) assert.equal(await auto(),null);
  fields[0].label='氏名';
  assert.equal((await auto()).fills[0].value,'Sample Name');
  fields[0].label='メールアドレス';
  assert.equal(await auto(),null);
  action='ALLOW';
  assert.equal((await auto()).fills[0].value,'person@example.test');
  fields[0].label='氏名';
  fields[0].section='本人確認';
  action='disable';
  assert.equal(await auto(),null);
  assert.equal(calls.at(-1).field,'本人確認・氏名');
  assert.equal(new Set(calls.map(c=>c.nonce)).size,calls.length);
});
