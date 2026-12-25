import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEveChatRequest } from './fixtures/noah/era.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { NOAH_LOCALES, noahTranslate } from '../lib/noah-i18n.ts';
import * as navigation from '../lib/eve-engineering-navigation.ts';
import * as existing from '../lib/eve-existing-agent.ts';
import * as engineering from '../lib/noah-engineering.ts';
import { noahEngineeringSteps } from '../lib/noah-engineering.ts';
import * as guidance from '../lib/noah-engineering-eve.ts';
import { withMiniSite } from '../services/sky-web/domain-router.mjs';
import * as cloud from '../lib/noah-cloud-contract.ts';
import * as intent from '../lib/owner-intent.ts';
import * as chat from '../lib/eve-chat.ts';
import * as local from '../lib/eve-chat-local.ts';

void test('every author stage embeds the editable Eve consultation, keeping the device and catalog reachable', () => {
  for (const locale of NOAH_LOCALES) {
    const ui = screen({ locale, modules: {
      '@/lib/eve-chat': chat, '@/lib/eve-chat-local': local, '@/lib/noah-engineering-eve': guidance, '@/lib/eve-engineering-navigation': navigation,
      '@/lib/noah-cloud-contract': cloud, '@/lib/owner-intent': intent, './noah-ready-detail': { default: () => null },
    } });
    for (const stage of noahEngineeringSteps) {
      const page = ui.mount('components/noah-engineering-eve.tsx', { stage });
      const links = navigation.eveEngineeringNavigation(stage, locale);
      assert.equal(page.find('textarea')[0].props.value, noahTranslate(locale, guidance.engineeringAdvice[stage].question));
      assert.equal(page.find('a').filter(a => a.props.href.startsWith('/os/eve')).length, 0, 'Eve is embedded in this page');
      assert.equal(links.consultation, `/noah/engineering?step=${stage}&lang=${locale}#eve-compose`);
      assert.equal(links.catalog, `/noah/engineering/combinations?engineering=${stage}&lang=${locale}`);
      assert.equal(links.device, `/noah/devices?engineering=${stage}&lang=${locale}`);
    }
    const initial = ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
    assert.equal(initial.find('textarea')[0].props.value, '');
    assert.deepEqual(ui.calls.filter(call => call.method === 'POST'), []);
    assert.equal(ui.storage.size, 0);
  }
  for (const stage of [undefined, null, '', 'constructor', '__proto__', 'custom request', ['test']]) {
    assert.equal(guidance.engineeringEveDraft(stage, 'ja'), '');
    assert.equal(navigation.eveEngineeringNavigation(stage, ['ar']).consultation, '/noah/engineering?step=create&lang=ja#eve-compose');
  }
});

void test('the site router preserves the engineering composer on the public and local hosts', async () => {
  const seen = [];
  const router = withMiniSite({ fetch(request) { seen.push(request.url); return new Response('Eve'); } });
  for (const origin of ['https://avoado.si', 'http://127.0.0.1:48623']) {
    const href = new URL(guidance.engineeringEveHref('test', 'ja'), origin);
    href.hash = '';
    assert.equal((await router.fetch(new Request(href), {}, {})).status, 200);
    assert.equal(seen.at(-1), href.href);
  }
});

