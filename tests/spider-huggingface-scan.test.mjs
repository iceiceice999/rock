import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HUGGING_FACE_SCAN_WAITING,
  huggingFaceRevisionCommit,
  huggingFaceScanHttpStatus,
  huggingFaceScanMessage,
  inspectHuggingFaceRevision,
} from '../toolkits/spider-guard/huggingface-scan.mjs';
import { hubEntry, hubSamples, hubTree } from './fixtures/spider/huggingface-hub.mjs';

const space = { kind: 'spaces', repository: 'gradio/hello_world', commit: hubSamples.spaceInfo.body.sha };
const spacePaths = hubSamples.spaceInfo.body.siblings.map(file => file.rfilename);
const malwareModel = { kind: 'models', repository: 'mcpotato/42-eicar-street', commit: '8fb61c4d511e9aaff0ea55396a124aa292830efc' };
const dataset = { kind: 'datasets', repository: 'HuggingFaceFW/fineweb-edu', commit: '87f09149ef4734204d70ed1d046ddc9ca3f2b8f9' };
const passed = (commit, files) => ({ status: 'passed', provider: 'huggingface-hub', scope: 'hub-repository-files', commit, files });
const page = (body, link) => Response.json(body, link ? { headers: { Link: link } } : undefined);

// One saved or synthetic answer per request. Any other request fails the test instead of reaching the network.
function replay(...answers) {
  const requests = [];
  const fetcher = async (url, init) => {
    requests.push(String(url));
    assert.equal(init.redirect, 'manual');
    assert.equal(new Headers(init.headers).get('authorization'), null);
    assert.notEqual(init.credentials, 'include');
    const answer = answers[requests.length - 1];
    if (!answer) throw new Error(`unexpected request ${url}`);
    return typeof answer === 'function' ? answer() : answer;
  };
  return { fetcher, requests };
}

void test('a saved clean Space passes only after every file of its fixed commit is read', async () => {
  for (const paths of [undefined, spacePaths]) {
    const { fetcher, requests } = replay(page(hubSamples.spaceTree.body));
    assert.deepEqual(await inspectHuggingFaceRevision({ ...space, paths, fetcher }), passed(space.commit, 10));
    assert.equal(requests.length, 1);
    const url = new URL(requests[0]);
    assert.equal(url.origin + url.pathname, `https://huggingface.co/api/spaces/gradio/hello_world/tree/${space.commit}`);
    assert.equal(url.searchParams.get('recursive'), 'true');
    assert.equal(url.searchParams.get('expand'), 'true');
  }
});

void test('the documented malware example and each flagged file are blocked, including a caution-only pickle finding', async () => {
  const saved = hubSamples.malwareExampleTree.body;
  assert.deepEqual(await inspectHuggingFaceRevision({ ...malwareModel, fetcher: replay(page(saved)).fetcher }), { status: 'blocked' });
  const clean = saved.filter(entry => entry.securityFileStatus.status === 'safe');
  const flagged = saved.filter(entry => entry.securityFileStatus.status !== 'safe');
  assert.deepEqual(flagged.map(entry => entry.securityFileStatus.status).sort(), ['caution', 'unsafe', 'unsafe', 'unsafe', 'unsafe']);
  for (const entry of flagged) {
    const outcome = await inspectHuggingFaceRevision({ ...malwareModel, fetcher: replay(page([...clean, entry])).fetcher });
    assert.deepEqual(outcome, { status: 'blocked' }, entry.path);
  }
  // One scanner's verdict is enough, even while the aggregate status still says safe.
  for (const scanner of ['avScan', 'pickleImportScan', 'protectAiScan', 'virusTotalScan', 'jFrogScan']) {
    const entry = hubEntry('model.bin');
    entry.securityFileStatus[scanner] = { status: 'suspicious' };
    const outcome = await inspectHuggingFaceRevision({ ...space, fetcher: replay(page([hubEntry('app.py'), entry])).fetcher });
    assert.deepEqual(outcome, { status: 'blocked' }, scanner);
  }
});

