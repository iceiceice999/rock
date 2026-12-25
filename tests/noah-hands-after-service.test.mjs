// 受注の後の手の、入口と見回りの組み立て（W-noah-job-fetch-3）。lib/noah-hands-after-service.ts を、cloudflare:workers・D1・続けて任せるを偽物に替えて読み込む。
// 確かめる事: 設定が閉じている時は、入口が { open: false }・404、見回りは 0 で、D1 にも続けて任せるにも触らない。毎分の合図の返事の形は変わらない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';

const lib = (name) => import(new URL(`../lib/${name}.ts`, import.meta.url).href);
async function load({ hands = false, dove = null, standing = { open: false } } = {}) {
  const touched = { database: 0, dove: 0, standing: 0 };
  const deps = new Map();
  for (const name of ['noah-hands-after-api', 'noah-hands-after-server', 'noah-hands-after-store', 'noah-hands-store']) deps.set(`./${name}`, await lib(name));
  deps.set('./fund-store', { requestUser: async () => 'owner-a', database: () => { touched.database += 1; return { prepare() { throw new Error('D1 に触った'); } }; } });
  deps.set('./noah-hands-server', { noahHandsOpen: () => hands, noahDoveParts: () => { touched.dove += 1; return dove; } });
  deps.set('./noah-standing-server', { noahStandingService: () => { touched.standing += 1; return standing; } });
  return { ...loadRouteFixture(new URL('../lib/noah-hands-after-service.ts', import.meta.url), deps), touched };
}
const AGENT = '11111111-1111-4111-8111-111111111111';
const get = () => new Request(`https://avoado.si/api/noah/hands/after?agentId=${AGENT}`);
const post = () => new Request('https://avoado.si/api/noah/hands/after', { method: 'POST', headers: { Origin: 'https://avoado.si', 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'item.report', agentId: AGENT, callId: 'x', result: 'sent' }) });

void test('設定が閉じている時: 入口は GET { open: false }・POST 404。見回りは 0。D1 にも、続けて任せるにも触らない', async () => {
  // 手（NOAH_HANDS）が閉じている時は、D1 の入口も取らない。Dove か、続けて任せるが閉じている時も、表は読まない。
  for (const [name, options, databases] of [['手が閉じている', {}, 0], ['Dove が閉じている', { hands: true }, 3], ['続けて任せるが閉じている', { hands: true, dove: { cipher: {}, store: {} } }, 3]]) {
    const service = await load(options);
    const a = await service.noahHandsAfterRoute(get());
    assert.deepEqual([a.status, await a.json()], [200, { open: false }], name);
    assert.equal(a.headers.get('cache-control'), 'private, no-store', name);
    const b = await service.noahHandsAfterRoute(post());
    assert.deepEqual([b.status, await b.json()], [404, { error: 'not_found' }], name);
    assert.equal(await service.sweepNoahHandsAfter(), 0, name);
    assert.equal(service.touched.database, databases, name);
  }
});

void test('組み立ての途中で例外が出ても、入口は閉じた返事を返し、見回りは 0 を返す（毎分の合図を止めない）', async () => {
  const service = await load({ hands: true, dove: { cipher: {}, store: {} }, standing: null });
  const a = await service.noahHandsAfterRoute(get());
  assert.deepEqual([a.status, await a.json()], [200, { open: false }]);
  assert.equal(await service.sweepNoahHandsAfter(), 0);
});

void test('毎分の合図: 見回りを 1 行足しただけで、返事の形（schedules・notifications・sns・xLikes・standing）は変わらない。入口の route は、組み立てを呼ぶだけ', () => {
  const tick = readFileSync(new URL('../app/api/noah/automation/tick/route.ts', import.meta.url), 'utf8');
  assert.match(tick, /await Promise\.resolve\(\)\.then\(\(\) => sweepNoahHandsAfter\(\)\)\.catch\(\(\) => null\);/u);
  assert.match(tick, /\{ schedules, notifications, sns, xLikes, standing \},/u);
  const route = readFileSync(new URL('../app/api/noah/hands/after/route.ts', import.meta.url), 'utf8');
  assert.match(route, /export const GET = \(request: Request\) => noahHandsAfterRoute\(request\);/u);
  assert.match(route, /export const POST = \(request: Request\) => noahHandsAfterRoute\(request\);/u);
  // 手の組み立て: 受注の後の手は、Dove の部品（NOAH_DOVE と手の鍵）がある時だけつながる。今ある決まりの関数は、そのまま残っている。
  const server = readFileSync(new URL('../lib/noah-hands-server.ts', import.meta.url), 'utf8');
  assert.match(server, /\.\.\.\(dove \? noahAfterExecutors\(\{/u);
  assert.match(server, /isAfterHand\(hand\) \? noahAfterHandRule\(hand, destination\) : ruleFor\(known\)\(hand, destination\)/u);
});

void test('今つながっている物: 売り場の公式の口は 0。口座の着金を読む役は無い（入金を読み戻す手は unbound）', async () => {
  const { NOAH_AFTER_DESKS, NOAH_AFTER_BANK, noahAfterDesk, noahAfterExecutors, noahAfterHandConnected } = await lib('noah-hands-after-server');
  const { createNoahHandsStore } = await lib('noah-hands-store');
  assert.deepEqual(Object.keys(NOAH_AFTER_DESKS), []);
  assert.equal(NOAH_AFTER_BANK, null);
  assert.equal(noahAfterDesk('coconala-requests'), null);
  const executors = noahAfterExecutors({ db: null, cipher: { seal: async () => '', open: async () => null }, key: 'cd'.repeat(32), hands: createNoahHandsStore({ db: null }), agents: { get: async () => null } });
  assert.equal(executors['earn.payment.readback'], undefined);
  // 「今つながっているか」は、実行する役の有無と、いつも同じ。
  for (const [hand, executor] of Object.entries(executors)) assert.equal(noahAfterHandConnected(hand), executor !== undefined, hand);
  assert.equal(typeof executors['earn.reply.send'], 'function');
  assert.equal(typeof executors['earn.delivery.submit'], 'function');
});
