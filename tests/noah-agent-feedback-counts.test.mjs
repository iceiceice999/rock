// 仕様書 250 の 2.3: 人数・王冠・コメントの数は、利用が 5 人から出す。押す所は残す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import { NOAH_PIN_RANK } from '../lib/noah-pins.ts';

const summary = users => ({ users, crowns: 12, comments: 34, crowned: false, revision: 0, ownerScope: null });
function signals(props) {
  const ui = screen({ fetch: async () => ({ body: {} }) });
  return ui.mount('components/noah-agent-feedback.tsx#NoahAgentSignals', {
    id: 'project-' + 'a'.repeat(64), detailHref: '/noah/discover/agent?id=x', onChange() {}, onRetry() {}, ...props,
  });
}
const label = (page, type) => page.find(type).map(node => node.props['aria-label']).filter(Boolean);

void test('数を出し始める人数は、「これも使われています」と同じ 5 人', () => {
  assert.equal(NOAH_PIN_RANK.minPeople, 5);
});

void test('利用が 4 人の時は、人数・王冠・コメントの数を出さない。王冠とコメントの押す所は残る', () => {
  const page = signals({ summary: summary(4) });
  const text = page.text();
  assert.doesNotMatch(text, /人が利用/);
  assert.doesNotMatch(text, /\d/, text);
  assert.doesNotMatch(text, /—/);
  assert.match(text, /王冠/);
  assert.match(text, /コメント/);
  assert.equal(page.find('strong').length, 0);
  const [crown] = page.find('button', '王冠');
  assert.ok(crown, 'the crown can still be pressed');
  assert.equal(crown.props.disabled, false);
  assert.equal(crown.props['aria-label'], '王冠で評価する');
  assert.deepEqual(label(page, 'a'), ['コメント']);
});

void test('利用が 4 人でも、本人が王冠を付けている見た目は残る', () => {
  const page = signals({ summary: { ...summary(4), crowned: true } });
  const [crown] = page.find('button', '王冠');
  assert.equal(crown.props['aria-pressed'], true);
  assert.equal(crown.props['aria-label'], '王冠の評価を取り消す');
  assert.doesNotMatch(page.text(), /12/);
});

void test('利用が 5 人の時は、人数・王冠・コメントの数を出す', () => {
  const page = signals({ summary: summary(5) });
  const text = page.text();
  assert.match(text, /5人が利用/);
  assert.match(text, /12王冠/);
  assert.match(text, /34コメント/);
  assert.deepEqual(label(page, 'a'), ['コメント 34']);
});

void test('まだ読み込んでいない時は、「—」も人数も出さない（押す所は出る）', () => {
  const page = signals({ summary: undefined });
  const text = page.text();
  assert.doesNotMatch(text, /—/);
  assert.doesNotMatch(text, /人が利用/);
  assert.match(text, /王冠/);
  assert.match(text, /コメント/);
  assert.equal(page.find('button', '王冠')[0].props.disabled, true);
});
