import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_CARD_ROLES } from '../lib/noah-need-concepts.ts';
import { readFile } from 'node:fs/promises';
import { NOAH_CHARACTER_BUILDS, NOAH_CHARACTER_GESTURES, NOAH_CHARACTER_PROPS, noahAgentCharacter } from '../lib/noah-agent-character.ts';
import * as characterModule from '../lib/noah-agent-character.ts';
import { resultExcerpt } from '../lib/noah-result-timeline.ts';
import {
  NOAH_PANEL_EYES, NOAH_PANEL_HEADS, NOAH_PANEL_ITEMS, NOAH_PANEL_REEL_MS, NOAH_PANEL_SCENES, noahPanelEpisode, noahPanelLook, noahPanelReel,
  noahPanelRunFromAsk, noahPanelRunFromCloud, noahPanelRunFromStanding, noahPanelScene, noahPanelSign, noahPanelSignFromText, noahPanelSignText,
  noahPanelWindow, noahWorkPanels,
  NOAH_PANEL_FIRST_MS, NOAH_PANEL_STARTED, noahPanelAsksRead, noahPanelAsksWatch, noahPanelRunStarted,
} from '../lib/noah-work-panels.ts';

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

// ---- 仕事の記録 → コマの元 ----
const ENDED_WELL = ['succeeded', 'returned'], ENDED_BADLY = ['failed', 'limit', 'cancelled', 'stopped'];
const NOT_ENDED = ['queued', 'running', 'needs_user', 'your_turn'], UNREADABLE = ['unknown', 'constructor', '', null, undefined, 3];
const standing = (extra = {}) => ({ agentId: agent.id, name: agent.name, state: 'on', running: false, runsToday: 3, schedule: { dueAt: 1_766_653_200_000, state: 'active' }, ...extra });
const single = [
  ['依頼', (state, extra) => noahPanelRunFromAsk({ state, mode: 'cloud', ...extra }, agent)],
  ['クラウド', (state, extra) => noahPanelRunFromCloud({ state, ...extra }, agent)],
];

for (const [name, make] of single) {
  void test(`${String(name)}: 工程が分からない仕事は「作る」と「できた」の 2 コマだけで、同じ記録から同じコマになる`, () => {
    for (const state of ENDED_WELL) {
      const out = noahWorkPanels(make(state));
      assert.deepEqual([...out.panels, out.final].map((panel) => panel.scene), ['make', 'done']);
      assert.equal(out.total, 2);
    }
    for (const state of [...ENDED_WELL, ...ENDED_BADLY, ...NOT_ENDED]) assert.deepEqual(noahWorkPanels(make(state)), noahWorkPanels(make(state)));
  });

  void test(`${String(name)}: 終わっていない仕事に「できた」も済みの工程も出ない`, () => {
    for (const state of NOT_ENDED) {
      const out = noahWorkPanels(make(state));
      assert.equal(out.final, null, state);
      assert.ok(out.panels.every((panel) => panel.state !== 'done' && panel.state !== 'stopped'), state);
      assert.deepEqual(noahPanelReel(out.panels, out.final), []);
    }
    // 順番を待つ間は「いま 作ってる」と出さない。本人の番は、本人の番の場面。
    assert.equal(noahWorkPanels(make('queued')).panels.some((panel) => panel.state === 'now'), false);
    assert.equal(noahWorkPanels(make('running')).panels[0].state, 'now');
    assert.equal(noahWorkPanels(make('your_turn')).panels[0].scene, 'owner');
  });

  void test(`${String(name)}: 失敗は「止まった」、結果が分からない状態は何も描かない`, () => {
    for (const state of ENDED_BADLY) assert.equal(noahWorkPanels(make(state)).final.scene, 'stopped', state);
    for (const state of UNREADABLE) assert.equal(make(state), null, String(state));
    assert.equal(make('succeeded', { delivery: 'missing_image' }), null);
  });
}

