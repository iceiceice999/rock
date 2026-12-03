// 会社のサイトに並べる小さな道具（/tools）。仕様: docs/services/eve-small-tools.md の 9 章。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { NOAH_TOOL_COPY } from '../lib/noah-small-tools.ts';
import {
  NOAH_TOOL_SITE_BASE, noahToolSiteFiles, noahToolSitePages, noahToolSiteReply, noahToolSiteResponse, noahToolSiteTools,
} from '../lib/noah-tool-site.ts';
import { SOURCES_MODULE, smallToolEngines, smallToolSourcesModule } from '../scripts/noah-small-tools.mjs';

const ORIGIN = 'https://example.test';
const page = (path) => noahToolSiteReply(path, ORIGIN);

void test('the copy of the tool sources the site reads is up to date', async () => {
  assert.equal(readFileSync(SOURCES_MODULE, 'utf8'), await smallToolSourcesModule(), 'run: node --experimental-strip-types scripts/noah-small-tools.mjs sources --write');
});

void test('every buildable tool is on the site, in Japanese and English', () => {
  const tools = noahToolSiteTools();
  assert.equal(tools.length, smallToolEngines().length, 'one tool per engine today');
  for (const tool of tools) {
    const ja = page(`/tools/${tool.id}`);
    const en = page(`/tools/${tool.id}/en`);
    assert.equal(ja.status, 200, tool.id);
    assert.equal(en.status, 200, tool.id);
    assert.match(ja.body, /<html lang="ja"/);
    assert.match(en.body, /<html lang="en"/);
    assert.ok(ja.body.includes(`<h1>${NOAH_TOOL_COPY[tool.id].name.ja}</h1>`), tool.id);
    assert.ok(en.body.includes(`<h1>${NOAH_TOOL_COPY[tool.id].name.en}</h1>`), tool.id);
    assert.equal((ja.body.match(/<h1>/g) ?? []).length, 1);
    assert.ok(!/noindex/.test(ja.body), 'tool pages are meant to be found by search');
    // 値段・買う行き先・販売者は、ページに焼き込まない。
    assert.ok(ja.body.includes('販売を始めるまでは、回数の上限なしで無料です。'));
    assert.ok(ja.body.includes('/tools/legal') && en.body.includes('/tools/en/legal'));
    assert.ok(!/buy\.stripe\.com|price_|sk_live|rk_live/.test(ja.body + en.body));
  }
  const hub = page('/tools').body;
  for (const tool of tools) assert.ok(hub.includes(`href="/tools/${tool.id}"`), tool.id);
  assert.ok(page('/tools/en').body.includes(`href="/tools/${tools[0].id}/en"`));
});

void test('the same page answers with or without the trailing slash; unknown and unsafe paths are 404', () => {
  const body = page('/tools/text-count').body;
  for (const same of ['/tools/text-count/', '/tools/text-count/index.html', '/tools/text%2Dcount']) assert.equal(page(same).body, body, same);
  assert.equal(page('/tools').body, page('/tools/').body);
  for (const bad of ['/tools/nope', '/tools/text-count/app/secret.js', '/tools/../etc/passwd', '/tools/text-count/../../x', '/tools/%2e%2e/x', '/tools/%zz', '/toolsx', '/tool', '/tools/text count', '/tools//text-count//app']) {
    assert.equal(page(bad).status, 404, bad);
  }
  assert.equal(page('/tools/text-count/app/app.js').contentType, 'text/javascript; charset=utf-8');
  assert.equal(page('/tools/text-count/app/style.css').contentType, 'text/css; charset=utf-8');
  assert.equal(page('/tools/text-count').contentType, 'text/html; charset=utf-8');
});

void test('every link and script on every page points at something the site serves', () => {
  const files = noahToolSiteFiles();
  let checked = 0;
  for (const [name, body] of files) {
    if (!name.endsWith('.html')) continue;
    for (const match of body.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const target = match[1].replace(/&amp;/g, '&');
      assert.ok(target.startsWith(`${NOAH_TOOL_SITE_BASE}`), `${name}: links must start at the site base (${target})`);
      assert.equal(page(target).status, 200, `${name} → ${target}`);
      checked += 1;
    }
  }
  assert.ok(checked > 300, `checked ${checked} links`);
});

void test('tools that only work as an extension do not load the tool on the page', () => {
  for (const tool of noahToolSiteTools()) {
    const body = page(`/tools/${tool.id}`).body;
    const hasApp = page(`/tools/${tool.id}/app/app.js`).status === 200;
    assert.equal(/<script type="module"/.test(body), hasApp, tool.id);
    assert.equal(body.includes('id="app"'), hasApp, tool.id);
  }
  assert.equal(page('/tools/text-count/app/app.js').status, 200);
  assert.equal(page('/tools/copy-link/app/app.js').status, 404);
});

void test('the page settings are read when the page opens, and stay free until sales are fully set', () => {
  const build = page('/tools/text-count/app/build.js').body;
  assert.match(build, /await fetch\("\/api\/tools\/config", \{ cache: 'no-store' \}\)/);
  assert.match(build, /paywall: Boolean\(selling\)/);
  assert.match(build, /"license": null/);
  assert.ok(!/devTab": true/.test(build));
  // 買う・支払いの後のページは、検索に出さない。販売者の表示は出す。
  assert.match(page('/tools/buy').body, /<meta name="robots" content="noindex">/);
  assert.match(page('/tools/thanks').body, /<meta name="robots" content="noindex">/);
  assert.ok(!/noindex/.test(page('/tools/legal').body));
  for (const flow of ['buy', 'thanks', 'legal']) assert.ok(page(`/tools/${flow}`).body.includes(`data-page="${flow}"`) && page(`/tools/${flow}`).body.includes('src="/tools/site.js"'));
});

void test('the sitemap lists every search page with the request origin, and nothing else', () => {
  const pages = noahToolSitePages();
  const sitemap = page('/tools/sitemap.xml');
  assert.equal(sitemap.contentType, 'application/xml; charset=utf-8');
  const locs = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.equal(locs.length, pages.length);
  // 一覧の中に、その場所がそのままある事を見る（文字の一部の照合にしない）。
  const listed = new Set(locs);
  assert.ok(listed.has('https://example.test/tools') && listed.has('https://example.test/tools/text-tools/en/t/zenkaku-to-hankaku'));
  assert.ok(!locs.some((loc) => /\/(buy|thanks)$/.test(loc)));
  for (const loc of locs) assert.equal(page(new URL(loc).pathname).status, 200, loc);
  assert.equal(new Set(locs).size, locs.length);
  assert.ok(pages.length >= 48, `pages: ${pages.length}`);
});

void test('the public page policy lets the tool pages through, and the route answers GET and HEAD', async () => {
  for (const path of ['/tools', '/tools/', '/tools/text-count', '/tools/text-count/en', '/tools/text-tools/t/zenkaku-to-hankaku', '/tools/legal']) assert.equal(mainPageStatus(path), 200, path);
  assert.equal(mainPageStatus('/toolsx'), 404, 'only the exact root is opened');
  assert.equal(mainPageStatus('/noah/teikibin'), 410, 'retired pages stay retired');
  const ok = noahToolSiteResponse(new Request('https://example.test/tools/text-count'));
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(ok.headers.get('cache-control'), 'public, max-age=300');
  assert.ok((await ok.text()).includes('文字数カウント'));
  const head = noahToolSiteResponse(new Request('https://example.test/tools/text-count', { method: 'HEAD' }));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const missing = noahToolSiteResponse(new Request('https://example.test/tools/nope'));
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('x-robots-tag'), 'noindex');
});