void test('a pending, missing or partial scan result stops as unverified', async () => {
  const changed = (path, edit) => hubTree(spacePaths).map(entry => (entry.path === path ? edit(entry) : entry));
  const antivirusPending = changed('app.py', entry => {
    entry.securityFileStatus.avScan.status = 'unscanned';
    return entry;
  });
  for (const [name, body, paths = spacePaths] of [
    ['no scan result', hubTree(spacePaths, { 'app.py': null })],
    ['not scanned yet', hubTree(spacePaths, { 'app.py': 'unscanned' })],
    ['queued', hubTree(spacePaths, { 'app.py': 'queued' })],
    ['scanner error', hubTree(spacePaths, { 'app.py': 'error' })],
    ['antivirus result missing', changed('app.py', entry => ({ ...entry, securityFileStatus: { ...entry.securityFileStatus, avScan: undefined } }))],
    ['antivirus pending under a safe aggregate', antivirusPending],
    ['unknown entry type', [...hubTree(spacePaths), { ...hubEntry('module'), type: 'unknown' }]],
    ['duplicate path', [...hubTree(spacePaths), hubEntry('app.py')]],
    ['missing size', changed('app.py', entry => ({ ...entry, size: undefined }))],
    ['a file missing from the Hub listing', hubTree(spacePaths.slice(1))],
    ['a file outside the expected list', hubTree([...spacePaths, 'extra.py'])],
    ['empty listing', [], null],
  ]) {
    const outcome = await inspectHuggingFaceRevision({ ...space, paths: paths ?? undefined, fetcher: replay(page(body)).fetcher });
    assert.deepEqual(outcome, { status: 'unverified' }, name);
  }
});

void test('an unreachable, redirected, oversized or malformed Hub answer stops as unverified after one request', async () => {
  const endless = () => new Response(new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(256 * 1024).fill(0x20));
    },
  }));
  for (const [name, answer] of [
    ['rate limit', () => new Response('slow down', { status: 429 })],
    ['unknown commit', () => new Response('{"error":"Invalid rev id"}', { status: 404 })],
    ['redirect', () => new Response(null, { status: 307, headers: { Location: 'https://huggingface.co/api/spaces/other/demo' } })],
    ['declared too large', () => new Response('[]', { headers: { 'Content-Length': String(2 * 1024 * 1024) } })],
    ['streamed too large', endless],
    ['malformed JSON', () => new Response('[{')],
    ['invalid UTF-8', () => new Response(new Uint8Array([0x5b, 0xff, 0x5d]))],
    ['not a list', () => Response.json({ error: 'unexpected' })],
    ['network failure', () => {
      throw new TypeError('fetch failed');
    }],
  ]) {
    const { fetcher, requests } = replay(answer);
    assert.deepEqual(await inspectHuggingFaceRevision({ ...space, fetcher }), { status: 'unverified' }, name);
    assert.equal(requests.length, 1, name);
  }
});

void test('an unpinned or malformed identity is unverified without contacting the Hub', async () => {
  for (const options of [
    { ...space, commit: 'main' },
    { ...space, commit: space.commit.toUpperCase() },
    { ...space, commit: space.commit.slice(1) },
    { ...space, kind: 'buckets' },
    { ...space, repository: 'gradio' },
    { ...space, repository: 'gradio/hello_world/tree' },
    { ...space, repository: '../hello_world' },
    { ...space, paths: ['app.py', ''] },
    { ...space, paths: 'app.py' },
  ]) {
    const { fetcher, requests } = replay();
    assert.deepEqual(await inspectHuggingFaceRevision({ ...options, fetcher }), { status: 'unverified' });
    assert.equal(requests.length, 0);
  }
});

