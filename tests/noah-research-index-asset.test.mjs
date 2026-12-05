import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { checkStagedNoahResearchIndex, noahResearchIndexPointer, stageNoahResearchIndex, writeNoahResearchIndexPointer } from '../scripts/stage-noah-research-index.mjs';
import { stageSecureAssets } from '../scripts/stage-secure-assets.mjs';
import { cachedNoahResearchCatalog, loopbackNoahResearchAssets, readNoahResearchCatalog, NoahResearchIndexUnavailable } from '../lib/noah-research-index-loader.ts';

const root = new URL('../', import.meta.url);
const repo = (path) => new URL(path, root);
const pointer = JSON.parse(readFileSync(repo('data/noah-research-index-asset.json'), 'utf8'));
const params = (value) => new URLSearchParams(value);

// A small index with the same shape as data/noah-research-index.json.
const syntheticIndex = (revision = 'synthetic1') => ({
  revision, asOf: '2026-12-04', threadId: 'test',
  stats: { total: 2, kinds: { agent: 1, model: 1 }, primaryReviewed: 0, nameGroups: 2 },
  rows: [
    ['research-0000000000000000000a', 'Alpha Agent', 'agent', 'primary', 'Plans trips.', 'https://example.com/a', ['travel']],
    ['research-0100000000000000000b', 'Beta Model', 'model', 'discovered', 'Writes text.', 'https://example.com/b', ['text']],
  ],
});

