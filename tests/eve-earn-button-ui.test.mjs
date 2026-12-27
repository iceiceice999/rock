import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';
import { eveEarnAnswer } from '../lib/eve-earn-engine.ts';
import { eveCombinationFile } from '../lib/eve-combination-catalog.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';

const NOW = Date.UTC(2026, 11, 27, 3);
const SHEET = {
  version: 'sheet-test-v1',
  work: '合成データの仕事を選び、確認します。',
  plans: ['文章の仕事'],
  tasks: ['準備を進めます。'],
  ownerTasks: ['登録を確認します。'],
  cost: '0円から。収益が確定するまでお金を使いません。',
  stop: '止めると新しい作業を止めます。',
  missing: [],
  mandate: null,
};
const PLAN = { state: 'ready', options: [], ask: [], gains: [], needSkill: false };
const turn = { runId: 'run-test', stepId: 'step-test', label: '返答が必要な工程', why: '合成データを確かめます。', where: '合成の場所', field: 'note' };

const buttonView = (state = 'setup', patch = {}) => ({
  open: true, state, revision: state === 'setup' ? null : 3, reason: state === 'stopped' ? 'あなたの操作で止まっています。' : null,
  sheet: SHEET, active: state === 'running' ? [{ label: '文章の仕事', step: '準備中' }] : [], turns: state === 'running' ? [] : [], ...patch,
});
const normalView = () => ({ open: true, plan: PLAN, run: null, earn: { ownerScope: 'owner-scope' }, buttonAvailable: true });

function world({ state = 'setup', turns = [], connect = false, width = 390, locale = 'ja' } = {}) {
  let current = buttonView(state, { turns: state === 'running' ? turns : [] });
  const posts = [];
  const startReplies = connect ? ['connecting', 'started'] : ['started'];
  const ui = screen({ now: NOW, width, locale, fetch: async ({ method, url, body, headers }) => {
    if (method === 'GET' && url === '/api/eve/earn?action=sheet') return { body: structuredClone(current) };
    if (method === 'GET' && url.startsWith('/api/eve/earn')) return { body: normalView() };
    assert.equal([method, url].join(' '), 'POST /api/noah/standing');
    posts.push({ body, headers });
    let result = 'started';
    if (body.op === 'button-start') {
      result = startReplies.shift() ?? 'started';
      if (result === 'started') current = buttonView('running', { revision: 4, active: [{ label: '文章の仕事', step: '準備中' }], turns: [] });
    } else if (body.op === 'button-stop') {
      result = 'stopped'; current = buttonView('stopped', { revision: 4, turns: [] });
    } else if (body.op === 'button-resume') {
      result = 'resumed'; current = buttonView('running', { revision: 5, active: [{ label: '文章の仕事', step: '再開中' }], turns: [] });
    } else if (body.op === 'button-answer') {
      result = 'submitted'; current = buttonView('running', { revision: 4, active: [{ label: '文章の仕事', step: '確認中' }], turns: [] });
    }
    return { body: { result: { earn: result } } };
  }});
  const page = ui.mount('components/eve-earn-plan.tsx', { view: normalView(), onPick() {}, sendId: 'ui-test' });
  return { ui, page, posts };
}

async function agreeAndStart(worldState) {
  await worldState.page.flush();
  assert.equal(worldState.ui.calls.filter((call) => call.url === '/api/eve/earn?action=sheet').length, 1, '実版はマウント時に1回だけ読む');
  assert.equal(worldState.page.find('input').filter((node) => node.props.type !== 'checkbox').length, 0, '始めるまでは文字入力0');
  await worldState.page.click('稼ぐ');
  assert.doesNotMatch(worldState.page.text(), /sheet-test-v1|紙の版/u);
  assert.equal(worldState.page.find('input').filter((node) => node.props.type === 'checkbox').length, 1);
  assert.equal(worldState.page.find('button', '始める')[0].props.disabled, true, '同意前は始められない');
  const checkbox = worldState.page.find('input').find((node) => node.props.type === 'checkbox');
  checkbox.props.onChange({ target: { checked: true } });
  worldState.page.render();
  await worldState.page.flush();
  await worldState.page.click('始める');
}

await test('button view is fetched from sheet, consent gates start, and the first flow is three presses with no text input', async () => {
  const state = world();
  await agreeAndStart(state);
  assert.equal(state.posts.length, 1);
  const { body } = state.posts[0];
  assert.equal(body.action, 'earn');
  assert.equal(body.op, 'button-start');
  assert.equal(body.sheetVersion, SHEET.version);
  assert.equal(body.agreed, true);
  assert.equal(typeof body.timeZone, 'string');
  assert.match(body.sendId, /^[A-Za-z0-9-]{36}$/u);
  assert.equal(state.page.find('button', '止める').length, 1);
  assert.match(state.page.text(), /動いています/u);
  assert.doesNotMatch(state.page.text(), /今の様子を読めませんでした/u);
  assert.equal(state.ui.calls.filter((call) => call.method === 'POST').length, 1, '旧 start は呼ばない');
});

