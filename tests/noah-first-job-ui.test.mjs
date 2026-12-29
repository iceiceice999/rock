import test from 'node:test';
import assert from 'node:assert/strict';
import * as noahSurface from '../lib/noah-surface.ts';
import * as cloudContract from '../lib/noah-cloud-contract.ts';
import * as botNotice from '../lib/noah-bot-notice.ts';
import { createNoahProjectApi } from '../lib/noah-project-api.ts';
import { mergeNoahMarketplaceDirectory } from '../lib/noah-marketplace-directory.ts';
import { noahFirstJobs } from '../lib/noah-first-jobs.ts';
import * as theaterFilms from '../lib/noah-theater-films.ts';
import * as trainingPlugin from '../lib/noah-training-plugin.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import { NOAH_WISH_EVE_KEY } from '../lib/noah-wish-store.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { siteTool } from '../toolkits/noah-affiliate-agents/site-diagnostics.mjs';
import { NOAH_LOCALES, noahTranslate } from '../lib/noah-i18n.ts';

function feedScreen(options) {
  const observers = new Set();
  const ui = screen({...options,
    fetch: async request => {
      if (request.url === '/api/noah/combinations') return { body: [] };
      if (request.url === '/api/noah/profile/companion') {
        assert.equal(request.method, 'GET', 'opening the catalog must never draw a companion');
        return { body: { ownerScope: 'test-owner', available: true, companion: { id: 'fixture-instance', characterId: 'mugi' } } };
      }
      return options.fetch(request);
    },
    hostElement:(type,props)=>props['data-noah-feed-end']!==undefined ? {end:true} : options.hostElement?.(type,props),
    IntersectionObserver:class {
      constructor(callback){this.callback=callback;}
      observe(target){if(target.end)observers.add(this);}
      disconnect(){observers.delete(this);}
    },
  });
  ui.advance=async home=>{for(const observer of observers)observer.callback([{isIntersecting:true}]);await home.flush();};
  return ui;
}

async function switchLayout(home, label) {
  const [button] = home.find('button', label);
  assert.ok(button, label);
  button.props.onClick({ currentTarget: { closest: () => null } });
  await home.flush();
}

const project = 'project-' + 'a'.repeat(64);
const choices = (await noahFirstJobs([], false)).map(job => ({
  ...job, href: `/noah?project=${project}&firstJob=${job.id}`,
}));
const quiet = { default: () => null };
const sharedModules = {
  './noah-timeline': quiet, './noah-pin-grid': quiet, './noah-work-list': quiet,
  '@/lib/owner-intent': ownerIntent, '@/lib/noah-cloud-contract': cloudContract,
  '@/lib/noah-theater-films': theaterFilms,
  '@/lib/noah-training-plugin': trainingPlugin,
};
const modules = { ...sharedModules, './noah-ready-detail': quiet };
const pageReply = firstJobs => ({ items: [], total: 0, nextCursor: null, ownerScope: null, firstJobs });
const detail = (ui, firstJob) => ui.mount('components/noah-project-detail.tsx', { id: project, firstJob });

void test('the public home has one collection and available task links inside their matching card', async () => {
  const realModules = { ...modules,
    './noah-storefront': { default: ({cards}) => ({type:'section',props:{'data-noah-storefront':true,'data-card-count':cards.length,children:'STORE HOME'}}) },
  }; delete realModules['./noah-pin-grid'];
  const items = [{id:'family-memory',feedbackId:project,name:'Memory',topic:'data',external:false,savedIn:[],shape:1}];
  const ui = feedScreen({modules:realModules, fetch:async()=>({body:{...pageReply(choices.slice(1)),items,total:1}})});
  const home = ui.mount('components/noah-home.tsx',{mode:'public'}); await home.flush();
  const grids=home.find('ul').filter(node=>node.props['data-agent-pin-grid']);
  assert.equal(grids.length,1);
  assert.equal(home.find('h1','Agentを見つける').length,1);
  assert.doesNotMatch(home.text(),/Today|注目のAgent|何をしたいですか|フォロー中/);
  assert.equal(home.find('section').filter(node => node.props.id === 'noah-collection').length,1);
  const card=home.find('li').find(node=>node.props['data-agent-pin-id']==='family-memory');
  for(const job of choices.slice(1)) {
    const link=home.find('a',job.title)[0];
    assert.equal(link.props.href,job.href); assert.ok(home.nodes(card).includes(link));
  }
  assert.equal(home.find('a',choices[0].title).length,0);
  for (const label of ['購入履歴', 'ストアに載せる', 'eSIM専用クラウド（準備中）', '接続状況を確認']) {
    assert.equal(home.find('a', label).length, 0, label);
  }
  assert.equal(home.find('summary', '利用状況').length, 0);
  assert.equal(home.find('section').filter(node => node.props['data-noah-storefront']).length, 0);
  assert.doesNotMatch(home.text(), /なにが\s*ほしい/);
  assert.equal(home.find('a', '相棒のムギに会う').length, 0);
  // ホームを開いた事を 1 回数える通信（POST /api/noah/home-signal。docs/noah/spec-250-first-look.md の 5 章）が加わった。
  // W-noah-character-1: 本人が着せた姿も 1 回だけ読む（GET。読むだけ）。
  assert.deepEqual(ui.calls.map(call => call.url.split('?')[0]).sort((a, b) => a.localeCompare(b)), [
    // W-noah-job-create-4: 「仕事を作る」が開いているかを 1 回だけ読む（GET。閉じている間は、画面は変わらない）。
    '/api/noah/characters', '/api/noah/combinations', '/api/noah/create', '/api/noah/discover', '/api/noah/home-signal',
  ]);
  assert.ok(ui.calls.every(call => call.method === 'GET' || call.url === '/api/noah/home-signal'));
});