async function fixtureRoot(t, index = syntheticIndex()) {
  const dir = await mkdtemp(join(tmpdir(), 'noah-research-index-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'data'), { recursive: true });
  await writeFile(join(dir, 'data/noah-research-index.json'), `${JSON.stringify(index)}\n`);
  return dir;
}

void test('the recorded pointer names the current research index by its bytes, size and revision', () => {
  const bytes = readFileSync(repo('data/noah-research-index.json'));
  const index = JSON.parse(bytes.toString('utf8'));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  assert.deepEqual(pointer, { revision: index.revision, sha256, bytes: bytes.length, path: `/_site-assets/${sha256}/noah-research-index.json` });
  assert.deepEqual(noahResearchIndexPointer(new URL('.', root).pathname), pointer, 'run: node scripts/stage-noah-research-index.mjs --write');
});

void test('the Web build stages the index before the asset relocation, and no Worker code bundles it', () => {
  const build = JSON.parse(readFileSync(repo('package.json'), 'utf8')).scripts.build;
  const stage = build.indexOf('node scripts/stage-noah-research-index.mjs'), relocate = build.indexOf('node scripts/stage-secure-assets.mjs');
  assert.ok(stage > build.indexOf('vinext build') && stage < relocate, build);
  const sources = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(?:ts|tsx|mjs|js)$/.test(name)) sources.push(path);
    }
  };
  for (const dir of ['app', 'lib', 'components', 'services/sky-web']) walk(new URL(dir, root).pathname);
  const bundling = sources.filter((path) => /from\s+['"][^'"]*noah-research-index\.json/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(bundling.map((path) => relative(new URL('.', root).pathname, path)), []);
});

void test('staging puts the index where the asset relocation moves it, and the loader reads it back through ASSETS', async (t) => {
  const index = syntheticIndex('relocate1');
  const dir = await fixtureRoot(t, index);
  const expected = writeNoahResearchIndexPointer(dir);
  const client = join(dir, 'dist/client'), server = join(dir, 'dist/server'), sky = join(dir, 'services/sky-web');
  await Promise.all([client, server, sky].map((path) => mkdir(path, { recursive: true })));
  await Promise.all([
    writeFile(join(server, 'index.js'), 'export default { fetch() {} };'),
    copyFile(repo('services/sky-web/asset-responses.mjs'), join(sky, 'asset-responses.mjs')),
  ]);
  const staged = stageNoahResearchIndex(dir);
  assert.equal(staged.relocated, false);
  await stageSecureAssets(dir);
  const moved = join(client, `.${expected.path}`);
  assert.equal(await readFile(moved, 'utf8'), await readFile(join(dir, 'data/noah-research-index.json'), 'utf8'));
  assert.deepEqual(checkStagedNoahResearchIndex(dir), expected);
  const map = JSON.parse(await readFile(join(server, 'asset-map.json'), 'utf8'));
  assert.equal(map['/noah-research-index.json'].storage, expected.path);

  const requested = [];
  const assets = { async fetch(request) {
    const path = new URL(request.url).pathname;
    requested.push(path);
    try { return new Response(await readFile(join(client, `.${path}`))); } catch { return new Response('missing', { status: 404 }); }
  } };
  const catalog = await readNoahResearchCatalog(assets, expected);
  assert.deepEqual(requested, [expected.path]);
  assert.equal(catalog.get('research-0000000000000000000a').entry.name, 'Alpha Agent');
  assert.equal(catalog.list(params({ q: 'beta' })).total, 1);

  // A build that already relocated its files gets the index copied straight to the storage path.
  await rm(moved);
  assert.throws(() => checkStagedNoahResearchIndex(dir), /npm run build/);
  assert.equal(stageNoahResearchIndex(dir).relocated, true);
  assert.equal((await readNoahResearchCatalog(assets, expected)).list(params({})).total, 2);
});

void test('staging refuses an index that no longer matches the recorded pointer', async (t) => {
  const dir = await fixtureRoot(t);
  writeNoahResearchIndexPointer(dir);
  await mkdir(join(dir, 'dist/client'), { recursive: true });
  await writeFile(join(dir, 'data/noah-research-index.json'), `${JSON.stringify(syntheticIndex('changed1'))}\n`);
  assert.throws(() => stageNoahResearchIndex(dir), /--write/);
});

void test('the loader refuses a missing binding, a missing file, a wrong size and a wrong revision', async () => {
  const body = `${JSON.stringify(syntheticIndex('loader1'))}\n`;
  const bytes = new TextEncoder().encode(body).length;
  const good = { revision: 'loader1', sha256: 'x', bytes, path: '/_site-assets/x/noah-research-index.json' };
  const serve = (response) => ({ fetch: async () => response() });
  await assert.rejects(readNoahResearchCatalog(undefined, good), NoahResearchIndexUnavailable);
  await assert.rejects(readNoahResearchCatalog(serve(() => new Response('no', { status: 404 })), good), /404/);
  await assert.rejects(readNoahResearchCatalog(serve(() => new Response(body)), { ...good, bytes: bytes + 1 }), NoahResearchIndexUnavailable);
  await assert.rejects(readNoahResearchCatalog(serve(() => new Response(body)), { ...good, revision: 'other1' }), /revision/);
  assert.equal((await readNoahResearchCatalog(serve(() => new Response(body)), good)).list(params({})).total, 2);
});

void test('one read per isolate: concurrent callers share it, and a failed read is retried only after the pause', async () => {
  let clock = 1_000, reads = 0, fail = true;
  const catalog = { list: () => ({}) };
  const load = cachedNoahResearchCatalog(async () => {
    reads++;
    if (fail) throw new Error('asset store down');
    return catalog;
  }, { retryAfterMs: 60_000, now: () => clock });
  await Promise.all([assert.rejects(load()), assert.rejects(load())]);
  assert.equal(reads, 1);
  clock += 59_999;
  await assert.rejects(load());
  assert.equal(reads, 1);
  clock += 1;
  fail = false;
  assert.equal(await load(), catalog);
  assert.equal(await load(), catalog);
  assert.equal(reads, 2);
});

void test('without ASSETS (vinext dev), only a loopback request reads the index from its own origin', async () => {
  const seen = [];
  const fetchImpl = async (request) => { seen.push(request.url); return new Response('{}'); };
  for (const url of ['https://avoado.si/api/noah/public-catalog', 'https://127.0.0.1.example.com/x', 'http://10.0.0.1:5173/x', undefined])
    assert.equal(loopbackNoahResearchAssets(url, fetchImpl), undefined, String(url));
  for (const url of ['http://127.0.0.1:5199/api/noah/feed', 'http://localhost:5173/api/noah/catalog', 'http://[::1]:5173/x']) {
    const assets = loopbackNoahResearchAssets(url, fetchImpl);
    await assets.fetch(new Request('https://assets.invalid/_site-assets/abc/noah-research-index.json?x=1'));
    assert.equal(seen.at(-1), `${new URL(url).origin}/_site-assets/abc/noah-research-index.json`);
  }
});
