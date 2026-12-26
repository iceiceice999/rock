import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { HUGGING_FACE_SCAN_WAITING, huggingFaceScanMessage } from '../toolkits/spider-guard/huggingface-scan.mjs';
import { noahReviewedAgentEndpoint } from '../lib/noah-agent-availability.ts';
import { noahHostedProviderHeld } from '../lib/noah-hosted-provider-policy.ts';
import { noahKeepaliveKind, noahKeepaliveTargets, noahProdKeepalive } from '../scripts/noah-prod-keepalive.mjs';

const table = JSON.parse(readFileSync(new URL('../data/noah-reviewed-endpoints.json', import.meta.url), 'utf8'));

void test('the reviewed-endpoint table is the only way an entry is promoted, and every row carries its review', () => {
  assert.equal(table.schema, 'noah-reviewed-endpoints/1');
  assert.ok(table.endpoints.length >= 5);
  const seen = new Set();
  for (const entry of table.endpoints) {
    assert.match(entry.repository, /^[a-z0-9._-]+\/[a-z0-9._-]+$/u, entry.repository);
    assert.match(entry.api, /^[A-Za-z0-9_]{1,80}$/u);
    assert.match(entry.reviewedAt, /^\d{4}-\d{2}-\d{2}$/u);
    assert.ok(typeof entry.evidence === 'string' && entry.evidence.length > 0);
    assert.equal(seen.has(`${entry.repository}#${entry.api}`), false);
    seen.add(`${entry.repository}#${entry.api}`);
    assert.equal(noahReviewedAgentEndpoint(entry.repository, entry.api), true);
    assert.equal(noahReviewedAgentEndpoint(entry.repository.toUpperCase(), entry.api), true);
    // 保留している共有の公開環境は、確かめた入口の表に入れない。
    assert.equal(noahHostedProviderHeld(entry.repository), false);
  }
  // 2026-11-23 に本番で成果を受け取った 5 系列は、表から落とさない。
  for (const [repository, api] of [
    ['ksufian/ai-car-assistant', 'respond'], ['jayeshmurthi49-byte/agentic-rag-chatbot-api', 'ask'],
    ['coding-it-forward-dc-transit/dc-metro-transit-assistant', 'respond'],
    ['samir72/multi-agent-research-paper-analysis-system', 'analyze_research'], ['jeganvnr1604/trailhaven-ai-assistant', 'respond'],
  ]) assert.equal(noahReviewedAgentEndpoint(repository, api), true);
  assert.equal(noahReviewedAgentEndpoint('ksufian/ai-car-assistant', 'clear'), false);
  assert.equal(noahReviewedAgentEndpoint('unknown/demo', 'respond'), false);
});

void test('a keep-alive probe is a short public input with an expected answer, or an explained null', () => {
  for (const entry of table.endpoints) {
    if (entry.probe === null) {
      assert.ok(typeof entry.probeNote === 'string' && entry.probeNote.length > 10, `${entry.repository} needs probeNote`);
      continue;
    }
    assert.doesNotThrow(() => new RegExp(entry.probe.expect, 'iu'));
    const values = Object.values(entry.probe.input);
    assert.ok(values.length >= 1 && values.length <= 4);
    for (const value of values) {
      assert.ok(['string', 'number', 'boolean'].includes(typeof value));
      if (typeof value === 'string') {
        assert.ok(value.length <= 300);
        // 本人の情報・鍵・連絡先らしい物を、決まった入力に入れない。
        assert.doesNotMatch(value, /@|https?:\/\/|\bsk-|password|token|\d{7,}/iu);
      }
    }
  }
});

