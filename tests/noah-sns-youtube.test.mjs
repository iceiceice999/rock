import assert from 'node:assert/strict';
import test from 'node:test';
import { createYouTubeAdapter, parseYouTubeComments, YOUTUBE_COMMENT_SCOPE } from '../lib/noah-sns-youtube.ts';

const comment = (id, when, author = 'guest-id', video = 'video-id') => ({
  snippet: { channelId: 'owner-id', videoId: video, topLevelComment: { id,
    snippet: { authorChannelId: { value: author }, publishedAt: when, textOriginal: 'fixture comment' } } },
});
const cutoff = Date.parse('2026-12-11T23:00:00Z');
const recent = '2026-12-11T23:05:00Z';
const list = { items: [comment('older', '2026-12-11T22:59:59Z'), comment('kept', recent),
  comment('self', recent, 'owner-id'), comment('community', recent, 'guest-id', '')] };
const account = { ownerId: 'fixture-owner', accountId: 'owner-id', token: { accessToken: 'fixture-access' } };

test('YouTube polls recent video comments only, with quota before the request', async () => {
  const operations = [];
  const adapter = createYouTubeAdapter(async ({ operation }) => { operations.push(operation); return true; });
  const events = await adapter.poll(account, { async fetch(input) {
    operations.push('request');
    const url = new URL(input);
    assert.equal(url.searchParams.get('allThreadsRelatedToChannelId'), account.accountId);
    assert.equal(url.searchParams.get('textFormat'), 'plainText');
    return Response.json(list);
  } }, cutoff);
  assert.deepEqual(operations, ['read', 'request']);
  assert.deepEqual(events.map(event => event.targetRef), ['kept']);
});

test('YouTube does not call the API after the read or send quota is declined', async () => {
  const adapter = createYouTubeAdapter(async () => false);
  const fetch = async () => { assert.fail('a quota was required'); };
  assert.deepEqual(await adapter.poll(account, { fetch }, cutoff), []);
  assert.deepEqual(await adapter.send({ action: 'reply', account, event: parseYouTubeComments(list, account.accountId, cutoff)[0], text: 'fixture reply' }, { fetch }),
    { ok: false, status: 429, code: 'quota' });
});

test('YouTube uses its separate comment scope and replies to the identified parent', async () => {
  const adapter = createYouTubeAdapter(async () => true);
  const authorize = new URL(adapter.connectUrl('fixture-state', { NOAH_GOOGLE_CLIENT_ID: 'fixture-client' }, 'https://example.test/callback'));
  assert.equal(authorize.searchParams.get('scope'), YOUTUBE_COMMENT_SCOPE);
  assert.equal(authorize.searchParams.get('access_type'), 'offline');
  const event = parseYouTubeComments(list, account.accountId, cutoff)[0];
  const response = await adapter.send({ action: 'reply', account, event, text: 'fixture reply' }, { async fetch(url, init) {
    assert.match(url, /\/comments\?part=snippet$/u);
    assert.deepEqual(JSON.parse(init.body), { snippet: { textOriginal: 'fixture reply', parentId: 'kept' } });
    return Response.json({ id: 'reply-id' });
  } });
  assert.deepEqual(response, { ok: true, externalId: 'reply-id' });
});