void test('catalog cards appear once with or without an available featured job', async () => {
  const realModules = { ...modules }; delete realModules['./noah-pin-grid'];
  const agentIds = ['coconala', 'mr-citations', 'mr-free-article'].map(id => 'market:tool:' + id);
  const externalAgents = (await mergeNoahMarketplaceDirectory([], []))
    .map(entry => entry.card).filter(card => agentIds.includes(card.id));
  const items = [
    ...['a','b','c','d','e','f'].map(key=>({id:'project-'+key.repeat(64),name:'Agent '+key,topic:'dev',external:true,savedIn:[]})),
    ...externalAgents,
  ];
  for(const jobs of [[choices.find(job=>job.id==='memory')],[]]) {
    const ui=feedScreen({modules:realModules,fetch:async()=>({body:{...pageReply(jobs),items,total:items.length}})});
    const home=ui.mount('components/noah-home.tsx',{mode:'public'});await home.flush();
    const cards = home.find('li').filter(node => node.props['data-agent-pin-id']);
    // 仕様書 250 の 2.2: 収益業務パックは先頭から 30 枚より後ろ。一覧が 30 枚より短く続きが無い時は末尾。
    assert.deepEqual(cards.map(node => node.props['data-agent-pin-id']),
      [...items.map(item => item.id), 'noah-revenue-pack']);
    for (const id of agentIds) {
      const card = cards.find(node => node.props['data-agent-pin-id'] === id);
      assert.ok(home.nodes(card).some(node => node.type === 'a' && node.props.href === `/noah?project=${encodeURIComponent(id)}`));
    }
    assert.equal(home.find('ul').filter(node=>node.props['data-agent-pin-grid']).length,1);
    assert.ok(ui.calls.every(call=>(call.url.startsWith('/api/noah/discover?') || ['/api/noah/combinations', '/api/noah/profile/companion', '/api/noah/home-signal', '/api/noah/characters?view=worn', '/api/noah/create'].includes(call.url))));
    assert.ok(ui.calls.filter(call => call.url === '/api/noah/characters?view=worn').length <= 1);
    assert.ok(ui.calls.filter(call => call.url === '/api/noah/create').length <= 1);
  }
});

void test('every page of catalog results uses pins and keeps the catalog actions separate', async () => {
  const items = Array.from({ length: 7 }, (_, index) => ({
    id: 'catalog-' + index, name: 'Agent ' + index, topic: 'work', shape: index % 3,
    summary: 'Agent purpose', provider: 'Test provider', external: index > 0,
    href: '/noah/ready/agent?id=local', savedIn: [],
  }));
  const ui = feedScreen({ fetch: async ({ url }) => {
    const next = new URL(url, 'https://avoado.si').searchParams.get('cursor') === '6';
    return { body: { items: next ? items.slice(6) : items.slice(0, 6), nextCursor: next ? null : '6', total: 7, ownerScope: 'test-owner' } };
  } });
  const home = ui.mount('components/noah-pin-home.tsx', {});
  await home.flush();
  const pins = () => home.find('li').filter(node => node.props['data-agent-pin-id']);
  assert.deepEqual(pins().map(row => row.props['data-agent-pin-id']), items.slice(0, 6).map(item => item.id));
  await ui.advance(home);
  await home.flush();
  assert.deepEqual(pins().map(row => row.props['data-shape']), items.map(item => item.shape));
  const nodes = home.nodes(pins()[0]);
  const face = nodes.find(node => node.type === 'a');
  assert.equal(face.props.href, items[0].href);
  assert.equal(home.nodes(face).some(node => node.type === 'button'), false);
  assert.equal(nodes.some(node => node.props?.['aria-label'] === 'Agent 0を保存'), true);
  assert.equal(nodes.some(node => node.props?.['aria-label'] === 'その他の操作'), true);
  const last = home.nodes(pins().at(-1));
  assert.equal(last.find(node => node.type === 'a').props.href, '/noah?project=catalog-6');
  assert.equal(last.some(node => node.type === 'button'), false);
});

void test('only available matching tasks are passed to the shared grid without a separate purpose section', async () => {
  const memory=choices.find(job=>job.id==='memory');
  let passed;
  const ui=feedScreen({modules:{...modules,'./noah-pin-grid':{default:props=>{passed=props.jobs;return null;}}},fetch:async()=>({body:pageReply([memory,{...choices[0],href:null}])})});
  const home=ui.mount('components/noah-home.tsx',{mode:'public'});await home.flush();
  assert.deepEqual(passed,[memory]);
  assert.equal(home.find('h3').length,0);
  assert.ok(home.find('span').some(node=>node.props.id==='first-jobs'&&node.props.tabIndex===-1));
});

void test('all unavailable and a failed lookup both preserve exploration and saved results; the local home does not request choices', async () => {
  for (const state of ['unavailable', 'error', 'local']) {
    const visibleModules = { ...modules,
      './noah-storefront': { default: () => ({type:'section',props:{'data-noah-storefront':true,children:'STORE HOME'}}) },
    }; delete visibleModules['./noah-pin-grid'];
    const ui = feedScreen({ search: state === 'local' ? '' : '?view=discover', modules: visibleModules, fetch: async () => state === 'error' ? { status: 503, body: { error: 'offline' } } : { body: pageReply(choices.map(job => ({ ...job, href: null }))) } });
    const home = ui.mount('components/noah-home.tsx', { mode: state === 'local' ? 'local' : 'public' });
    await home.flush();
    const catalog = ui.calls.find(call => call.url.startsWith('/api/noah/discover?'));
    assert.ok(catalog);
    assert.equal(catalog.url.includes('firstJobs'), state !== 'local');
    assert.equal(ui.calls.some(call => call.url === '/api/noah/profile/companion'), false);
    assert.equal(home.find('section').filter(node => node.props.id === 'noah-collection').length,1);
    assert.equal(home.find('section').filter(node => node.props['data-noah-storefront']).length, 0);
    assert.equal(ui.calls.some(call => call.url === '/api/noah/polls/motor'), false);
    assert.doesNotMatch(home.text(), /街角アンケート|このモーター使う/);
    assert.equal(home.find('h1','Agentを見つける').length,1);
    if(state==='error') { assert.match(home.text(),/offline/); assert.equal(home.find('button','再試行').length,1); }
    else if (state === 'local') assert.match(home.text(), /この条件のAgentはまだありません/);
    else assert.ok(home.find('a').some(link => link.props.href === '/noah?view=discover&pack=revenue'));
  }
});

