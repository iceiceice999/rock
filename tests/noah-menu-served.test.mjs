// Noah のメニュー（components/noah-shell.tsx）の行き先が、公開の場所（avoado.si）で本当に開く事。
// 公開の画面は services/sky-web/main-page-policy.mjs の一覧に無いと 404 になる（2026-11-27、体調ノートを足した時に見つけた）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { withMiniSite } from '../services/sky-web/domain-router.mjs';
import { noahManagementGroups } from '../components/noah-management-groups.ts';
import { legacyStoreManagementHref, legacyWorkManagementHref, noahManagementHref, noahOwnerManagementItems, noahUsageHref, NOAH_USAGE_HREF } from '../lib/noah-management-routes.ts';

const shell = readFileSync(new URL('../components/noah-shell.tsx', import.meta.url), 'utf8');

void test('メニューの決まった行き先（/noah/…）は、全部、公開の場所で 200', () => {
  const fixed = [...shell.matchAll(/href: '(\/noah\/[^'?#]*)'/g)].map((match) => match[1]);
  assert.ok(!fixed.includes('/noah/goals/health'));
  assert.ok(fixed.length >= 1);
  for (const path of fixed) assert.equal(mainPageStatus(path), 200, path);
});

void test('the Home Ollama card opens model settings on the public site', async () => {
  const home = readFileSync(new URL('../components/sky-marketplace.tsx', import.meta.url), 'utf8');
  assert.ok(home.includes("selectedAi.id === 'ollama' ? '/noah/models'"));
  const app = withMiniSite({ fetch: request => new Response(new URL(request.url).pathname) }, () => assert.fail('unexpected proxy'));
  const response = await app.fetch(new Request('https://avoado.si/noah/models'));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '/noah/models');
  assert.equal(mainPageStatus('/noah/models/unknown'), 404);
});

void test('体調ノートの画面は公開終了し、下の知らない道は404を返す', () => {
  assert.equal(mainPageStatus('/noah/goals/health'), 410);
  assert.equal(mainPageStatus('/noah/goals/health/'), 410);
  assert.equal(mainPageStatus('/noah/goals'), 404, '目的型の一覧の画面はまだ無い');
  assert.equal(mainPageStatus('/noah/goals/unknown'), 404);
});


void test('every management menu destination reaches the app on the public hosts', async () => {
  const app = withMiniSite({ fetch: request => new Response(new URL(request.url).pathname) }, () => assert.fail('unexpected proxy'));
  for (const host of ['avoado.si', 'fixture.chatgpt.site']) {
    for (const { id, items } of noahManagementGroups) {
      const path = noahManagementHref(id);
      for (const href of [path, ...items.map(([view]) => noahManagementHref(id, view))]) {
        const response = await app.fetch(new Request(`https://${host}${href}`));
        assert.equal(response.status, 200, href);
        assert.equal(await response.text(), path);
      }
    }
    for (const path of ['/noah/manage', '/noah/manage/unknown', '/noah/manage/work/unknown']) {
      assert.equal((await app.fetch(new Request(`https://${host}${path}`))).status, 404, path);
    }
  }
});

void test('the default cloud entry points to allowances and preserves usage filters', () => {
  assert.equal(noahUsageHref(), NOAH_USAGE_HREF);
  assert.equal(noahUsageHref({ view: 'invalid', scope: 'publisher', agent: 'a/b', tag: ['one', 'two'] }),
    '/noah/manage/cloud?view=usage&scope=publisher&agent=a%2Fb&tag=one&tag=two#noah-allowances');
});

void test('old work links keep their filters and send activity to cloud management', () => {
  /** @type {[import('../lib/noah-page-routes.ts').NoahPageParams, string][]} */
  const cases = [
    [{}, '/noah/manage/cloud?view=usage#active-work'],
    [{view: 'activity', agent: 'a&b'}, '/noah/manage/cloud?view=usage&agent=a%26b#active-work'],
    [{view: 'invalid'}, '/noah/manage/cloud?view=usage#active-work'],
    [{view: 'revenue'}, '/noah/manage/cloud?view=revenue'],
    [{view: 'saved', tab: 'boards', board: 'a&b', tag: ['1','2']}, '/noah/manage/cloud?view=saved&tab=boards&board=a%26b&tag=1&tag=2'],
  ];
  for (const [input, expected] of cases) assert.equal(legacyWorkManagementHref(input), expected);
  assert.equal(mainPageStatus('/noah/manage/work'), 200);
});

void test('old store URLs open the owner profile and manage tabs while preserving activity and Eve', () => {
  assert.ok(noahManagementGroups.every(group => group.id !== 'store'));
  assert.equal(legacyStoreManagementHref({}), '/noah/manage/cloud?view=profile');
  for (const [view] of noahOwnerManagementItems) {
    assert.equal(legacyStoreManagementHref({ view }), '/noah/manage/cloud?view=' + view);
  }
  assert.equal(legacyStoreManagementHref({ view: 'activity' }), '/noah/manage/cloud?view=usage#active-work');
  const eveChat = '43896007-c469-4938-b054-5d7a94e48744';
  assert.equal(legacyStoreManagementHref({ view: 'engineering', eveChat, lang: 'en' }),
    '/noah/engineering?eveChat=' + eveChat + '&lang=en');
  assert.equal(legacyStoreManagementHref({ view: 'publish', agent: 'a&b' }), '/noah/manage/cloud?view=publish&agent=a%26b');
});
