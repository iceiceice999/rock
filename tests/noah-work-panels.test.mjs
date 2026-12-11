import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_CARD_ROLES } from '../lib/noah-need-concepts.ts';
import { NOAH_PANEL_SCENES, noahPanelLook, noahPanelScene, noahWorkPanels } from '../lib/noah-work-panels.ts';

const agent = { id: 'example-agent', name: '運動メニュー係' };
const step = (index, state = 'pending', extra = {}) => ({ index, kind: 'agent', role: 'make', state, agent, ...extra });

void test('役割と本人待ちから場面を選ぶ', () => {
  for (const role of NOAH_CARD_ROLES) assert.equal(noahPanelScene(step(0, 'running', { role })), role);
  for (const role of [null, 'unknown']) assert.equal(noahPanelScene(step(0, 'running', { role })), 'make');
  assert.equal(noahPanelScene(step(0, 'pending', { kind: 'person' })), 'owner');
  for (const reason of ['confirm', 'input', 'connect']) {
    assert.equal(noahPanelScene(step(0, 'waiting', { wait: { reason } })), 'owner');
  }
  assert.equal(noahPanelScene(step(0, 'waiting', { role: 'compare', wait: { reason: 'busy' } })), 'compare');
});

void test('途中の仕事は現在の位置と工程数を出し、結果のコマは作らない', () => {
  const run = { state: 'running', current: 1, steps: [step(0, 'succeeded'), step(1, 'running'), step(2)] };
  const out = noahWorkPanels(run);
  assert.equal(out.total, 4);
  assert.equal(out.currentIndex, 2);
  assert.equal(out.final, null);
  assert.deepEqual(out.panels.map((panel) => panel.state), ['done', 'now', 'next']);
  assert.deepEqual(noahWorkPanels(run), out);
});

void test('終了結果と最後に担当した Agent を出す', () => {
  const steps = [step(0, 'succeeded'), step(1, 'succeeded', { kind: 'person', agent: null })];
  for (const [state, scene] of [['succeeded', 'done'], ['failed', 'stopped'], ['stopped', 'stopped']]) {
    const result = noahWorkPanels({ state, current: 1, steps });
    assert.equal(result.currentIndex, 3);
    assert.deepEqual(result.final, { index: 2, scene, state: scene, agent });
  }
  const stopped = noahWorkPanels({ state: 'failed', current: 1, steps: [step(0, 'succeeded'), step(1, 'failed'), step(2)] });
  assert.deepEqual(stopped.panels.map((panel) => panel.state), ['done', 'stopped', 'next']);
});

void test('仕事や工程の本文をコマへ持ち込まない', () => {
  const marker = 'SECRET-TEXT-123';
  const result = noahWorkPanels({ state: 'running', current: 0, title: marker, error: marker, steps: [
    step(0, 'running', { output: { excerpt: marker }, attempts: [{ sent: marker }], label: marker, agent: { ...agent, description: marker } }),
  ] });
  assert.ok(!JSON.stringify(result).includes(marker));
});

void test('見た目は同じ Agent で決まり、担当不明は灰色の物になる', () => {
  assert.deepEqual(noahPanelLook(null), { base: 'object', hex: '#9AA3AE' });
  assert.deepEqual(noahPanelLook({ ...agent }), noahPanelLook(agent));
});

void test('九つの場面に全言語の札と吹き出しがあり、擬音は日本語だけ', () => {
  assert.equal(Object.keys(NOAH_PANEL_SCENES).length, 9);
  for (const scene of Object.values(NOAH_PANEL_SCENES)) {
    for (const lang of ['ja', 'en', 'zh-CN', 'ko', 'es', 'ar']) {
      const [label, bubble, sfx] = scene[lang];
      assert.ok(label && bubble, lang);
      assert.equal(Boolean(sfx), lang === 'ja');
    }
  }
});
