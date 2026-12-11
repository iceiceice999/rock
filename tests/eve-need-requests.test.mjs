import test from 'node:test';
import assert from 'node:assert/strict';
import { createEveNeedRequestsApi, eveNeedPerson } from '../lib/eve-need-requests.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

class Bucket {
  constructor() { this.textValue = null; this.etag = '0'; }
  async get() { return this.textValue === null ? null : { etag: this.etag, text: async () => this.textValue }; }
  async put(_key, value, options) {
    if (options.onlyIf.etagDoesNotMatch && this.textValue !== null) return null;
    if (options.onlyIf.etagMatches && options.onlyIf.etagMatches !== this.etag) return null;
    this.textValue = value; this.etag = String(Number(this.etag) + 1); return { ok: true };
  }
}

const req = async (bucket, method, body, owner = 'alice') => {
  const scope = await ownerScopeFor(owner);
  const options = { method, headers: { Origin: 'https://avoado.si', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope } };
  if (body) options.body = JSON.stringify(body);
  return createEveNeedRequestsApi({ bucket, authenticate: async () => owner, now: () => Date.parse('2026-12-12T12:00:00Z') })(new Request('https://avoado.si/api/eve/need-requests', options));
};

void test('本人が押した頼みだけを受け、GETにpersonや本人の印を返さない', async () => {
  const bucket = new Bucket();
  const response = await req(bucket, 'POST', { signature: ['献立'], brief: '献立を決めたい', sensitive: false, missing: ['gather'] });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.recorded, true);
  assert.equal(JSON.stringify(body).includes(await eveNeedPerson('alice')), false);
  assert.equal(JSON.stringify(body).includes('person'), false);
  const second = await req(bucket, 'GET');
  const view = await second.json();
  assert.equal(view.requests.length, 1);
  assert.equal(Object.hasOwn(view.requests[0], 'person'), false);
});
void test('異常な項目とcross-siteは拒否する', async () => {
  const bucket = new Bucket();
  const bad = await req(bucket, 'POST', { signature: ['x'], brief: 'x', sensitive: false, text: 'raw' });
  assert.equal(bad.status, 400);
  const scope = await ownerScopeFor('alice');
  const cross = await createEveNeedRequestsApi({ bucket, authenticate: async () => 'alice' })(new Request('https://avoado.si/api/eve/need-requests', {
    method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify({ signature: ['x'], brief: 'x', sensitive: false }),
  }));
  assert.equal(cross.status, 403);
});
