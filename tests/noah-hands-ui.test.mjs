// 手と委任状の画面（作業票 293 の 3.7）。手本は tests/noah-standing-ui.test.mjs。
// 確かめる事: 閉じている時・手が無い時は何も出ない。委任状の同意の body。止めるボタン。手の記録。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as intent from '../lib/owner-intent.ts';
import { NOAH_MANDATE_TEXT, NOAH_MANDATE_TEXT_VERSION } from '../lib/noah-hands.ts';

const owner = await intent.ownerScopeFor('hands-ui');
const agentId = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
const NOW = Date.UTC(2026, 11, 14, 3);
const view = (patch = {}) => ({
  open: true, ownerScope: owner,
  ledger: [{ name: 'earn.sources.read', kind: 'read', status: 'ready', label: '公開の募集を読む', summary: '' }, { name: 'earn.proposal.send', kind: 'send', status: 'ready', label: '応募を送る', summary: '' }],
  agentHands: ['earn.sources.read', 'earn.proposal.send'], destinations: [{ id: 'coconala-requests', level: 'none', label: 'ココナラの公開の募集' }],
  mandate: { text: NOAH_MANDATE_TEXT, textVersion: NOAH_MANDATE_TEXT_VERSION, ackText: '' },
  limits: { sendsPerDayDefault: 10, sendsPerDayMax: 30, signupsPerMonthDefault: 5, signupsPerMonthMax: 10, monthsDefault: 12, monthsMax: 12 },
  mandates: [], calls: [], ...patch,
});
const live = { id: 'm', agentId, hands: ['earn.sources.read'], level: 'contact', destinations: 'verified', sendsPerDay: 10, signupsPerMonth: 5, mode: 'auto', expiresAt: NOW + 86_400_000, revokedAt: null };

void test('閉じている時・読めない時・手を持たない Agent: HTML に何も足さない', async () => {
  for (const reply of [{ body: { open: false } }, { status: 500, body: { error: 'x' } }, { body: view({ agentHands: [] }) }]) {
    const ui = screen({ now: NOW, fetch: () => reply });
    const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
    assert.equal(page.nodes().length, 0);
    await page.tick(0);
    assert.equal(page.nodes().length, 0);
    assert.ok(ui.calls.every((call) => call.method === 'GET'));
  }
});

void test('委任状: 同意の印を入れるまで押せない。送る body は決まった形。同意の後は、止めるボタンと手の記録', async () => {
  let state = view();
  const ui = screen({ now: NOW, fetch({ method, body, headers }) {
    if (method === 'GET') return { body: state };
    assert.equal(headers[intent.OWNER_SCOPE_HEADER], owner);
    if (body.action === 'mandate.agree') state = view({ mandates: [live], calls: [{ id: 'c', hand: 'earn.sources.read', destination: 'coconala-requests', target: null, decision: 'run', reason: null, state: 'sent', createdAt: NOW }] });
    if (body.action === 'mandate.revoke') state = view({ mandates: [{ ...live, revokedAt: NOW }] });
    return { body: state };
  } });
  const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /この Agent が持つ手/);
  assert.match(page.text(), /範囲の中は、聞かずに進めます。渡した時と止まった時に知らせます。いつでも止められます。出した後の物は取り消せません。/);
  const submit = () => page.find('button').find((node) => page.text(node) === '同意する');
  assert.equal(submit().props.disabled, true);
  const agreeBox = page.find('input').filter((node) => node.props.type === 'checkbox').at(-1);
  agreeBox.props.onChange({ target: { checked: true } });
  page.render();
  assert.equal(submit().props.disabled, false);
  await page.submit(page.find('form')[0]);
  const post = ui.calls.find((call) => call.method === 'POST');
  assert.deepEqual(post.body, {
    action: 'mandate.agree', agentId, hands: ['earn.sources.read', 'earn.proposal.send'], level: 'contact', destinations: 'verified',
    sendsPerDay: 10, signupsPerMonth: 5, months: 12, mode: 'auto', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION,
  });
  await page.tick(0);
  assert.match(page.text(), /手の記録/);
  assert.match(page.text(), /渡しました/);
  const stop = page.find('button').find((node) => page.text(node) === '委任状を止める');
  stop.props.onClick();
  await page.tick(0);
  assert.equal(ui.calls.filter((call) => call.method === 'POST').at(-1).body.action, 'mandate.revoke');
  assert.ok(page.find('button').some((node) => page.text(node) === '同意する'));
});