void test('keep-alive targets come from the table, and only an expected answer counts as working', () => {
  const reviewed = [
    { repository: 'Owner/Space-One', api: 'respond', probe: { input: { message: 'hi' }, expect: '\\b60\\b' } },
    { repository: 'owner/unlisted', api: 'ask', probe: { input: { message: 'hi' }, expect: 'x' } },
  ];
  const products = [{ id: 'AG0001', url: 'https://huggingface.co/spaces/owner/space-one' }, { id: 'AG0002', url: 'https://github.com/owner/repo' }];
  const availability = [{ id: 'AG0001', projectId: 'project-1' }];
  const targets = noahKeepaliveTargets(reviewed, products, availability);
  assert.deepEqual(targets.map((target) => [target.agentId, target.projectId]), [['AG0001', 'project-1'], [null, null]]);
  assert.deepEqual(noahKeepaliveTargets(reviewed, products, availability, ['AG0001']).length, 1);
  const probe = reviewed[0].probe;
  assert.equal(noahKeepaliveKind({ state: 'succeeded', result: { text: 'The fuel cost is 60.' } }, probe), 'works');
  assert.equal(noahKeepaliveKind({ state: 'succeeded', result: { text: 'I cannot answer that.' } }, probe), 'unexpected');
  assert.equal(noahKeepaliveKind({ state: 'succeeded', result: { text: 'It costs 160.' } }, probe), 'unexpected');
  assert.equal(noahKeepaliveKind({ state: 'failed', error: 'AuthenticationError' }, probe), 'failed');
  assert.equal(noahKeepaliveKind({ state: 'running' }, probe), 'not-finished-running');
  assert.equal(noahKeepaliveKind(null, probe), 'no-answer');
});

void test('a keep-alive run counts a waiting Hub scan apart from failures, and never as working', async () => {
  const digest = 'd'.repeat(64), probe = { input: { message: 'hi' }, expect: '\\b60\\b' };
  // Each letter is one Agent: where the gate stops it, and with which message.
  const run = async (stops) => {
    const names = Object.keys(stops);
    const reviewed = names.map((name) => ({ repository: `owner/${name}`, api: 'respond', probe }));
    const works = new Map();
    const fetcher = async (url, init) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith('/agent-registry')) return Response.json({ products: names.map((name) => ({ id: name, url: `https://huggingface.co/spaces/owner/${name}` })) });
      if (pathname.endsWith('/agent-availability')) return Response.json({ total: names.length, available: 0, items: names.map((name) => ({ id: name, projectId: name })) });
      if (pathname.endsWith('/session')) return Response.json({});
      if (pathname.endsWith('/profile')) return Response.json({ ownerScope: 'scope' });
      if (searchParams.has('project')) {
        const [at, message] = stops[searchParams.get('project')];
        return at === 'plan' ? Response.json({ error: message }, { status: 503 }) : Response.json({ plan: { endpoints: [{ name: 'respond', digest, fields: [] }] } });
      }
      if (init.method === 'POST') {
        const body = JSON.parse(init.body), [at, message] = stops[body.projectId];
        if (at === 'accept') return Response.json({ error: message }, { status: 503 });
        works.set(body.id, at === 'run' ? { state: 'failed', error: message } : { state: 'succeeded', result: { text: 'It is 60.' } });
        return Response.json({}, { status: 202 });
      }
      return Response.json(works.get(searchParams.get('work') ?? pathname.split('/').at(-1)));
    };
    return noahProdKeepalive({ origin: 'https://noah.test', write: true, reviewed, fetcher, sleep: async () => undefined });
  };
  const waiting = await run({ a: ['plan', HUGGING_FACE_SCAN_WAITING], b: ['accept', HUGGING_FACE_SCAN_WAITING], c: ['run', HUGGING_FACE_SCAN_WAITING], d: ['none'] });
  assert.deepEqual(waiting.counts, { 'scan-waiting': 3, works: 1 });
  assert.equal(waiting.ok, true);
  assert.equal(waiting.waiting, 3);
  assert.ok(waiting.rows.filter((row) => row.kind === 'scan-waiting').every((row) => row.error === HUGGING_FACE_SCAN_WAITING));
  // The gate closed for any other reason, and every other failure, still turns the run red.
  const failed = await run({ a: ['plan', huggingFaceScanMessage('unverified')], b: ['accept', huggingFaceScanMessage('blocked')], c: ['run', '提供元の実行APIに接続できませんでした。'], d: ['plan', HUGGING_FACE_SCAN_WAITING] });
  assert.deepEqual(failed.counts, { 'plan-failed': 1, refused: 1, failed: 1, 'scan-waiting': 1 });
  assert.equal(failed.ok, false);
});
