import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as cloud from '../lib/noah-cloud-contract.ts';
import * as intent from '../lib/owner-intent.ts';
import * as engineering from '../lib/noah-engineering.ts';

const owner = await intent.ownerScopeFor('personal-agent-ui');
const id = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
const modules = { '@/lib/noah-cloud-contract': cloud, '@/lib/owner-intent': intent, '@/lib/noah-engineering': engineering, './noah-ready-detail': { default: () => null } };
const props = { projectId: cloud.NOAH_EVE_HERMES_PROJECT, profile: 'hermes', providerFamilyId: null, personal: { id, ownerScope: owner, input: '引き継ぎメモ' } };

void test('two different inputs stay under one personal Agent and their separate results remain after reopening', async () => {
  const jobs = [];
  const ui = screen({ modules, fetch({ method, url, body, headers }) {
    if (method === 'GET') {
      assert.equal(new URL(url, 'https://noah.test').searchParams.get('personalAgentId'), id);
      return { body: { ownerScope: owner, connection: { id: 'connected', state: 'connected' }, jobs } };
    }
    assert.equal(body.personalAgentId, id);
    assert.equal(headers[intent.OWNER_SCOPE_HEADER], owner);
    assert.equal(body.action, 'start');
    jobs.unshift({ id: body.jobId, prompt: body.prompt, state: 'returned', calls: 1, files: [], result: { text: 'fixture: ' + body.prompt } });
    return { status: 202 };
  } });
  const page = ui.mount('components/noah-cloud-agent.tsx', props);
  await page.tick(0);
  for (const text of ['会場を予約', '見本を確認']) {
    await page.change(page.find('textarea')[0], text);
    await page.submit(page.find('form')[0]);
    await page.flush();
  }
  assert.equal(new Set(jobs.map(job => job.id)).size, 2);
  const reopened = ui.mount('components/noah-cloud-agent.tsx', props);
  await reopened.tick(0);
  assert.equal(reopened.find('summary', '成果を開く').length, 2);
  assert.equal(reopened.find('button', '同じAgentに別の仕事を頼む').length, 2);
  assert.deepEqual(reopened.find('pre').map(n => reopened.text(n)), ['fixture: 見本を確認', 'fixture: 会場を予約']);
});

void test('owner mismatch refuses to show a personal job or submit another input', async () => {
  const ui = screen({ modules, fetch: () => ({ body: { ownerScope: 'different-owner', jobs: [], connection: { state: 'connected' } } }) });
  const page = ui.mount('components/noah-cloud-agent.tsx', props);
  await page.tick(0);
  assert.match(page.text(), /利用者が変わりました/);
  assert.equal(page.find('form').length, 0);
});

