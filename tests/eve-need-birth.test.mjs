// Eve の作る列（task 176。lib/eve-need-birth.ts）。ここでは通信しない。
// 後ろの方は、作る前に負の台帳を引く所（lib/eve-pain-advice.ts）と、Eve の相談の画面。通信は作り物。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVE_NEED_DAILY_BUILDS, EVE_NEED_PERSONAL_PER_DAY, EVE_SHARED_BUILD_MIN_PEOPLE, EveNeedRequestError, eveNeedBuildPlan, eveNeedGroups, eveNeedOffer, eveNeedPlanSpecs, eveNeedRequest, eveNeedTypeKey,
} from '../lib/eve-need-birth.ts';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as eveLocal from '../lib/eve-chat-local.ts';
import * as painAdvice from '../lib/eve-pain-advice.ts';
import * as intent from '../lib/owner-intent.ts';
import { EVE_MAKE_KEY, EVE_MAKE_TTL_MS } from '../lib/eve-make-handoff.ts';
import { evePainCardKey } from '../lib/eve-pain-intake.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { noahPartCapability } from '../lib/noah-part-cards.ts';
import { noahReadyDetailHref } from '../lib/noah-ready-view.ts';

const { EVE_PAIN_ADVICE_MS, evePainAdvice, evePainRouteView, evePainWant } = painAdvice;
const PAIN_CARDS = JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards;

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-08T12:00:00Z');
const ask = (person, signature, at = NOW - DAY, extra = {}) => ({ signature, brief: `${signature.join('')}を何とかしたい`, sensitive: false, person, at, ...extra });

void test('端末から来る頼みは、負の印・1 文・慎重の印の 3 つだけ', () => {
  assert.deepEqual(eveNeedRequest({ signature: ['猫', '夜鳴', '夜鳴'], brief: ' 猫の夜鳴きを止めたい ', sensitive: false }),
    { signature: ['夜鳴', '猫'], brief: '猫の夜鳴きを止めたい', sensitive: false });
  assert.throws(() => eveNeedRequest({ signature: ['猫'], brief: 'x', sensitive: false, text: '全部の履歴' }), EveNeedRequestError);
  assert.throws(() => eveNeedRequest({ signature: [], brief: 'x', sensitive: false }), EveNeedRequestError);
  assert.throws(() => eveNeedRequest({ signature: ['猫'], brief: 'x'.repeat(201), sensitive: false }), EveNeedRequestError);
});

void test('3 人以上が頼んだ同じ負は、みんなの分として 1 つ作る。本人の言葉は材料にしない', () => {
  const requests = ['a', 'b', 'c'].map((person) => ask(person, ['夜鳴', '猫']));
  const plan = eveNeedBuildPlan({ requests, now: NOW });
  assert.equal(plan.today.length, 1);
  const [item] = plan.today;
  assert.equal(item.action, 'build-shared');
  assert.equal(item.people, EVE_SHARED_BUILD_MIN_PEOPLE);
  assert.equal(JSON.stringify(item).includes('何とかしたい'), false, '本人の 1 文が入っていない');
  assert.equal(['a', 'b', 'c'].some((person) => JSON.stringify(item).includes(`"${person}"`)), false, '人の印が入っていない');
  assert.match(eveNeedOffer(item, '夜鳴き番'), /3人/u);
});

void test('2 人までなら、それぞれの本人の分を試しに作る。同じ人が何度押しても 1 人と数える', () => {
  const requests = [ask('a', ['夜鳴', '猫']), ask('a', ['夜鳴', '猫'], NOW - 2 * DAY), ask('a', ['猫', '夜鳴', '鳴']), ask('b', ['夜鳴', '猫'])];
  const groups = eveNeedGroups(requests, NOW);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].requests.length, 2);
  const plan = eveNeedBuildPlan({ requests, now: NOW });
  assert.deepEqual(plan.today.map((item) => [item.action, item.person]).sort((a, b) => a[1].localeCompare(b[1])), [['trial-personal', 'a'], ['trial-personal', 'b']]);
  assert.match(eveNeedOffer(plan.today[0], ''), /試しに作って/u);
});

