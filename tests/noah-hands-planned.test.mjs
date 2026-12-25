// つながっていない手を「予定」と出し、設計と委任状で選べなくする（見直し 7・8 番。R-eve-use-more-03・受入 4）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import { handsFixture, OWNER, AGENT, NOW, PLAN } from './fixtures/noah/hands.mjs';
import { createNoahHandsApi } from '../lib/noah-hands-api.ts';
import { createNoahPersonalAgentsApi } from '../lib/noah-personal-agents.ts';
import { createEveChatApi } from '../lib/eve-chat-api.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { NOAH_HAND_NAMES, NOAH_MANDATE_TEXT, NOAH_MANDATE_TEXT_VERSION } from '../lib/noah-hands.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { noahPaymentConnected, noahAfterHandConnected } from '../lib/noah-hands-after-server.ts';
import { NOAH_VENUE_PAYERS } from '../lib/noah-hands-after.ts';

const ORIGIN = 'https://noah.test';
const PAY = 'earn.payment.readback';
/** 今の本番と同じ形: 口座を読む役が無いので、入金の手だけがつながっていない。 */
const connected = (hand) => hand !== PAY;
const post = async (path, body) => new Request(ORIGIN + path, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify(body) });
const HANDS = ['earn.sources.read', 'earn.reply.send', PAY];
const agree = (hands) => ({ action: 'mandate.agree', agentId: AGENT, hands, level: 'contact', destinations: ['coconala-requests'], future: 'auto', sendsPerDay: 10, signupsPerMonth: 5, months: 12, mode: 'auto', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION });

void test('手の入口: 台帳の返事に「今つながっているか」が入る。つながっていない手は、委任状に入れられない', async (t) => {
  const f = handsFixture(t);
  const api = (over) => createNoahHandsApi({ open: true, authenticate: async () => OWNER, store: f.handsStore, agents: { get: async () => ({ plan: { ...PLAN, hands: HANDS } }) }, destinations: () => [], isOperator: async () => false, now: () => NOW, uuid: f.uuid, ...over });
  const view = await (await api({ connected })(new Request(`${ORIGIN}/api/noah/hands?agentId=${AGENT}`))).json();
  assert.deepEqual(view.ledger.map((h) => [h.name, h.connected]), NOAH_HAND_NAMES.map((name) => [name, name !== PAY]));
  // もう保存してある設計の手は、そのまま見える（画面が「予定」と出す）。
  assert.deepEqual(view.agentHands, HANDS);
  const refused = await api({ connected })(await post('/api/noah/hands', agree(HANDS)));
  assert.deepEqual([refused.status, (await refused.json()).error, f.count('noah_mandates')], [400, 'まだつながっていない手は、任せられません。', 0]);
  assert.equal((await api({ connected })(await post('/api/noah/hands', agree(['earn.sources.read', 'earn.reply.send'])))).status, 200);
  // つながった後は、入れられる。
  assert.equal((await api({ connected: () => true })(await post('/api/noah/hands', agree(HANDS)))).status, 200);
});

void test('自分用 Agent の入口: つながっていない手を持つ設計は、保存しない。つながっている手だけなら、次へ進む', async () => {
  const plan = (hands) => ({ name: '仕事探し', summary: '仕事を取ってくる', input: '募集', outcome: '応募', acceptance: '1 件', workload: 'plan', steps: [{ role: '選ぶ', output: '一覧', agentId: null }], hands });
  const call = async (hands) => createNoahPersonalAgentsApi({ authenticate: async () => OWNER, db: { prepare: () => { throw new Error('db'); } }, authorizeBuild: async () => {}, runtime: async () => Response.json({}), handsOpen: true, handConnected: connected })(await post('/api/noah/personal-agents', { id: '11111111-1111-4111-8111-111111111111', plan: plan(hands), confirm: true }));
  const refused = await call(['earn.sources.read', PAY]);
  assert.equal(refused.status, 400);
  assert.match((await refused.json()).error, /まだつながっていない手/u);
  assert.notEqual((await call(['earn.sources.read'])).status, 400);
});

void test('Eve の設計: つながっていない手は設計に入れず、「予定」として分けて返す。全部つながっている時の返事は、前と同じ形', async () => {
  const plan = { name: '仕事探し', summary: '募集を読んで返信する', input: '募集', outcome: '返信', acceptance: '同じ募集に 2 回出さない', steps: [{ agentId: null, role: '読む', output: '一覧' }], hands: HANDS };
  const ask = async (handConnected, content) => (await createEveChatApi({ authenticate: async () => OWNER, available: true, directory: async () => [], authorize: async () => {}, hands: () => true, ...(handConnected ? { handConnected } : {}), runtime: async () => Response.json({ reply: 'x', plan }) })(await post('/api/noah/eve-chat', { id: '44444444-4444-4444-8444-444444444444', messages: [{ role: 'user', content }] }))).json();
  const split = await ask(connected, '入金まで確かめたい');
  assert.deepEqual([split.plan.hands, split.plannedHands], [['earn.sources.read', 'earn.reply.send'], [PAY]]);
  const all = await ask(undefined, '入金まで確かめたい');
  assert.deepEqual([all.plan.hands, 'plannedHands' in all], [HANDS, false]);
  // 「仕事を取ってきて」でも、読む設定が閉じていれば、読む手は「予定」に入る。1 つもつながっていない時は、手の無い設計になる。
  const work = await ask((hand) => hand === 'earn.proposal.send', '仕事を取ってきて');
  assert.deepEqual([work.plan.hands, work.plannedHands], [['earn.proposal.send'], ['earn.sources.read']]);
  const none = await ask(() => false, '仕事を取ってきて');
  assert.deepEqual(['hands' in none.plan, none.plannedHands], [false, ['earn.sources.read', 'earn.proposal.send']]);
});