void test('loading the next page of cards preserves the selected task links without another availability lookup', async () => {
  let passed;
  const ui = feedScreen({ modules:{...modules,'./noah-pin-grid':{default:props=>{passed=props.jobs;return null;}}}, fetch: async ({url}) => {
    const params = new URL(url, 'https://noah.test').searchParams;
    return params.get('cursor') === '0'
      ? { body: { ...pageReply(choices), nextCursor: '20' } }
      : { body: pageReply(undefined) };
  } });
  const home = ui.mount('components/noah-home.tsx', { mode: 'public' });
  await home.flush();
  await ui.advance(home);
  const catalogCalls = ui.calls.filter(call => call.url.startsWith('/api/noah/discover?'));
  assert.equal(catalogCalls.length, 2);
  assert.ok(!catalogCalls[1].url.includes('firstJobs'));
  assert.equal(ui.calls.filter(call => call.url === '/api/noah/combinations').length, 1);
  assert.deepEqual(passed, choices);
});

void test('hiding a card reached on a later page also removes its matching task from the home', async () => {
  const otherId = 'project-' + 'b'.repeat(64), retained = { ...choices[1], href: choices[1].href.replace(project, otherId) };
  let passed;
  const ui = feedScreen({ modules: { ...modules, './noah-pin-grid': { default: ({items, onHide,jobs}) => {passed=jobs;return items.map(item => ({
    type: 'button', props: { children: 'Hide ' + item.id, onClick: () => onHide(item.id) },
  }));} } }, fetch: async ({url, method, body}) => {
    if (method === 'POST') { assert.equal(body.familyId, 'family-hidden'); return { body: {} }; }
    const cursor = new URL(url, 'https://noah.test').searchParams.get('cursor');
    return cursor === '0' ? { body: { ...pageReply([choices[0], retained]), nextCursor: '20' } }
      : { body: { ...pageReply(undefined), items: [{ id: 'family-hidden', feedbackId: project }] } };
  } });
  const home = ui.mount('components/noah-home.tsx', { mode: 'public' });
  await home.flush(); await ui.advance(home); await home.click('Hide family-hidden');
  assert.equal(home.find('a', choices[0].title).length, 0);
  assert.deepEqual(passed,[retained]);
});

for (const job of choices.filter(job => job.operation)) {
  void test(`${job.id} opens only the matching operation and goes to the owned result after explicit submission`, async () => {
    const requests = [], id = 'work-123';
    const ui = feedScreen({ modules, fetch: async request => {
      const url = new URL(request.url, 'https://noah.test');
      if (url.pathname === '/api/noah/discover/project') {
        assert.equal(url.searchParams.get('firstJob'), job.id);
        return { body: { card: {}, connection: { kind: 'setup', importHref: null }, firstJob: job } };
      }
      assert.equal(url.pathname, '/api/noah/provider');
      if (request.method === 'GET') return { body: { ownerScope: 'owner', plan: { host: 'https://provider.example', endpoints: [
        { name: 'unrelated', fields: [] },
        { name: job.operation, digest: 'verified', fields: [{ name: 'url', kind: 'text', label: '公開サイトのURL', optional: false }] },
      ] } } };
      requests.push(request);
      return { body: { id, ownerScope: 'owner' } };
    } });
    const page = detail(ui, job.id);
    await page.flush();
    assert.equal(page.text(page.find('h1')[0]), job.title);
    assert.ok(page.text().includes(job.input) && page.text().includes(job.output));
    assert.equal(page.find('a', '目的を選び直す')[0].props.href, '/noah#first-jobs');
    assert.equal(page.find('a', '保存した成果を見る')[0].props.href, '/noah/saved?tab=results');
    assert.equal(page.find('form').length, 0);
    await page.click('診断の入力欄を開く');
    assert.equal(page.find('select').length, 0);
    assert.ok(!page.text().includes('unrelated'));
    assert.equal(requests.length, 0);
    await page.change(page.find('textarea')[0], 'https://shop.example/');
    await page.submit(page.find('form')[0]);
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].body.input, { url: 'https://shop.example/' });
    assert.equal(requests[0].body.api, job.operation);
    assert.equal(requests[0].headers[ownerIntent.OWNER_SCOPE_HEADER], 'owner');
    assert.deepEqual(ui.visits, ['/noah/tasks/' + id]);
  });
}

void test('the chosen project and operation must still match at the destination', async () => {
  const job = choices[0];
  for (const stale of ['project', 'operation']) {
    const ui = feedScreen({ modules, fetch: async ({url}) => url.startsWith('/api/noah/discover/project?')
      ? { body: { card: {}, connection: { kind: 'setup' }, firstJob: stale === 'project' ? undefined : job } }
      : { body: { ownerScope: 'owner', plan: { endpoints: [{ name: 'unrelated', fields: [] }] } } } });
    const page = detail(ui, job.id);
    await page.flush();
    if (stale === 'operation') await page.click('診断の入力欄を開く');
    assert.match(page.text(), /現在利用できません/);
    assert.ok(page.find('a', '目的を選び直す').length);
    assert.equal(page.find('form').length, 0);
    assert.ok(ui.calls.every(c => c.method === 'GET'));
  }
});