void test('慎重な負は、何人頼んでも、みんなの分にしない', () => {
  const requests = ['a', 'b', 'c', 'd', 'e'].map((person, i) => ask(person, ['返済', '借金'], NOW - DAY, { sensitive: i === 2 }));
  const plan = eveNeedBuildPlan({ requests, now: NOW });
  assert.equal(plan.today.every((item) => item.action === 'trial-personal'), true);
  assert.equal(plan.today.length, 5);
});

void test('30 日より前の頼みは数えない', () => {
  const requests = [ask('a', ['猫']), ask('b', ['猫']), ask('c', ['猫'], NOW - 31 * DAY)];
  assert.equal(eveNeedBuildPlan({ requests, now: NOW }).today.every((item) => item.action === 'trial-personal'), true);
});

void test('負の台帳に通った道がある残った手間は、作らずに使う。無ければ作る', () => {
  const leftovers = ['a', 'b', 'c'].map((person) => ({ material: 'invoice-pdf', ownerMinutes: 20, repeats: 4, keepForSelf: false, person }));
  const ledger = [{ want: 'invoice-pdf', people: 4, routes: [{ key: 'r1', runs: 5, accepted: 3, evidence: 'owner-accept', expectedMinor: 0 }] }];
  assert.deepEqual(eveNeedBuildPlan({ requests: [], leftovers, ledger, now: NOW }).today, [{ action: 'reuse', kind: 'leftover', key: 'invoice-pdf', people: 3, routeKey: 'r1' }]);
  const plan = eveNeedBuildPlan({ requests: [], leftovers, ledger: [], now: NOW });
  assert.equal(plan.today[0].action, 'build-shared');
  assert.equal(plan.today[0].kind, 'leftover');
});

void test('本人がやりたい工程からは作らない。台帳の空いた行も 3 人以上なら作る', () => {
  const leftovers = [{ material: 'diary-text', ownerMinutes: 30, repeats: 30, keepForSelf: true, person: 'a' }];
  const ledger = [{ want: 'meal-plan', people: 3, routes: [{ key: 'r', runs: 4, accepted: 0, evidence: 'owner-accept', expectedMinor: 0 }] }];
  const plan = eveNeedBuildPlan({ requests: [], leftovers, ledger, now: NOW });
  assert.deepEqual(plan.today.map((item) => [item.action, item.kind, item.key]), [['build-shared', 'ledger', 'meal-plan']]);
});

void test('1 日の枠を超えた物と、1 人 1 日の数を超えた物は、次の日へ回す。本人が押した物が残った手間より先', () => {
  const requests = Array.from({ length: EVE_NEED_DAILY_BUILDS + 5 }, (_, i) => ask(`p${i}`, [`負${i}`]));
  const plan = eveNeedBuildPlan({ requests, now: NOW });
  assert.equal(plan.today.length, EVE_NEED_DAILY_BUILDS);
  assert.equal(plan.later.length, 5);
  const same = eveNeedBuildPlan({
    requests: Array.from({ length: EVE_NEED_PERSONAL_PER_DAY + 1 }, (_, i) => ask('a', [`別の負${i}`])),
    leftovers: [{ material: 'shopping-list', ownerMinutes: 10, repeats: 8, keepForSelf: false, person: 'a' }],
    now: NOW,
  });
  assert.equal(same.today.length, EVE_NEED_PERSONAL_PER_DAY);
  assert.ok(same.today.every(item => item.kind === 'gap'));
  assert.equal(same.later.length, 2);
});

void test('同じ入力なら同じ順番（並べ替えても同じ）', () => {
  const requests = [ask('a', ['猫']), ask('b', ['猫']), ask('c', ['猫']), ask('d', ['献立'], NOW - 2 * DAY), ask('e', ['洗濯'], NOW - 3 * DAY)];
  const a = eveNeedBuildPlan({ requests, now: NOW });
  const b = eveNeedBuildPlan({ requests: [...requests].reverse(), now: NOW });
  assert.deepEqual(a, b);
});

const FRAME = { kind: 'forget', stage: 'keep', domain: 'home', period: null, bucket: 'evening' };

