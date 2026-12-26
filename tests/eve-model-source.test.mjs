import test from 'node:test';
import assert from 'node:assert/strict';
import { modelReference, modelDirectory, generationField, mcpBuildResult } from '../lib/eve-model-source.ts';
import { world, familyId, hostOf, uuid, REGISTRY } from './fixtures/noah/connect-world.mjs';
import { entry, page } from './fixtures/noah/intake.mjs';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';

void test('model page, plain Hub ID and Git remotes normalize without fetching', () => {
  const hub = { source: 'huggingface', id: 'org/Model-1.5', url: 'https://huggingface.co/org/Model-1.5' };
  assert.deepEqual(modelReference(' org/Model-1.5 '), hub);
  assert.deepEqual(modelReference(hub.url + '/'), hub);
  const git = { source: 'github', id: 'org/llm', url: 'https://github.com/org/llm' };
  assert.deepEqual(modelReference(git.url + '.git'), git);
  assert.deepEqual(modelReference('git@github.com:org/llm.git'), git);
});

void test('reject unrelated hosts, credentials, query strings, traversal and non-model Hub pages', () => {
  for (const value of ['https://github.com.evil.test/org/id', 'https://token@github.com/org/id',
    'org/..', 'org/model?token=123', 'https://huggingface.co/datasets/id', 'spaces/demo', 'file:///tmp/a',
    'https://github.com/org/id/tree/main', 'user/%2E%2E', 'user/.git', 'org/' + 'x'.repeat(100)]) {
    assert.equal(modelReference(value), null);
  }
});

void test('reuse pending and warm lookups per owner and revision, never share rejected results', async () => {
  let calls = 0;
  const load = modelDirectory(async () => {
    calls++;
    return Response.json({ ownerScope:'one', connections:[], host:'test', tools:[] });
  });
  const c = { id:'demo', revision:1 };
  await Promise.all([load('one', c), load('one', c)]);
  await load('one', c);
  assert.equal(calls,1);
  await load('one', {...c,revision:2});
  await load('one', c, true);
  await assert.rejects(load('two', c));
  await assert.rejects(load('two', c));
  assert.equal(calls,5);
});

const connection = (id, revision = 1) => ({ id, agentId: 'agent-' + id, name: 'Agent ' + id, state: 'connected', revision });
const reply = (connections, nextCursor, ownerScope = 'one') => Response.json({ ownerScope, connections, nextCursor });
const cursorFrom = path => new URL(path, 'https://noah.test').searchParams.get('cursor');
const restart = (ownerScope = 'one') => Response.json({ ownerScope, restart: true }, { status: 409 });

void test('only connection lists follow cursors, encoding them and keeping each ID once', async () => {
  const calls = [], signals = [];
  const load = modelDirectory(async (path, { signal }) => {
    calls.push(path);
    signals.push(signal);
    if (path.endsWith('/tools')) return Response.json({ ownerScope: 'one', host: 'fixture.test', tools: [], nextCursor: 'unused' });
    if (cursorFrom(path) === null) return reply([connection('new'), connection('middle')], 'page 2/+');
    assert.equal(cursorFrom(path), 'page 2/+');
    return reply([connection('middle', 2), connection('old')], null);
  });
  const [pending, coalesced] = await Promise.all([load('one'), load('one')]);
  assert.equal(pending, coalesced);
  assert.deepEqual(pending.connections, [connection('new'), connection('middle'), connection('old')]);
  assert.equal((await load('one')).connections.length, 3);
  await load('one', connection('tool/connection'));
  assert.deepEqual(calls, ['/api/noah/connect', '/api/noah/connect?cursor=page+2%2F%2B', '/api/noah/connect/tool%2Fconnection/tools']);
  assert.equal(signals[0], signals[1]);
});

void test('connection pages from another owner or a cursor loop fail without a partial cached list', async t => {
  for (const scenario of ['owner-changed', 'foreign-conflict', 'cycle', 'no-progress', 'network']) await t.test(scenario, async () => {
    const cursors = [];
    let recovering = false;
    const load = modelDirectory(async path => {
      const cursor = cursorFrom(path);
      cursors.push(cursor);
      if (recovering) return reply([connection('fresh')], null);
      if (cursor === null) return reply([connection('a')], 'first');
      if (scenario === 'owner-changed') return reply([connection('private')], null, 'other');
      if (scenario === 'foreign-conflict') return restart('other');
      if (scenario === 'no-progress') return reply([connection('a')], 'unseen');
      if (scenario === 'network') throw Error('offline');
      return cursor === 'first' ? reply([connection('b')], 'second') : reply([connection('c')], 'first');
    });
    await assert.rejects(load('one'));
    assert.deepEqual(cursors, scenario === 'cycle' ? [null, 'first', 'second'] : [null, 'first']);
    recovering = true;
    assert.deepEqual((await load('one')).connections, [connection('fresh')]);
    assert.equal(cursors.at(-1), null);
  });
});