void test('pagination follows only the Hub cursor link in its saved format', async () => {
  const link = hubSamples.nextPage.link, next = /<([^<>]+)>/.exec(link)[1];
  const first = replay(page(hubTree(['a.parquet']), link), page(hubTree(['b.parquet'])));
  assert.deepEqual(await inspectHuggingFaceRevision({ ...dataset, paths: ['a.parquet', 'b.parquet'], fetcher: first.fetcher }), passed(dataset.commit, 2));
  assert.equal(first.requests[1], next);
  const edited = edit => {
    const url = new URL(next);
    edit(url);
    return `<${url.href}>; rel="next"`;
  };
  for (const [name, bad] of [
    ['another host', edited(url => { url.host = 'example.com'; })],
    ['another commit', edited(url => { url.pathname = url.pathname.replace(dataset.commit, 'f'.repeat(40)); })],
    ['another page size', edited(url => url.searchParams.set('limit', '1000'))],
    ['expand dropped', edited(url => url.searchParams.delete('expand'))],
    ['extra parameter', edited(url => url.searchParams.set('path', 'private'))],
    ['empty cursor', edited(url => url.searchParams.set('cursor', ''))],
    ['user information', edited(url => { url.username = 'user'; })],
    ['two next links', `${link}, ${link}`],
  ]) {
    const { fetcher, requests } = replay(page(hubTree(['a.parquet']), bad));
    assert.deepEqual(await inspectHuggingFaceRevision({ ...dataset, fetcher }), { status: 'unverified' }, name);
    assert.equal(requests.length, 1, name);
  }
  const loop = replay(page(hubTree(['a.parquet']), link), page(hubTree(['b.parquet']), link));
  assert.deepEqual(await inspectHuggingFaceRevision({ ...dataset, fetcher: loop.fetcher }), { status: 'unverified' });
  assert.equal(loop.requests.length, 2);
});

void test('a file at the Hub scanner size limit or a listing beyond 600 entries stops as too_large', async () => {
  const sized = hubTree(spacePaths, { 'screenshot.gif': 'unscanned' }, { 'screenshot.gif': 2_000_000_000 });
  assert.deepEqual(await inspectHuggingFaceRevision({ ...space, paths: spacePaths, fetcher: replay(page(sized)).fetcher }), { status: 'too_large' });
  const next = /<([^<>]+)>/.exec(hubSamples.nextPage.link)[1];
  const pages = Array.from({ length: 12 }, (_, index) => {
    const url = new URL(next);
    url.searchParams.set('cursor', `page-${index + 2}`);
    return () => page(hubTree(Array.from({ length: 50 }, (_, file) => `part-${index}-${file}.parquet`)), `<${url.href}>; rel="next"`);
  });
  const many = replay(...pages);
  assert.deepEqual(await inspectHuggingFaceRevision({ ...dataset, fetcher: many.fetcher }), { status: 'too_large' });
  assert.equal(many.requests.length, 12);
  const none = replay();
  const paths = Array.from({ length: 601 }, (_, index) => `file-${index}.py`);
  assert.deepEqual(await inspectHuggingFaceRevision({ ...space, paths, fetcher: none.fetcher }), { status: 'too_large' });
  assert.equal(none.requests.length, 0);
});

void test('a cancelled operation stops with its own reason instead of a scan verdict', async () => {
  const controller = new AbortController();
  const fetcher = async () => {
    controller.abort(new Error('owner stopped'));
    throw new DOMException('aborted', 'AbortError');
  };
  await assert.rejects(inspectHuggingFaceRevision({ ...space, fetcher, signal: controller.signal }), /owner stopped/);
});

void test('the current main commit is pinned from the saved revision answer; an unclear answer pins nothing', async () => {
  const { fetcher, requests } = replay(Response.json(hubSamples.spaceRevision.body));
  assert.equal(await huggingFaceRevisionCommit({ kind: 'spaces', repository: 'gradio/hello_world', fetcher }), hubSamples.spaceRevision.body.sha);
  assert.deepEqual(requests, ['https://huggingface.co/api/spaces/gradio/hello_world/revision/main']);
  for (const answer of [
    () => Response.json({ ...hubSamples.spaceRevision.body, sha: 'main' }),
    () => new Response(null, { status: 307, headers: { Location: 'https://huggingface.co/api/spaces/other/demo/revision/main' } }),
    () => {
      throw new TypeError('fetch failed');
    },
  ]) {
    assert.equal(await huggingFaceRevisionCommit({ kind: 'spaces', repository: 'gradio/hello_world', fetcher: replay(answer).fetcher }), null);
  }
  const none = replay();
  assert.equal(await huggingFaceRevisionCommit({ kind: 'spaces', repository: '../hello_world', fetcher: none.fetcher }), null);
  assert.equal(none.requests.length, 0);
});