void test('Memory opens an empty note field, accepts only a deliberate request, then shows the returned result', async () => {
  const job = choices.find(choice => choice.id === 'memory'), prompt = '春の展示会は田中さんが会場を担当。';
  const jobs = [];
  const ui = feedScreen({ modules, fetch: async ({url, method, body}) => {
    if (url.startsWith('/api/noah/discover/project?')) return { body: { card: {}, connection: { kind: 'cloud', profile: 'memory', providerFamilyId: null }, firstJob: job } };
    if (method === 'POST') {
      assert.equal(body.action, 'start'); assert.equal(body.prompt, prompt);
      jobs.push({ id: body.jobId, prompt, state: 'returned', result: { text: '田中さん：会場担当' }, files: [] });
    }
    return { body: { ownerScope: 'owner', connection: { id: 'conn', state: 'connected' }, jobs } };
  } });
  const page = detail(ui, job.id);
  await page.flush(); await page.tick(0);
  assert.ok(page.text().includes(job.title) && page.text().includes(job.output));
  const field = page.find('textarea').find(node => node.props.id === 'cloud-prompt-memory');
  assert.equal(field.props.value, ''); assert.match(field.props.placeholder, /人と担当/);
  assert.equal(page.find('label', '整理したいメモ')[0].props.htmlFor, field.props.id);
  assert.ok(page.find('button', '依頼する')[0].props.disabled);
  assert.ok(ui.calls.every(c => c.method === 'GET'));
  await page.change(field, prompt); await page.submit(page.find('form')[0]);
  assert.equal(jobs.length, 1);
  assert.match(page.text(), /田中さん：会場担当/);
  assert.equal(page.find('a', '保存した成果を見る')[0].props.href, '/noah/saved?tab=results');
});

void test('English and other supported locales retain the meaning of first-party diagnosis and consent fields', async () => {
  for (const job of choices.filter(job => job.operation)) {
    const tool = siteTool(job.id);
    const fields = Object.entries(tool.inputSchema.properties).map(([name, prop]) => ({
      name, label: prop.title, kind: prop.enum ? 'choice' : prop.type === 'string' ? 'text' : 'boolean', choices: prop.enum,
    }));
    for (const locale of NOAH_LOCALES.filter(lang => lang !== 'ja')) {
      for (const text of [tool.description, ...fields.flatMap(field => [field.label, ...(field.choices ?? [])])]) {
        assert.notEqual(noahTranslate(locale, text), text, locale + ' ' + text);
      }
    }
    const ui = feedScreen({ modules, locale: 'en', fetch: async ({url}) => url.startsWith('/api/noah/discover/project?')
      ? { body: { card: {}, connection: {kind:'setup'}, firstJob:job } }
      : { body: { ownerScope: 'owner', plan: { host: 'https://provider.example', endpoints: [{ name: job.operation, description: tool.description, fields }] } } } });
    const page = detail(ui, job.id);
    await page.flush(); await page.click('Open the assessment form');
    assert.match(page.text(), /permission to run this assessment/);
    assert.match(page.text(), job.id === 'wordpress-maintenance' ? /report will be public, and Google/ : /URL will be sent to AgenticCart/);
    assert.equal(page.find('input').every(input => !input.props.checked), true);
    assert.equal(page.find('button', 'Send and run').length, 1);
    if (job.id === 'ec-production') assert.equal(page.find('option','Assessment only')[0].props.value, JSON.stringify('診断のみ'));
  }
});

void test('the English Memory flow labels the destination, explicit connection, prompt, request confirmation and stop', async () => {
  const job = choices.find(choice => choice.id === 'memory');
  let connected = false, running = false;
  const work = { id:'work', state:'running', prompt:'Note text', files:[] };
  const ui = feedScreen({ modules, locale: 'en', fetch: async ({url, method, body}) => {
    if (url.startsWith('/api/noah/discover/project?')) return { body: { card:{}, connection:{ kind:'cloud', profile:'memory' }, firstJob:job } };
    if (method === 'POST') {
      if (!body.confirm && body.action !== 'stop') return { status:409, body:{confirmationRequired:true} };
      if (body.action === 'connect') connected=true;
      if (body.action === 'start') running=true;
      if (body.action === 'stop') running=false;
    }
    if (url.includes('jobId=')) return {body:{ownerScope:'owner',job:work}};
    return {body:{ownerScope:'owner', connection:connected?{id:'conn',state:'connected'}:null, jobs:running?[work]:[]}};
  } });
  const page = detail(ui, job.id);
  await page.flush(); await page.tick(0);
  assert.match(page.text(), /input is sent to Noah’s cloud and a Cloudflare model/);
  await page.click('Connect to get started');
  assert.match(page.text(), /Review the input and its destination/);
  await page.click('Confirm connection');
  assert.match(page.find('textarea').find(node => node.props.id === 'cloud-prompt-memory').props.placeholder, /responsible for what/);
  await page.change(page.find('textarea').find(node => node.props.id === 'cloud-prompt-memory'), 'Note text');
  await page.submit(page.find('form')[0]);
  await page.click('Confirm request');
  assert.match(page.text(), /Requests and results/);
  assert.match(page.text(), /Note text/);
  await page.click('Stop');
  assert.equal(running, false);
});