void test('届いていない画像・収益の記録・無い記録は描かない', () => {
  assert.equal(noahPanelRunFromAsk({ state: 'succeeded', mode: 'cloud', result: { text: '', truncated: false, delivery: 'missing_image' } }, agent), null);
  assert.equal(noahPanelRunFromAsk({ state: 'succeeded', mode: 'revenue' }, agent), null);
  for (const value of [null, undefined, {}]) {
    assert.equal(noahPanelRunFromAsk(value, agent), null);
    assert.equal(noahPanelRunFromCloud(value, agent), null);
    assert.equal(noahPanelRunFromStanding(value), null);
  }
});

void test('続けて任せる仕事に「できた」は出ず、同じ記録から同じコマになる', () => {
  for (const state of ['on', 'attention', 'paused']) for (const running of [true, false]) for (const asking of [true, false]) {
    const record = standing({ state, running }), run = noahPanelRunFromStanding(record, asking), out = noahWorkPanels(run);
    assert.deepEqual(noahPanelRunFromStanding(structuredClone(record), asking), run);
    assert.ok([...out.panels, out.final].every((panel) => panel?.scene !== 'done' && panel?.state !== 'done'), state);
    assert.ok(run.steps.length <= 1);
    assert.equal(run.today.runs, 3);
  }
  for (const state of ['off', 'succeeded', null, undefined]) assert.equal(noahPanelRunFromStanding(standing({ state })), null);
});

void test('続けて任せる仕事の場面: 動いている・本人の番・次を待つ・止めている', () => {
  const now = (record, asking) => noahWorkPanels(noahPanelRunFromStanding(record, asking));
  assert.deepEqual([now(standing({ running: true })).panels[0].state, now(standing({ running: true })).panels[0].scene], ['now', 'make']);
  assert.equal(now(standing({ state: 'attention' })).panels[0].scene, 'owner');
  assert.equal(now(standing(), true).panels[0].scene, 'owner');
  assert.equal(now(standing()).panels[0].state, 'next');
  assert.equal(now(standing({ state: 'paused' })).final.scene, 'stopped');
  assert.deepEqual(now(standing({ state: 'paused' })).final.agent, agent);
});

void test('続けて任せる仕事の数は、記録にある数だけ', () => {
  assert.deepEqual(noahPanelRunFromStanding(standing()).today, { runs: 3, nextAt: 1_766_653_200_000, running: false });
  assert.equal(noahPanelRunFromStanding(standing({ runsToday: 0 })).today.runs, 0);
  // 回数が読めない時に「0 回」と作らない。
  for (const runsToday of [undefined, null, NaN, '3', -1, 1.5]) assert.equal(noahPanelRunFromStanding(standing({ runsToday })), null, String(runsToday));
  for (const schedule of [undefined, null, {}, { dueAt: 5, state: 'paused' }, { dueAt: 5, state: 'done' },
    ...[NaN, 0, '18:00', null, 1e20].map((dueAt) => ({ dueAt, state: 'active' }))]) {
    assert.equal(noahPanelRunFromStanding(standing({ schedule })).today.nextAt, null);
  }
  for (const state of ['paused', 'attention']) assert.equal(noahPanelRunFromStanding(standing({ state })).today.nextAt, null);
});

void test('欠けた記録や知らない状態でも例外を出さず、「できた」を作らない', () => {
  for (const run of [null, undefined, {}, { state: 'succeeded' + '?', current: 0, steps: [step(0, 'running')] }, { state: 'running', current: 'x', steps: null },
    { state: 'running', steps: [null, 'x', {}] }, { state: 'waiting', current: NaN, steps: [step(0, 'odd', { agent: { id: 1 } })] }]) {
    const out = noahWorkPanels(run);
    assert.equal(out.final, null);
    assert.ok(Number.isSafeInteger(out.currentIndex) && out.currentIndex >= 1 && out.currentIndex <= out.total);
    assert.ok(out.panels.every((panel) => Number.isSafeInteger(panel.index) && panel.state === 'next'));
  }
  for (const [, make] of single) assert.doesNotThrow(() => noahWorkPanels(make('running')));
  assert.doesNotThrow(() => noahWorkPanels(noahPanelRunFromAsk({ state: 'running' }, undefined)));
  for (const odd of [{}, { id: null, name: null }, { id: 1, name: 2 }]) assert.deepEqual(noahPanelLook(odd), noahPanelLook(null));
});

