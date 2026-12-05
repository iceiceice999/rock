import test from 'node:test';
import assert from 'node:assert/strict';
import * as catalog from '../lib/noah-model-catalog.mjs';
import { screen } from './fixtures/noah/screen.mjs';

// task 147: the model screen marks the unfiltered model, shows the notice, and sends consent only after the owner ticks it.
void test('model screen: unfiltered mark, notice, and consent before preparing', async () => {
  const unfiltered = catalog.NOAH_MODELS.find((m) => m.unfiltered);
  const scope = 'owner-v1:' + 'a'.repeat(64);
  let consented = false;
  const posts = [];
  // bb9736536 から、モデルの画面は応答が JSON か（content-type）を確かめる。このMacの Noah の API と同じく JSON の印を付ける。
  const json = { 'content-type': 'application/json' };
  const row = (m) => ({ ...m, prepared: false, sourceAvailable: false, state: 'absent', message: '', connections: 0, references: [],
    consented: m.unfiltered ? consented : true });
  const ui = screen({
    modules: {
      './workspace-shell': { default: ({ children }) => children },
      '@/lib/noah-model-catalog.mjs': catalog,
      '@/lib/owner-intent': { OWNER_SCOPE_HEADER: 'X-Rock-Owner-Scope' },
      '@/lib/noah-visible-polling': { startNoahVisiblePolling(fn) { const c = new AbortController(); void fn(c.signal); return () => c.abort(); } },
    },
    fetch: (request) => {
      if (request.method === 'POST') {
        posts.push(request.body);
        consented ||= request.body.consent === catalog.NOAH_UNFILTERED_CONSENT;
        return { status: 202, headers: json, body: { ownerScope: scope, accepted: true } };
      }
      return { headers: json, body: { ownerScope: scope, models: [row(catalog.NOAH_MODELS[0]), row(unfiltered)] } };
    },
  });
  const view = ui.mount('components/noah-models.tsx');
  await view.flush();
  const section = () => view.find('section', unfiltered.name)[0];
  assert.ok(view.text(section()).includes('制限の少ないモデル（無検閲）'));
  for (const line of catalog.NOAH_UNFILTERED_NOTICE) assert.ok(view.text(section()).includes(line), line);
  const prepare = () => view.find('button', 'モデルを準備').find((b) => view.text(section()).includes(view.text(b)) && view.nodes(section()).includes(b));
  assert.equal(prepare().props.disabled, true, 'cannot prepare before ticking the notice');
  // The ordinary model is not marked and needs no consent.
  const plain = view.find('section', catalog.NOAH_MODELS[0].name)[0];
  assert.ok(!view.text(plain).includes('無検閲'));
  const [box] = view.nodes(section()).filter((n) => n.type === 'input' && n.props.type === 'checkbox');
  box.props.onChange({ target: { checked: true } });
  await view.flush();
  assert.equal(prepare().props.disabled, false);
  prepare().props.onClick();
  await view.flush();
  assert.deepEqual(posts, [{ action: 'prepare', model: unfiltered.id, digest: unfiltered.digest, accepted: true, consent: catalog.NOAH_UNFILTERED_CONSENT }]);
  await view.flush();
  assert.ok(view.text(section()).includes('この版の注意に同意済みです。'));
  assert.ok(!view.text(section()).includes(catalog.NOAH_UNFILTERED_NOTICE[0]));
});

void test('execution panel: an unfiltered model runs only after the notice is ticked, and consent is recorded before the run', async () => {
  const unfiltered = catalog.NOAH_MODELS.find((m) => m.unfiltered);
  const scope = 'owner-v1:' + 'b'.repeat(64);
  const posts = [];
  const ui = screen({
    modules: {
      './noah-operation-panel': { default: () => null },
      '@/lib/noah-model-catalog.mjs': catalog,
      '@/lib/owner-intent': { OWNER_SCOPE_HEADER: 'X-Rock-Owner-Scope' },
      '@/lib/noah-visible-polling': { startNoahVisiblePolling(fn) { const c = new AbortController(); void fn(c.signal); return () => c.abort(); } },
    },
    fetch: (request) => {
      if (request.method === 'POST') { posts.push({ url: request.url, body: request.body }); return { status: 202, body: { ownerScope: scope, accepted: true } }; }
      return { body: { ownerScope: scope, jobs: [] } };
    },
  });
  const view = ui.mount('components/noah-execution-panel.tsx', { id: 'writer', scope, execution: { model: unfiltered.id, capability: '文章を書く', limits: { seconds: 120, modelCalls: 4 } } });
  await view.flush();
  for (const line of catalog.NOAH_UNFILTERED_NOTICE) assert.ok(view.text().includes(line), line);
  assert.ok(view.text().includes(unfiltered.name));
  const run = () => view.find('button', '依頼して実行')[0];
  const [area] = view.nodes().filter((n) => n.type === 'textarea');
  area.props.onChange({ target: { value: '短い詩を書いて' } });
  await view.flush();
  assert.equal(run().props.disabled, true, 'a prompt alone is not enough');
  const [box] = view.nodes().filter((n) => n.type === 'input' && n.props.type === 'checkbox');
  box.props.onChange({ target: { checked: true } });
  await view.flush();
  assert.equal(run().props.disabled, false);
  run().props.onClick();
  await view.flush();
  assert.deepEqual(posts.map((p) => p.url), ['/__noah/models', '/__noah/executions']);
  assert.deepEqual(posts[0].body, { action: 'prepare', model: unfiltered.id, digest: unfiltered.digest, accepted: true, consent: catalog.NOAH_UNFILTERED_CONSENT });
  assert.equal(posts[1].body.agentId, 'writer');
});

void test('execution panel: an ordinary local model shows no notice and sends no consent', async () => {
  const scope = 'owner-v1:' + 'c'.repeat(64);
  const posts = [];
  const ui = screen({
    modules: {
      './noah-operation-panel': { default: () => null },
      '@/lib/noah-model-catalog.mjs': catalog,
      '@/lib/owner-intent': { OWNER_SCOPE_HEADER: 'X-Rock-Owner-Scope' },
      '@/lib/noah-visible-polling': { startNoahVisiblePolling(fn) { const c = new AbortController(); void fn(c.signal); return () => c.abort(); } },
    },
    fetch: (request) => request.method === 'POST' ? (posts.push(request.url), { status: 202, body: { ownerScope: scope } }) : { body: { ownerScope: scope, jobs: [] } },
  });
  const view = ui.mount('components/noah-execution-panel.tsx', { id: 'writer', scope, execution: { model: 'qwen3:4b', capability: '文章を書く', limits: { seconds: 120, modelCalls: 4 } } });
  await view.flush();
  assert.ok(!view.text().includes(catalog.NOAH_UNFILTERED_NOTICE[0]));
  view.nodes().filter((n) => n.type === 'textarea')[0].props.onChange({ target: { value: '短い詩を書いて' } });
  await view.flush();
  view.find('button', '依頼して実行')[0].props.onClick();
  await view.flush();
  assert.deepEqual(posts, ['/__noah/executions']);
});
