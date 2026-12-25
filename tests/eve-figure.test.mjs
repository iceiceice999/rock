// Eve の画面に立つ Eve と、糸の形・4 つの工程（docs/precedents/rulings/eve-character.md の W-eve-character-1・2、eve-create-screen.md の W-eve-create-screen-4）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { EVE_THREADS, eveMoment, eveWorkSteps } from '../lib/eve-figure.ts';
import { noahAgentCharacter } from '../lib/noah-agent-character.ts';
import { screen } from './fixtures/noah/screen.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const thread = (state) => EVE_THREADS[eveMoment(state)];

void test('糸の形は、待つ・返事を待つ・作っている・できた・失敗した、の 5 つの状態で決まる', () => {
  assert.equal(thread({}), 'ring');
  assert.equal(thread({ busy: true }), 'diamond');
  assert.equal(thread({ busy: true, building: true }), 'woven');
  assert.equal(thread({ made: true }), 'egg');
  assert.equal(thread({ failed: true }), 'ring');
  assert.equal(eveMoment({ failed: true, made: true }), 'failed', '失敗が、できた事より先');
});

void test('できていない時に、たまごを出さない（全部の組み合わせ）', () => {
  const flags = [false, true];
  const taps = [null, ...['running', 'ask', 'confirm', 'stopped', 'full'].flatMap((state) => [0, 1, 2, 3, 4].map((done) => ({ state, done })))];
  let eggs = 0;
  for (const busy of flags) for (const building of flags) for (const made of flags) for (const failed of flags) for (const tap of taps) {
    if (thread({ busy, building, made, failed, tap }) !== 'egg') continue;
    eggs++;
    assert.ok(made, JSON.stringify({ busy, building, failed, tap }));
    assert.ok(!tap || !['stopped', 'full'].includes(tap.state));
  }
  assert.ok(eggs > 0);
  assert.equal(thread({ tap: { state: 'running', done: 0 } }), 'diamond');
  assert.equal(thread({ tap: { state: 'running', done: 3 }, made: true }), 'woven', '試している間は、まだできていない');
  assert.equal(thread({ tap: { state: 'running', done: 4 }, made: true }), 'egg');
});

const step = (agentId = null) => ({ agentId });
void test('4 つの工程は、本当に終わった物だけに印が付く', () => {
  const plan = { acceptance: '担当者がある', steps: [step()] };
  assert.deepEqual(eveWorkSteps({}), { done: [false, false, false, false], current: 0 });
  assert.deepEqual(eveWorkSteps({ made: true, tested: true }).done, [false, false, false, false], '設計案が無ければ、何も終わっていない');
  assert.deepEqual(eveWorkSteps({ plan }), { done: [true, true, true, false], current: 3 });
  assert.deepEqual(eveWorkSteps({ plan: { ...plan, acceptance: ' ' } }).done, [true, false, true, false]);
  assert.deepEqual(eveWorkSteps({ plan: { ...plan, steps: [step(), step('market:x')] } }), { done: [true, true, false, false], current: 2 }, 'つながったか分からない部品は、終わりにしない');
  assert.equal(eveWorkSteps({ plan: { ...plan, hands: ['earn.listing.read'] } }).done[2], false);
  for (const outside of [{ steps: [step(), step('market:x')] }, { hands: ['earn.listing.read'] }]) {
    assert.deepEqual(eveWorkSteps({ plan: { ...plan, ...outside }, made: true, tested: true }), { done: [true, true, false, true], current: 2 }, 'Build は外の部品をつながないので、できた後も終わりにしない');
  }
  assert.equal(eveWorkSteps({ plan, working: true }).current, 3);
  assert.equal(eveWorkSteps({ plan, made: true }).done[3], false, '作っただけでは、試した事にしない');
  assert.equal(eveWorkSteps({ plan, tested: true }).done[3], false, '試しただけでは、作った事にしない');
  assert.deepEqual(eveWorkSteps({ plan, made: true, tested: true }), { done: [true, true, true, true], current: -1 });
});

function figure(props) {
  const ui = screen();
  return ui.mount('components/noah-eve-figure.tsx', props);
}
const agent = { id: 'agent-1', name: '会議メモの整理', summary: '担当者ごとのタスク' };
const part = (page, name) => page.nodes().filter((node) => node.props?.[name] !== undefined);

void test('できた時だけ、その Agent のキャラクターが出る。名前は 1 回だけ読み上げる', () => {
  for (const moment of ['wait', 'reply', 'build', 'failed']) {
    const page = figure({ moment, agent });
    assert.equal(part(page, 'data-eve-hatched').length, 0, moment);
    assert.equal(part(page, 'data-eve-thread')[0].props['data-eve-thread'], EVE_THREADS[moment]);
  }
  const page = figure({ moment: 'made', agent, label: 'Eve' });
  assert.equal(part(page, 'data-eve-hatched')[0].props['data-eve-hatched'], noahAgentCharacter(agent).color.id);
  const root = part(page, 'data-eve-figure')[0];
  assert.deepEqual([root.props.role, root.props['aria-label'], root.props['aria-hidden']], ['img', 'Eve', undefined]);
  assert.equal(part(figure({}), 'data-eve-figure')[0].props['aria-hidden'], true, '名前を渡さない時は、飾り');
});

void test('絵はホームの Eve と同じファイル。読めない時は、場所を空けない', async () => {
  const page = figure({ label: 'Eve' });
  const [image] = page.find('img');
  assert.ok(read('components/noah-home-mascots.module.css').includes(image.props.src));
  image.props.onError();
  await page.flush();
  assert.equal(part(page, 'data-eve-figure').length, 0);
});

void test('動きを減らす設定の時は、糸もキャラクターも動かさない', () => {
  const css = read('components/noah-eve-figure.module.css');
  const at = css.indexOf('@media (prefers-reduced-motion: reduce)');
  const moving = [...css.slice(0, at).matchAll(/^([^@\n{}]+)\{[^}]*animation:/gmu)].map((match) => match[1]).join(',');
  for (const name of ['.thread svg', '.hatched']) { assert.ok(moving.includes(name)); assert.ok(css.slice(at).includes(name)); }
  assert.match(css.slice(at), /animation: none/u);
});