void test('Agent の絵は、Noah の中の道筋だけを渡す', () => {
  const picture = (value) => noahWorkPanels({ state: 'running', current: 0, steps: [step(0, 'running', { agent: { ...agent, picture: value } })] }).panels[0].agent.picture;
  assert.equal(picture('/api/noah/character/1.webp?v=2'), '/api/noah/character/1.webp?v=2');
  for (const value of ['https://example.com/a.png', '//example.com/a.png', '/\\example.com/a.png', '/\t/example.com/a.png', 'javascript:alert(1)', 'data:image/png,x', '', 1, null]) {
    assert.equal(picture(value), undefined, String(value));
  }
  assert.equal(noahPanelRunFromStanding(standing({ picture: '/a.webp' })).steps[0].agent.picture, '/a.webp');
});

// ---- 閉じて開き直した時（R-eve-work-panels-04） ----
const MINUTE = 60_000, DAY = 86_400_000, BEGAN = 1_766_653_200_000;
/** 組み合わせの仕事の記録。lasted は、始めてから最後に更新するまで。 */
const packageRecord = (lasted, count, current, state = 'running') => ({
  id: 'run-' + count, revision: current + 1, state, current, createdAt: BEGAN, updatedAt: BEGAN + lasted,
  steps: Array.from({ length: count }, (_, n) => step(n, n < current ? 'succeeded' : n > current ? 'pending' : state === 'waiting' ? 'waiting' : 'running', {
    role: NOAH_CARD_ROLES[n % NOAH_CARD_ROLES.length], ...(n === current && state === 'waiting' ? { wait: { reason: 'confirm' } } : {}),
    ...(n <= current ? { startedAt: BEGAN + n * lasted / count } : {}), attempts: n <= current ? [{ durationMs: 1200 }] : [],
  })),
});
const reopened = (record) => JSON.parse(JSON.stringify(record));

for (const { name, record } of [{ name: '30 分', record: packageRecord(30 * MINUTE, 3, 1) }, { name: '3 日', record: packageRecord(3 * DAY, 5, 3, 'waiting') }, { name: '5 日', record: packageRecord(5 * DAY, 9, 6) }]) {
  void test(`${name}の仕事: 閉じて開き直しても同じコマで、済んだコマと今のコマが見え、終わっていない工程は済みにならない`, () => {
    const before = noahWorkPanels(record), after = noahWorkPanels(reopened(record));
    assert.deepEqual(after, before);
    assert.equal(after.final, null);
    assert.equal(after.panels.filter((panel) => panel.state === 'done').length, record.current);
    assert.ok(record.current > 0);
    assert.deepEqual(after.panels.filter((panel) => panel.state === 'now').map((panel) => panel.index), [record.current]);
    for (const [at, panel] of after.panels.entries()) assert.equal(panel.state === 'done', record.steps[at].state === 'succeeded');
  });
}

void test('30 分・3 日・5 日の、工程が 1 つの仕事と続けて任せる仕事も、開き直して同じコマになり、終わるまで済みにならない', () => {
  for (const lasted of [30 * MINUTE, 3 * DAY, 5 * DAY]) {
    const times = { createdAt: BEGAN, startedAt: BEGAN + 5, updatedAt: BEGAN + lasted };
    const always = standing({ ...times, running: true, runsToday: 2 });
    const runs = [...single.map(([, make]) => (record) => make(record.state, record)).map((make) => [make, { ...times, state: 'running' }]), [noahPanelRunFromStanding, always]];
    for (const [make, record] of runs) {
      const before = noahWorkPanels(make(record)), after = noahWorkPanels(make(reopened(record)));
      assert.deepEqual(after, before);
      assert.deepEqual([after.panels.map((panel) => panel.state), after.final], [['now'], null]);
    }
  }
});

