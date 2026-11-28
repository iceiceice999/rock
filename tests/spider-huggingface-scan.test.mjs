import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectHuggingFaceRevision } from '../toolkits/spider-guard/huggingface-scan.mjs';

const commit = 'a'.repeat(40);
const base = `https://huggingface.co/api/spaces/team/demo/tree/${commit}`;
const options = { kind: 'spaces', repository: 'team/demo', commit, paths: ['app.py', 'model.bin'] };
const clean = (path, size = 10) => ({
  type: 'file', path, size, securityFileStatus: { status: 'safe', avScan: { status: 'safe' } },
});
const nextPage = `${base}?expand=true&recursive=true&limit=50&cursor=page-two`;

test('Spider checks every page and matches the complete immutable file manifest', async () => {
  const visited = [];
  const fetcher = async (url, init) => {
    assert.equal(init.redirect, 'manual');
    assert.equal(init.credentials, 'omit');
    assert.ok(url.startsWith(base + '?'));
    visited.push(url);
    if (visited.length === 1) return Response.json([clean('app.py')], { headers: { Link: `<${nextPage}>; rel="next"` } });
    assert.equal(url, nextPage);
    return Response.json([clean('model.bin')]);
  };
  assert.deepEqual(await inspectHuggingFaceRevision({ ...options, fetcher }), {
    status: 'passed', provider: 'huggingface-hub', commit, files: 2,
  });
  assert.equal(visited.length, 2);
});

test('Spider holds unexpected pagination, missing paths and unavailable scan metadata', async () => {
  const scenarios = [
    () => Response.json([clean('app.py')], { headers: { Link: '<https://example.com/next>; rel="next"' } }),
    () => Response.json([clean('app.py')]),
    () => new Response(null, { status: 429 }),
    () => new Response('malformed'),
    () => { throw new Error('network unavailable'); },
  ];
  for (const respond of scenarios) {
    let calls = 0;
    const outcome = await inspectHuggingFaceRevision({ ...options, fetcher: async () => { calls++; return respond(); } });
    assert.deepEqual(outcome, { status: 'unverified' });
    assert.equal(calls, 1);
  }
});

test('Spider reports a permanent limit for oversized files or an excessive manifest', async () => {
  const fetcher = async () => Response.json([clean('app.py'), clean('model.bin', 2_000_000_000)]);
  assert.deepEqual(await inspectHuggingFaceRevision({ ...options, fetcher }), { status: 'too_large' });
  const paths = Array.from({ length: 601 }, (_, index) => `file-${index}.py`);
  let calls = 0;
  const result = await inspectHuggingFaceRevision({ ...options, paths, fetcher: async () => { calls++; } });
  assert.deepEqual(result, { status: 'too_large' });
  assert.equal(calls, 0);
});

test('a scanner finding holds the candidate even if aggregate status is safe', async () => {
  const weights = clean('model.bin');
  weights.securityFileStatus.pickleImportScan = { status: 'unsafe' };
  const fetcher = async () => Response.json([clean('app.py'), weights]);
  assert.deepEqual(await inspectHuggingFaceRevision({ ...options, fetcher }), { status: 'blocked' });
});
