import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  MAIN_DISCOVERY_PATHS,
  NOAH_PUBLIC_ARTICLE_PATHS,
  NOAH_PUBLIC_COMMUNITY_PATHS,
  NOAH_PUBLIC_EDITORIAL_PATHS,
  NOAH_PUBLIC_GUIDE_PATHS,
  mainPageStatus,
} from '../services/sky-web/main-page-policy.mjs';
import { withMiniSite } from '../services/sky-web/domain-router.mjs';

const app = withMiniSite({
  fetch(request) { return new Response(new URL(request.url).pathname); },
}, () => assert.fail('Noah public documents must not reach a different product host'));

void test('the four guides and every fixed community, blog and contest route dispatch on the public host', async () => {
  assert.deepEqual(NOAH_PUBLIC_GUIDE_PATHS, [
    '/noah/guides/eve-workshop',
    '/noah/guides/claude-mcp',
    '/noah/guides/agent-gif',
    '/noah/guides/how-to-use-noah',
  ]);
  assert.ok(NOAH_PUBLIC_COMMUNITY_PATHS.includes('/noah/community/rooms'));
  assert.ok(NOAH_PUBLIC_EDITORIAL_PATHS.includes('/noah/learn'));
  assert.ok(NOAH_PUBLIC_EDITORIAL_PATHS.includes('/noah/blog/creatorstories'));
  for (const path of NOAH_PUBLIC_EDITORIAL_PATHS) {
    assert.equal(mainPageStatus(path), 200, path);
    assert.equal(existsSync(new URL(`../app${path}/page.tsx`, import.meta.url)), true, `${path} needs a real Next page`);
    const response = await app.fetch(new Request(`https://avoado.si${path}`));
    assert.equal(response.status, 200, path);
    assert.equal(await response.text(), path);
  }
});