// ---- 押した直後の「始めた」のコマ（R-eve-work-panels-10） ----
void test('「始めた」のコマは今のコマ 1 つだけで、済みでも「できた」でもなく、記録のコマとは別の物', () => {
  assert.equal(NOAH_PANEL_FIRST_MS, 1_000);
  for (const who of [agent, null]) {
    const run = noahPanelRunStarted(who), out = noahWorkPanels(run);
    assert.deepEqual(out.panels, [{ index: 0, scene: 'make', state: 'now', agent: who }]);
    assert.equal(out.final, null);
    assert.equal(run.started, true);
    assert.deepEqual(noahPanelReel(out.panels, out.final), []);
  }
  for (const [, make] of single) for (const state of [...NOT_ENDED, ...ENDED_WELL, ...ENDED_BADLY]) assert.equal('started' in make(state), false, state);
  assert.equal('started' in noahPanelRunFromStanding(standing({ running: true })), false);
});

void test('「始めた」の札と吹き出しは全言語にあり、「できた」とも「いま 作ってる」とも言わず、お金の語も無い', () => {
  for (const lang of ['ja', 'en', 'zh-CN', 'ko', 'es', 'ar']) {
    const [label, bubble, sfx] = NOAH_PANEL_STARTED[lang];
    assert.ok(label && bubble, lang);
    assert.equal(Boolean(sfx), lang === 'ja');
    for (const scene of ['make', 'done']) assert.ok(label !== NOAH_PANEL_SCENES[scene][lang][0] && bubble !== NOAH_PANEL_SCENES[scene][lang][1], lang);
  }
  assert.doesNotMatch(JSON.stringify(NOAH_PANEL_STARTED), /円|[¥￥$]|price|fee/iu);
});

void test('一覧が読んだ記録は、受け取っている間だけ渡る', () => {
  const got = [], stop = noahPanelAsksWatch((scope, asks) => got.push([scope, asks]));
  const asks = [{ id: 'a', state: 'running', mode: 'cloud' }];
  noahPanelAsksRead('scope-a', asks);
  stop();
  noahPanelAsksRead('scope-a', []);
  assert.deepEqual(got, [['scope-a', asks]]);
});

// ---- 看板 ----
const job = (extra = {}) => ({ id: 'j', state: 'succeeded', mode: 'cloud', stopRequested: false, ...extra });

void test('看板は、成果の記録と同じ題と件数を持つ', () => {
  const list = { text: JSON.stringify([{ title: 'A' }, { title: 'B' }, { title: 'C' }]), truncated: false };
  assert.deepEqual(noahPanelSign(job({ result: list })), { title: resultExcerpt(job({ result: list })).title, count: 3 });
  assert.deepEqual(noahPanelSignFromText(list), noahPanelSign(job({ result: list })));
  assert.equal(noahPanelSign(job({ result: { text: '文章です', truncated: false } })).count, undefined);
  assert.ok(noahPanelSignFromText(null, 'report.pdf').title);
});

void test('途中で切れた一覧から数えた件数は出さない', () => {
  const text = '[{"title":"A"},{"title":"B"},{"tit';
  assert.equal(resultExcerpt(job({ result: { text, truncated: true } })).count, 2, '前提: 届いた分だけを数えている');
  const sign = noahPanelSignFromText({ text, truncated: true });
  assert.ok(sign.title);
  assert.equal('count' in sign, false);
});

void test('画像の成果だけに画像の印が付く', () => {
  const images = [{ mimeType: 'image/png', data: 'AA==' }, { mimeType: 'image/png', data: 'AA==' }];
  assert.deepEqual([true, 2], (({ images: mark, count }) => [mark, count])(noahPanelSign(job({ result: { text: '', truncated: false, images } }))));
  assert.equal(noahPanelSign(job({ result: { text: '届いた画像', truncated: false } })).images, undefined);
});