void test('a ready project uses the family detail once and shows a dated source even without ratings', async () => {
  const familyId = 'mcp-registry:ai.callmcp/server';
  const listing = 'https://registry.modelcontextprotocol.io/v0.1/servers/ai.callmcp%2Fserver/versions/latest';
  const detailIds = [];
  const ui = feedScreen({ modules: { ...modules, './noah-ready-detail': {
    default: ({ id, sourceNotes }) => { detailIds.push(id); return sourceNotes; },
  } }, fetch: async () => ({ body: {
    card: { id: familyId, sources: [{ source: 'mcp-registry', sourceUrl: listing, observedAt: 1795433820330 }] },
    connection: { kind: 'ready', familyId },
  } }) });
  const page = detail(ui);
  await page.flush();
  assert.deepEqual(new Set(detailIds), new Set([familyId]));
  assert.equal(page.find('a', 'Agentを探す').length, 0);
  assert.equal(page.find('a', 'MCP Registry')[0].props.href, listing);
  assert.equal(page.find('time')[0].props.dateTime, new Date(1795433820330).toISOString());
  assert.equal(page.find('h2', '外部の評価').length, 0);
});

const trainingId = 'project-777248dbd7e37423d0bae088fc9201cfec479dd305b7d94a544cd22face444ad';
const trainingCard = { name: '法人のsi導入準備', topic: 'work', sources: [] };
const projectDetail = 'components/noah-project-detail.tsx';

function assertTrainingVideo(page, fullscreen = false, market = false) {
  const videos = page.find('video');
  assert.equal(videos.length, 1);
  const [video] = videos;
  assert.equal(video.props.src, '/noah/theater/training.mp4');
  assert.equal(video.props.poster, '/noah/theater/training.webp');
  assert.equal(video.props.controls, fullscreen ? undefined : true);
  assert.equal(video.props.playsInline, true);
  assert.equal(video.props.preload, fullscreen ? 'auto' : 'none');
  assert.equal(Boolean(video.props.autoPlay), fullscreen);
  assert.equal(Boolean(video.props.loop), fullscreen);
  if (fullscreen) {
    assert.equal(video.props['aria-label'], '会議の前の五分間');
    assert.ok(page.nodes().some(node => node.props['data-noah-fullscreen-detail'] === true));
    const target = page.nodes().find(node => node.props.id === 'noah-project-details');
    assert.equal(target.props.tabIndex, -1);
    // task 276（本人 2026-12-13）: 掲載中の Agent（market）は予測市場の並び。表紙の動画は、市場の部分の下、今の Noah の節の先頭（詳細の本体の中）。
    if (market) {
      assert.ok(page.nodes(target).includes(video));
      const rules = page.nodes().find(node => node.props['data-noah-market-section'] === 'rules');
      assert.ok(page.nodes().indexOf(rules) < page.nodes().indexOf(video));
    } else assert.ok(page.nodes().indexOf(video) < page.nodes().indexOf(target));
    assert.equal(page.find('a', '詳細 ↓').length, 0);
    assert.equal(page.find('a', 'Agentを探す').length, 0);
    assert.ok(page.find('summary', '使い方を読む').length);
    return video;
  }
  const figure = page.find('figure').find(node => page.nodes(node).includes(video));
  assert.ok(figure);
  assert.ok(page.nodes(figure).some(node => node.type === 'figcaption' && page.text(node).includes('会議の前の五分間')));
  return video;
}

void test('the training detail loops silently, switches themes and only adds a plugin after a deliberate click', async () => {
  const ui = feedScreen({ modules, fetch: async ({ url }) => url.startsWith('/api/noah/feedback')
    ? { body: { agentName: trainingCard.name, summary: { users: 0, crowns: 0, comments: 0, crowned: false }, comments: [], cursor: null, canComment: false, authenticated: false } }
    : { body: { card: trainingCard, connection: { kind: 'setup' } } } });
  const page = ui.mount(projectDetail, { id: trainingId });
  assert.equal(page.find('video').length, 0);
  await page.flush();
  assertTrainingVideo(page, true);
  assert.equal(page.find('h2', 'Noahで使う').length, 0);
  assert.equal(page.find('button', '使う').length, 0);
  assert.equal(page.find('summary', '利用設定').length, 0);
  assert.equal(page.find('button', 'プラグインを追加').length, 1);
  assert.ok(page.nodes().indexOf(page.find('h2', '詳細')[0]) < page.nodes().indexOf(page.find('h2', '口コミ・評価')[0]));
  const theme = () => page.nodes().find(node => node.props['data-noah-fullscreen-detail'])?.props['data-theme'];
  assert.equal(theme(), 'dark');
  assert.equal(page.find('button').some(node => ['ホワイトモード', 'ダークモード'].includes(node.props['aria-label'])), false);
  const preferences = ui.mount('components/noah-appearance.tsx');
  await preferences.change(preferences.find('select')[0], 'light');
  page.render();
  assert.equal(theme(), 'light');
  await preferences.change(preferences.find('select')[0], 'dark');
  page.render();
  assert.equal(theme(), 'dark');
  // W-noah-character-1: 本人が着せた姿も 1 回だけ読む（GET。読むだけ）。
  assert.deepEqual(ui.calls.map(call => [call.method, call.url]), [['GET', '/api/noah/discover/project?id=' + trainingId], ['GET', '/api/noah/characters?view=worn'], ['GET', '/api/noah/feedback?agent=' + trainingId]]);
});

