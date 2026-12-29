import test from 'node:test';
import assert from 'node:assert/strict';
import * as existing from '../lib/eve-existing-agent.ts';
import * as engineering from '../lib/noah-engineering.ts';
import * as eveNavigation from '../lib/eve-engineering-navigation.ts';
import * as navigation from '../lib/noah-navigation.ts';
import { screen } from './fixtures/noah/screen.mjs';

const id = 'df212ad4-2048-41b7-b203-86b4d6727c21';
const agent = { id, manifest: { name: '研修の準備', version: '1.0.0' }, uploadState: 'ready' };
const scope = 'engineering-test-owner';
function browse(stage, selected, fetch, management = false, document) {
  const ui = screen({ fetch, document, modules: {
    '@/lib/eve-existing-agent': existing,
    '@/lib/eve-engineering-navigation': eveNavigation, '@/lib/noah-engineering': engineering, '@/lib/noah-navigation': navigation,
    './noah-engineering-eve': { default: ({stage, buildHome}) => buildHome ? 'Eve build home' : 'Eve-' + stage },
    './noah-agent-upload-form': { default: ({ engineeringMode }) => 'upload-' + engineeringMode },
    './noah-agent-detail': { default: ({ id, remote, engineering }) => remote && engineering ? 'trial-' + id : 'wrong' },
    './noah-publisher': { default: ({ engineeringAgentId }) => 'publish-' + engineeringAgentId },
  }});
  return { ui, page: ui.mount('components/noah-engineering.tsx', { step: stage, agent: selected, management }) };
}

void test('the build home has Eve and resources before an Agent is created', async () => {
  assert.deepEqual(engineering.noahEngineeringSelection({step: ['test'], agent: 'untrusted'}), {step:null,agent:null});
  const { ui, page } = browse(null, null, () => { throw Error('landing must not request owner data'); });
  assert.equal(page.find('nav').some(node => node.props['aria-label'] === 'Agentの作業を選ぶ'), false);
  assert.equal(page.find('a').some(node => node.props.href.includes('?step=')), false);
  const links = eveNavigation.eveEngineeringNavigation('create', 'ja');
  assert.ok(page.find('details').some(node => node.props.id === 'eve-combinations'));
  assert.equal(page.find('summary', '組み合わせ例').length, 1);
  assert.equal(page.find('a', '組み合わせ例').length, 0);
  assert.equal(page.find('a', '自分の端末でEveに相談する')[0].props.href, links.device);
  assert.match(page.text(), /Eve build home/);
  for (const step of ['create','connect']) {
    const { page: selected } = browse(step, null, () => { throw Error('unexpected'); });
    assert.ok(selected.text().includes('upload-' + step));
  }
  assert.equal(ui.calls.length, 0);
});

void test('old resource bookmarks open the corresponding Eve disclosures, without navigating away', () => {
  const seen = [];
  const examples = { open: false, scrollIntoView() { seen.push('examples'); } };
  const tools = { open: false, scrollIntoView() { seen.push('tools'); } };
  const { ui } = browse(null, null, undefined, false, {
    querySelector: selector => ({ '#eve-combinations': examples, '#eve-tools': tools })[selector],
  });
  ui.location().hash = '#eve-tools';
  ui.dispatch(new Event('hashchange'));
  assert.ok(examples.open && tools.open);
  ui.location().hash = '#eve-combinations';
  ui.dispatch(new Event('hashchange'));
  assert.deepEqual(seen, ['tools', 'examples']);
  assert.equal(ui.calls.length + ui.visits.length, 0);
});

void test('Eve shows shared counts by category and only requests the owner markers on expansion', async () => {
  const ui = screen({ fetch: ({ url }) => {
    if (url === '/api/noah/profile') return { body: { ownerScope: scope } };
    assert.equal(url, '/api/eve/need-requests');
    return { body: { requests: [{ missing: ['gather'], frame: { domain: 'dev' }, text: 'private' }] } };
  } });
  const page = ui.mount('components/noah-need-table.tsx', {
    counts: { 'gather:work': 2, 'gather:dev': 12 }, roles: ['gather'], domains: ['work', 'dev'],
    roleLabels: { gather: '集める' }, domainLabels: { work: '仕事', dev: '開発' },
  });
  await page.flush();
  assert.equal(ui.calls.length, 0);
  const details = page.find('details')[0];
  assert.equal(details.props.id, 'eve-tools');
  details.props.onToggle({ currentTarget: { open: true } });
  await page.flush();
  assert.equal(ui.calls.length, 2);
  assert.equal(ui.calls[1].headers['X-Rock-Owner-Scope'], scope);
  assert.equal(page.find('dd', '2').length, 1);
  await page.change(page.find('select')[0], 'dev');
  assert.equal(page.find('dd', '12 · 待ち').length, 1);
  assert.doesNotMatch(page.text(), /private/);
  assert.equal(ui.calls.length, 2);
});

void test('trying and listing retain precisely the owned version, also when it is older than the list page', async () => {
  for (const step of ['test','publish']) {
    const { page, ui } = browse(step, id, ({ url, method }) => {
      assert.equal(method, 'GET');
      if (url === '/api/noah/agents') return { body: { agents: [], ownerScope: scope } };
      assert.equal(url, '/api/noah/agents/' + id);
      return { body: { agent, ownerScope: scope } };
    });
    await page.flush();
    assert.ok(page.text().includes((step === 'test' ? 'trial-' : 'publish-') + id));
    assert.equal(page.find('select')[0].props.value, id);
    assert.ok(page.find('nav').some(node => node.props['aria-label'] === 'Agentの作業を選ぶ'));
    if (step === 'test') assert.equal(page.find('a', 'このAgentをストアに載せる')[0].props.href, engineering.noahEngineeringHref('publish', id) + '#engineering-work');
    assert.equal(ui.calls.length, 2);
  }
});

void test('unavailable and changed-owner selections cannot open the runner or a different publication', async () => {
  for (const detail of [{status:404}, {body:{agent, ownerScope:'another-owner'}}, {body:{agent:{...agent,uploadState:'pending'},ownerScope:scope}}]) {
    const { page, ui } = browse('publish', id, ({url}) => url.endsWith('/agents') ? {body:{agents:[],ownerScope:scope}} : detail);
    await page.flush();
    assert.doesNotMatch(page.text(), /publish-df212|trial-df212/);
    assert.equal(page.find('nav').some(node => node.props['aria-label'] === 'Agentの作業を選ぶ'), false);
    assert.ok(ui.calls.every(call => call.method === 'GET'));
    assert.match(page.text(), /読み込めません|開けません/);
  }
  const { page } = browse('test', id, () => ({status:401}));
  await page.flush();
  const access = page.find('a', 'eSIMの利用案内')[0].props.href;
  assert.equal(access, navigation.noahEsimAccessHref(engineering.noahEngineeringHref('test', id)));
});


void test('management keeps publication in the store and opens other stages in Eve', async () => {
  const { page } = browse('publish', id, () => ({ body: { agents: [agent], ownerScope: scope } }), true);
  await page.flush();
  const links = page.find('a').map(link => new URL(link.props.href, 'https://avoado.si'));
  const stages = links.filter(url => url.searchParams.has('step'));
  assert.ok(stages.length >= 6);
  for (const url of stages) {
    const publish = url.searchParams.get('step') === 'publish';
    assert.equal(url.pathname, publish ? '/noah/manage/cloud' : '/noah/engineering');
    assert.equal(url.searchParams.get('view'), publish ? 'publish' : null);
  }
  assert.match(page.text(), new RegExp('publish-' + id));
});