void test('Eve sends the edited question only after confirmation and shows the returned Hermes text in the page', async () => {
  let connection = null, job = null, starts = 0;
  const question = '読書メモから次に読む本を提案するAgentを作りたい。';
  const reply = 'fixture-reply: 読書メモの入力例と、次の本を選ぶ基準を決めましょう。';
  const projectId = cloud.NOAH_EVE_HERMES_PROJECT;
  const ui = screen({
    modules: { '@/lib/noah-cloud-contract': cloud, '@/lib/owner-intent': intent, './noah-ready-detail': { default: () => null } },
    fetch({ method, url, body, headers }) {
      if (method === 'GET') {
        const params = new URL(url, 'https://noah.test').searchParams;
        assert.equal(params.get('projectId'), projectId);
        assert.equal(params.get('purpose'), 'eve-engineering');
        if (params.has('jobId')) {
          assert.equal(params.get('jobId'), job.id);
          job = { ...job, state: 'returned', result: { text: reply }, calls: 2 };
          return { body: { ownerScope: 'owner', job } };
        }
        return { body: { ownerScope: 'owner', connection, jobs: job ? [job] : [] } };
      }
      assert.equal(headers[intent.OWNER_SCOPE_HEADER], 'owner');
      assert.equal(body.purpose, 'eve-engineering');
      assert.equal(body.projectId, projectId);
      if (!body.confirm) return { status: 409, body: { confirmationRequired: true, error: '確認してください' } };
      if (body.action === 'connect') connection = { id: 'connection-1', state: 'connected' };
      else {
        assert.equal(body.action, 'start');
        assert.equal(body.prompt, question);
        starts++;
        job = { id: body.jobId, state: 'running', prompt: body.prompt };
      }
      return { status: 202 };
    },
  });
  const props = { projectId, profile: 'hermes', providerFamilyId: null, eveDraft: guidance.engineeringAdvice.create.question };
  const view = ui.mount('components/noah-cloud-agent.tsx', props);
  await view.tick(0);
  assert.equal(view.find('textarea')[0].props.value, props.eveDraft);
  await view.change(view.find('textarea')[0], question);
  assert.equal(ui.calls.filter(call => call.method === 'POST').length, 0);
  await view.click('接続して使う');
  await view.click('確認して接続');
  await view.submit(view.find('form')[0]);
  assert.equal(starts, 0);
  assert.equal(view.find('pre').length, 0);
  await view.click('確認して依頼');
  assert.equal(starts, 1);
  assert.equal(view.text(view.find('pre')[0]), reply);
  assert.match(view.text(), /Eveの返答（Hermesで実行）/);
  const reread = ui.mount('components/noah-cloud-agent.tsx', props);
  await reread.tick(0);
  assert.equal(reread.text(reread.find('pre')[0]), reply);
  assert.equal(starts, 1);
});