await test('only a connecting start is retried with the same id; stop, resume, and answer have separate ids and no timezone', async () => {
  const connecting = world({ connect: true });
  await agreeAndStart(connecting);
  assert.deepEqual(connecting.posts.map((post) => post.body.op), ['button-start']);
  await connecting.page.tick(3_000);
  assert.deepEqual(connecting.posts.map((post) => post.body.op), ['button-start', 'button-start']);
  assert.equal(connecting.posts[0].body.sendId, connecting.posts[1].body.sendId);

  const flow = world({ state: 'running' });
  await flow.page.flush();
  assert.equal(flow.page.find('input').length, 0, '本人の番が無ければ入力欄0');
  await flow.page.click('止める');
  await flow.page.click('また始める');
  assert.deepEqual(flow.posts.map((post) => post.body.op), ['button-stop', 'button-resume']);
  assert.notEqual(flow.posts[0].body.sendId, flow.posts[1].body.sendId);
  assert.equal('timeZone' in flow.posts[0].body, false);
  assert.equal('timeZone' in flow.posts[1].body, false);
  assert.equal(flow.page.find('button', '止める').length, 1);

  const answer = world({ state: 'running', turns: [turn] });
  await answer.page.flush();
  assert.equal(answer.page.find('input').length, 0);
  assert.equal(answer.page.find('textarea').length, 0);
  await answer.page.click('済んだ');
  const submitted = answer.posts[0].body;
  assert.equal(submitted.op, 'button-answer');
  assert.deepEqual(submitted.answer, { note: '済んだ' });
  assert.equal('timeZone' in submitted, false);
  assert.equal(answer.page.find('input').length, 0, '送信後は本人の番が消える');
});

await test('the closed/preview path remains separate and button CSS is bounded at 390px and 1280px', async () => {
  const css = readFileSync(new URL('../components/eve-earn-plan.module.css', import.meta.url), 'utf8');
  for (const selector of ['buttonPrimary', 'buttonConsent', 'buttonConsent input', 'buttonLink', 'buttonTurns input', 'buttonTurns textarea']) {
    const rule = new RegExp(`\\.${selector} \\{[^}]*min-height: (\\d+)px`, 'mu').exec(css);
    assert.ok(Number(rule?.[1]) >= 44, selector);
  }
  assert.match(css, /\.buttonFlow \{[^}]*min-width: 0[^}]*overflow-wrap: anywhere/u);
  assert.match(css, /\.buttonTurns input \{[^}]*width: 100%[^}]*min-width: 0/u);
  assert.match(css, /@media \(max-width: 520px\)/u);

  for (const width of [390, 1280]) {
    const state = world({ width });
    await state.page.flush();
    assert.equal(state.page.nodes().some((node) => Number(node.props.style?.width) > width), false, `${width}px に固定幅のはみ出しが無い`);
    assert.equal(state.page.find('input').filter((node) => node.props.type !== 'checkbox').length, 0);
  }

  const preview = screen({ now: NOW, fetch: async ({ method, url }) => {
    assert.equal(method, 'GET');
    if (url === '/api/eve/earn?action=sheet') return { body: { open: true, state: 'setup', sheet: { work: 'preview', dailyLimit: 10, days: 30, registration: [], venue: { label: '場所', send: 'owner', readReady: false }, stop: 'preview' } } };
    return { body: { open: true, plan: PLAN, run: null, sheetAvailable: true } };
  }});
  const page = preview.mount('components/eve-earn-plan.tsx', { view: { open: true, plan: PLAN, run: null, sheetAvailable: true }, onPick() {} });
  await page.flush();
  assert.equal(page.find('article').filter((node) => node.props['data-eve-earn'] === 'button').length, 0);
  assert.equal(page.find('button', '稼ぐ').length, 0);
});

await test('the fixed paper cost is translated with only the UI-provided zero value', async () => {
  const source = '{cost}円から。収益が確定するまでお金を使いません。';
  assert.equal(noahTranslate('en', source, { cost: 0 }), 'From 0 yen. No money is spent until earnings are confirmed.');
  const state = world({ locale: 'en' });
  await state.page.flush();
  await state.page.click('Earn');
  assert.match(state.page.text(), /From 0 yen\. No money is spent until earnings are confirmed\./u);
});

await test('CSV の実部品は改行を保持して既存の回答検査に通る。URL の欄も返す物を表示する', async () => {
  const combination = eveCombinationFile('affiliate:ai-agent-cloud:blog:a8');
  const cases = [
    ['csv', 'export:asp-a8', '成果の CSV', '日付,クリック,発生,承認,承認報酬\n2026-12-26,40,2,1,1200'],
    ['affiliateUrl', 'apply', '広告リンク', 'https://px.a8.net/test'],
    ['url', 'publish:blog', '公開したページの URL', 'https://example.org/post'],
  ];
  for (const [field, stepId, label, value] of cases) {
    const state = world({ state: 'running', turns: [{ ...turn, field, stepId }] });
    await state.page.flush();
    assert.match(state.page.text(), new RegExp(label));
    const tag = field === 'csv' ? 'textarea' : 'input';
    assert.equal(state.page.find(tag).length, 1);
    assert.equal(state.page.find(field === 'csv' ? 'input' : 'textarea').length, 0);
    await state.page.change(state.page.find(tag)[0], value);
    await state.page.click('返す');
    assert.deepEqual(state.posts[0].body.answer, { [field]: value });
    assert.deepEqual(eveEarnAnswer(combination.steps.find(s => s.id === stepId), state.posts[0].body.answer), { [field]: value });
  }
});