void test('each stop has a fixed message and HTTP status', () => {
  assert.equal(huggingFaceScanHttpStatus('blocked'), 422);
  assert.equal(huggingFaceScanHttpStatus('too_large'), 422);
  assert.equal(huggingFaceScanHttpStatus('unverified'), 503);
  for (const status of ['blocked', 'too_large', 'unverified']) assert.match(huggingFaceScanMessage(status), /Spider が使用を止めました/);
  assert.match(huggingFaceScanMessage('blocked'), /危険または要注意/);
  assert.match(huggingFaceScanMessage('too_large'), /2 GB/);
  assert.match(huggingFaceScanMessage('unverified'), /再試行/);
});

void test('a file without a scan result stays stopped and is named as waiting; an unreadable answer is not', async () => {
  // The Hub shape seen on 2026-12-26: every entry is listed, and securityFileStatus is absent.
  const omitted = hubTree(spacePaths).map(({ securityFileStatus: _omitted, ...entry }) => entry);
  const edited = (path, edit) => hubTree(spacePaths).map(entry => (entry.path === path ? edit(entry) : entry));
  const read = (answer, paths = spacePaths) => inspectHuggingFaceRevision({ ...space, paths, fetcher: replay(answer).fetcher });
  for (const [name, body] of [
    ['results omitted for the whole repository', omitted],
    ['one file without a result', hubTree(spacePaths, { 'app.py': null })],
    ['unscanned', hubTree(spacePaths, { 'app.py': 'unscanned' })],
    ['queued', hubTree(spacePaths, { 'app.py': 'queued' })],
    ['antivirus result missing under a safe aggregate', edited('app.py', entry => ({ ...entry, securityFileStatus: { ...entry.securityFileStatus, avScan: undefined } }))],
  ]) {
    const outcome = await read(page(body));
    assert.deepEqual(outcome, { status: 'unverified' }, name);
    assert.equal(huggingFaceScanMessage(outcome), HUGGING_FACE_SCAN_WAITING, name);
  }
  for (const [name, answer] of [
    ['rate limit', () => new Response('slow down', { status: 429 })],
    ['network failure', () => { throw new TypeError('fetch failed'); }],
    ['scanner error', page(hubTree(spacePaths, { 'app.py': 'error' }))],
    ['unknown status', page(hubTree(spacePaths, { 'app.py': 'reviewed' }))],
    ['results omitted and a file missing from the listing', page(omitted.slice(1))],
    ['one file waiting and another with a scanner error', page(hubTree(spacePaths, { 'app.py': null, 'README.md': 'error' }))],
    ['unscanned with a failed antivirus scan', page(edited('app.py', entry => ({ ...entry, securityFileStatus: { status: 'unscanned', avScan: { status: 'error' } } })))],
    ['queued with an unknown scanner status', page(edited('app.py', entry => ({ ...entry, securityFileStatus: { status: 'queued', jFrogScan: { status: 'reviewed' } } })))],
    ['antivirus result missing beside a failed scanner', page(edited('app.py', entry => ({ ...entry, securityFileStatus: { status: 'safe', pickleImportScan: { status: 'error' } } })))],
    ['a status object without a status', page(edited('app.py', entry => ({ ...entry, securityFileStatus: {} })))],
  ]) {
    const outcome = await read(answer);
    assert.deepEqual(outcome, { status: 'unverified' }, name);
    assert.equal(huggingFaceScanMessage(outcome), huggingFaceScanMessage('unverified'), name);
  }
  // A finding wins over files that still wait.
  assert.deepEqual(await read(page(hubTree(spacePaths, { 'README.md': null, 'app.py': 'unsafe' }))), { status: 'blocked' });
  assert.match(HUGGING_FACE_SCAN_WAITING, /検査の結果待ち.*Spider が使用を止めました/);
  assert.notEqual(HUGGING_FACE_SCAN_WAITING, huggingFaceScanMessage('unverified'));
});