void test('409 discards early pages and restarts from the first page once', async () => {
  for (const canRecover of [true, false]) {
    const cursors = [];
    let readsFromStart = 0;
    const load = modelDirectory(async path => {
      const cursor = cursorFrom(path);
      cursors.push(cursor);
      if (cursor === null) return ++readsFromStart === 1
        ? reply([connection('old-version')], 'stale')
        : reply([connection('new-version')], 'fresh');
      if (cursor === 'fresh' && canRecover) return reply([connection('last')], null);
      return restart();
    });
    if (canRecover) assert.deepEqual((await load('one')).connections, [connection('new-version'), connection('last')]);
    else await assert.rejects(load('one'));
    assert.deepEqual(cursors, [null, 'stale', null, 'fresh']);
  }
});

void test('the model list reads the local connection API through 101 saved entries and restarts after a disconnect', async t => {
  const servers = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [hostOf(i + 1), mcpServer({ tools: [tool('lookup', true)] })]));
  const records = Array.from({ length: 101 }, (_, i) => entry(i + 1));
  const fixture = await world(t, {
    ...servers,
    [REGISTRY]: async url => cursorFrom(url) ? page(records.slice(51)) : page(records.slice(0, 51), 'part-two'),
  }, { planLimits: { open: true, source: async () => true } });
  const owner = fixture.as('fixture-paid'), other = fixture.as('another-owner');
  const ownerScope = (await owner.list()).body.ownerScope;
  const otherScope = (await other.list()).body.ownerScope;
  const cursors = [];
  let disconnectDuringRead = false;
  const load = modelDirectory(async path => {
    const cursor = cursorFrom(path);
    cursors.push(cursor);
    if (disconnectDuringRead && cursor) {
      disconnectDuringRead = false;
      const oldest = await owner.get(uuid(1));
      assert.equal((await owner.act(uuid(1), 'disconnect', oldest.body.revision)).status, 200);
    }
    const { status, body } = await owner.send(owner.api.collection, 'GET', path);
    return Response.json(body, { status });
  });
  let count = 0;
  for (const size of [0, 50, 51, 101]) {
    while (count < size) {
      fixture.f.advance(15 * 60_000);
      count++;
      const { status, body } = await owner.connect(familyId(count), uuid(count));
      assert.equal(body.state, 'connected', JSON.stringify({ count, status, body }));
    }
    cursors.length = 0;
    const listed = await load(ownerScope, undefined, true);
    assert.equal(cursors.length, Math.max(1, Math.ceil(size / 50)));
    assert.deepEqual(listed.connections.map(row => row.id), Array.from({ length: size }, (_, i) => uuid(size - i)));
  }
  cursors.length = 0;
  disconnectDuringRead = true;
  const latest = await load(ownerScope, undefined, true);
  assert.deepEqual(cursors.map(cursor => cursor === null), [true, false, true, false]);
  assert.deepEqual(latest.connections.map(row => row.id), Array.from({ length: 100 }, (_, i) => uuid(101 - i)));
  await assert.rejects(load(otherScope));
  assert.equal(fixture.asked().length, 0);
});

void test('only prompt-capable candidates and complete text results are eligible', () => {
  const tool = {name:'generate_text', usable:true, form:{ usable:true, fields:[{name:'prompt',kind:'text'}]}};
  assert.equal(generationField(tool), 'prompt');
  assert.equal(generationField({...tool,name:'search_repositories'}), undefined);
  tool.form.fields.push({name:'api_key',kind:'text'});
  assert.equal(generationField(tool), undefined);
  const ask = { id:'test', mode:'form', state:'succeeded', host:'test', tool:'chat', result:{text:'ok',truncated:false,attachments:0} };
  assert.equal(mcpBuildResult(ask,'test').instructions,'ok');
  for (const override of [{mode:'agent'},{state:'running'},{id:'other'},{result:{text:'a'.repeat(901)}},{result:{text:'ok',truncated:true}}]) {
    assert.equal(mcpBuildResult({...ask,...override},'test'),null);
  }
});
