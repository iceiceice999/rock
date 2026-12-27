// 設定を人ごとに読む口（lib/noah-setting-server.ts）と、それを使う入口。値の読み方そのものは tests/noah-setting-scope.test.mjs。
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import * as scope from '../lib/noah-setting-scope.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

const ME = 'user-me', OTHER = 'user-other';
const at = (file) => new URL('../lib/' + file, import.meta.url);
const request = new Request('https://avoado.si/api/noah/x');

function settings(env, owner) {
  const reads = { owner: 0 };
  const server = loadRouteFixture(at('noah-setting-server.ts'), new Map([
    ['cloudflare:workers', { env }], ['./noah-setting-scope', scope],
    ['./fund-store', { requestUser: async () => { reads.owner++; if (!owner) throw Error('UNAUTHORIZED'); return owner; } }],
    ['./noah-operator', { noahIsOperator: async (who) => who === ME }],
  ]));
  return { ...server, reads };
}

void test('閉じている時・全員に開いている時は、本人を読まない。限っている時は、その人だけ', async () => {
  for (const [value, expected] of [[undefined, false], ['', false], ['true', false], ['on', true]]) {
    const s = settings({}, ME);
    assert.equal(await s.noahSettingOpenFor(request, value), expected, String(value));
    assert.equal(s.reads.owner, 0);
    assert.equal(s.noahSettingOpenForSome(value), expected);
  }
  const mine = await ownerScopeFor(ME);
  for (const value of ['operator', mine]) {
    assert.equal(await settings({}, ME).noahSettingOpenFor(request, value), true);
    for (const owner of [OTHER, null]) assert.equal(await settings({}, owner).noahSettingOpenFor(request, value), false);
    assert.equal(settings({}, null).noahSettingOpenForSome(value), true);
  }
});

void test('キャラクター: 運営の人だけに開けると、ほかの人には DB の口も渡さない', async () => {
  for (const [value, owner, open] of [[undefined, ME, false], ['operator', ME, true], ['operator', OTHER, false], ['operator', null, false], ['on', null, true]]) {
    const env = { NOAH_CHARACTERS: value };
    const server = loadRouteFixture(at('noah-character-server.ts'), new Map([
      ['cloudflare:workers', { env }], ['./noah-setting-server', settings(env, owner)], ['./esim-cloud-access', {}],
      ['./fund-store', { database: () => ({ real: true }) }], ['./noah-cloud-api', {}], ['./noah-cloud-contract', {}], ['./noah-reviewer', { noahReviewerAccess: () => ({}) }],
    ]));
    const deps = await server.noahCharacterDependenciesFor(request);
    assert.deepEqual([deps.open, deps.db !== null], [open, open], `${value} ${owner}`);
  }
});

void test('1 回押しで作る流れ: 限っている時だけ本人を読み、すぐ使える一覧も同じ人だけ', async () => {
  for (const [value, owner, open, asked] of [[undefined, ME, false, 0], ['on?', ME, false, 0], ['true', OTHER, true, 0], ['operator', ME, true, 1], ['operator', OTHER, false, 1], ['operator', null, false, 1]]) {
    const env = { EVE_MAKE_ONE_TAP: value, EVE_MAKE_READY: 'true' };
    const server = loadRouteFixture(at('eve-one-tap-server.ts'), new Map([
      ['cloudflare:workers', { env }], ['./noah-setting-scope', scope], ['./noah-setting-server', settings(env, owner)],
      ['./noah-in-place-make', { noahInPlaceExtensionId: () => null }],
    ]));
    let made = 0;
    const config = await server.eveOneTapConfigFor(() => { made++; return request; });
    assert.deepEqual([config.open, config.ready, made], [open, open, asked], `${value} ${owner}`);
  }
});

void test('分身: 開いていない人への返事は、閉じている時と同じ', async () => {
  const closed = { handle: async () => Response.json({ open: false }), tick: async () => ({ disabled: true }) };
  const reply = async (value, owner) => {
    const env = { NOAH_BUNSHIN: value, DB: {}, NOAH_BUNSHIN_KEY: 'k' };
    const server = loadRouteFixture(at('noah-bunshin-server.ts'), new Proxy(new Map([
      ['cloudflare:workers', { env }], ['./noah-setting-server', settings(env, owner)],
    ]), { get: (map, key) => key === 'has' ? () => true : key === 'get' ? (id) => map.get(id) ?? new Proxy({}, { get: (_, name) => ({
      closedNoahBunshin: () => closed, createNoahBunshinService: () => ({ handle: async () => Response.json({ open: true }) }), noahSnsCipher: () => ({}),
    })[name] ?? (() => ({})) }) : Reflect.get(map, key) }));
    return (await server.noahBunshinRequest(request)).json();
  };
  assert.deepEqual(await reply(undefined, ME), { open: false });
  assert.deepEqual(await reply('operator', ME), { open: true });
  for (const owner of [OTHER, null]) assert.deepEqual(await reply('operator', owner), { open: false });
});
