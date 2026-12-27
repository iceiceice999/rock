import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eveThreadShape } from '../lib/eve-thread.ts';
import { eveAgentModeMessages, eveChatBytes, eveConsultMessages, eveModeMessages, validEveMessages } from '../lib/eve-chat.ts';
import { NOAH_LOCALES } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';

void test('糸の形: 待つ＝輪、考える＝ひし形、組む＝組んだ形、試験に通った時だけたまご、止まれば輪', () => {
  assert.equal(eveThreadShape({}), 'ring');
  assert.equal(eveThreadShape({ busy: true, plan: true }), 'diamond');
  assert.equal(eveThreadShape({ plan: true }), 'woven');
  for (const [done, shape] of [[0, 'diamond'], [1, 'diamond'], [2, 'woven'], [3, 'woven'], [4, 'egg']]) {
    assert.equal(eveThreadShape({ tap: { done, state: 'running' }, busy: true }), shape);
  }
  for (const state of ['stopped', 'full', 'ended']) for (const done of [0, 3, 4]) assert.equal(eveThreadShape({ tap: { done, state } }), 'ring');
  for (const state of ['ask', 'confirm']) assert.equal(eveThreadShape({ tap: { done: 0, state } }), 'diamond');
});

void test('姿が出るのは、できた Agent を渡した、たまごの時だけ', () => {
  const agent = { id: 'made-1', name: '議事録の係' };
  const born = props => screen({}).mount('components/eve-thread.tsx', props).nodes().filter(node => node.props?.['data-eve-born'] !== undefined).length;
  assert.equal(born({ shape: 'egg', agent }), 1);
  assert.equal(born({ shape: 'egg' }), 0);
  for (const shape of ['ring', 'diamond', 'woven']) assert.equal(born({ shape, agent }), 0);
  assert.match(readFileSync(new URL('../components/eve-thread.module.css', import.meta.url), 'utf8'), /prefers-reduced-motion: no-preference/);
});

void test('ふつうの相談は、その場の答えを頼む。本人の言葉・前の会話・長さの上限を守り、作る方と混ざらない', () => {
  const messages = [{ role: 'user', content: '前の話' }, { role: 'assistant', content: '答え' }, { role: 'user', content: '夜に眠れない時の過ごし方を調べたい' }];
  const sent = eveConsultMessages(messages);
  assert.ok(validEveMessages(sent));
  assert.deepEqual(sent.slice(0, -1), messages.slice(0, -1));
  assert.ok(sent.at(-1).content.endsWith(messages.at(-1).content));
  assert.match(sent.at(-1).content, /plan=null/);
  assert.match(sent.at(-1).content, /Web検索や実行はしていない/);
  assert.match(eveConsultMessages([{ role: 'user', content: 'What is a sonnet?' }])[0].content, /^Ordinary conversation/);
  assert.deepEqual(eveModeMessages(messages, { consult: true }), sent);
  assert.deepEqual(eveModeMessages(messages, { assist: true }), eveAgentModeMessages(messages));
  assert.equal(eveModeMessages(messages, {}), messages);
  const long = Array.from({ length: 9 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'あ'.repeat(1500) }));
  assert.ok(eveChatBytes(eveConsultMessages(long)) <= 18000);
});

void test('2 つの押す所は、どちらも名前が見え、読み上げの名前と同じ。選んだ方を押しても何も変えない', async () => {
  for (const locale of NOAH_LOCALES) {
    const picked = [];
    const page = screen({ locale }).mount('components/eve-ask-choice.tsx#EveAskChoice', { build: false, disabled: false, buildAvailable: true, rtl: locale === 'ar',
      labels: { group: 'g', talk: 'T', build: 'B' }, onChange: value => picked.push(value) });
    const buttons = page.find('button');
    assert.deepEqual(buttons.map(b => [b.props['aria-label'], b.props['aria-pressed']]), [['T', true], ['B', false]]);
    assert.match(page.text(), /T.*B/s);
    await page.press(buttons[0]); assert.deepEqual(picked, []);
    await page.press(page.find('button')[1]); assert.deepEqual(picked, [true]);
  }
});
