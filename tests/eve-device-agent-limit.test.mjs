// 1 台で同時に動かす数と、止まった仕事の影響の範囲（R-eve-local-llm-02・05、R-mii-hardware-04）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { EVE_DEVICE_AGENT_LIMITS as LIMITS, eveDeviceAgentLimit, planEveDeviceAgents } from '../lib/eve-device-agent-limit.ts';

const job = (id, waitsFor = [], state = 'waiting') => ({ id, waitsFor, state });
const many = count => Array.from({ length: count }, (_, n) => job(`j${n}`));

/** 答えのとおりに始める、偽の端末。 */
function device(kind, jobs) {
  const d = {
    jobs, started: [],
    ids: state => jobs.filter(entry => entry.state === state).map(entry => entry.id),
    set: (id, state) => { jobs.find(entry => entry.id === id).state = state; },
    step() { const plan = planEveDeviceAgents(kind, jobs); for (const id of plan.start) { d.set(id, 'running'); d.started.push(id); } return plan; },
    /** 始める物も動いている物も無くなるまで、1 つずつ終わらせる。 */
    finish() { for (d.step(); d.ids('running').length; d.step()) d.set(d.ids('running')[0], 'done'); },
  };
  return d;
}

void test('the candidate numbers live in one place; a kind without a number gets the smallest', () => {
  assert.deepEqual({ ...LIMITS }, { iphone: 5, microcontroller: 30 });
  assert.equal(eveDeviceAgentLimit('iphone'), 5);
  assert.equal(eveDeviceAgentLimit('microcontroller'), 30);
  for (const kind of ['android', '', 'toString', '__proto__']) assert.equal(eveDeviceAgentLimit(kind), 5);
});

void test('acceptance R-05: at the limit the next agent waits and nothing running is stopped', () => {
  for (const [kind, limit] of Object.entries(LIMITS)) {
    const d = device(kind, many(limit + 3));
    d.step();
    const running = d.ids('running');
    assert.equal(running.length, limit);
    const full = d.step();
    assert.deepEqual([full.start, full.queued], [[], [`j${limit}`, `j${limit + 1}`, `j${limit + 2}`]]);
    assert.deepEqual(d.ids('running'), running, 'the running ones are untouched');

    d.set('j1', 'done');
    assert.deepEqual(d.step().start, [`j${limit}`], 'one free place starts the one that waited longest');
    d.set('j0', 'stopped');
    assert.deepEqual(d.step().start, [`j${limit + 1}`], 'a stopped one frees its place too');
  }
});

void test('the limit never drops work: more than the limit is kept, and all of it finishes in order', () => {
  const d = device('iphone', many(40)), plan = d.step();
  assert.equal(plan.start.length + plan.queued.length, 40);
  d.finish();
  assert.equal(d.ids('done').length, 40);
  assert.deepEqual(d.started, many(40).map(entry => entry.id));
});

void test('already over the limit: nothing starts until there is room, and nothing running is named', () => {
  const plan = planEveDeviceAgents('iphone', [...many(7).map(entry => ({ ...entry, state: 'running' })), job('next')]);
  assert.deepEqual(plan, { limit: 5, start: [], queued: ['next'], pending: [], held: [] });
});

void test('acceptance R-02: one of three jobs is stopped and the ones that do not wait for it run to the end', () => {
  for (const stopped of ['a', 'b', 'c']) {
    const d = device('iphone', [job('a'), job('b'), job('c')]);
    d.step(); d.set(stopped, 'stopped'); d.finish();
    assert.deepEqual(d.ids('done'), ['a', 'b', 'c'].filter(id => id !== stopped));
    assert.deepEqual(d.ids('stopped'), [stopped]);
  }
  const d = device('iphone', [job('a'), job('b', ['a']), job('c')]);
  d.step(); d.set('a', 'stopped');
  assert.deepEqual(d.step().held, ['b']);
  d.finish();
  assert.deepEqual([d.ids('done'), d.ids('waiting')], [['c'], ['b']]);
  d.set('a', 'waiting'); d.finish();
  assert.deepEqual(d.ids('done'), ['a', 'b', 'c'], 'resuming the stopped one releases what waited for it');
});

void test('waiting reaches through other jobs, and a job starts only after everything it waits for is done', () => {
  const d = device('microcontroller', [job('last', ['middle', 'free']), job('middle', ['first']), job('first'), job('free')]);
  const plan = d.step();
  assert.deepEqual([plan.start, plan.pending], [['first', 'free'], ['last', 'middle']]);
  d.set('first', 'stopped');
  assert.deepEqual(d.step().held, ['last', 'middle']);
});

void test('held jobs do not use up places', () => {
  const d = device('iphone', [job('x', [], 'stopped'), ...many(10).map(entry => ({ ...entry, waitsFor: ['x'] })), job('free')]);
  assert.deepEqual(d.step().start, ['free']);
});

void test('a missing or circular wait holds only the jobs in it; a repeated id is refused', () => {
  const plan = planEveDeviceAgents('iphone', [job('lost', ['nobody']), job('p', ['q']), job('q', ['p']), job('self', ['self']), job('free')]);
  assert.deepEqual([plan.start, plan.held], [['free'], ['lost', 'p', 'q', 'self']]);
  assert.throws(() => planEveDeviceAgents('iphone', [job('a'), job('a')]));
});
