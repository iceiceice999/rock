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

void test('YouTube polls recent video comments only, with quota before the request', async () => {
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

void test('YouTube does not call the API after the read or send quota is declined', async () => {
  const adapter = createYouTubeAdapter(async () => false);
  const fetch = async () => { assert.fail('a quota was required'); };
  assert.deepEqual(await adapter.poll(account, { fetch }, cutoff), []);
  assert.deepEqual(await adapter.send({ action: 'reply', account, event: parseYouTubeComments(list, account.accountId, cutoff)[0], text: 'fixture reply' }, { fetch }),
    { ok: false, status: 429, code: 'quota' });
});

void test('YouTube uses its separate comment scope and replies to the identified parent', async () => {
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

void test('YouTube reserves read quota for each page and treats Google quota errors as skipped sends', async () => {
  const charges = [];
  const adapter = createYouTubeAdapter(async ({ operation }) => {
    charges.push(operation);
    return charges.length < 3 || operation === 'send';
  });
  const pages = [];
  const events = await adapter.poll(account, { async fetch(input) {
    const page = new URL(input).searchParams.get('pageToken');
    pages.push(page);
    return Response.json({ nextPageToken: page ? 'third' : 'second', items: [comment('shared', recent)] });
  } }, cutoff);
  assert.deepEqual(pages, [null, 'second']);
  assert.deepEqual(events.map(event => event.targetRef), ['shared']);
  assert.deepEqual(charges, ['read', 'read', 'read']);
  assert.deepEqual(await adapter.send({ action: 'reply', account, event: events[0], text: 'fixture reply' }, {
    async fetch() { return Response.json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 }); },
  }), { ok: false, status: 429, code: 'quota' });
});
