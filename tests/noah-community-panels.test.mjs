import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  NOAH_COMMUNITY_NAV,
  noahCommunityTab,
  noahCommunityTabHref,
} from '../lib/noah-community.ts';

const root = 'https://avoado.si';
const file = path => new URL(`../${path}`, import.meta.url);

void test('the community hub owns the four panels and cannot open rooms from a view parameter', () => {
  const views = ['feed', 'projects', 'shots', 'creators'];
  for (const view of views) {
    const url = new URL(noahCommunityTabHref(view), root);
    assert.equal(url.pathname, '/noah/community');
    assert.equal(noahCommunityTab(url.searchParams.get('view')), view);
    assert.ok(NOAH_COMMUNITY_NAV.some(item => item.id === view));
  }
  for (const invalid of [null, '', 'room', 'rooms', 'originals', 'blogs', '../private']) {
    assert.equal(noahCommunityTab(invalid), 'community');
  }
  for (const view of [...views, 'originals']) {
    assert.equal(existsSync(file(`app/noah/community/${view}/page.tsx`)), false);
  }
  assert.equal(NOAH_COMMUNITY_NAV.some(item => item.id === 'originals'), false);
  assert.ok(NOAH_COMMUNITY_NAV.some(item => item.href === '/noah/community/rooms'));
});

void test('shared panel links retain project search and ordering without copying unrelated parameters', () => {
  const form = new FormData();
  form.set('q', '費用 & 月 + #1');
  form.set('order', 'latest');
  form.set('view', 'room');
  form.set('community', 'private');
  const projects = noahCommunityTabHref('projects', form);
  const creators = noahCommunityTabHref('creators', new URL(projects, root).searchParams);
  const params = new URL(creators, root).searchParams;
  assert.deepEqual(Object.fromEntries(params), {view: 'creators', q: '費用 & 月 + #1', order: 'latest'});
  assert.equal(noahCommunityTabHref('projects', params), projects);
  assert.equal(noahCommunityTabHref('community', new URLSearchParams('order=bad')), '/noah/community');
  assert.equal(new URL(noahCommunityTabHref('projects', new URLSearchParams({q: 'a'.repeat(500)})), root).searchParams.get('q').length, 200);
});

void test('creator stories live in the blog and empty categories have no public entry', () => {
  assert.equal(existsSync(file('app/noah/blog/creatorstories/page.tsx')), false);
  const blog = readFileSync(file('components/noah-editorial.tsx'), 'utf8');
  assert.match(blog, /noahArticlesInCategory\(category\.id\)/);
  assert.match(blog, /if \(!rows\.length\) return null/);
  assert.doesNotMatch(blog, /creatorStoriesOnly|emptyCategory/);
});