void test('Eve displays a returned chain with exact handoffs and proposed roles without making a new call', async () => {
  const steps = [
    { profile: 'memory', role: '質問を分類', input: '参加者の質問', output: 'テーマごとの質問集' },
    { profile: null, role: '研修計画を組むAgent', input: 'テーマごとの質問集', output: '研修の時間割' },
  ];
  const conversion = { kind: 'conversion', recipient: '営業チーム', outcome: '相談の希望を受け取る', acceptance: '相談予約が承認される', evidence: '予約承認記録' };
  const scheme = { kind: 'user_goal', recipient: '研修参加者', outcome: '必要なテーマを学べる', acceptance: '全質問を時間割の各回に割り当てる', evidence: '質問一覧と参加者の受領記録' };
  const ui = screen({ modules: { '@/lib/noah-cloud-contract': cloud, '@/lib/owner-intent': intent, './noah-ready-detail': { default: () => null } },
    fetch: () => ({ body: { ownerScope: 'a', connection: null, jobs: [
      { id: 'owned', prompt: '研修を開きたい', runtimePurpose: 'eve-combination-advice', state: 'returned', result: { text: 'original' }, files: [], proposal: { steps, deliverable: '研修の時間割', scheme } },
      { id: 'legacy-proposal', prompt: '以前の設計', state: 'returned', result: { text: 'previous design' }, files: [], proposal: { steps, deliverable: '研修の時間割' } },
      { id: 'previous', prompt: '過去の相談', state: 'returned', result: { text: 'Hermesの以前の回答' }, files: [] },
      { id: 'commercial', prompt: '相談予約を取りたい', runtimePurpose: 'eve-combination-advice', state: 'returned', result: { text: 'submitted' }, files: [], proposal: { steps, deliverable: '予約の提案', scheme: conversion } },
    ] } }) });
  const view = ui.mount('components/noah-cloud-agent.tsx', { projectId: cloud.NOAH_EVE_HERMES_PROJECT, profile: 'hermes', providerFamilyId: null, eveDraft: '', proposeCombination: true });
  await view.tick(0);
  const handoffs = ['参加者の質問','テーマごとの質問集','テーマごとの質問集','研修の時間割'];
  assert.deepEqual(view.find('dd').map(n => view.text(n)), [scheme.recipient, scheme.outcome, scheme.acceptance, scheme.evidence, ...handoffs, ...handoffs, conversion.recipient, conversion.outcome, conversion.acceptance, conversion.evidence, ...handoffs]);
  assert.deepEqual(view.find('dt').slice(0, 4).map(n => view.text(n)), ['届ける相手','相手が受け取る価値','ユーザーの目的','確かめる記録']);
  assert.match(view.text(), /Memory/);
  assert.match(view.text(), /新しく作る役割の候補/);
  assert.match(view.text(), /Cloudflare Workers AIのgpt-oss-20b/);
  const articles = view.find('article');
  assert.equal(view.find('h5', 'スキームの成立条件').length, 2);
  assert.match(view.text(articles[0]), /本人が目的を決めるとスキームが成立/);
  assert.match(view.text(articles[0]), /目的の達成は未検証/);
  assert.match(view.text(articles[3]), /成果地点に到達するとスキームが成立/);
  assert.match(view.text(articles[3]), /相談予約が承認される/);
  assert.match(view.text(articles[3]), /到達は未検証/);
  assert.doesNotMatch(view.text(articles[3]), /入金済み|成立済み/);
  assert.doesNotMatch(view.text(articles[0]), /成立済み|検証済み|完成しました/);
  assert.doesNotMatch(view.text(articles[1]), /スキームの成立条件|未検証|質問一覧と参加者の受領記録/);
  assert.doesNotMatch(view.text(articles[2]), /スキームの成立条件|未検証/);
  assert.match(view.text(articles[0]), /Eveの返答（設計相談用モデル）/);
  assert.doesNotMatch(view.text(articles[0]), /Hermesで実行/);
  assert.match(view.text(articles[1]), /Eveの返答（Hermesで実行）/);
  assert.doesNotMatch(view.text(articles[1]), /設計相談用モデル/);
  assert.equal(ui.calls.filter(call => call.method === 'POST').length, 0);
});

void test('the former registration landing opens the author connection step', async () => {
  const { noahPageRedirect, noahRedirectURL } = await import('../services/sky-web/noah-page-routes.mjs');
  const legacy = new URL('https://avoado.si/cancer?lang=ja');
  assert.equal(noahRedirectURL(legacy, noahPageRedirect(legacy.pathname)).href,
    'https://avoado.si/noah/engineering?lang=ja&step=connect#engineering-work');
  assert.equal(noahPageRedirect('/noah/registration'), null);
});