void test('plugin addition persists the MCP definition, retries the same id and reopens an existing addition without running it', async () => {
  let saved, attempts = 0;
  const ui = feedScreen({ modules, fetch: async ({ url, method, body }) => {
    assert.equal(url, '/api/noah/agents');
    if (method === 'GET') return { body: { ownerScope: 'owner-a', agents: saved ? [saved] : [] } };
    assert.equal(body.rightsConfirmed, true);
    assert.deepEqual(body.manifest, trainingPlugin.noahTrainingPlugin);
    if (!attempts++) { saved = { id: body.id, manifest: body.manifest, uploadState: 'ready' }; return { status: 503, body: { error: '応答を確認できません。' } }; }
    assert.fail('a saved plugin must be found before creating another copy');
  } });
  const page = ui.mount('components/noah-training-plugin.tsx');
  await page.flush();
  assert.equal(ui.calls.length, 0);
  await page.click('プラグインを追加');
  assert.equal(page.find('a', 'プラグインを開く').length, 0);
  await page.click('プラグインを追加');
  assert.equal(page.find('a', 'プラグインを開く')[0].props.href, `/noah/agents/${saved.id}`);
  assert.equal(attempts, 1);
  assert.ok(ui.calls.every(call => call.url === '/api/noah/agents'));
});

void test('the ready training project keeps its connect button and renders the film on the family detail', async () => {
  const familyId = 'mcp-registry:test.provider/training';
  const ui = feedScreen({ modules: { ...sharedModules, '@/lib/noah-bot-notice': botNotice, './noah-ask': quiet }, fetch: async ({ url }) => {
    if (url === '/api/noah/discover/project?id=' + trainingId) return { body: {
      card: trainingCard, connection: { kind: 'ready', familyId },
    } };
    if (url === '/api/noah/intake?id=' + encodeURIComponent(familyId)) return { body: {
      ...trainingCard, id: familyId, summary: '', listed: true, ownerScope: null, connection: null, tools: 1, users: 0,
      connect: { badge: 'unverified', level: 1, placeLabel: '研修用クラウド', price: { model: 'free' } },
    } };
    return { body: { items: [], providers: [] } };
  } });
  const page = ui.mount(projectDetail, { id: trainingId });
  await page.flush();
  const video = assertTrainingVideo(page, true, true);
  const [connect] = page.find('button', '接続');
  assert.ok(connect);
  assert.ok(page.nodes().indexOf(video) < page.nodes().indexOf(connect));
  // task 276: 掲載中の Agent の詳細は、予測市場の入口も読む（GET だけ。何も書かない）。
  // 作業票 284: 掲載中の Agent の詳細は、応援の合計も読む（GET /api/noah/akira?support=。何も書かない）。
  const readPaths = ['/api/noah/discover/project', '/api/noah/intake', '/api/noah/registration', '/api/noah/pins', '/api/noah/feedback', '/api/noah/point-market', '/api/noah/akira', '/api/noah/characters'];
  assert.ok(ui.calls.every(call => call.method === 'GET' && readPaths.includes(call.url.split('?')[0])));
  assert.equal(ui.calls.filter(call => call.url.startsWith('/api/noah/discover/project')).length, 1);
  assert.ok(ui.calls.filter(call => call.url === '/api/noah/characters?view=worn').length <= 1);
  assert.ok(ui.calls.some(call => call.url === '/api/noah/feedback?agent=' + trainingId));
});

void test('a same-named project, a first-job entry, and a failed detail load have no training video', async () => {
  const setup = { card: trainingCard, connection: { kind: 'setup' } };
  const job = choices[0];
  for (const [props, reply, expected] of [
    [{ id: project }, { body: setup }, '法人のsi導入準備'],
    [{ id: trainingId, firstJob: job.id }, { body: { ...setup, firstJob: job } }, job.title],
    [{ id: trainingId }, { status: 503, body: { error: 'offline' } }, 'offline'],
  ]) {
    const ui = feedScreen({ modules, fetch: async () => reply });
    const page = ui.mount(projectDetail, props);
    await page.flush();
    assert.ok(page.text().includes(expected));
    assert.equal(page.find('video').length, 0);
    assert.ok(ui.calls.every(call => call.method === 'GET'));
  }
});

void test('appearance selected in preferences reaches home, account and Agent detail shells across navigation', async () => {
  let path = '/noah';
  const location = () => new URL(path, 'https://avoado.si');
  const ui = feedScreen({ modules: { ...modules,
    'next/navigation': { usePathname: () => location().pathname, useSearchParams: () => location().searchParams },
    '@/lib/noah-surface': noahSurface,
    './noah-revenue-pack': { NoahRevenuePackMenuItem: () => null },
  }, fetch: async () => ({ body: {} }) });
  const preferences = ui.mount('components/noah-appearance.tsx');
  const shell = ui.mount('components/noah-shell.tsx', { mode: 'public', children: 'Agent content' });
  const appearance = () => shell.find('div').find(node => node.props['data-noah-surface'])?.props['data-theme'];
  for (const value of ['light', 'dark']) {
    await preferences.change(preferences.find('select')[0], value);
    for (path of ['/noah', '/noah/account', '/noah?project=example', '/noah/agents/owned', '/noah/preferences']) {
      shell.render();
      assert.equal(appearance(), value, path);
      assert.ok(shell.text().includes('Agent content'));
    }
  }
  assert.ok(ui.calls.every(({ method, url }) => method === 'GET'
    && ['/api/noah/profile?view=appearance', '/api/noah/usage/allowances'].includes(url)));
});