void test('確かめた型がある頼みは、人数にかかわらず、作らずに使う。1 日の枠に数えない', () => {
  const typed = new Set([eveNeedTypeKey(FRAME)]);
  for (const count of [1, 2, 3, 5]) {
    const requests = Array.from({ length: count }, (_, i) => ask(`p${i}`, ['書類'], NOW - DAY, { frame: FRAME }));
    const plan = eveNeedBuildPlan({ requests, typed, now: NOW, dailyBuilds: 0 });
    assert.deepEqual(plan, { today: requests.map(({ person }) => ({ action: 'use-type', kind: 'gap', key: '書類', person, typeKey: 'forget.keep.home.any' })), later: [] });
    assert.deepEqual(eveNeedPlanSpecs(plan), []);
    // 型を渡さない時・違う型だけの時は、今までと同じ。
    const without = eveNeedBuildPlan({ requests, now: NOW });
    assert.deepEqual(eveNeedBuildPlan({ requests, typed: new Set(['time.keep.home.any']), now: NOW }), without);
    assert.equal(without.today.some((item) => item.action === 'use-type'), false);
  }
  // 枠いっぱいの作る物があっても、型を使う物は押し出さない。
  const mixed = eveNeedBuildPlan({ requests: [ask('x', ['書類'], NOW - DAY, { frame: FRAME }), ...Array.from({ length: EVE_NEED_DAILY_BUILDS + 1 }, (_, i) => ask(`q${i}`, [`負${i}`]))], typed, now: NOW });
  assert.equal(mixed.today.length, EVE_NEED_DAILY_BUILDS + 1); assert.equal(mixed.later.length, 1);
  // 慎重な負は、分野の無い型だけに当たる。
  const private_ = [ask('s', ['書類'], NOW - DAY, { frame: FRAME, sensitive: true })];
  assert.equal(eveNeedBuildPlan({ requests: private_, typed, now: NOW }).today[0].action, 'trial-personal');
  assert.equal(eveNeedBuildPlan({ requests: private_, typed: new Set(['forget.keep.any.any']), now: NOW }).today[0].action, 'use-type');
});

void test('1 人が 5 つ頼んでも、ほかの人の 1 つ目が先に今日の枠に入る', () => {
  const many = Array.from({ length: EVE_NEED_PERSONAL_PER_DAY }, (_, i) => ask('a', [`多い負${i}`], NOW - 1000 - i));
  const others = ['b', 'c'].map((person) => ask(person, [`負${person}`], NOW - 2 * DAY));
  const plan = eveNeedBuildPlan({ requests: [...many, ...others], now: NOW, dailyBuilds: 3 });
  assert.deepEqual(plan.today.map((item) => item.person), ['a', 'b', 'c']);
  assert.deepEqual(plan.later.map((item) => item.person), ['a', 'a', 'a', 'a']);
});

// ---- 作る前に台帳を 1 回引く（W-noah-data-commons-5。lib/eve-pain-advice.ts と Eve の相談の画面） ----
const place = PAIN_CARDS.find((card) => card.name === 'FitCard');
const want = noahPartCapability(place).produces, routeKey = evePainCardKey(place);
const NEED = 'ネットでシャツを買う時、サイズが合うか分からない';
const reuse = (over = {}) => ({ want, action: 'reuse', route: { key: routeKey, runs: 4, accepted: 4, evidence: 'owner-accept', expectedMinor: 0 }, people: 4, solvedPeople: 4, ...over });
const answer = (body, status = 200) => { const calls = []; return { calls, fetch: async (url) => { calls.push(String(url)); return Response.json(body, { status }); } }; };

void test('作る前に引く: reuse なら、人数と道の鍵を返す。引くのは 1 回で、送るのは型だけ', async () => {
  assert.equal(evePainWant([NEED], 'ja'), want);
  const a = answer(reuse());
  assert.deepEqual(await evePainAdvice(want, a), { show: true, people: 4, routeKey });
  assert.deepEqual(a.calls, [`/api/noah/pain-ledger?want=${want}`]);
  assert.deepEqual(evePainRouteView({ show: true, people: 4, routeKey }), { people: 4, name: 'FitCard', href: noahReadyDetailHref(place.server, { tool: place.tool }) });
  // 知らない道は、鍵を出さずに、今ある画面へ。
  assert.deepEqual(evePainRouteView({ show: true, people: 3, routeKey: 'x#y' }), { people: 3, name: null, href: '/noah/pain' });
  // 「消えなかった」と答えた人を、「消えた人」に数えない。
  assert.equal((await evePainAdvice(want, answer(reuse({ people: 5, solvedPeople: 2, route: { ...reuse().route, runs: 5, accepted: 2 } })))).people, 2);
  // 同じ人が別の日に何度も押した件数（accepted）を、人数と言わない。
  assert.equal((await evePainAdvice(want, answer(reuse({ people: 3, solvedPeople: 1, route: { ...reuse().route, runs: 5, accepted: 3 } })))).people, 1);
});

