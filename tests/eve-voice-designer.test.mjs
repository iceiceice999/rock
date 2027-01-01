import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';

const owner = 'owner-v1:' + 'd'.repeat(64);
const designOne = '00000000-0000-4000-8000-000000000001';
const designTwo = '00000000-0000-4000-8000-000000000002';
const agentOne = '10000000-0000-4000-8000-000000000001';
const agentTwo = '10000000-0000-4000-8000-000000000002';
const exampleOne = '佐藤さんは金曜までに見積書を直す。';
const exampleTwo = '田中さんは金曜までに比較表を作る。';
const planOne = {
  name: '会議メモ担当', summary: '会議メモから担当と期限を整理する',
  input: `会議メモ。例：${exampleOne}`, outcome: '担当と期限の一覧',
  acceptance: '「担当」を含む。10行以内', steps: [{ agentId: null, role: '整理', output: '担当と期限の一覧' }],
};
const planTwo = {
  name: '表の担当', summary: '会議メモを表にする',
  input: `会議メモを表にする。例：${exampleTwo}`, outcome: '担当と期限の表',
  acceptance: '「担当」を含む。10行以内', steps: [{ agentId: null, role: '表にする', output: '担当と期限の表' }],
};

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function harness() {
  const asks = [], buildCalls = [], trialCalls = [], pendingTrials = [], records = [], stops = [], sessions = [];
  const activePlans = new Map([[exampleOne, planOne], [exampleTwo, planTwo]]);
  const buildVoiceAgent = {
    async buildVoiceAgent(options) {
      buildCalls.push(options);
      const id = options.designId === designOne ? agentOne : agentTwo;
      options.progress('building');
      options.onBuilt?.(id, { model: 'mock-cloud', instructions: options.plan.name });
      options.progress('trial');
      const example = options.plan.input.match(/例[:：]\s*([\s\S]*)$/u)?.[1]?.trim() ?? '試験の例';
      await options.trial(id, example, options.signal, undefined, () => {});
      return { id, name: options.plan.name };
    },
  };
  const trialText = async ({ owner: whoOwns, who, signal, prompt, jobId, onJob, onStarted }) => {
    const row = { owner: whoOwns, who, signal, prompt, jobId, onJob, onStarted };
    trialCalls.push(row);
    onJob?.(jobId ?? `trial-job-${trialCalls.length}`);
    onStarted?.();
    if (activePlans.has(prompt)) {
      const hold = deferred();
      pendingTrials.push({ row, resolve: hold.resolve, kind: 'design' });
      return hold.promise;
    }
    if (prompt === 'この表を整理して') {
      const hold = deferred();
      pendingTrials.push({ row, resolve: hold.resolve, kind: 'delegated' });
      return hold.promise;
    }
    return '変更後の依頼を受け付けました。';
  };
  const liveVoice = {
    createEveLiveVoice(options) {
      const session = {
        options,
        async start() { options.onPhase('listening'); },
        stop() {}, say() {}, hush() {}, setMuted(value) { options.onPhase(value ? 'muted' : 'listening'); },
      };
      sessions.push(session);
      return session;
    },
  };
  const neuronGate = {
    clear() {}, short() { return false; }, stop() { return false; }, refused() { return false; }, refusal: null,
  };
  const ui = screen({
    modules: {
      '@/lib/eve-voice-build': buildVoiceAgent,
      '@/lib/eve-live-voice': liveVoice,
      './eve-studio': { trialText, trialRequest: async (_owner, who, _signal, action) => {
        stops.push({ who, action });
        return { job: { id: action?.jobId, state: 'cancelled' } };
      } },
      './noah-neurons-out': {
        useNoahNeuronGate: () => neuronGate,
        NoahNeuronSlap: ({ children }) => children,
        NoahNeuronsOutText: () => null,
      },
      './noah-eve-voice-orb': { EveVoiceOrb: () => null },
    },
    async fetch({ url }) {
      if (url === '/api/eve/live-session') return { body: { available: false, ownerScope: owner } };
      if (url === '/api/noah/personal-agents') return { body: { ownerScope: owner, agents: [
        { id: agentOne, name: planOne.name, trial: 'passed' },
        { id: agentTwo, name: planTwo.name, trial: 'passed' },
      ] } };
      return { status: 404, body: { error: `unexpected ${url}` } };
    },
  });
  const page = ui.mount('components/eve-voice-conversation.tsx#EveVoiceConversation', {
    chat: { owner, id: 'voice-designer-chat', messages: [] }, local: false, busy: false, disabled: false,
    error: '', confirmation: false, open: true,
    ask: async (text, design) => {
      asks.push({ text, design });
      const plan = design ? (/表/u.test(text) ? planTwo : planOne) : null;
      const id = design ? plan === planTwo ? designTwo : designOne : `reply-${asks.length}`;
      return { id, role: 'assistant', content: plan?.name ?? '別件の相談への返答です。', plan };
    },
    confirm: async () => undefined, edit() {}, close() {},
    buildChoice: () => ({ label: '標準クラウド' }),
    recordBuild: (design, id, build) => records.push({ designId: design.id, id, build }),
  });
  const speak = async text => {
    sessions.at(-1).options.onText(text);
    page.render();
    await page.flush();
  };
  const startVoice = async () => {
    await page.click('話し始める');
    assert.equal(sessions.length, 1);
  };
  return { page, asks, buildCalls, trialCalls, pendingTrials, records, stops, sessions, speak, startVoice };
}