// docs/precedents/rulings/eve-character.md の W-eve-character-1・2、eve-create-screen.md の W-eve-create-screen-3・4。
const proposal = { name: '議事録', summary: '担当者のタスクを整理', input: 'メモ', outcome: 'タスク', acceptance: '担当者がある', steps: [{ agentId: null, role: '整理', output: '一覧' }] };
async function makingScreen({ plan = proposal, stage, reply, available = true, store, document, build, cloud: trial } = {}) {
  const scope = await intent.ownerScopeFor('eve-create-screen');
  const base = createEveChatRequest();
  const chatStore = base.modules['@/lib/eve-chat-local'];
  const modules = store ? { ...base.modules, '@/lib/eve-chat-local': { ...chatStore, eveLocalStore: () => ({ ...chatStore.eveLocalStore(), ...store }) } } : base.modules;
  const ui = screen({ ...base, modules, document, fetch: ({ method, url, body }) => {
    if (url === '/api/noah/eve-chat?view=models') return { body: { ownerScope: scope, models: ['@cf/openai/gpt-oss-20b', '@cf/openai/gpt-oss-120b'] } };
    if (method === 'GET') return { body: { ownerScope: scope, available } };
    if (url === '/api/noah/cloud-agents') return trial ?? { body: { ownerScope: scope, connection: { id: 'connection-1', state: 'connected' }, job: { id: body.jobId, state: 'returned', result: { text: '佐藤: 見積書' } } } };
    if (url === '/api/noah/personal-agents') return build ?? { body: { ownerScope: scope, agent: { id: body.id } } };
    return reply ?? { body: { ownerScope: scope, reply: '案を作りました。', plan, candidates: [] } };
  } });
  const page = ui.mount('components/noah-engineering-eve.tsx', { ...(stage ? { stage } : { emptyDraft: true, buildHome: true }), onExistingAgent() {} });
  await page.flush();
  const marked = (name) => page.nodes().filter((node) => node.props?.[name] !== undefined);
  return { ui, page, marked, moment: () => marked('data-eve-figure').map((node) => node.props['data-eve-figure']),
    steps: () => marked('data-eve-step').map((node) => node.props['data-eve-step']),
    send: async (text) => { await page.change(page.find('textarea').at(-1), text); await page.submit(page.find('form').at(-1)); await page.flush(); } };
}

void test('the page Eve opens has Eve in its heading and no Noah tiger, before and during the conversation', async () => {
  const s = await makingScreen();
  const [figure] = s.marked('data-eve-figure');
  assert.deepEqual([s.marked('data-eve-figure').length, figure.props['aria-label'], figure.props['data-size']], [1, 'Eve', 'page']);
  assert.equal(s.page.find('h1', 'what do u want？').length, 1);
  assert.doesNotMatch(readFileSync(new URL('../components/noah-engineering-eve.tsx', import.meta.url), 'utf8'), /NoahTiger/u);
  assert.match(readFileSync(new URL('../components/noah-wish-home.tsx', import.meta.url), 'utf8'), /<NoahTiger/u, 'Noah の画面のトラは減らない');
  await s.send('会議メモを整理したい');
  assert.deepEqual(s.marked('data-eve-figure').map((node) => [node.props['data-size'], node.props['aria-hidden']]), [['band', true]]);
});

void test('the four steps and the thread follow what really happened, and hatch only after the Agent exists', async () => {
  const s = await makingScreen();
  assert.deepEqual([s.steps(), s.moment()], [['yet', 'yet', 'yet', 'yet'], ['wait']]);
  await s.send('会議メモを整理したい');
  assert.deepEqual([s.steps(), s.moment()], [['done', 'done', 'done', 'yet'], ['wait']]);
  assert.equal(s.marked('data-eve-hatched').length, 0);
  assert.doesNotMatch(s.page.text(), /稼働/u, '前の 6 つの段は、4 つに寄せた');
  await s.page.click('この設計で自分用Agentを作る');
  assert.deepEqual([s.steps(), s.moment(), s.marked('data-eve-hatched').length], [['done', 'done', 'done', 'yet'], ['made'], 1], '試していないので、最後の工程は終わりにしない');

  const asked = await makingScreen({ plan: null });
  await asked.send('いい感じに');
  assert.deepEqual([asked.steps(), asked.moment()], [['yet', 'yet', 'yet', 'yet'], ['wait']], '質問が返っただけでは、何も終わっていない');
  const failed = await makingScreen({ reply: { status: 500, body: { error: '返答を受け取れませんでした。' } } });
  await failed.send('会議メモを整理したい');
  assert.deepEqual([failed.steps(), failed.moment()], [['yet', 'yet', 'yet', 'yet'], ['failed']]);
});

// W-eve-create-screen-3（R-eve-create-screen-03）。押す所・リンク・開く見出し・入力欄の、読み上げの名前。「＋」と、たたんだ中も数える。
const operationNames = (page) => new Set(page.nodes().filter((node) => ['button', 'a', 'summary', 'textarea', 'select', 'input'].includes(node.type) && !node.props.hidden)
  .map((node) => `${node.type}:${node.props['aria-label'] ?? (['textarea', 'select', 'input'].includes(node.type) ? node.props.id ?? node.props.type ?? '' : page.text(node).trim())}`)
  .concat(page.find('label').map((node) => `label:${[node.props.children].flat(9).find((child) => typeof child === 'string')}`)));
