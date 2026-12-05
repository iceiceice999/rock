import test from 'node:test';
import assert from 'node:assert/strict';
import { noahOfficePresence, noahOfficeWorks } from '../lib/noah-agent-office.ts';
import { screen } from './fixtures/noah/screen.mjs';

const agentId = 'project-' + 'a'.repeat(64);
const olderWork = { agentId, id: 'first', state: 'running', updatedAt: 10, stopRequested: false };
const latestWork = { agentId, id: 'second', state: 'succeeded', updatedAt: 20, finishedAt: 20 };
const tabs = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const localStorage = { getItem: () => JSON.stringify([{ id: agentId, name: 'LTX Motion Studio' }]) };
const unit = 'components/noah-agent-office.tsx';

void test('an active request stays on the Agent desk ahead of a newer finished request', () => {
  assert.equal(noahOfficeWorks([latestWork, olderWork]).get(agentId).id, 'first');
  assert.equal(noahOfficeWorks([{ ...olderWork, state: 'queued' }, latestWork]).get(agentId).id, 'first');
  assert.deepEqual(noahOfficePresence({ id: agentId, tab: tabs, open: true }), { id: agentId, tab: tabs, open: true });
  assert.equal(noahOfficePresence({ id: 'other', tab: tabs, open: true }), null);
});

void test('the office uses only work from the current owner and changes the desk when a run finishes', async () => {
  let answer = { ownerScope: 'owner', asks: [latestWork, olderWork] };
  const ui = screen({
    localStorage,
    modules: { './noah-companion-portrait': { default: ({ mood }) => ({ type: 'span', props: { 'data-mood': mood } }) } },
    fetch: async request => {
      assert.equal(request.url, '/api/noah/ask');
      assert.equal(request.method, 'GET');
      return { body: answer };
    },
  });
  const page = ui.mount(unit, { ownerScope: 'owner' });
  await page.flush();
  assert.equal(page.find('li')[0].props['data-office-status'], 'working');
  assert.equal(page.find('a', '仕事の詳細')[0].props.href, '/noah/tasks/first');
  assert.match(page.text(), /作業中 1件/);
  answer = { ownerScope: 'owner', asks: [latestWork] };
  await page.tick(5000);
  assert.equal(page.find('li')[0].props['data-office-status'], 'done');
  assert.equal(page.find('a', '仕事の詳細')[0].props.href, '/noah/tasks/second');
  answer = { ownerScope: 'another-owner', asks: [olderWork] };
  await page.tick(5000);
  assert.equal(page.find('a', '仕事の詳細').length, 0);
  assert.doesNotMatch(page.text(), /作業中 1件|作業中 0件/);
  assert.match(page.text(), /仕事の状態を取得できませんでした/);
});

void test('added Agents share a round table and additional Agents start the next table', async () => {
  const agents = Array.from({ length: 7 }, (_, index) => ({ id: 'project-' + String(index).repeat(64), name: 'Agent ' + (index + 1) }));
  const ui = screen({
    localStorage: { getItem: () => JSON.stringify(agents) },
    modules: { './noah-companion-portrait': { default: () => null } },
    fetch: async () => ({ body: { ownerScope: 'owner', asks: [] } }),
  });
  const page = ui.mount(unit, { ownerScope: 'owner' });
  await page.flush();
  const tables = page.find('ul').filter(node => Object.hasOwn(node.props, 'data-noah-round-table'));
  const seats = tables.map(table => page.nodes(table).filter(node => node.type === 'li'));
  assert.deepEqual(seats.map(group => group.length), [6, 1]);
  assert.equal(new Set(seats[0].map(seat => JSON.stringify(seat.props.style))).size, 6);
  assert.equal(page.find('li').filter(seat => seat.props['data-office-status'] === 'idle').length, agents.length);
});