void test('看板を取り出せない時は null', () => {
  for (const value of [null, undefined, {}, job(), job({ result: { text: '  ', truncated: false } }), job({ result: { text: 5 } }),
    ...[...NOT_ENDED, ...ENDED_BADLY, 'unknown'].map((state) => job({ state, result: { text: '文章', truncated: false } })),
    job({ delivery: 'missing_image', result: { text: '文章', truncated: false } })]) assert.equal(noahPanelSign(value), null);
  for (const value of [null, undefined, {}, { text: null }, { text: '' }]) assert.equal(noahPanelSignFromText(value), null);
});

void test('看板の字は 40 字までで、絵文字や結合文字の途中で切れず、HTML を文字のまま残す', () => {
  assert.equal(noahPanelSignText('あ'.repeat(40)), 'あ'.repeat(40));
  for (const unit of ['あ', '😀', '👨‍👩‍👧', 'か\u3099', 'e\u0301', '🇯🇵']) {
    assert.equal(noahPanelSignText(unit.repeat(40)), unit.repeat(40));
    assert.equal(noahPanelSignText(unit.repeat(41)), unit.repeat(39) + '…');
  }
  assert.equal(noahPanelSignText('<a href="x">b</a>'), '<a href="x">b</a>');
  assert.equal(noahPanelSignText('  一\n\t二  '), '一 二');
  for (const value of [null, undefined, 3, '', ' \n']) assert.equal(noahPanelSignText(value), '');
});

void test('看板を作っても、人に送る絵の元に、成果の文字と本人の入力は入らない', () => {
  const marker = 'SECRET-TEXT-456';
  const record = job({ agentId: agent.id, tool: marker, note: marker, error: marker, input: marker, cloudFiles: [{ name: marker }], result: { text: marker, truncated: false } });
  assert.ok(noahPanelSign(record));
  const outs = [noahPanelRunFromAsk(record, agent), noahPanelRunFromCloud(record, agent),
    noahPanelRunFromStanding(standing({ reason: marker, schedule: { dueAt: 5, state: 'active', request: marker }, followUps: [{ note: marker }] }))].map((run) => noahWorkPanels(run));
  for (const out of outs) {
    const text = JSON.stringify(out);
    assert.ok(!text.includes(marker) && !text.includes(noahPanelSign(record).title));
    assert.equal('sign' in out, false);
  }
});

// ---- 話の番号 ----
void test('話の番号は、終わった仕事の数 + 1。全部を数えられない時は出さない', () => {
  const jobs = [{ id: 'd', state: 'running' }, { id: 'c', state: 'failed' }, { id: 'b', state: 'queued' }, { id: 'a', state: 'succeeded' }];
  const ended = (item) => item.state === 'succeeded' || item.state === 'failed';
  assert.deepEqual(noahPanelEpisode(jobs, 'd', true, ended), { number: 3, previous: jobs[1] });
  assert.deepEqual(noahPanelEpisode(jobs, 'c', true, ended), { number: 2, previous: jobs[3] });
  assert.deepEqual(noahPanelEpisode(jobs, 'a', true, ended), { number: 1, previous: null });
  assert.equal(noahPanelEpisode(jobs, 'd', false, ended), null);
  assert.equal(noahPanelEpisode(jobs, 'd', undefined, ended), null);
  assert.equal(noahPanelEpisode(jobs, 'zzz', true, ended), null);
  assert.equal(noahPanelEpisode([], 'd', true, ended), null);
  assert.equal(noahPanelEpisode(null, 'd', true, ended), null);
});

// ---- 5 秒の動きと、コマの上限 ----
const long = (count, current, state = 'running') => noahWorkPanels({ state, current, steps: Array.from({ length: count }, (_, n) =>
  step(n, n < current ? 'succeeded' : n > current ? 'pending' : state === 'running' ? 'running' : state === 'failed' ? 'failed' : 'succeeded')) });