// 置き換える前の画面（c0c80227）を、同じ台・同じ手順で描いて取り出した一覧。
const OPERATIONS_BEFORE = {
  landing: [
    'button:AgentモードOFF',
    'button:自動選択（おすすめ）',
    'button:既存Agentを整えて掲載する',
    'input:ファイルを選ぶ',
    'a:自分用Agentを開く',
    'button:自動選択（おすすめ）例題に通った最小のモデルを使う',
    'button:GPT-OSS 20BFast · 軽量モデルを指定',
    'button:GPT-OSS 120BQuality · 大きいモデルを指定',
    'button:モデルを繋ぐ',
    'button:このMac・MCPの設定Local · Custom',
    'textarea:eve-question',
    'button:声で言う',
    'button:相談を送信',
    'button:会議メモから担当者別のタスクを作りたい',
    'button:毎朝ニュースを集めて短くまとめたい',
    'button:原稿の出典を整理して、記事の無料版を作りたい',
    'summary:履歴と設定',
    'button:新しい相談',
    'button:会話を書き出す',
    'button:設計を読み込む',
    'a:コンテストを見る',
    'summary:利用者の反応と改善',
    'summary:役割表 · 仕事ごとにモデルを選ぶ',
    'select:',
    'button:全部Qwenにする',
    'button:標準に戻す',
    'summary:履歴はこの端末に保存・返答はクラウドで生成',
    'a:計算を行う提供元のデータの扱い',
  ],
  stage: [
    'summary:履歴と設定',
    'button:新しい相談',
    'button:会話を書き出す',
    'button:設計を読み込む',
    'a:自分用Agentを開く',
    'a:コンテストを見る',
    'summary:利用者の反応と改善',
    'button:AgentモードOFF',
    'button:自動選択（おすすめ）',
    'button:既存Agentを整えて掲載する',
    'input:ファイルを選ぶ',
    'button:自動選択（おすすめ）例題に通った最小のモデルを使う',
    'button:GPT-OSS 20BFast · 軽量モデルを指定',
    'button:GPT-OSS 120BQuality · 大きいモデルを指定',
    'button:モデルを繋ぐ',
    'button:このMac・MCPの設定Local · Custom',
    'textarea:eve-question',
    'button:声で言う',
    'button:相談を送信',
    'button:会議メモから担当者別のタスクを作りたい',
    'button:毎朝ニュースを集めて短くまとめたい',
    'button:原稿の出典を整理して、記事の無料版を作りたい',
    'summary:役割表 · 仕事ごとにモデルを選ぶ',
    'select:',
    'button:全部Qwenにする',
    'button:標準に戻す',
    'summary:履歴はこの端末に保存・返答はクラウドで生成',
    'a:計算を行う提供元のデータの扱い',
  ],
  proposal: [
    'button:最新の設計へ',
    'summary:履歴と設定',
    'button:新しい相談',
    'button:会話を書き出す',
    'button:設計を読み込む',
    'a:自分用Agentを開く',
    'select:',
    'label:この端末の会話',
    'a:コンテストを見る',
    'summary:設計の詳細と合格条件',
    'a:Noahホームの成果のタイムライン',
    'summary:工程と接続先 · 1',
    'button:必要な接続をEveに相談',
    'button:自動選択（おすすめ）',
    'button:自動選択（おすすめ）例題に通った最小のモデルを使う',
    'button:GPT-OSS 20BFast · 軽量モデルを指定',
    'button:GPT-OSS 120BQuality · 大きいモデルを指定',
    'button:モデルを繋ぐ',
    'button:このMac・MCPの設定Local · Custom',
    'button:試してみる',
    'button:この設計で自分用Agentを作るBuild · 自分用に作成',
    'summary:利用者の反応と改善',
    'summary:端末で試す・掲載用に保存',
    'button:設計案をNoahの下書きに保存',
    'button:AgentモードOFF',
    'button:ファイル・モデル・Agentを追加',
    'button:既存Agentを整えて掲載する',
    'input:ファイルを選ぶ',
    'button:LLM・MCPを選ぶ',
    'button:自動選択',
    'textarea:eve-question',
    'button:声で言う',
    'button:相談を送信',
    'summary:役割表 · 仕事ごとにモデルを選ぶ',
    'button:全部Qwenにする',
    'button:標準に戻す',
    'summary:履歴はこの端末に保存・返答はクラウドで生成',
    'a:計算を行う提供元のデータの扱い',
  ],
};