void test('作る前に引く: build の時と、型が決まらない相談では、何も出さない', async () => {
  assert.deepEqual(await evePainAdvice(want, answer({ want, action: 'build', row: null })), { show: false });
  assert.equal(evePainRouteView({ show: false }), null);
  for (const text of ['はい', 'もっと短くしてください', '会議メモから担当者別のタスクを作りたい']) assert.equal(evePainWant([text], 'ja'), null, text);
  const a = answer(reuse());
  assert.deepEqual(await evePainAdvice('Bad Want', a), { show: false });
  assert.equal(a.calls.length, 0);
});

void test('作る前に引く: 時間切れ・503・400・壊れた応答・通信の失敗では、何も出さず、やり直さない', async () => {
  let aborted = false, asked = 0;
  const hang = (_url, { signal }) => { asked++; signal.addEventListener('abort', () => { aborted = true; }); return new Promise(() => {}); };
  assert.deepEqual(await evePainAdvice(want, { fetch: hang, timeoutMs: 20 }), { show: false });
  assert.equal(aborted, true); assert.equal(asked, 1);
  assert.equal(EVE_PAIN_ADVICE_MS, 2_000);
  for (const status of [400, 503]) { const a = answer(reuse(), status); assert.deepEqual(await evePainAdvice(want, a), { show: false }); assert.equal(a.calls.length, 1); }
  for (const body of [null, [], 'x', {}, reuse({ want: 'other' }), reuse({ people: 0 }), reuse({ people: '4' }), reuse({ solvedPeople: undefined }), reuse({ solvedPeople: 0 }), reuse({ solvedPeople: '4' }), reuse({ solvedPeople: 1.5 }), reuse({ route: null })]) assert.deepEqual(await evePainAdvice(want, answer(body)), { show: false });
  assert.deepEqual(await evePainAdvice(want, { fetch: async () => new Response('<html>') }), { show: false });
  assert.deepEqual(await evePainAdvice(want, { fetch: async () => { throw Error('offline'); } }), { show: false });
});

/** Eve の相談の画面。make は、1 回押しで作る流れ（札で来た時）。 */
async function evePage({ ledger = { body: reuse() }, words = NEED, make = false, locale, lib = painAdvice } = {}) {
  const scope = await intent.ownerScopeFor('eve-pain-advice'), store = new Map(), order = [];
  const design = { name: 'サイズ確認', summary: '寸法を比べる', input: '寸法。例：胸囲 90', outcome: '一覧', acceptance: '「寸法」を含む', steps: [{ agentId: null, role: '整理', output: '一覧' }] };
  const ui = screen({ now: NOW, locale, search: make ? '?make=1' : '', storage: make ? { [EVE_MAKE_KEY]: JSON.stringify({ token: '11111111-1111-4111-8111-111111111111', words, expiresAt: NOW + EVE_MAKE_TTL_MS }) } : {}, modules: {
    '@/lib/eve-chat': chatProtocol, '@/lib/eve-pain-advice': lib, '@/components/eve-one-tap': { useEveOneTap: () => ({ open: make, extensionId: null }) },
    '@/lib/eve-chat-local': { ...eveLocal, eveLocalStore: () => ({ list: async () => [...store.values()], get: async (_owner, id) => store.get(id) ?? null, save: async (value) => { const row = { ...value, revision: value.revision + 1 }; store.set(value.id, structuredClone(row)); return row; } }) },
  }, fetch({ method, url, body }) {
    if (url.startsWith('/api/noah/pain-ledger')) { order.push('ledger'); return ledger; }
    if (url.startsWith('/api/noah/eve-chat')) return method === 'GET' ? { body: { ownerScope: scope, available: true } } : { body: { ownerScope: scope, reply: '案です。', plan: design, candidates: [] } };
    if (url === '/api/noah/personal-agents') { if (!body.trialJobId) order.push('build'); return { body: { ownerScope: scope, agent: { id: body.id } } }; }
    if (body?.action === 'connect') return { body: { ownerScope: scope, connection: { id: 'c', state: 'connected' } } };
    if (body?.action === 'start') return { body: { ownerScope: scope, job: { id: body.jobId, state: 'returned', result: { text: '寸法の一覧' } } } };
    throw Error('想定しない通信 ' + method + ' ' + url);
  } });
  const page = ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true });
  await page.flush();
  if (!make) { await page.change(page.find('textarea').at(-1), words); await page.submit(page.find('form')[0]); }
  return { ui, page, order, notes: () => page.nodes().filter((node) => node.type === 'aside' && 'data-eve-pain-advice' in node.props) };
}

