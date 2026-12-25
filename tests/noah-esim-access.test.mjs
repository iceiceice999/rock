import assert from 'node:assert/strict';
import test from 'node:test';
import { createNoahSessionApi, noahEsimRequestScope } from '../lib/noah-esim-access.ts';
import { esimCloudRequestScope } from '../lib/esim-cloud-access.ts';
import { noahEsimAccessHref } from '../lib/noah-navigation.ts';
const request = (path, method = 'GET') => new Request(`https://avoado.si${path}`, { method });

void test('Noah eSIM scope grants only the explicit user workflow, never administration', () => {
  for (const [path, methods] of [
    ['/api/noah/shared-compute/pool', ['GET', 'POST']], ['/api/noah/session', ['GET', 'POST']], ['/api/noah/connect', ['GET', 'POST']],
    ['/api/noah/connect/id/tools', ['GET']], ['/api/noah/ask/id', ['GET', 'POST']],
    ['/api/noah/profile', ['GET', 'POST']], ['/api/noah/profile/documents', ['POST']],
    ['/api/noah/profile/documents/id', ['GET']], ['/api/noah/registration', ['GET', 'POST']],
    ['/api/noah/registration/browser', ['GET', 'POST']], ['/api/noah/data', ['GET', 'POST']],
    ['/api/noah/referral', ['GET', 'POST']],
  ]) for (const method of methods) assert.equal(esimCloudRequestScope(request(path, method)), 'noah');
  for (const path of ['/api/noah/shared-compute', '/api/noah/shared-compute/plan', '/api/os/access', '/api/noah/review', '/api/noah/publisher', '/api/noah/intake', '/api/noah/registration/worker', '/api/noah/session/other', '/api/esim/orders/id/cloud-access', '/api/noah/billing']) {
    for (const method of ['GET', 'POST', 'DELETE', 'PATCH']) assert.equal(noahEsimRequestScope(request(path, method)), null);
  }
  assert.equal(noahEsimRequestScope(request('/api/noah/session', 'DELETE')), null);
  assert.equal(noahEsimRequestScope(request('/api/noah/profile', 'DELETE')), null);
});

void test('session observation never exposes owner data or mistakes outages for a missing identity', async () => {
  for (const [authenticate, status, body] of [
    [async () => 'private-owner', 200, { connected: true }],
    [async () => { throw Error('UNAUTHORIZED'); }, 401, { connected: false, esimConfigured: false }],
    [async () => { throw Error('storage secrets must not escape'); }, 503, { error: 'CONNECTION_UNAVAILABLE' }],
  ]) {
    const api = createNoahSessionApi({ authenticate, esimConfigured: false });
    const response = await api(request('/api/noah/session'));
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), body);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal((await api(request('/api/noah/session', 'POST'))).status, 405);
  }
});

void test('Noah eSIM guidance preserves the Agent handoff and rejects unrelated destinations', () => {
  const destination = '/noah/ready/agent?id=agentboard';
  assert.equal(new URL(noahEsimAccessHref(destination), 'https://avoado.si').searchParams.get('returnTo'), destination);
  assert.equal(noahEsimAccessHref('https://evil.test/'), '/noah/esim?returnTo=%2Fnoah');
  assert.equal(noahEsimAccessHref('/noah/esim#conditions'), '/noah/esim');
});
