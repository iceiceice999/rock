import test from 'node:test';
import assert from 'node:assert/strict';
import { previewMetadata, profilePreview } from '../lib/noah-social-preview.ts';
import { noahLinkPageMetadata } from '../lib/noah-link-page-view.ts';

void test('links have distinct absolute OG identities and share the same large image with X', () => {
  const urls = new Set();
  for (const kind of ['profile', 'handle', 'package', 'project', 'catalog']) {
    const id = '日本語+a&b';
    const meta = previewMetadata(kind, id, '/noah?package=a', '作品', '要約');
    assert.equal(meta.openGraph.url, 'https://avoado.si/noah?package=a');
    assert.equal(meta.twitter.card, 'summary_large_image');
    assert.deepEqual(meta.twitter.images, meta.openGraph.images);
    const image = new URL(meta.twitter.images[0].url);
    assert.equal(image.searchParams.get('id'), id);
    assert.equal(image.searchParams.get('kind'), kind);
    urls.add(image.href);
  }
  assert.equal(urls.size, 5);
});

void test('profile projects only public text and retains search opt-out', () => {
  const profile = { displayName: '葵', agents: [{ name: '旅行ノート' }], owner: 'secret', avatar: 'secret', links: ['secret'] };
  const card = profilePreview(profile);
  assert.equal(card.summary, '旅行ノート');
  assert.ok(!JSON.stringify(card).includes('secret'));
  const meta = noahLinkPageMetadata({ ...profile, handle: 'aoi', bio: '旅の記録', indexable: false });
  assert.equal(meta.openGraph.url, 'https://avoado.si/u/aoi');
  assert.equal(meta.robots.index, false);
  assert.ok(!JSON.stringify(meta).includes('secret'));
});