void test('ready detail resolves family feedback through the real project API before loading ratings',async()=>{
  const family='mcp-registry:ac.mizan/registry';
  const api=createNoahProjectApi({directory:async()=>[{card:{id:family,feedbackId:project,name:'Mizan',summary:'Public catalog entry'},families:[family]}]});
  const ui=feedScreen({modules,fetch:async({url})=>{
    if(url.startsWith('/api/noah/discover/project?')) {const r=await api(new Request('https://noah.test'+url));return {status:r.status,body:await r.json()};}
    if(url==='/api/noah/characters?view=worn') return {body:{open:false}};
    assert.equal(url,'/api/noah/feedback?agent='+project);
    return {body:{agentName:'Mizan',summary:{users:1,crowns:0,comments:0,crowned:false},comments:[],cursor:null,canComment:false,authenticated:false}};
  }});
  const page=ui.mount('components/noah-detail-template.tsx',{id:family,name:'Mizan',feedbackId:family});await page.flush();
  // W-noah-character-1: 本人が着せた姿も 1 回だけ読む（GET。読むだけ）。
  const reads=ui.calls.filter(call=>call.url!=='/api/noah/characters?view=worn');assert.equal(ui.calls.length-reads.length,1);
  assert.equal(reads[0].url,'/api/noah/discover/project?'+new URLSearchParams({family}));
  assert.equal(reads.length,2);assert.ok(ui.calls.every(call=>call.method==='GET'));
  // 仕様書 250 の 2.3: 利用が 5 人より少ない（users:1）間は「人が利用」を出さない。評価の欄は読み込めている（王冠とコメントは出る）。
  assert.doesNotMatch(page.text(),/評価を読み込めませんでした/);assert.doesNotMatch(page.text(),/人が利用/);assert.match(page.text(),/王冠コメント/);
});

void test('a reviewed pin leads the detail with Noah attribution and a grounded exchange', async () => {
  const pin={title:'車を探す',give:'車の条件',get:'車の一覧',scene:{template:'funnel',labels:['車の条件','候補','車の一覧'],parts:[],variant:null}};
  const ui=feedScreen({modules:sharedModules,fetch:async()=>({body:{}})});
  const page=ui.mount('components/noah-detail-template.tsx',{id:'carfinity',name:pin.title,provider:'Carfinity',summary:'Search a car marketplace.',pin});
  assert.match(page.text(),/車を探す/);
  assert.match(page.text(),/Noah の説明/);
  // task 272 §5: ピンの入出力は「こんな用途に使えます」の図に 1 回だけ残し、「詳細」の重複行は出さない。
  assert.match(page.text(),/入力車の条件出力車の一覧/);
  assert.match(page.text(),/Search a car marketplace\./);
  assert.equal(page.find('span').filter(node=>node.props['data-noah-pin-diagram']!==undefined).length,1);
  // W-noah-character-1: 本人が着せた姿も 1 回だけ読む（GET。読むだけ）。
  assert.deepEqual(ui.calls.map(call=>[call.method,call.url]),[['GET','/api/noah/characters?view=worn']]);
});

void test('mobile home switches between the grid and deck, advances, and restores the last card', async () => {
  const card = id => ({ id, name: id, topic: 'work', shape: 0, summary: 'Agent purpose', host: null,
    external: true, provider: 'Example', savedIn: [] });
  const scrollPositions = [];
  const ui = feedScreen({ matchMedia: () => ({ matches: true }), scrollTo: ({ top }) => scrollPositions.push(top), fetch: async ({ url }) => {
    const cursor = new URL(url, 'https://avoado.si').searchParams.get('cursor');
    return { body: { items: cursor === '0' ? [card('first'), card('second')] : [card('third')],
      nextCursor: cursor === '0' ? '2' : null, total: 3, ownerScope: null } };
  } });
  const home = ui.mount('components/noah-pin-home.tsx', { mobileHome: true });
  await home.flush();
  const grid = () => home.find('ul').find(node => node.props['data-mobile-home-grid'] === '');
  const gridAgents = () => home.nodes(grid()).filter(node => node.type === 'li')
    .map(node => node.props['data-agent-pin-id']).filter(Boolean);
  assert.ok(grid());
  assert.deepEqual(gridAgents(), ['first', 'second']);
  await switchLayout(home, '1枚ずつ見る');
  const visible = () => home.find('article').map(article => article.props['data-noah-swipe-card']);
  assert.deepEqual(visible(), ['first', 'second']);
  assert.equal(home.find('ul').length, 0);
  await home.click('接続を確認');
  assert.equal(home.find('a', '詳細を開く')[0].props.href, '/noah?project=first');
  assert.equal(ui.visits.length, 0);
  await home.click('見送る');
  assert.deepEqual(visible(), ['second']);
  await home.click('見送る');
  assert.deepEqual(visible(), []);
  await ui.advance(home);
  assert.deepEqual(visible(), ['third']);
  await home.click('元に戻す');
  assert.deepEqual(visible(), ['second', 'third']);
  await switchLayout(home, '2列で見る');
  assert.ok(grid());
  assert.deepEqual(gridAgents(), ['first', 'second', 'third']);
  assert.deepEqual(scrollPositions, [0, 0]);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});


void test('homepage puts an assigned video above editorial pins and inline agents on both layouts', async () => {
  const cover = { id: 'video-first', name: 'Video first', topic: 'media', shape: 0, summary: 'Video Agent',
    provider: 'Example', host: null, external: true, savedIn: [], homeVideo: true,
    pinVideo: { url: '/cover.mp4', poster: '/cover.jpg' } };
  const regular = { ...cover, id: 'regular', name: 'Regular Agent', homeVideo: undefined,
    pinVideo: undefined, host: 'agent.example', external: false };
  for (const mobile of [false, true]) {
    const ui = feedScreen({ matchMedia: () => ({ matches: mobile }), scrollTo: () => {}, fetch: async ({ url }) =>
      url === '/api/noah/combinations' ? { body: [] } : { body: { ...pageReply([]), items: [cover, regular], total: 2 } } });
    const home = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, mobileHome: true });
    await home.flush();
    assert.ok(ui.calls.some(call => call.url.includes('homeVideos=1')));
    const articles = home.find('article');
    assert.equal(articles[0].props['aria-label'], 'Video first');
    assert.ok(articles.some(article => article.props['aria-label'] === 'Regular Agent'));
    if (mobile) {
      await switchLayout(home, '1枚ずつ見る');
      assert.equal(home.find('article')[0].props['aria-label'], 'Video first');
      await home.click('見送る');
      assert.equal(home.find('article')[0].props['aria-label'], 'Regular Agent');
    }
  }
});

