import test from 'node:test';
import assert from 'node:assert/strict';
import * as cloud from '../lib/noah-cloud-contract.ts';
import { screen as baseScreen } from './fixtures/noah/screen.mjs';
import * as workPanels from '../lib/noah-work-panels.ts';

/** 画面の試験の台に、コマの lib の本物を足す（通信も保存もしない式だけ）。 */
const screen = options => baseScreen({ ...options, modules: { '@/lib/noah-work-panels': workPanels, ...options.modules } });

const projectId = cloud.NOAH_EVE_HERMES_PROJECT;
const component = 'components/noah-cloud-agent.tsx';
function view(jobs = [], locale = 'ja') {
  return screen({
    locale,
    modules: {
      '@/lib/noah-cloud-contract': cloud,
      './noah-ready-detail': { default: () => null },
      './noah-workspace-panel': { default: () => null },
    },
    fetch: () => ({ body: { ownerScope: 'owner', connection: null, jobs } }),
  });
}

void test('the built-in Agent shows the recorded example before anything is submitted', async () => {
  const ui = view();
  const thinking = ui.mount(component, { projectId, profile: 'thinking', providerFamilyId: null });
  await thinking.tick(0);
  assert.match(thinking.text(), /モデル消費 0 トークン/);
  assert.match(thinking.text(), /考えや作業を1行ずつ書く/);
  assert.doesNotMatch(thinking.text(), /Cloudflareのモデルに送信|2,191 トークン/);
  const memory = ui.mount(component, { projectId, profile: 'memory', providerFamilyId: null });
  await memory.tick(0);
  assert.match(memory.text(), /4,406 トークン/);
  const hermes = ui.mount(component, { projectId, profile: 'hermes', providerFamilyId: null });
  await hermes.tick(0);
  assert.match(hermes.text(), /9,188 トークン/);
  assert.match(memory.text(), /1件につき最大 4 回/);
  assert.equal(ui.calls.filter(call => call.method === 'POST').length, 0);
});

void test('without a published sample the Agent uses its own previous successful usage', async () => {
  const personal = { id: 'personal', input: '日程をまとめる', ownerScope: 'owner' };
  const empty = view().mount(component, { projectId, profile: 'hermes', providerFamilyId: null, personal });
  await empty.tick(0);
  assert.match(empty.text(), /目安は、依頼の利用記録ができると表示/);
  const jobs = [
    { id: 'failed', state: 'failed', calls: 2, files: [], usage: { inputTokens: 422, outputTokens: 100, neurons: 11 } },
    { id: 'finished', state: 'returned', calls: 1, files: [], usage: { inputTokens: 1295, outputTokens: 55, neurons: 25 } },
  ];
  const account = view(jobs, 'en').mount(component, { projectId, profile: 'hermes', providerFamilyId: null, personal });
  await account.tick(0);
  assert.match(account.text(), /Estimated tokens per request · 1,350 tokens/);
  assert.match(account.text(), /This Agent’s last recorded usage · 1,295 input and 55 output tokens/);
  assert.match(account.text(), /422 input and 100 output tokens/, 'job history still reports the usage of failed jobs');
});

// 漫画のコマの部品へ渡した値を見るための、差し替え。
const panelProps = () => { const seen = []; return { seen, './noah-work-panels': { NoahWorkPanels: props => { seen.push(props); return { type: 'work-panels', props: {}, key: null }; } } }; };
void test('クラウドの仕事: コマを状態の文より前に出し、看板は終わった仕事だけ。本人が変わったら前の成果は残らない', async () => {
  const { seen, ...stub } = panelProps();
  const job = (id, state, text) => ({ id, state, prompt: 'p', calls: 1, files: [], revision: 1, ...(text ? { result: { text } } : {}) });
  let body = { ownerScope: 'owner', connection: null, jobs: [job('d', 'running', '途中の文'), job('c', 'returned', '# 春の計画'), job('b', 'unknown'), job('a', 'failed')] };
  const ui = screen({ modules: { '@/lib/noah-cloud-contract': cloud, './noah-ready-detail': { default: () => null }, './noah-workspace-panel': { default: () => null }, ...stub },
    fetch: ({ url }) => ({ body: url.includes('jobId=') ? { ownerScope: body.ownerScope, job: body.jobs[0] } : body }) });
  const personal = { id: 'personal', name: '計画係', input: '', ownerScope: 'owner' };
  const page = ui.mount(component, { projectId, profile: 'hermes', providerFamilyId: null, personal });
  await page.tick(0);
  const articles = page.find('article');
  assert.deepEqual(articles.map(node => page.nodes(node).some(child => child.type === 'work-panels')), [true, true, false, true], '結果を確かめられない仕事には出さない');
  const order = page.nodes(articles[0]);
  assert.ok(order.findIndex(node => node.type === 'work-panels') < order.findIndex(node => node.type === 'strong'));
  const [running, done, failed] = seen.slice(-3);
  assert.deepEqual([running.run.state, running.sign, running.compact, running.episode.number], ['running', null, false, 3]);
  assert.equal(running.episode.previous.state, 'succeeded');
  assert.deepEqual([done.run.state, done.compact, done.episode.number], ['succeeded', true, 2]);
  assert.ok(done.sign?.title);
  assert.deepEqual([failed.run.state, failed.sign, failed.episode.number], ['failed', null, 1]);
  assert.ok(seen.every(props => props.run.steps[0].agent.name === '計画係'));

  // 一覧が上限に届いた時は、番号を出さない。
  body = { ...body, jobs: Array.from({ length: 20 }, (_, n) => job('j' + n, 'returned', '成果')) };
  const full = ui.mount(component, { projectId, profile: 'hermes', providerFamilyId: null, personal });
  await full.tick(0);
  assert.equal(seen.at(-1).episode, null);

  // 別の本人の記録が届いたら、コマも看板も消える。
  seen.length = 0;
  body = { ...body, ownerScope: 'someone-else' };
  const other = ui.mount(component, { projectId, profile: 'hermes', providerFamilyId: null, personal });
  await other.tick(0);
  assert.equal(seen.length, 0);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});
