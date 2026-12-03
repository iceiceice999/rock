import test from 'node:test';
import assert from 'node:assert/strict';
import { withMiniSite, listedAgentLocations } from '../services/sky-web/domain-router.mjs';
import { MAIN_DISCOVERY_PATHS } from '../services/sky-web/main-page-policy.mjs';

const app = () => withMiniSite({ fetch() { assert.fail('sitemap should not reach the app'); } }, () => assert.fail('sitemap should not reach the upstream'));
const database = (rows, seen = []) => ({ prepare(sql) { seen.push(sql); return { async all() { if (rows instanceof Error) throw rows; return { results: rows }; } }; } });

// 2026-12-04 の本番のサイトマップは 5 ページだけで、掲載中の Agent のページが 1 つも入っていなかった。
void test('the sitemap lists each listed Agent page after the fixed pages, with the same public condition as the list', async () => {
  const seen = [];
  const env = { NOAH_INTAKE_PUBLIC: 'true', DB: database([{ id: 'mcp-registry:ai.genframe/genframe' }, { id: "mcp-registry:io.a&b/c'd" }, { id: 7 }, { id: 'x' }, { id: 'bad\nid' }], seen) };
  for (const path of ['/sitemap.xml', '/noah/sitemap.xml']) {
    const response = await app().fetch(new Request('https://avoado.si' + path), env);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^application\/xml/);
    const xml = await response.text();
    for (const page of MAIN_DISCOVERY_PATHS) assert.ok(xml.includes(`<loc>https://avoado.si${page}</loc>`), page);
    assert.ok(xml.includes('<loc>https://avoado.si/noah/ready/agent?id=mcp-registry%3Aai.genframe%2Fgenframe</loc>'));
    assert.ok(xml.includes('<loc>https://avoado.si/noah/ready/agent?id=mcp-registry%3Aio.a%26b%2Fc%27d</loc>'), 'IDs are encoded; nothing can close the XML');
    assert.equal(xml.match(/<url>/g).length, MAIN_DISCOVERY_PATHS.length + 2, 'non-string, too short and control-character IDs are left out');
    for (const [, location] of xml.matchAll(/<loc>([\s\S]*?)<\/loc>/g)) assert.match(location, /^https:\/\/avoado\.si\/[^<>&'"\s]*$/, 'no raw markup inside a location');
  }
  assert.match(seen[0], /listed=1 AND level>=1 AND withdrawn_at IS NULL AND hidden_at IS NULL/);
  assert.match(seen[0], /LIMIT 5000/);
});

void test('without a public list, without a database, or when the read fails, the sitemap keeps the fixed pages only', async () => {
  for (const env of [undefined, {}, { NOAH_INTAKE_PUBLIC: 'true' }, { NOAH_INTAKE_PUBLIC: 'false', DB: database([{ id: 'mcp-registry:a/b' }]) },
    { NOAH_INTAKE_PUBLIC: 'true', DB: database(Error('down')) }, { NOAH_INTAKE_PUBLIC: 'true', DB: database(null) }]) {
    assert.deepEqual(await listedAgentLocations(env), []);
    const xml = await (await app().fetch(new Request('https://avoado.si/sitemap.xml'), env)).text();
    assert.equal(xml.match(/<url>/g).length, MAIN_DISCOVERY_PATHS.length);
  }
  const head = await app().fetch(new Request('https://avoado.si/sitemap.xml', { method: 'HEAD' }), { NOAH_INTAKE_PUBLIC: 'true', DB: database(Error('must not be read')) });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});