void test('dynamic Room, article and contest pages own record validation and return notFound', () => {
  for (const path of [
    '../app/noah/community/rooms/[slug]/page.tsx',
    '../app/noah/blog/[slug]/page.tsx',
    '../app/noah/contests/[slug]/page.tsx',
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.match(source, /notFound\(\)/, path);
  }
  const article = readFileSync(new URL('../app/noah/blog/[slug]/page.tsx', import.meta.url), 'utf8');
  assert.match(article, /noahArticle\(/);
  const contest = readFileSync(new URL('../app/noah/contests/[slug]/page.tsx', import.meta.url), 'utf8');
  assert.match(contest, /noahContest\(/);
});

void test('only bounded public-record namespaces pass the edge; record pages still own visibility and notFound', async () => {
  const records = [
    '/noah/community/rooms/11111111-1111-4111-8111-111111111111',
    '/noah/blog/first-agent',
    '/noah/contests/five-second-demo',
  ];
  for (const path of records) {
    assert.equal(mainPageStatus(path), 200, path);
    assert.equal((await app.fetch(new Request(`https://avoado.si${path}`))).status, 200, path);
  }
  for (const path of [
    '/noah/community/rooms/private/notes',
    '/noah/community/rooms/agent-builders',
    '/noah/community/rooms/UPPERCASE',
    '/noah/blog/draft/preview',
    '/noah/blog/-invalid',
    '/noah/contests/withdrawn/entry',
    `/noah/blog/${'a'.repeat(101)}`,
  ]) {
    assert.equal(mainPageStatus(path), 404, path);
    assert.equal((await app.fetch(new Request(`https://avoado.si${path}`))).status, 404, path);
  }
});

void test('the retired CowAgent guide stays gone and unknown guide names never become aliases', async () => {
  for (const path of ['/noah/guides/cowagent-mac', '/noah/guides/cowagent-mac/']) {
    const response = await app.fetch(new Request(`https://avoado.si${path}`));
    assert.equal(response.status, 410, path);
    assert.equal(response.headers.get('location'), null);
  }
  for (const path of ['/noah/guides', '/noah/guides/unknown', '/noah/community/private']) {
    assert.equal((await app.fetch(new Request(`https://avoado.si${path}`))).status, 404, path);
  }
});

void test('the public sitemap exposes hubs and verified fixed guides, not retired or management documents', () => {
  for (const path of ['/noah/learn', '/noah/community', '/noah/blog', '/noah/contests', ...NOAH_PUBLIC_GUIDE_PATHS]) {
    assert.ok(MAIN_DISCOVERY_PATHS.includes(path), path);
  }
  assert.ok(!MAIN_DISCOVERY_PATHS.includes('/noah/guides/cowagent-mac'));
  assert.ok(!MAIN_DISCOVERY_PATHS.includes('/noah/community/feed'));
  const editorial = JSON.parse(readFileSync(new URL('../data/noah-editorial/articles.json', import.meta.url), 'utf8'));
  const published = editorial.articles.filter(article => article.status === 'published' && article.publishedAt <= '2026-12-05')
    .map(article => `/noah/blog/${article.slug}`);
  assert.deepEqual(new Set(NOAH_PUBLIC_ARTICLE_PATHS), new Set(published));
  for (const path of published) assert.ok(MAIN_DISCOVERY_PATHS.includes(path), path);
});

void test('the shared shell keeps canonical navigation, search, account language and mobile saved access', () => {
  const shell = readFileSync(new URL('../components/noah-shell.tsx', import.meta.url), 'utf8');
  assert.match(shell, /<Link href="\/noah\/learn"/);
  for (const href of ['/noah/community', '/noah/blog']) assert.ok(shell.includes(`href: '${href}'`), href);
  assert.doesNotMatch(shell, /href: '\/noah\/contests'/);
  const eve = readFileSync(new URL('../components/noah-engineering.tsx', import.meta.url), 'utf8');
  assert.match(eve, /<Link[^>]+href="\/noah\/contests">/);
  assert.match(shell, /<NoahGlobalSearch\s*\/>/);
  assert.match(shell, /requestNoahGlobalSearch\(\)/);
  assert.doesNotMatch(shell, /type="search"/);
  assert.match(shell, /<NoahAccountMenu/);
  assert.match(shell, /className=\{styles\.mobileHomeNav\}/);
  assert.match(shell, /<Bookmark[^>]+\/>/);
  const account = readFileSync(new URL('../components/noah-account-menu.tsx', import.meta.url), 'utf8');
  assert.match(account, /<NoahLanguageSelect/);
  const css = readFileSync(new URL('../components/noah-service-shell.module.css', import.meta.url), 'utf8');
  assert.match(css, /\.publicPrimaryNav/);
  assert.match(css, /calc\(\(100vw - 1152px\) \/ 2\)/);
});

void test('Learn owns the former storefront and renders it independently of catalog success', () => {
  const page = readFileSync(new URL('../app/noah/learn/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /section="learn"/);
  assert.match(page, /title: '学ぶ — Noah'/);
  const home = readFileSync(new URL('../components/noah-pin-home.tsx', import.meta.url), 'utf8');
  const branch = home.slice(home.indexOf('if (learn)'), home.indexOf('return <><span id="timeline"'));
  assert.match(branch, /<h1[^>]+>\{t\('学ぶ'\)\}<\/h1>/);
  assert.match(branch, /<NoahStorefront cards=\{items\}/);
  assert.ok(branch.indexOf('<NoahStorefront') < branch.indexOf('!current'), 'the Learn content renders before catalog status');
  assert.doesNotMatch(home.slice(home.indexOf('return <><span id="timeline"')), /<NoahStorefront/);
  const homeController = readFileSync(new URL('../components/noah-home.tsx', import.meta.url), 'utf8');
  assert.match(homeController, /params\.has\('wish'\) \|\| params\.has\('helper'\)/);
  assert.match(homeController, /!legacyWish \? noahHomeView\(params\) : undefined/);
});