void test('受入 5: 消えた道がある型を頼むと、作る前にその道が 1 つ出る。押さなければ、そのまま作る', async () => {
  const s = await evePage();
  assert.deepEqual(s.order, ['ledger'], '設計ができた所で 1 回引き、まだ作っていない');
  assert.equal(s.notes().length, 1);
  const text = s.page.text(s.notes()[0]);
  assert.match(text, /FitCard/u); assert.match(text, /この道で消えた人が 4 人います。先に試しますか/u);
  assert.equal(text.includes(routeKey) || text.includes(want), false, '英数字の鍵を出さない');
  assert.equal(s.page.find('a', '先に試す')[0].props.href, noahReadyDetailHref(place.server, { tool: place.tool }));
  assert.ok(s.ui.calls.filter((call) => call.url.includes('pain-ledger')).every((call) => call.method === 'GET' && call.url === `/api/noah/pain-ledger?want=${want}`));
  await s.page.click('この設計で自分用Agentを作る');
  assert.deepEqual(s.order, ['ledger', 'build']);
  assert.equal(s.ui.visits.length, 1);
});

void test('受入 5: 1 回押しで作る流れでも、引いた後に、押さなければ最後まで進む', async () => {
  const s = await evePage({ make: true });
  assert.deepEqual(s.order, ['ledger', 'build']);
  assert.equal(s.notes().length, 1);
  assert.match(s.ui.visits[0], /^\/noah\/engineering\?personal=/u);
});

void test('受入 5: 台帳を止めても、Eve の組み立ては最後まで進む（503・build・返事が無い・部品が読めない）', async () => {
  for (const ledger of [{ status: 503, body: { error: '負の台帳は、まだ使えません。' } }, { body: { want, action: 'build', row: null } }]) for (const make of [false, true]) {
    const s = await evePage({ ledger, make });
    assert.equal(s.notes().length, 0);
    if (!make) await s.page.click('この設計で自分用Agentを作る');
    assert.deepEqual(s.order, ['ledger', 'build']); assert.equal(s.ui.visits.length, 1);
    assert.equal(s.page.nodes().filter((node) => node.props.role === 'alert').length, 0);
  }
  const stuck = await evePage({ make: true, lib: { ...painAdvice, evePainAdvice: () => new Promise(() => {}) } });
  assert.deepEqual(stuck.order, []);
  await stuck.page.tick(2_000);
  assert.deepEqual(stuck.order, ['build']); assert.equal(stuck.ui.visits.length, 1); assert.equal(stuck.notes().length, 0);
  const broken = await evePage({ make: true, lib: { ...painAdvice, evePainWant: () => { throw Error('壊れた'); } } });
  assert.deepEqual(broken.order, ['build']); assert.equal(broken.ui.visits.length, 1);
});

void test('型が決まらない相談では、台帳を引かない。知らせの文は、対応する言葉の全部にある', async () => {
  const s = await evePage({ words: '会議メモから担当者別のタスクを作りたい' });
  assert.deepEqual(s.order, []); assert.equal(s.notes().length, 0);
  for (const text of ['この道で消えた人が {count} 人います。先に試しますか', '先に試す', '押さなければ、そのまま作れます。']) {
    const row = NOAH_MESSAGES[text];
    assert.equal(row?.length, 5, text); assert.ok(row.every((value) => value.trim()));
    assert.ok(!text.includes('{count}') || row.every((value) => value.includes('{count}')));
  }
});