void test('Eve personal Agent uses the common storefront detail and keeps the owner-bound workspace', async () => {
  const agent = {
    id,
    name: '会議メモ担当表',
    summary: '会議メモから担当表を作る',
    input: '引き継ぎメモ',
    outcome: '作業、担当者、期限の表',
    acceptance: '期限のない行は要確認にする',
    build: { model: '@cf/openai/gpt-oss-20b', instructions: '1. 作業を拾う。\n2. 表を返す。' },
  };
  const ui = screen({
    modules: {
      ...modules,
      './noah-app-icon': { default: () => null },
      './noah-art-motion': { NoahPinMotion: ({ name }) => name },
      './noah-appearance': { useNoahAppearance: () => 'dark' },
      './noah-adult': { NoahAdultGate: () => null, useNoahAdultAllowed: () => false },
      './noah-agent-feedback': { default: () => null },
      './noah-character-line': { default: () => null },
      './noah-detail-pending': { default: () => null },
    },
    fetch({ method, url }) {
      assert.equal(method, 'GET');
      if (url.startsWith('/api/noah/personal-agents')) {
        assert.equal(new URL(url, 'https://noah.test').searchParams.get('id'), id);
        return { body: { ownerScope: owner, agent } };
      }
      assert.equal(new URL(url, 'https://noah.test').searchParams.get('personalAgentId'), id);
      return { body: { ownerScope: owner, connection: { id: 'connected', state: 'connected' }, jobs: [] } };
    },
  });
  const page = ui.mount('components/noah-personal-agents.tsx', { id });
  await page.flush();
  const guide = page.find('section').find(node => page.nodes(node).some(child => child.type === 'h2' && child.props.children === 'こんな用途に使えます'));
  assert.ok(guide);
  assert.ok(page.nodes(guide).some(node => node.type === 'dd' && node.props.children === agent.input));
  assert.ok(page.nodes(guide).some(node => node.type === 'dd' && node.props.children === agent.outcome));
  assert.ok(page.find('main')[0].props['data-noah-fullscreen-detail'] !== undefined);
  assert.equal(page.find('h1', agent.name).length, 1);
  assert.equal(page.find('a', '使う').find(node => page.text(node) === '使う').props.href, '#noah-personal-use');
  assert.equal(page.find('h2', '使い方').length, 1);
  assert.equal(page.find('a', '動きを試す')[0].props.href, '#noah-personal-use');
  assert.equal(page.find('a', '自分のAgentを作る')[0].props.href, '/noah/engineering?step=create#engineering-work');
  assert.equal(page.find('a', '外部Agentをつなぐ')[0].props.href, '/noah/engineering?step=connect#engineering-work');
  assert.equal(page.find('a', 'ストアに載せる')[0].props.href, '/noah/engineering?step=publish#engineering-work');
  assert.equal(page.find('a', '自分用Agentの一覧')[0].props.href, '/noah/engineering?personal=list');
  assert.equal(page.find('summary', 'ビルドに使ったモデル gpt-oss-20b').length, 1);
  assert.equal(page.text(page.find('pre')[0]), agent.build.instructions);
  await page.tick(0);
  assert.equal(page.find('textarea')[0].props.placeholder, agent.input);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});

void test('一覧で、試験に通っていない Agent だけに「まだ使えません」と出す', async () => {
  const agents = [['a', 'untested'], ['b', 'passed'], ['c', undefined]].map(([id, trial]) => ({ id, name: '名前' + id, summary: '', input: '', outcome: '', acceptance: '', ...(trial ? { trial } : {}) }));
  const none = { default: () => null };
  const ui = screen({ modules: { ...modules, './noah-app-icon': none, './noah-art-motion': { NoahPinMotion: () => null }, './noah-appearance': { useNoahAppearance: () => 'dark' }, './noah-adult': { NoahAdultGate: () => null, useNoahAdultAllowed: () => false }, './noah-agent-feedback': none, './noah-character-line': none, './noah-detail-pending': none },
    fetch: () => ({ body: { ownerScope: owner, agents } }) });
  const page = ui.mount('components/noah-personal-agents.tsx', { id: null });
  await page.flush();
  assert.deepEqual(page.find('li').map(node => /まだ使えません（試験に通っていません）/u.test(page.text(node))), [true, false, false]);
});

void test('詳細で、試験に通っていない Agent は「試しに使う」、ほかは「使う」（英語も）', async () => {
  const none = { default: () => null };
  for (const [trial, locale, label] of [['untested', 'ja', '試しに使う'], ['untested', 'en', 'Try it out'], ['passed', 'ja', '使う'], [undefined, 'ja', '使う']]) {
    const agent = { id, name: '表', summary: 's', input: 'i', outcome: 'o', acceptance: 'a', ...(trial ? { trial } : {}) };
    const ui = screen({ locale, modules: { ...modules, './noah-app-icon': none, './noah-art-motion': { NoahPinMotion: () => null }, './noah-appearance': { useNoahAppearance: () => 'dark' }, './noah-adult': { NoahAdultGate: () => null, useNoahAdultAllowed: () => false }, './noah-agent-feedback': none, './noah-character-line': none, './noah-detail-pending': none },
      fetch: ({ url }) => ({ body: { ownerScope: owner, ...(url.startsWith('/api/noah/personal-agents') ? { agent } : { connection: null, jobs: [] }) } }) });
    const page = ui.mount('components/noah-personal-agents.tsx', { id }); await page.flush();
    assert.equal(page.find('a').filter(node => node.props.href === '#noah-personal-use' && page.text(node) === label).length >= 1, true, label);
    assert.equal(page.nodes().some(node => node.props['data-eve-trial'] === 'untested'), trial === 'untested');
  }
});
