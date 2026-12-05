import assert from 'node:assert/strict';
import test from 'node:test';
import { createNoahProfileSharing } from '../lib/noah-profile-sharing.ts';
import { createNoahProfileSharingApi } from '../lib/noah-profile-sharing-api.ts';
import { profileAgentCharacterId, profileAgentCharacterVideo, profilePublishedAgents } from '../lib/noah-profile-agent-view.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

function bucketFixture() {
  const records = new Map();
  return {
    get: async key => records.get(key) ?? null,
    put: async (key, value, { onlyIf }) => {
      const previous = records.get(key);
      if ((onlyIf.etagDoesNotMatch && previous) || (onlyIf.etagMatches && previous?.etag !== onlyIf.etagMatches)) return null;
      const object = { etag: crypto.randomUUID(), text: async () => value, json: async () => JSON.parse(value) };
      records.set(key, object);
      return object;
    },
    delete: async key => records.delete(key),
  };
}

void test('shared profile opens by opaque link, checks the current revision and stops opening after revocation', async () => {
  const sharing = createNoahProfileSharing(bucketFixture());
  assert.deepEqual(await sharing.status('owner-a'), { revision: 0, href: null });
  const attempts = await Promise.allSettled(['A', 'B'].map(displayName => sharing.update('owner-a', 0, { displayName })));
  const [opened] = attempts.filter(result => result.status === 'fulfilled');
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
  const slug = opened.value.href.split('/').at(-1);
  assert.equal((await sharing.readPublic(slug)).owner, 'owner-a');
  assert.equal((await sharing.status('owner-b')).href, null);
  await assert.rejects(sharing.update('owner-a', 0, null), { status: 409 });
  await sharing.update('owner-a', 1, null);
  assert.equal(await sharing.readPublic(slug), null);
  assert.equal((await sharing.update('owner-a', 2, { displayName: 'A' })).href, opened.value.href);
});

void test('publishing copies the confirmed display identity only', async () => {
  const sharing = createNoahProfileSharing(bucketFixture());
  const api = createNoahProfileSharingApi({ authenticate: async () => 'owner-a', sharing,
    loadProfile: async () => ({ revision: 4, fields: { displayName: 'Public name', name: 'Private name', email: 'private@example.test' }, avatar: 'sample-jpeg' }),
  });
  const origin = 'https://avoado.si';
  const ownerScope = await ownerScopeFor('owner-a');
  const save = (profileRevision, scope = ownerScope, requestOrigin = origin) => api(new Request(`${origin}/api/noah/profile/share`, {
    method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope },
    body: JSON.stringify({ action: 'publish', revision: 0, profileRevision }),
  }));
  assert.equal((await save(4, await ownerScopeFor('owner-b'))).status, 409);
  assert.equal((await save(4, ownerScope, 'https://another.example')).status, 403);
  assert.equal((await save(3)).status, 409);
  const response = await save(4);
  assert.equal(response.status, 200);
  const { href } = await response.json();
  assert.deepEqual((await sharing.readPublic(href.split('/').at(-1))).card, { displayName: 'Public name', avatar: 'sample-jpeg' });
});

void test('profile cards show distinct published agent packages and point to their public detail', () => {
  const agent = { installable: true, publishedAt: 10, packageKey: 'agent@2', manifest: { id: 'test-agent', name: 'Agent', summary: 'Example', fund: { tags: ['Agent'] } } };
  const result = profilePublishedAgents([agent, { ...agent, packageKey: 'agent@1' },
    { ...agent, installable: false, manifest: { ...agent.manifest, id: 'private-agent' } },
    { ...agent, manifest: { id: 'tool-only', name: 'Tool' } }]);
  assert.deepEqual(result.map(({ id, href }) => ({ id, href })), [{ id: 'test-agent', href: '/noah?package=agent%402' }]);
});

void test('profile characters keep the same identity across uploads, publication and Eve', () => {
  const id = 'ffee0033-4321-4000-8000-123456789012';
  const published = { id: 'dev.noah-abcdef1234567890.agent-' + id };
  const eve = { id: 'eve-' + id, characterId: id };
  const video = { url: '/noah/characters/example.mp4', gif: '/noah/characters/example.gif' };
  const library = new Map([[id, video]]);
  assert.equal(profileAgentCharacterId(published), id);
  assert.equal(profileAgentCharacterId(eve), id);
  assert.equal(profileAgentCharacterVideo(published, library), video);
  assert.equal(profileAgentCharacterVideo(eve, library), video);
  assert.equal(profileAgentCharacterVideo({ ...published, cover: {type:'image/webp', url:'/cover.webp'} }, library), undefined);
  assert.equal(profileAgentCharacterVideo(published, new Map()), undefined);
});