void test('every operation that existed before the one-focus screen is still there, inside the plus menu or out', async () => {
  const landing = await makingScreen(), stage = await makingScreen({ stage: 'create' });
  const lost = (page, names) => names.filter((name) => !operationNames(page).has(name));
  assert.deepEqual(lost(landing.page, OPERATIONS_BEFORE.landing), []);
  assert.deepEqual(lost(stage.page, OPERATIONS_BEFORE.stage), []);
  await landing.send('会議メモを整理したい');
  assert.deepEqual(lost(landing.page, OPERATIONS_BEFORE.proposal), []);
});

void test('only the send button is filled with the strong color, before and during the conversation', async () => {
  const css = readFileSync(new URL('../components/noah-engineering-eve.module.css', import.meta.url), 'utf8');
  const filled = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter(([, , body]) => /background(?:-color)?:\s*(?:var\(--os-accent\b|#a4?4208\b|#a14206\b)/u.test(body)).map(([, selector]) => selector.replace(/\/\*.*?\*\//gsu, '').trim());
  assert.deepEqual(filled, ['.consultation .send']);
  const s = await makingScreen();
  const strong = () => s.page.find('button').filter((node) => /\b(?:send|go)\b/u.test(node.props.className ?? '')).map((node) => s.page.text(node));
  const place = () => s.page.nodes().filter((node) => ['conversationField', 'send'].includes(node.props?.className)).map((node) => node.props.className);
  assert.deepEqual([strong(), place()], [['相談を送信'], ['conversationField', 'send']]);
  await s.send('会議メモを整理したい');
  assert.deepEqual([strong(), place()], [['相談を送信'], ['conversationField', 'send']], '会話の途中でも、同じ入力欄と同じ送る所');
  await s.page.click('試してみる');
  assert.deepEqual(strong(), ['相談を送信']);
});

void test('a disabled listing action says why, and the examples leave once the author writes', async () => {
  const s = await makingScreen();
  const listing = () => s.page.find('button', '既存Agentを整えて掲載する')[0];
  const why = () => s.page.nodes().filter((node) => node.props?.id === 'eve-existing-why').map((node) => s.page.text(node));
  const examples = () => s.page.nodes().filter((node) => node.props?.['aria-label'] === '相談の例').length;
  assert.deepEqual([listing().props.disabled, listing().props['aria-describedby'], why(), examples()], [true, 'eve-existing-why', ['先に、Agent の説明を書いてください。'], 1]);
  await s.page.change(s.page.find('textarea').at(-1), '議事録の係');
  assert.deepEqual([listing().props.disabled, listing().props['aria-describedby'], why(), examples()], [false, undefined, [], 0]);
  for (const locale of NOAH_LOCALES.filter((value) => value !== 'ja')) assert.notEqual(noahTranslate(locale, '先に、Agent の説明を書いてください。'), '先に、Agent の説明を書いてください。', locale);
});

void test('while the composer is replaced by the send confirmation, the plus menu stays reachable below', async () => {
  const s = await makingScreen({ reply: { status: 409, body: { confirmationRequired: true, error: '確認してください' } } });
  await s.send('会議メモを整理したい');
  assert.equal(s.page.find('button', '確認して送信').length, 1);
  for (const name of ['新しい相談', '会話を書き出す', '設計を読み込む']) assert.equal(s.page.find('button', name).length, 1, name);
});

// eve-create-screen.md の 7 章 W-3 の ⑤。「履歴」と「設定」は、1 つの見出し「履歴と設定」が受け持つ。
void test('history, settings, combination examples and the device link share the one row below the composer', () => {
  for (const step of [null, 'create', 'publish']) {
    const base = createEveChatRequest();
    const page = screen({ ...base, modules: { ...base.modules,
      '@/lib/eve-existing-agent': existing, '@/lib/noah-engineering': engineering, '@/lib/eve-engineering-navigation': navigation,
      './noah-agent-upload-form': { default: () => null }, './noah-agent-detail': { default: () => null }, './noah-publisher': { default: () => null },
    }, fetch: () => ({ status: 401 }) }).mount('components/noah-engineering.tsx', { step, agent: null });
    const rows = page.nodes().filter((node) => node.props?.className === 'buildUtilities');
    assert.equal(rows.length, 1);
    const within = (node) => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(within) : [node, ...within(node.props?.children)];
    const row = within(rows[0]), named = (type, name) => row.filter((node) => node.type === type && page.text(node).trim() === name);
    const links = navigation.eveEngineeringNavigation(step, 'ja');
    assert.equal(named('summary', '履歴と設定').length, 1);
    assert.deepEqual(named('a', '組み合わせ例').map((node) => node.props.href), [links.catalog]);
    assert.deepEqual(named('a', '自分の端末でEveに相談する').map((node) => node.props.href), [links.device]);
    for (const name of ['組み合わせ例', '自分の端末でEveに相談する', '負の周期表']) assert.equal(page.find('a', name).length, 1, `${name} は 1 か所だけ`);
  }
});

// 検収の指摘（受入 6・4、eve-character.md の 7 章 W-2）。
void test('parts from outside stay unfinished after Build, because Build does not connect them', async () => {
  for (const plan of [{ ...proposal, steps: [...proposal.steps, { agentId: 'market:x', role: '送信', output: '通知' }] }, { ...proposal, hands: ['earn.listing.read'] }]) {
    const s = await makingScreen({ plan });
    await s.send('会議メモを整理したい');
    assert.equal(s.steps()[2], 'yet');
    await s.page.click('この設計で自分用Agentを作る');
    assert.deepEqual([s.steps(), s.moment()], [['done', 'done', 'yet', 'yet'], ['made']]);
  }
});

void test('changing the run model in the role table asks for a new trial before the last step is done', async () => {
  for (const change of [false, true]) {
    const s = await makingScreen();
    await s.send('会議メモを整理したい');
    await s.page.click('試してみる');
    await s.page.click('接続して試す');
    await s.page.click('結果を確認して採用');
    assert.match(s.page.text(), /次は、採用したモデルで/u);
    if (change) {
      const run = s.page.find('label').find((node) => s.page.text(node).startsWith('作ったAgentの実行'));
      await s.page.change(s.page.nodes(run).find((node) => node.type === 'select'), '@cf/openai/gpt-oss-120b');
      assert.doesNotMatch(s.page.text(), /次は、採用したモデルで/u);
    }
    await s.page.click('この設計で自分用Agentを作る');
    assert.equal(s.steps()[3], change ? 'yet' : 'done');
  }
});

const PLUS_ITEMS = ['設計を読み込む', '新しい相談', '会話を書き出す'];
/** 「＋」の中身が画面に 1 組だけで、id が重ならず、つないだ理由の文が全部ある。 */
function onePlusMenu(page, state) {
  for (const name of PLUS_ITEMS) assert.equal(page.find('button', name).length, 1, `${state}: ${name}`);
  assert.equal(page.find('a', '自分用Agentを開く').length, 1, state);
  const ids = page.nodes().map((node) => node.props?.id).filter(Boolean);
  assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), [], state);
  for (const name of [...PLUS_ITEMS, '既存Agentを整えて掲載する']) {
    const [button] = page.find('button', name), why = button.props['aria-describedby'];
    if (button.props.disabled) assert.ok(why && page.nodes().some((node) => node.props?.id === why && page.text(node).trim()), `${state}: ${name} の理由`);
    else assert.equal(why, undefined, `${state}: ${name}`);
  }
}
const inside = (page, className) => page.nodes().filter((node) => node.props?.className === className).flatMap((node) => page.nodes(node));

void test('the plus menu is on the page once in every state, reachable while Eve is thinking', async () => {
  let release;
  const s = await makingScreen({ reply: new Promise((resolve) => { release = resolve; }) });
  onePlusMenu(s.page, '会話の前');
  await s.page.change(s.page.find('textarea').at(-1), '会議メモを整理したい');
  s.page.find('form').at(-1).props.onSubmit({ preventDefault() {} });
  for (let turn = 0; turn < 20; turn++) { await new Promise((resolve) => setImmediate(resolve)); s.page.render(); }
  assert.deepEqual(s.moment(), ['reply']);
  onePlusMenu(s.page, '返事を待つ間');
  assert.ok(inside(s.page, 'utilities').some((node) => node.type === 'button' && s.page.text(node) === '会話を書き出す' && !node.props.disabled), '押せない「＋」の中に残さない');
  release({ status: 409, body: { confirmationRequired: true } });
  await s.page.flush();
  onePlusMenu(s.page, '送る前の確認');

  let broken = false;
  const saved = await makingScreen({ store: { save: async (value) => { if (broken) throw Error('会話を端末へ保存できません。書き出して保管してください。'); return value; } } });
  await saved.send('会議メモを整理したい');
  onePlusMenu(saved.page, '設計案の後');
  broken = true;
  await saved.page.click('AgentモードOFF');
  assert.match(saved.page.text(), /会話を端末へ保存できません/u);
  onePlusMenu(saved.page, '設計案の後に、保存できない');
  const blocked = await makingScreen({ store: { list: async () => { throw Error('closed'); } } });
  onePlusMenu(blocked.page, '会話の前に、保存できない');
  for (const locale of NOAH_LOCALES.filter((value) => value !== 'ja')) for (const text of ['会話を読み込んでいます。終わると押せます。', '今の作業が終わると押せます。']) assert.notEqual(noahTranslate(locale, text), text, locale);
});

void test('the thread comes undone only when sending, Build or a trial fails', async () => {
  const closed = await makingScreen({ available: false });
  assert.match(closed.page.text(), /クラウドは準備中/u);
  assert.deepEqual(closed.moment(), ['wait']);
  const blocked = await makingScreen({ store: { list: async () => { throw Error('closed'); } } });
  assert.deepEqual(blocked.moment(), ['wait']);

  const long = await makingScreen({ build: { status: 500, body: { error: '自分用Agentを保存できませんでした。' } } });
  await long.send('会議メモを整理したい');
  await long.page.change(long.page.find('textarea').at(-1), 'あ'.repeat(2990));
  await long.page.click('必要な接続をEveに相談');
  assert.match(long.page.text(), /下書きが長いため追記できません/u);
  assert.deepEqual(long.moment(), ['wait']);
  await long.page.click('この設計で自分用Agentを作る');
  assert.deepEqual([long.moment(), long.marked('data-eve-hatched').length], [['failed'], 0]);

  const trial = await makingScreen({ cloud: { status: 500, body: { error: 'クラウドに接続できません。' } } });
  await trial.send('会議メモを整理したい');
  await trial.page.click('試してみる');
  await trial.page.click('接続して試す');
  assert.deepEqual(trial.moment(), ['failed']);
});

void test('a browser that does not know :popover-open can still use the plus menu', async () => {
  const s = await makingScreen({ document: { querySelector() { throw new SyntaxError(':popover-open'); }, getElementById: () => null } });
  await s.page.click('設計を読み込む');
  assert.equal(s.page.find('label', '設計案を貼り付ける').length, 1);
});