void test('委任状の画面: つながっていない手に「（予定）」が付き、任せる手の欄に出ない。同意の body にも入らない', async () => {
  const owner = await ownerScopeFor('planned-ui'), agentId = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
  const labels = { 'earn.sources.read': '公開の募集を読む', 'earn.reply.send': '返信を送る', [PAY]: '入金を読み戻す' };
  const view = {
    open: true, ownerScope: owner, ledger: HANDS.map((name) => ({ name, kind: 'read', status: 'ready', label: labels[name], summary: '', connected: connected(name) })), agentHands: HANDS,
    destinations: [{ id: 'coconala-requests', level: 'none', label: 'ココナラの公開の募集' }], mandate: { text: NOAH_MANDATE_TEXT, textVersion: NOAH_MANDATE_TEXT_VERSION, ackText: '' },
    limits: { sendsPerDayDefault: 10, sendsPerDayMax: 30, signupsPerMonthDefault: 5, signupsPerMonthMax: 10, monthsDefault: 12, monthsMax: 12 }, mandates: [], calls: [],
  };
  const ui = screen({ now: NOW, fetch: ({ url }) => ({ body: url.startsWith('/api/noah/hands/after') ? { open: false } : view }) });
  const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /入金を読み戻す（予定）/u);
  assert.doesNotMatch(page.text(), /返信を送る（予定）/u);
  assert.match(page.text(), /「予定」の手は、まだつながっていないので動きません。/u);
  assert.equal(/入金を読み戻す/u.test(page.text(page.find('fieldset')[0])), false);
  page.find('input').filter((node) => node.props.type === 'checkbox').at(-1).props.onChange({ target: { checked: true } });
  page.render();
  await page.submit(page.find('form')[0]);
  assert.deepEqual(ui.calls.find((call) => call.method === 'POST').body.hands, ['earn.sources.read', 'earn.reply.send']);
});

void test('組み立て: 入口・Eve・自分用 Agent が、同じ 1 つの関数（noahHandConnected）を読む。その条件は、実行する役がつながる条件と同じ', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const server = read('lib/noah-hands-server.ts');
  assert.match(server, /connected: noahHandConnected/u);
  assert.match(server, /'earn\.sources\.read': createSourcesReadExecutor\(\{ readPage: read \}\)/u);
  assert.match(server, /const read = config\(\)\.NOAH_WORK_SHARE_PUBLIC_READ === 'true'/u);
  assert.match(server, /if \(hand === 'earn\.sources\.read'\) return config\(\)\.NOAH_WORK_SHARE_PUBLIC_READ === 'true';/u);
  assert.match(read('app/api/noah/eve-chat/route.ts'), /handConnected: noahHandConnected/u);
  assert.match(read('app/api/noah/personal-agents/route.ts'), /handConnected: noahHandConnected/u);
  // Eve の画面の「予定」の行も、辞書にある。
  const eve = read('components/noah-engineering-eve.tsx');
  const text = /data-eve-planned-hands="">\{t\('([^']+)'\)\}/u.exec(eve)[1];
  for (const source of [text, 'まだつながっていない手は、任せられません。', '（予定）', 'この設計には、まだつながっていない手が入っています。Eve に、今使える手だけの設計を頼んでください。']) {
    for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) assert.notEqual(noahTranslate(locale, source), source, `${locale}: ${source}`);
  }
});

void test('入金の手: 口座を読む役があっても、振込の名義を置いた売り場が 1 つも無い間は「予定」。両方がそろった時だけ、つながっている', () => {
  const bank = { deposits: async () => [] };
  const named = (source) => (source === 'coconala-requests' ? ['カ)ミホンノウリバ'] : []);
  assert.deepEqual([noahPaymentConnected(null), noahPaymentConnected(null, named), noahPaymentConnected(bank, () => []), noahPaymentConnected(bank, named)], [false, false, false, true]);
  // 空白だけの名前は、名義に数えない。
  assert.equal(noahPaymentConnected(bank, () => [' ', '', '　']), false);
  // 名義を置いた売り場とは別の売り場だけを見る時は、つながっていない。
  assert.deepEqual([noahPaymentConnected(bank, named, ['crowdworks-jobs']), noahPaymentConnected(bank, named, ['crowdworks-jobs', 'coconala-requests'])], [false, true]);
  // 今の本物の表は空なので、口座を読む役をつないだだけでは「予定」のまま。
  assert.deepEqual(NOAH_VENUE_PAYERS, {});
  assert.equal(noahPaymentConnected(bank), false);
  assert.deepEqual([PAY, 'earn.reply.send', 'earn.delivery.submit'].map(noahAfterHandConnected), [false, true, true]);
});
