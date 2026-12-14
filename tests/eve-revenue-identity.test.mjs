import test from 'node:test';
import assert from 'node:assert/strict';
import { revenueAccount } from '../lib/eve-revenue-identity.ts';

const request = new Request('https://host.test/api/noah/eve-revenue?for=avokado');
void test('verified account works without an Eye cookie and never takes device authority', async () => {
  const fixture = new Request(request, {headers:{'oai-authenticated-user-id':'verified'}});
  assert.equal(await revenueAccount(fixture), 'verified');
  assert.equal(await revenueAccount(request, async (req, options) => {
    assert.equal(req, request);
    assert.deepEqual(options, {allowDeviceSession:false, allowEsimCloudIdentity:false});
    return 'noah-browser:example';
  }), null);
});
void test('display mode is not identity and backend failures do not request another login', async () => {
  assert.equal(await revenueAccount(request, async () => { throw Error('UNAUTHORIZED'); }), null);
  await assert.rejects(revenueAccount(request, async () => { throw Error('AUTH_UNAVAILABLE'); }), /AUTH_UNAVAILABLE/);
});