void test('5 秒の動きは、場面がいくつでも、ちょうど 5,000 ミリ秒で終わりの 1 枚まで続く', () => {
  assert.equal(NOAH_PANEL_REEL_MS, 5000);
  for (const count of [0, 1, 2, 5, 6, 7, 8, 100]) {
    const { panels, final } = long(count, count - 1, 'succeeded'), reel = noahPanelReel(panels, final);
    assert.equal(reel.reduce((sum, scene) => sum + scene.ms, 0), 5000, String(count));
    let at = 0;
    for (const scene of reel) { assert.equal(scene.startMs, at); assert.ok(scene.ms > 0); at += scene.ms; }
    assert.equal(reel.at(-1).panel, final);
    const order = reel.map((scene) => scene.panel.index);
    assert.deepEqual(order, [...new Set(order)].sort((a, b) => a - b));
  }
});

void test('5 秒の動きに、済んでいない工程は入らず、終わっていない仕事では空', () => {
  const failed = long(5, 2, 'failed');
  assert.deepEqual(noahPanelReel(failed.panels, failed.final).map((scene) => scene.panel.index), [0, 1, 2, 5]);
  const going = long(5, 2);
  assert.deepEqual(noahPanelReel(going.panels, going.final), []);
});

void test('工程が 50 を超える時だけ、今のコマと最後の 12 コマに絞る', () => {
  const fifty = long(50, 3).panels;
  assert.deepEqual(noahPanelWindow(fifty, 50), { shown: fifty, hidden: 0 });
  const early = noahPanelWindow(long(60, 3).panels, 60);
  assert.deepEqual(early.shown.map((panel) => panel.index), [3, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]);
  assert.equal(early.hidden, 47);
  const late = noahPanelWindow(long(60, 55).panels, 60);
  assert.equal(late.shown.length, 12);
  assert.equal(late.hidden, 48);
  assert.ok(late.shown.some((panel) => panel.state === 'now'));
  assert.equal(noahPanelWindow(long(60, 3, 'failed').panels, 60).shown[0].state, 'stopped');
  assert.deepEqual(noahPanelWindow([], 60), { shown: [], hidden: 0 });
});

// ---- 見た目 ----
void test('頭・目・持ち物の表が、キャラクターの属性を全部覆い、同じ分野の 4 つは違う絵になる', () => {
  assert.deepEqual([...NOAH_PANEL_HEADS].sort(), NOAH_CHARACTER_BUILDS.map((item) => item.id).sort());
  const props = new Map(), eyes = new Map();
  for (const name of ['会計', '営業', 'コード', '調査', '学習', '生活', 'データ', '画像', '翻訳', '相談', 'x', 'money invoice', 'code', 'research', 'study', 'travel', 'data chart', 'photo', 'translate', 'assistant']) {
    for (let n = 0; n < 300; n++) {
      const input = { id: `cover-${n}`, name }, character = noahAgentCharacter(input), look = noahPanelLook(input);
      assert.equal(look.head, character.build.id);
      assert.ok(NOAH_PANEL_ITEMS.includes(look.item), character.prop.id);
      assert.ok(NOAH_PANEL_EYES.includes(look.eyes));
      props.set(character.prop.id, look.item); eyes.set(character.gesture.id, look.eyes);
    }
  }
  const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  assert.deepEqual([...props.keys()].sort(byText), [...new Set(Object.values(NOAH_CHARACTER_PROPS).flat().map((item) => item.id))].sort(byText));
  assert.equal(new Set(eyes.values()).size, NOAH_CHARACTER_GESTURES.length);
  for (const [topic, items] of Object.entries(NOAH_CHARACTER_PROPS)) assert.equal(new Set(items.map((item) => props.get(item.id))).size, items.length, topic);
});

void test('同じ Agent の 2 つの仕事で、姿が同じ', () => {
  const first = noahWorkPanels(noahPanelRunFromAsk({ state: 'succeeded', mode: 'cloud' }, agent)).final.agent;
  const second = noahWorkPanels(noahPanelRunFromStanding(standing({ running: true }))).panels[0].agent;
  assert.deepEqual(noahPanelLook(first), noahPanelLook(second));
});

