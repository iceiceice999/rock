import test from 'node:test';
import assert from 'node:assert/strict';
import { noahHomeFirstPage } from '../lib/noah-home-first-page.ts';

const pageFor = ownerScope => ({
  items: [{ id: ownerScope ?? 'anonymous', name: ownerScope ?? 'anonymous' }],
  total: 1,
  ownerScope,
  nextCursor: null,
});

void test('every cookie-backed identity is isolated from the shared anonymous first-page cache', async () => {
  const cookies = [];
  const api = async request => {
    const cookie = request.headers.get('cookie');
    cookies.push(cookie);
    const ownerScope = cookie ? `private:${cookie.split('=', 1)[0]}` : null;
    return Response.json(pageFor(ownerScope));
  };
  const input = cookie => ({ cookie, url: 'https://avoado.si/noah' });
  const deps = { api, now: () => 1 };

  const passwordOwner = await noahHomeFirstPage(input('rockstar_account_access=alice'), deps);
  const passkeyOwner = await noahHomeFirstPage(input('jennifer_access=bob'), deps);
  const esimOwner = await noahHomeFirstPage(input('rock_esim_access=carol'), deps);
  const anonymous = await noahHomeFirstPage(input(null), deps);
  const anonymousAgain = await noahHomeFirstPage(input(null), deps);

  assert.equal(passwordOwner?.page.ownerScope, 'private:rockstar_account_access');
  assert.equal(passkeyOwner?.page.ownerScope, 'private:jennifer_access');
  assert.equal(esimOwner?.page.ownerScope, 'private:rock_esim_access');
  assert.equal(anonymous?.page.ownerScope, null, 'an authenticated page must never seed the anonymous cache');
  assert.deepEqual(anonymousAgain, anonymous, 'only the cookie-free page may be reused');
  assert.deepEqual(cookies, [
    'rockstar_account_access=alice',
    'jennifer_access=bob',
    'rock_esim_access=carol',
    null,
  ]);
});