void test('the latest design alone is tried, other conversation continues, and one selected personal Agent starts only after confirmation', async () => {
  const h = harness();
  await h.startVoice();
  await h.speak('会議メモを整理するエージェントを作って');
  await h.speak('やっぱり、表にして');
  assert.deepEqual(h.asks.map(row => row.design), [true, true]);
  assert.match(h.page.text(), /表の担当/u);

  await h.page.click('確認して作成・試運転');
  assert.equal(h.buildCalls.length, 1);
  assert.equal(h.buildCalls[0].designId, designTwo);
  assert.equal(h.buildCalls[0].plan.name, planTwo.name);
  assert.deepEqual(h.trialCalls.map(row => row.prompt), [exampleTwo]);
  assert.equal(h.pendingTrials[0].kind, 'design');

  await h.speak('別件です。明日の献立を表にして');
  assert.deepEqual(h.asks.at(-1), { text: '別件です。明日の献立を表にして', design: false });
  assert.equal(h.pendingTrials.length, 1, 'a separate turn does not start or replace work');

  h.pendingTrials[0].resolve('担当: 田中さん。期限: 金曜日。');
  await h.page.flush();
  assert.match(h.page.text(), /表の担当の試運転が通りました/u);
  assert.deepEqual(h.records.map(row => row.designId), [designTwo]);

  await h.page.click('この担当に依頼');
  assert.match(h.page.text(), /表の担当/u);
  assert.doesNotMatch(h.page.text(), /会議メモ担当|企画担当|検討担当/u);
  assert.equal(h.trialCalls.length, 1, 'opening the request review does not start a job');

  await h.speak('別件の相談です');
  assert.deepEqual(h.asks.at(-1), { text: '別件の相談です', design: false });
  assert.equal(h.page.find('textarea')[0].props.value,'');
  await h.speak('今の仕事を〇〇に変更して');
  assert.equal(h.trialCalls.length, 1, 'a spoken change alone cannot start the selected Agent');
  const requestField = h.page.find('textarea')[0];
  await h.page.change(requestField, 'この表を整理して');
  await h.page.click('確認して1件開始');
  assert.equal(h.trialCalls.length, 2);
  assert.equal(h.trialCalls[1].who.personalAgentId, agentTwo);
  assert.equal(h.trialCalls[1].prompt, 'この表を整理して');

  await h.speak('やっぱり表にして');
  assert.equal(h.page.find('textarea')[0].props.value,'この表を整理して\n\n変更点　表にして');
  assert.equal(h.trialCalls.length,2);
  await h.speak('もう一つ別件の相談です');
  assert.deepEqual(h.asks.at(-1), { text: 'もう一つ別件の相談です', design: false });
  assert.equal(h.trialCalls.length, 2, 'another turn does not replace active work');
  await h.speak('今の仕事を〇〇に変更して');
  assert.equal(h.stops.length, 0);
  assert.equal(h.trialCalls.length, 2, 'a spoken amendment waits for the visible stop and change confirmation');
  assert.ok(h.page.find('button', '停止を確認して変更').length);
  await h.page.click('停止を確認して変更');
  assert.equal(h.stops.length, 1);
  assert.equal(h.trialCalls.length, 3);
  assert.equal(h.trialCalls[2].who.personalAgentId, agentTwo);
  assert.equal(h.trialCalls[2].prompt, '〇〇');
});

void test('a late result from the replaced design cannot become the selected Agent', async () => {
  const h = harness();
  await h.startVoice();
  await h.speak('会議メモを整理するエージェントを作って');
  await h.page.click('確認して作成・試運転');
  assert.equal(h.pendingTrials.length, 1);
  assert.equal(h.buildCalls[0].designId, designOne);

  await h.speak('やっぱり、表にして');
  assert.equal(h.buildCalls.length, 1);
  assert.match(h.page.text(), /表の担当/u);
  await h.page.click('確認して作成・試運転');
  assert.equal(h.buildCalls.length, 2);
  assert.equal(h.buildCalls[1].designId, designTwo);
  assert.deepEqual(h.trialCalls.map(row => row.prompt), [exampleOne, exampleTwo]);

  h.pendingTrials[0].resolve('担当: 古い案の結果。');
  await h.page.flush();
  assert.match(h.page.text(), /表の担当/u);
  assert.equal(h.page.find('button', 'この担当に依頼').length, 0, 'the old result cannot mark the current design ready');

  h.pendingTrials[1].resolve('担当: 田中さん。期限: 金曜日。');
  await h.page.flush();
  assert.match(h.page.text(), /表の担当の試運転が通りました/u);
  await h.page.click('この担当に依頼');
  assert.match(h.page.text(), /表の担当/u);
  assert.doesNotMatch(h.page.text(), /会議メモ担当|企画担当|検討担当/u);
});
