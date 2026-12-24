import test from 'node:test';
import assert from 'node:assert/strict';
import { receivedJobs, resultExcerpt } from '../lib/noah-result-timeline.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { MARKET_MODULES, marketDetail } from './fixtures/noah/market-detail.mjs';

const ownerScope = 'owner-v1:' + 'a'.repeat(64);
const job = (n, extra = {}) => ({ id: 'job-' + n, finishedAt: 1000 * n, tool: 'lookup', mode: 'cloud',
  host: 'example.test', state: 'succeeded', stopRequested: false, ...extra });
const jobs = [job(1), job(3), job(2)];
function timeline(overrides = {}, scope = ownerScope) {
  const ui = screen({ fetch: async ({ url }) => {
    if (overrides[url]) return overrides[url];
    if (url === '/api/noah/ask') return { body: { asks: jobs, ownerScope } };
    const item = jobs.find(j => url.endsWith('/' + j.id));
    return { body: { ...item, ownerScope, result: { text: '成果 ' + item.id } } };
  } });
  return { ui, page: ui.mount('components/noah-result-timeline.tsx', { ownerScope: scope }) };
}

void test('only received, dated, unique results appear, ordered by finish time', () => {
  const inputs = [...jobs, job(1), job(4, { state: 'failed' }), job(5, { state: 'queued' }),
    job(6, { delivery: 'missing_image' }), job(7, { finishedAt: undefined }), job(8, { stopRequested: true })];
  assert.deepEqual(receivedJobs(inputs).map(j => j.id), ['job-3','job-2','job-1']);
  assert.equal(resultExcerpt(job(1)), null);
  assert.equal(resultExcerpt(job(1, { cloudFiles: [{ name: 'notes.txt' }] })).text, 'notes.txt');
  const standing = text => resultExcerpt(job(1, { standing: true, result: { text } }));
  assert.equal(standing('変化なし\n@@noah\nsay:no'), null);
  assert.equal(standing('次の提案\n@@noah\nremember:secret||private').text, '次の提案');
  assert.equal(resultExcerpt(job(1, { result: { text: '文中の@@noah' } })).text,'文中の@@noah');
});
void test('guest and owner changes never disclose previous results', async () => {
  const guest = timeline({}, null);
  await guest.page.flush();
  assert.equal(guest.ui.calls.length, 0);
  for (const path of ['/api/noah/ask', '/api/noah/ask/job-2']) {
    const { page } = timeline({ [path]: { body: { ownerScope: 'owner-v1:' + 'b'.repeat(64) } } });
    await page.flush();
    assert.match(page.text(), /利用者が変わりました/);
    assert.doesNotMatch(page.text(), /成果 job-/);
  }
});
void test('read-only first page, earlier results, return to original job and work planner', async () => {
  const { page, ui } = timeline();
  await page.flush();
  assert.deepEqual(ui.calls.map(c=>c.url),['/api/noah/ask','/api/noah/ask/job-3','/api/noah/ask/job-2']);
  assert.match(page.text(), /成果 job-3.*成果 job-2/s);
  assert.doesNotMatch(page.text(), /成果 job-1/);
  await page.click('前の成果を見る');
  await page.flush();
  assert.match(page.text(), /成果 job-1/);
  assert.ok(page.find('a').some(n => n.props.href === '/noah/tasks/job-1?from=results'));
  assert.ok(page.find('a').some(n => n.props.href === '/noah/engineering?starter=work-planner'));
  assert.ok(ui.calls.every(c => c.method === 'GET'));
});
void test('partial failure keeps good results and offers refresh', async () => {
  const { page } = timeline({ '/api/noah/ask/job-2': { status: 503 } });
  await page.flush();
  assert.match(page.text(), /成果 job-3/);
  assert.match(page.text(), /読み込めませんでした/);
});
void test('before connecting, show an example, destination, and how to start', async () => {
  const detail = marketDetail(true, { pin: { give:'駅名',get:'発車時刻',title:'時刻表',scene:'sort' } });
  const ui = screen({ modules: MARKET_MODULES, fetch:async ({url})=>url.startsWith('/api/noah/intake?') ? {body:detail}:{status:404} });
  const page = ui.mount('components/noah-ready-detail.tsx', { id: detail.id, initialDetail: detail });
  await page.flush();
  const receipt = page.nodes().find(n=>n.props['data-noah-delivery']==='work');
  assert.ok(receipt);
  assert.match(page.text(receipt),/発車時刻.*受け取る場所.*成果のタイムライン.*依頼を送る/s);
  assert.ok(ui.calls.every(c => c.method === 'GET'));
});