void test('assigned Agent details loop the cover video without controls for both setup and ready Agents', async () => {
  const familyId = 'mcp-registry:test.provider/character';
  const assigned = { url: '/character.mp4', gif: '/character.gif', poster: '/character.jpg', width: 576, height: 324 };
  const card = { id: project, feedbackId: project, name: 'Character Agent', topic: 'media', summary: 'Video Agent', pinVideo: assigned };
  for (const connection of [{ kind: 'setup' }, { kind: 'ready', familyId }]) {
    const ui = feedScreen({ modules: { ...sharedModules, '@/lib/noah-bot-notice': botNotice, './noah-ask': quiet }, fetch: async ({ url }) => {
      if (url.startsWith('/api/noah/intake?')) return { body: {
        ...card, id: familyId, listed: true, ownerScope: null, connection: null, tools: 1, users: 0,
        connect: { badge: 'unverified', level: 1, placeLabel: 'Noah', price: { model: 'free' } },
      } };
      return { body: { items: [], providers: [] } };
    } });
    const page = ui.mount(projectDetail, { id: project, initialDetail: { card, connection } });
    await page.flush();
    assert.equal(page.find('h1', card.name).length, 1);
    const [video] = page.find('video');
    assert.equal(video.props.src, assigned.url);
    assert.equal(video.props.poster, assigned.poster);
    assert.equal(video.props.controls, undefined);
    assert.equal(video.props.muted, true);
    assert.equal(video.props.playsInline, true);
    assert.equal(video.props.autoPlay, true);
    assert.equal(video.props.loop, true);
    assert.equal(page.find('aside').length, 0);
  }
});

void test('LTX Motion Studio keeps its HD cover above the guide, with listing information after reviews', async () => {
  const id = 'project-8beb5a638a6717aa333618033af20726d4457ae9b2e7e29e3e14080ab9fd8517';
  const card = {
    id, feedbackId: id, name: 'LTX Motion Studio', topic: 'media', summary: '画像を動かします。',
    pinVideo: { url: '/cover.mp4', gif: '/cover.gif', poster: '/cover.jpg', width: 576, height: 324 },
    sources: [{ source: 'huggingface', sourceUrl: 'https://huggingface.co/spaces/alfiesummo/ltx-motion-studio', observedAt: Date.UTC(2026, 11, 1) }],
  };
  const saved = new Map();
  let responseUrl = 'https://alfiesummo-ltx-motion-studio.hf.space/';
  const ui = feedScreen({
    document: { getElementById: () => null },
    localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
    modules: { ...sharedModules, '@/lib/noah-bot-notice': botNotice, './noah-ask': quiet, './noah-agent-feedback': { default: () => '口コミ・評価' } },
    fetch: async ({ url }) => ({ body: url.includes('open=space') ? { url: responseUrl } : { items: [] } }),
  });
  const page = ui.mount(projectDetail, { id, initialDetail: { card, connection: { kind: 'space', repository: 'alfiesummo/ltx-motion-studio' } } });
  await page.flush();
  const [video] = page.find('video');
  const [handoff] = page.find('a', 'Eveで使い方を組み立てる');
  assert.equal(handoff.props.href, '/noah/engineering?step=create&lang=ja#eve-compose');
  assert.equal(ui.storage.has(NOAH_WISH_EVE_KEY), false);
  await page.press(handoff);
  const draft = ui.storage.get(NOAH_WISH_EVE_KEY);
  assert.ok(draft.includes(card.name) && draft.includes(card.sources[0].sourceUrl));
  assert.match(video.props.src, /409cf89fdc3caba593cc7aa499156b860\.mp4$/);
  assert.equal(video.props.controls, undefined);
  assert.equal(video.props.loop, true);
  const names = ['LTX Motion Studio', 'こんな用途に使えます', '画像を動かします。', '実行する場所', '写真を選ぶ', '口コミ・評価', '掲載元と確認日'];
  const text = page.text();
  const positions = names.map(name => text.indexOf(name));
  assert.equal(positions[0] >= 0, true);
  for (let i = 1; i < positions.length; i++) assert.ok(positions[i] > positions[i - 1], names[i]);
  assert.equal(page.find('iframe').length, 0);
  await page.click('利用画面を開く');
  assert.equal(page.find('iframe')[0].props.src, responseUrl);
  assert.match(page.text(), /この経路の結果は提供元の画面に表示されます/);
  await page.click('閉じる');
  responseUrl = 'https://example.com/';
  await page.click('利用画面を開く');
  assert.equal(page.find('iframe').length, 0);
  assert.equal(page.find('a', 'Hugging Faceで開く')[0].props.href, card.sources[0].sourceUrl);

  await page.click('このブラウザに追加');
  assert.match(page.text(), /このブラウザに追加済み/);
  assert.equal(page.find('a', 'プロフィールの仕事場を見る')[0].props.href, '/noah/manage/cloud?view=profile#noah-agent-office');
  const reopened = ui.mount(projectDetail, { id, initialDetail: { card, connection: { kind: 'space', repository: 'alfiesummo/ltx-motion-studio' } } });
  assert.match(reopened.text(), /このブラウザに追加済み/);
  const library = ui.mount('components/noah-project-shortcuts.tsx#NoahProjectShortcuts');
  assert.equal(library.find('a', card.name)[0].props.href, `/noah?project=${id}`);
  await library.click('外す');
  assert.equal(library.find('a', card.name).length, 0);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});
