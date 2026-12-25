// 設定が閉じていて、寄港日の種も表も無い時（今の本番）は、main と 1 文字も変わらない返事をする（W-noah-port-day-1）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createNoahAkiraApi } from '../lib/noah-akira-api.ts';
import { createNoahTeikibinApi } from '../lib/noah-teikibin-api.ts';
import { noahPortDayNewsFor, noahPortDayNoticesFrom } from '../lib/noah-port-day-notify.ts';
import { closedReplies } from './fixtures/noah/port-day-closed.mjs';
import { PORT_DAY_SEED } from './fixtures/noah/port-day.mjs';
import { screen } from './fixtures/noah/screen.mjs';

void test('closed, no seed, no table: every reviewer and user reply equals the one main gives for the same records', async (t) => {
  // 違うのは、同意の文の版だけ（2026-12-25 に akira-payer-2 へ上げた）。
  const expected = JSON.parse(readFileSync(new URL('./fixtures/noah/port-day-closed.json', import.meta.url), 'utf8').replaceAll('akira-payer-1', 'akira-payer-2'));
  const replies = await closedReplies(t, { akira: createNoahAkiraApi, teikibin: createNoahTeikibinApi });
  assert.equal(replies.length, expected.length);
  for (const [index, reply] of replies.entries()) assert.deepEqual(reply, expected[index], `${String(reply.name)}${String(reply.query)} ${String(reply.user)}`);
  // 表が 200 で、中身のある CSV である事（空どうしを比べていない）。
  for (const name of ['akira', 'teikibin']) {
    const table = replies.find((reply) => reply.name === name && reply.query.startsWith('?export') && reply.status === 200);
    assert.match(table.type, /text\/csv/u);
    assert.ok(table.body.trim().split(/\r?\n/u).length >= 2, name);
  }
});

void test('closed: the notifier never touches the database or the push service; open with a seed it does', async () => {
  const OPEN = { NOAH_AKIRA: 'on', NOAH_PORT_DAY_SEED: PORT_DAY_SEED };
  for (const [config, touched] of [
    [{}, false], [{ NOAH_PORT_DAY_SEED: PORT_DAY_SEED }, false], [{ NOAH_AKIRA: 'on' }, false], [{ ...OPEN, NOAH_PORT_DAY_SEED: 'a'.repeat(64) }, false],
    [{ ...OPEN, NOAH_AKIRA_RULES: '{' }, false], [{ ...OPEN, NOAH_AKIRA_RULES: '{"portDayOnly":false}' }, false], [OPEN, true],
  ]) {
    let calls = 0;
    const statement = { bind: () => statement, first: async () => null, all: async () => ({ results: [] }), run: async () => ({ meta: { changes: 0 } }) };
    const result = await noahPortDayNoticesFrom(config, {
      db: () => { calls++; return { prepare: () => { calls++; return statement; } }; }, now: () => Date.UTC(2026, 11, 22), notify: async () => { calls++; return 'done'; },
    }).tick();
    assert.equal(calls > 0, touched, JSON.stringify(config));
    if (!touched) assert.deepEqual(result, { disabled: true });
  }
});

void test('closed or signed out: the work page makes no request to the money service', async () => {
  const asked = [];
  const signedIn = async () => { asked.push(1); return 'user-1'; };
  assert.equal(await noahPortDayNewsFor({}, signedIn), false);
  assert.equal(asked.length, 0, '閉じている時は、本人も調べない');
  assert.equal(await noahPortDayNewsFor({ NOAH_AKIRA: 'on', NOAH_AKIRA_RULES: '{' }, signedIn), false);
  assert.equal(await noahPortDayNewsFor({ NOAH_AKIRA: 'on' }, async () => { throw Error('UNAUTHORIZED'); }), false);
  assert.equal(await noahPortDayNewsFor({ NOAH_AKIRA: 'on' }, signedIn), true);
  const empty = { default: () => null };
  const modules = { './noah-schedules': empty, './noah-scam-guard': empty, './noah-standing-inbox': empty, './noah-work-list': empty, './noah-workspace-inbox': empty };
  const calls = async (props) => {
    const ui = screen({ modules, fetch: async () => ({ body: { open: true, portDay: { announced: false } } }) });
    await ui.mount('components/noah-work-page.tsx', { embedded: true, ...props }).flush();
    return ui.calls.filter((call) => call.url.startsWith('/api/noah/akira')).length;
  };
  assert.equal(await calls({}), 0);
  assert.equal(await calls({ portDayNews: false }), 0);
  assert.equal(await calls({ portDayNews: true }), 1);
});
