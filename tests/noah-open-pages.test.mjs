import test from 'node:test';
import assert from 'node:assert/strict';
import { noahOpensBeforeSession } from '../lib/noah-open-pages.ts';

// 保存先を待たずに描く頁（docs/noah/spec-251-first-result.md の 2.1）。
const opens = href => { const url = new URL(href, 'https://avoado.si'); return noahOpensBeforeSession(url.pathname, url.searchParams); };

void test('read-only pages open before the browser workspace exists', () => {
  for (const href of ['/noah', '/noah/', '/noah?q=献立', '/noah?view=discover', '/noah?helper=menu', '/noah?collectionTopic=life',
    '/noah/learn', '/noah/pain', '/noah/deep', '/noah/deep/', '/noah/help', '/noah/terms',
    '/noah/guides/how-to-use-noah', '/noah/guides/agent-gif', '/noah/blog', '/noah/blog/creatorstories', '/noah/blog/some-article',
    '/noah/discover/agent?id=project-' + 'a'.repeat(64), '/noah/ready/agent?id=x']) assert.equal(opens(href), true, href);
});

void test('buying, combining and personal pages keep waiting for the workspace', () => {
  for (const href of ['/noah/manage/cloud', '/noah/saved', '/noah/engineering', '/noah/profile', '/noah/account',
    '/noah?package=x', '/noah?model=m', '/noah?pack=revenue', '/noah?revenueAgent=r', '/noah?tab=tools',
    '/noah/guides', '/noah/terms/compute-sharing', '/noah/learning', '/noah/deeper', '/noah/blogs', '/noah/activity', '/noah/preferences',
    '/os', '/']) assert.equal(opens(href), false, href);
});

void test('short addresses are judged by the page they open, like the shell', () => {
  assert.equal(opens('/gemini'), true, '/gemini is the home');
  assert.equal(opens('/gemini?package=x'), false, 'the home with a package still waits');
  assert.equal(opens('/pisces'), true, '/pisces is the help page');
  assert.equal(opens('/aries'), false, '/aries is the profile');
  assert.equal(opens('/leo'), false, '/leo is the saved agents');
  assert.equal(opens('/taurus'), false);
});