void test('違う Agent 20 体で、頭・目・持ち物・色・土台の組が同じ物は 2 体まで', () => {
  // 名前が違う 20 体と、色まで同じになる、名前が同じ 20 体の両方。
  const names = ['会計係', '営業係', 'コード係', '調査係', '学習係', '買い物係', 'データ係', '画像係', '翻訳係', '相談係'];
  for (const nameOf of [(n) => names[n % names.length], () => '運動メニュー係']) {
    const counts = new Map();
    for (let n = 0; n < 20; n++) {
      const { head, eyes, item, hex, base } = noahPanelLook({ id: `agent-${String(n + 1).padStart(2, '0')}`, name: nameOf(n) });
      const key = [head, eyes, item, hex, base].join('|');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    assert.ok(Math.max(...counts.values()) <= 2, JSON.stringify([...counts]));
  }
});

// ---- お金・通信・乱数 ----
void test('途中経過の値に、お金の語が無い', () => {
  const runs = NOT_ENDED.flatMap((state) => single.map(([, make]) => make(state)));
  runs.push(noahPanelRunFromStanding(standing()), noahPanelRunFromStanding(standing({ running: true })));
  assert.doesNotMatch(JSON.stringify([NOAH_PANEL_SCENES, runs, runs.map((run) => noahWorkPanels(run))]), /円|[¥￥$]|price|fee/iu);
});

void test('コマのロジックは、通信も乱数も今の時刻も使わない', async () => {
  const source = await readFile(new URL('../lib/noah-work-panels.ts', import.meta.url), 'utf8');
  for (const word of ['fetch(', 'Math.random', 'Date.now', 'new Date(', 'XMLHttpRequest', 'localStorage']) assert.ok(!source.includes(word), word);
});

// ---- 姿を決める所は 1 つ ----
void test('コマの姿は、キャラクターの側の関数が返す姿と同じ（コマだけ違う姿にならない）', () => {
  for (const name of ['会計係', 'コード係', '調査係', '画像係', '運動メニュー係']) {
    for (let n = 0; n < 50; n++) {
      const input = { id: `same-${n}`, name }, expected = characterModule.noahAgentLook(input);
      assert.deepEqual(noahPanelLook(input), expected);
      assert.deepEqual(noahPanelLook({ ...input, picture: '/noah/characters/x.webp' }), expected);
      assert.deepEqual(characterModule.noahAgentCharacterLook(noahAgentCharacter(input)), expected);
    }
  }
  assert.equal(NOAH_PANEL_HEADS, characterModule.NOAH_AGENT_LOOK_HEADS);
  assert.equal(NOAH_PANEL_EYES, characterModule.NOAH_AGENT_LOOK_EYES);
  assert.equal(NOAH_PANEL_ITEMS, characterModule.NOAH_AGENT_LOOK_ITEMS);
});

void test('コマのロジックは、頭・目・持ち物の表を自分で持たない', async () => {
  const [panels, character] = await Promise.all(['noah-work-panels', 'noah-agent-character'].map((file) => readFile(new URL(`../lib/${file}.ts`, import.meta.url), 'utf8')));
  const ids = [NOAH_CHARACTER_BUILDS, NOAH_CHARACTER_GESTURES, Object.values(NOAH_CHARACTER_PROPS).flat()].flat().map((item) => item.id);
  const section = panels.slice(panels.indexOf('// ---- 見た目 ----'));
  assert.ok(section.length < panels.length);
  for (const id of ids) assert.ok(!new RegExp(`\\b${id}\\s*:|['"]${id}['"]`, 'u').test(section), id);
  for (const word of ['.build.', '.gesture.', '.prop.', 'noahAgentCharacter(']) assert.ok(!panels.includes(word), word);
  assert.match(section, /noahAgentLook\(/u);
  assert.ok(!character.includes('noah-work-panels'));
});
