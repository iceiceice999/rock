// 続けて任せる Agent の画面の、大きい目標の欄と、知らせの続き（W-noah-standing-6）。手本は tests/noah-standing-ui.test.mjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as intent from '../lib/owner-intent.ts';
import { NOAH_STANDING_LIMITS } from '../lib/noah-standing-contract.ts';
import { NOAH_STANDING_MESSAGES } from '../lib/noah-i18n-standing.ts';

const owner = await intent.ownerScopeFor('standing-follows-ui');
const agentId = 'b535ad77-8070-4019-9ed6-ba9ba224cd03', otherId = 'b535ad77-8070-4019-9ed6-ba9ba224cd04';
const connectionId = 'c1f0a4b2-1111-4222-8333-444455556666';
const NOW = Date.UTC(2026, 10, 21, 3);
const limits = { dailyRunsDefault: 4, dailyRunsMax: 12, agentsPerOwner: 5, requestChars: 2000, ownerNotesChars: 2000, answerChars: 500 };
const view = (patch = {}) => ({ open: true, ownerScope: owner, closedRuns: false, limits, agents: [], messages: [], ...patch });
const agent = (patch = {}) => ({ agentId, name: '補助金係', state: 'on', reason: null, revision: 3, running: false, runsToday: 1, dailyRuns: 4, timeZone: 'Asia/Tokyo', schedule: null, followUps: [], unread: 0, ...patch });
const report = (id, minute, follows = null, patch = {}) => ({ id, agentId, kind: 'report', code: null, title: `題${id}`, body: `本文${id}`, question: null, choices: [], answer: null, state: 'new', revision: 1, createdAt: NOW + minute * 60_000, askExpiresAt: null, follows, ...patch });
const storage = () => { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); }, removeItem: k => { map.delete(k); } }; };
const button = (page, label) => page.find('button').find(node => page.text(node) === label);

/** 画面に出た話ごとの、題の並び。 */
async function threads(messages) {
  const page = screen({ now: NOW, localStorage: storage(), fetch: () => ({ body: view({ agents: [agent(), agent({ agentId: otherId, name: '日記係' })], messages }) }) }).mount('components/noah-standing-inbox.tsx');
  await page.tick(0);
  return page.find('div').filter(node => node.props['data-standing-thread']).map(node => page.text(node).match(/題[a-z]/gu));
}

void test('inbox: follow-ups sit under the earlier report in time order, and the thread with the newest activity comes first', async () => {
  // GET は新しい順に返す。
  assert.deepEqual(await threads([report('d', 4, 'c'), report('c', 3, 'a'), report('b', 2), report('a', 1)]), [['題a', '題c', '題d'], ['題b']]);
});

void test('inbox: a follow-up never goes under another agent, a missing id, itself, a later report, or a dropped one', async () => {
  assert.deepEqual(await threads([
    report('f', 6, 'x', {}), report('e', 5, 'e'), report('c', 3, 'd'), report('b', 2, 'a', { agentId: otherId }), report('a', 1),
  ]), [['題f'], ['題e'], ['題c'], ['題b'], ['題a']]);
  assert.deepEqual(await threads([report('b', 2, 'a'), report('a', 1, null, { state: 'dropped' })]), [['題b']]);
  assert.deepEqual(await threads([]), []);
});

void test('inbox: a quiet run leaves exactly one line on the agent row, and no line when the last run had news', async () => {
  for (const [patch, lines] of [[{ quietAt: NOW }, 1], [{}, 0]]) {
    const page = screen({ now: NOW, localStorage: storage(), fetch: () => ({ body: view({ agents: [agent(patch)] }) }) }).mount('components/noah-standing-inbox.tsx');
    await page.tick(0);
    const found = page.find('span').filter(node => node.props['data-standing-quiet'] !== undefined);
    assert.equal(found.length, lines);
    if (lines) assert.match(page.text(found[0]), /新しい事はありませんでした。$/u);
  }
});

void test('goal: written in the start form, sent apart from the request, and editable later only through the owner action', async () => {
  const memory = [];
  let state = view();
  const ui = screen({ now: NOW, localStorage: storage(), fetch({ method, body }) {
    if (method === 'POST' && ['enable', 'goal'].includes(body.action)) state = view({ agents: [agent(body.goal ? { goal: body.goal } : {})] });
    return { body: { ...state, memory } };
  } });
  const page = ui.mount('components/noah-standing.tsx', { personalAgentId: agentId, connectionId, prompt: '毎朝さがして' });
  await page.tick(0);
  const input = () => page.find('input').find(node => node.props.maxLength === NOAH_STANDING_LIMITS.goalChars);
  await page.change(page.find('input').find(node => node.props.type === 'datetime-local'), '2026-11-22T09:00');
  const check = () => page.find('input').find(node => node.props.type === 'checkbox');
  check().props.onChange({ target: { checked: true } }); page.render();
  await page.change(input(), ' 年内に補助金を 1 つ取る ');
  assert.equal(check().props.checked, false, '目標を変えたら、確かめ直す');
  check().props.onChange({ target: { checked: true } }); page.render();
  await page.submit(page.find('form')[0]);
  const sent = () => ui.calls.filter(call => call.method === 'POST').map(call => call.body);
  assert.deepEqual([sent()[0].action, sent()[0].goal, sent()[0].request], ['enable', '年内に補助金を 1 つ取る', '毎朝さがして']);
  page.find('details')[0].props.onToggle({ currentTarget: { open: true } });
  await page.flush();
  assert.equal(input().props.value, '年内に補助金を 1 つ取る');
  assert.equal(button(page, '保存する').props.disabled, true, '変えるまで押せない');
  await page.change(input(), '年内に補助金を 2 つ取る');
  await page.submit(page.find('form')[0]);
  assert.deepEqual(sent().at(-1), { action: 'goal', agentId, goal: '年内に補助金を 2 つ取る' });
});

void test('the new texts exist in all five languages', () => {
  for (const key of ['大きい目標（1 文）', '毎回、最初に Agent へ渡します。変えられるのは、あなただけです。', 'この話の続き', '{time} に確かめました。新しい事はありませんでした。']) {
    assert.equal(NOAH_STANDING_MESSAGES[key].length, 5);
    assert.ok(NOAH_STANDING_MESSAGES[key].every(Boolean));
  }
});
