import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as chatProtocol from '../lib/eve-chat.ts';
import * as voiceContext from '../lib/eve-voice-context.ts';
import * as local from '../lib/eve-chat-local.ts';
import * as actionAgent from '../lib/eve-action-agent.ts';
import * as guidance from '../lib/noah-engineering-eve.ts';
import * as intent from '../lib/owner-intent.ts';
import { NOAH_HAND_LEDGER } from '../lib/noah-hands.ts';
import { NOAH_LOCALES, noahTranslate } from '../lib/noah-i18n.ts';
const scope = await intent.ownerScopeFor('eve-test');
const plan = { name: '議事録', summary: '担当者のタスクを整理', input: 'メモ', outcome: 'タスク', acceptance: '担当者がある', steps: [{ agentId: null, role: '整理', output: '一覧' }] };
function setup({ web, launch, search, session, localStorage, width, mcp, inventory, saved = [], failedSave = false, failedReply = false, confirm = false, replyPlan = plan, starter, locale, buildHome, startEveDictation, eveVoiceContext } = {}) {
  const storage = new Map(saved.map(c => [c.id, c]));
  const ui = screen({ now: Date.now(), search, storage: session, locale, width, hostname: inventory ? 'localhost' : undefined,
    pathname: launch && "/noah/engineering", navigationType: launch?.type, document: launch?.document,
    hostElement: launch && (tag => tag === "textarea" ? { selectionStart: 0, selectionEnd: 0 } : null),
    matchMedia: launch && (() => ({ matches: !!launch.installed })),
    localStorage: localStorage ?? ((launch || eveVoiceContext) && { getItem: key => session?.[key] ?? null }),
    modules: { '@/lib/noah-engineering-eve': guidance, '@/lib/owner-intent': intent, '@/lib/eve-chat': chatProtocol, '@/lib/eve-action-agent': actionAgent,
    ...(web && { '@/components/noah-eve-web-models': { useEveWebModels: () => web } }),
    ...(startEveDictation && { '@/lib/eve-stt-provider': {
      eveWhisperSttProvider: engine => ({ id: 'whisper', sendsAudioOnline: false,
        listen: ({ signal, handlers, limitMs, language, contextText }) =>
          startEveDictation(engine, signal, handlers, limitMs, language, contextText) }),
    } }),
    ...(eveVoiceContext && { '@/lib/eve-voice-context': { ...voiceContext, eveVoiceContext } }),
    '@/lib/eve-chat-local': { ...local, eveLocalStore: () => ({ list: async owner => [...storage.values()].filter(c => c.owner === owner), get: async (owner, id) => storage.get(id)?.owner === owner ? storage.get(id) : null, save: async chat => { if (failedSave) throw Error('保存できません'); const next = { ...chat, revision: chat.revision + 1 }; storage.set(chat.id, structuredClone(next)); return next; } }) },
  }, fetch({ method, body, headers, url }) {
    if (mcp && /^\/api\/noah\/(connect|profile|ask)/.test(url)) return mcp(url, body);
    if (inventory && url.startsWith('/__noah/models')) return inventory(method, body, headers, url);
    if (method === 'GET') return { body: { ownerScope: scope, available: true } };
    assert.equal(headers[intent.OWNER_SCOPE_HEADER], scope);
    if (url === '/api/eve/need-requests?requireBuilder=1') return { body: { recorded: true, builder: true, ownerScope: scope } };
    if (url === '/api/noah/personal-agents') {
      assert.equal(body.confirm, true);
      assert.deepEqual(JSON.parse(JSON.stringify(body.plan)), plan);
      assert.equal('messages' in body, false);
      return { body: { ownerScope: scope, agent: { id: body.id } } };
    }
    if (url.includes('/drafts/')) { assert.equal(body.content.rights, false); assert.equal(body.content.manifest.name, plan.name); assert.equal('messages' in body.content, false); return { body: {} }; }
    if (failedReply) return { status: 429, body: { error: '利用枠が埋まっています' } };
    if (confirm && !body.confirm) return { status: 409, body: { confirmationRequired: true } };
    return { body: { ownerScope: scope, reply: replyPlan ? '案を作りました。' : '何を成果として受け取りたいですか？', plan: replyPlan, candidates: [] } };
  } });
  return { ui, storage, page: ui.mount('components/noah-engineering-eve.tsx', { emptyDraft: true, starter, buildHome }) };
}
void test('reading an exported design permits review before a build is sent', async () => {
  const { ui, page, storage } = setup();
  await page.flush();
  const json = JSON.stringify({ owner: 'another-browser', messages: [{ role: 'assistant', plan }] });
  const fileInput = page.find('input').find(node => node.props.accept === '.json,application/json');
  fileInput.props.onChange({ currentTarget: { files: [{ size: json.length, text: async () => json }], value: '' } });
  await page.flush();
  assert.equal(page.find('button', 'この設計で自分用Agentを作る').length, 1);
  assert.equal([...storage.values()].at(-1)?.owner, scope);
  assert.ok(ui.calls.every(request => request.method === 'GET'));
  await page.click('この設計で自分用Agentを作る');
  assert.equal(ui.calls.at(-1).url, '/api/noah/personal-agents');
});
void test('pasted prose previews a personal design and builds only after a second click', async () => {
  const pasted = '打ち合わせのメモを渡すと、担当者ごとにタスクを整理して一覧にする。担当者が書かれていることを確認する。';
  const proposed = { ...plan, steps: [{ ...plan.steps[0], agentId: 'market:tool:suggested' }] };
  const { ui, page, storage } = setup({ replyPlan: proposed });
  await page.flush();
  await page.click('設計を読み込む');
  await page.change(page.find('textarea').find(node => node.props.id === 'eve-design-text'), pasted);
  assert.ok(ui.calls.every(request => request.method === 'GET'));
  await page.submit(page.find('form').find(node => node.props.id === 'eve-design-import'));
  await page.flush();
  const posted = ui.calls.filter(request => request.method === 'POST');
  assert.equal(posted.length, 1);
  assert.equal(posted[0].url, '/api/noah/eve-chat');
  assert.equal(posted[0].body.confirm, true);
  assert.ok(posted[0].body.messages[0].content.endsWith(pasted));
  assert.deepEqual([...storage.values()].at(-1).messages[0].plan, plan);
  assert.ok(!JSON.stringify([...storage.values()]).includes(pasted));
  assert.match(page.text(), /議事録/);
  assert.ok(page.text().indexOf(plan.steps[0].output) < page.text().indexOf('この設計で自分用Agentを作る'));
  await page.click('この設計で自分用Agentを作る');
  assert.equal(ui.calls.at(-1).url, '/api/noah/personal-agents');
});

void test('a clarification keeps the pasted design editable and creates no agent', async () => {
  const { ui, page, storage } = setup({ replyPlan: null });
  await page.flush();
  await page.click('設計を読み込む');
  const source = 'いい感じのAgentがほしい。';
  const field = () => page.find('textarea').find(node => node.props.id === 'eve-design-text');
  await page.change(field(), source);
  await page.submit(page.find('form').find(node => node.props.id === 'eve-design-import'));
  await page.flush();
  assert.equal(field().props.value, source);
  assert.match(page.text(), /何を成果として受け取りたいですか/);
  assert.equal(storage.size, 0);
  assert.ok(!ui.calls.some(request => request.url === '/api/noah/personal-agents'));
});

void test('an explicit CSV action goal is local-only at phone and desktop widths, then trials, adopts, reuses and removes a scoped recipe', async () => {
  const first = '商品名と価格を抜き出して、重複を除き、価格の安い順にCSVにして\n品名,単価,店舗\n水,120,A\n茶,100,B\n水,120,C';
  const second = '商品名と価格を抜き出して、重複を除き、価格の安い順にCSVにして\n品名,単価,店舗\n傘,90,C\n水,120,A';
  for (const width of [390, 1280]) {
    const values = new Map();
    const localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
    const { ui, page } = setup({ buildHome: true, width, localStorage });
    await page.flush();
    await page.change(page.find('textarea')[0], first);
    await page.submit(page.find('form')[0]);
    await page.flush();
    assert.equal(ui.calls.filter(request => request.method === 'POST').length, 0, `local action posted at ${width}px`);
    assert.match(page.text(), /Agentの組み合わせ案/);
    assert.match(page.text(), /外部には送信しません/);
    await page.click('この案を試す');
    await page.flush();
    assert.match(page.text(), /商品名,価格/);
    assert.equal(page.find('button', 'このAgentを採用して保存').length, 1);
    await page.click('このAgentを採用して保存');
    await page.flush();
    assert.match(page.text(), /この端末に保存しました/);
    await page.change(page.find('textarea')[0], second);
    await page.submit(page.find('form')[0]);
    await page.flush();
    assert.equal(ui.calls.filter(request => request.method === 'POST').length, 0, `reused action posted at ${width}px`);
    assert.match(page.text(), /保存済みAgentの再利用案/);
    assert.equal(page.find('button', '新しい入力で試す').length, 1);
    await page.click('新しい入力で試す');
    await page.flush();
    assert.match(page.text(), /傘,90/);
    assert.equal(page.find('button', 'このAgentを採用して保存').length, 0);
    await page.click('保存した版を削除');
    await page.flush();
    assert.equal(values.size, 0);
    assert.equal(page.find('[data-eve-action-agent]').length, 0);
  }
});
void test('an Agent no-plan reply offers an editable recovery that validates before the existing Build path', async () => {
  const failed = {
    ...local.newEveChat(scope),
    assist: true,
    messages: [
      { id: 'goal', role: 'user', content: '元の仕事を整理したい' },
      { id: 'reply', role: 'assistant', content: '提示しますが、まだ設計案はありません。', plan: null, candidates: [] },
    ],
  };
  const { ui, page, storage } = setup({ saved: [failed] });
  await page.flush();
  const recovery = page.nodes().find(node => node.props['data-eve-no-plan-recovery'] !== undefined);
  assert.ok(recovery);
  assert.match(page.text(), /提示しますが、まだ設計案はありません/);
  assert.match(page.text(), /勝手な送信・承認・ビルドはしません/);
  assert.equal(page.find('a', '通常の作成フォームを開く').length, 1);
  const goal = page.find('textarea').find(node => node.props.maxLength === 3000);
  assert.equal(goal.props.value, '元の仕事を整理したい');
  await page.change(goal, '編集した仕事を確認して一覧にしたい');
  await page.click('入力を確認して設計案を作る');
  const request = ui.calls.find(call => call.url === '/api/noah/eve-chat' && call.method === 'POST');
  assert.ok(request);
  assert.match(request.body.messages[0].content, /編集した仕事を確認して一覧にしたい/);
  assert.doesNotMatch(request.body.messages[0].content, /提示しますが/);
  const imported = [...storage.values()].find(chat => chat.messages.some(message => message.plan));
  assert.ok(imported);
  assert.equal(imported.messages[0].content, '編集した仕事を確認して一覧にしたい');
  assert.ok(imported.messages.find(message => message.plan).plan.steps.every(step => step.agentId === null));
  assert.equal(page.find('button', 'この設計で自分用Agentを作る').length, 1);
});

void test('an unsafe no-plan recovery stays in review and points to the ordinary form', async () => {
  const failed = {
    ...local.newEveChat(scope),
    assist: true,
    messages: [
      { id: 'goal', role: 'user', content: '安全な設計にしたい' },
      { id: 'reply', role: 'assistant', content: '条件をもう少し教えてください。', plan: null, candidates: [] },
    ],
  };
  const { ui, page, storage } = setup({ saved: [failed], replyPlan: null });
  await page.flush();
  await page.click('入力を確認して設計案を作る');
  assert.equal(ui.calls.filter(call => call.url === '/api/noah/personal-agents').length, 0);
  assert.equal([...storage.values()].filter(chat => chat.messages.some(message => message.plan)).length, 0);
  assert.match(page.text(), /安全な設計案を作れませんでした/);
  assert.equal(page.find('a', '通常の作成フォームを開く')[0].props.href, '/noah/engineering?step=create&lang=ja#engineering-work');
});

void test('an empty Agent no-plan reply still exposes the recovery editor', async () => {
  const failed = {
    ...local.newEveChat(scope),
    assist: true,
    messages: [
      { id: 'goal', role: 'user', content: '空の返答からも復旧したい' },
      { id: 'reply', role: 'assistant', content: '', plan: null, candidates: [] },
    ],
  };
  const { page } = setup({ saved: [failed] });
  await page.flush();
  assert.equal(page.nodes().filter(node => node.props['data-eve-no-plan-recovery'] !== undefined).length, 1);
  assert.equal(page.find('textarea').find(node => node.props.maxLength === 3000).props.value, '空の返答からも復旧したい');
});

void test('club agenda link opens an editable conversation, keeps earlier work, and resumes local edits', async () => {
  const earlier = { ...local.newEveChat(scope), draft: 'A different unfinished question' };
  const starter = 'club-agenda';
  const { ui, page, storage } = setup({ saved: [earlier], starter });
  await page.flush();
  const suggestion = page.find('textarea')[0].props.value;
  assert.match(suggestion, /agenda.*tasks/);
  assert.match(suggestion, /missing owners or deadlines/);
  assert.match(suggestion, /review it before sharing/);
  assert.deepEqual([...storage.values()], [earlier]);
  assert.ok(ui.calls.every(request => request.method === 'GET'));

  const edited = suggestion + ' Group tasks by event.';
  await page.change(page.find('textarea')[0], edited);
  await page.find('textarea')[0].props.onBlur();
  await page.flush();
  const savedStarter = [...storage.values()].find(chat => chat.starter === starter);
  assert.equal(savedStarter.draft, edited);
  assert.notEqual(savedStarter.id, earlier.id);
  assert.equal(storage.get(earlier.id).draft, earlier.draft);
  const reopened = setup({ saved: [savedStarter, earlier], starter });
  await reopened.page.flush();
  assert.equal(reopened.page.find('textarea')[0].props.value, edited);
  assert.ok(reopened.ui.calls.every(request => request.method === 'GET'));
});
void test('examples never send; submitted turns persist, follow-up includes plan and explicit draft export excludes chat', async () => {
  const { ui, page, storage } = setup(); await page.flush();
  await page.click('会議メモから担当者別のタスクを作りたい');
  assert.equal(ui.calls.filter(c => c.method === 'POST').length, 0);
  await page.submit(page.find('form')[0]); await page.flush();
  assert.match(page.text(), /案を作りました/); assert.match(page.text(), /まだ確認していません/);
  assert.equal([...storage.values()][0].messages.length, 2);
  await page.change(page.find('textarea').find(node => node.props.id === 'eve-question'), '出力はCSVにしてください');
  await page.submit(page.find('form')[0]); await page.flush();
  const second = ui.calls.filter(c => c.method === 'POST')[1].body;
  assert.equal(second.messages.length, 3); assert.match(second.messages[1].content, /議事録/);
  await page.press(page.find('button', '設計案をNoahの下書きに保存')[0]); await page.flush();
  assert.equal(ui.calls.filter(c => c.method === 'PUT').length, 1); assert.match(ui.visits.at(-1), /engineering\?step=create&draft=/);
  const resumed = setup({ saved: [...storage.values()] }); await resumed.page.flush();
  assert.match(resumed.page.text(), /出力はCSVにしてください/); assert.equal(resumed.ui.calls.filter(c => c.method === 'POST').length, 0);
});
void test('storage failure prevents sending; quota failure preserves question for editing; confirmation is explicit', async () => {
  const blocked = setup({ failedSave: true }); await blocked.page.flush(); await blocked.page.change(blocked.page.find('textarea')[0], 'テスト相談'); await blocked.page.submit(blocked.page.find('form')[0]); await blocked.page.flush();
  assert.equal(blocked.ui.calls.filter(c => c.method === 'POST').length, 0); assert.match(blocked.page.text(), /保存できません/);
  const failed = setup({ failedReply: true }); await failed.page.flush(); await failed.page.change(failed.page.find('textarea')[0], 'テスト相談'); await failed.page.submit(failed.page.find('form')[0]); await failed.page.flush();
  assert.equal(failed.page.find('textarea')[0].props.value, 'テスト相談'); assert.equal([...failed.storage.values()][0].messages[0].content, 'テスト相談');
  const confirmed = setup({ confirm: true }); await confirmed.page.flush(); await confirmed.page.change(confirmed.page.find('textarea')[0], 'テスト相談'); await confirmed.page.submit(confirmed.page.find('form')[0]); await confirmed.page.flush();
  assert.equal(confirmed.page.find('button', '確認して送信').length, 1); await confirmed.page.click('確認して送信'); await confirmed.page.flush();
  assert.equal(confirmed.ui.calls.filter(c => c.method === 'POST').at(-1).body.confirm, true); assert.equal([...confirmed.storage.values()][0].messages.length, 2);
});

void test('a saved Eve proposal creates one private Agent with a recoverable ID and opens it in Noah', async () => {
  const { ui, page } = setup();
  await page.flush();
  await page.click('会議メモから担当者別のタスクを作りたい');
  await page.submit(page.find('form')[0]); await page.flush();
  assert.equal(ui.calls.filter(c => c.url === '/api/noah/personal-agents').length, 0);
  await page.click('この設計で自分用Agentを作る');
  const first = ui.calls.find(c => c.url === '/api/noah/personal-agents');
  assert.ok(first?.body.id);
  assert.equal(ui.visits.at(-1), '/noah/engineering?personal=' + first.body.id);
  await page.click('この設計で自分用Agentを作る');
  assert.equal(ui.calls.at(-1).body.id, first.body.id);
});

void test('the English Eve composer localizes controls, placeholder and examples', async () => {
  const { page } = setup({ locale: 'en' });
  await page.flush();
  assert.match(page.text(), /What kind of agent would you like to build/);
  assert.equal(page.find('textarea')[0].props.placeholder, 'Describe what you want to do or change');
  assert.equal(page.find('button', 'New conversation').length, 1);
  assert.equal(page.find('button', 'Send').length, 1);
  const example = 'Turn meeting notes into tasks grouped by assignee';
  await page.click(example);
  assert.equal(page.find('textarea')[0].props.value, example);
});

void test('build home opens with the wish composer and examples, then returns to the conversation layout', async () => {
  const { ui, page, storage } = setup({ buildHome: true });
  await page.flush();
  assert.equal(page.find('h1', 'what do u want').length, 1);
  assert.equal(page.find('button').filter(node => node.props['aria-label'] === '声で言う').length, 1);
  const example = '会議メモから担当者別のタスクを作りたい';
  await page.click('会議を整理');
  assert.equal(page.find('textarea')[0].props.value, example);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
  assert.ok(page.find('button').some(node => node.props.popoverTarget?.startsWith('eve-build-model-composer-')));
  await page.click('GPT-OSS 120B');
  assert.ok(page.text().includes('ビルド用LLM · GPT-OSS 120B'));
  await page.submit(page.find('form')[0]);
  await page.flush();
  assert.equal(page.find('h1', 'what do u want').length, 0);
  const picker = page.find('button').find(node => node.props.popoverTarget?.startsWith('eve-build-model-'));
  assert.ok(picker);
  assert.equal(page.find('button', '例題に通った最小のモデルを使う')[0].props['aria-pressed'], false);
  await page.click('このMac・MCPの設定');
  assert.equal(page.find('button', 'Qwen 3 4B')[0].props.disabled, true);
  await page.click('モデル選択に戻る');
  assert.equal(page.find('a', 'モデルを繋ぐ').length, 0);
  assert.equal(page.find('button', 'GPT-OSS 120B').find(node => 'aria-pressed' in node.props).props['aria-pressed'], true);
  await page.click('この設計で自分用Agentを作る');
  const build = ui.calls.find(call => call.url === '/api/noah/personal-agents');
  assert.equal(build.body.buildModel, '@cf/openai/gpt-oss-120b');
  assert.notEqual(build.body.id, [...storage.values()].at(-1).messages.at(-1).id);

  assert.equal(page.find('button', 'この設計で自分用Agentを作る').length, 1);
});

void test('相談例の下の履歴から会話を再開でき、設計の読み込み中も履歴は一つだけ', async () => {
  const saved = { ...local.newEveChat(scope), title: '週報の整理', draft: '先週の分も追加',
    messages: [{ id: 'first', role: 'user', content: '週報をまとめたい' }] };
  const { page, ui } = setup({ buildHome: true, search: '?eveStart=new', saved: [saved] });
  await page.flush();
  assert.equal(page.find('summary', '履歴と設定').length, 1);
  const [history] = page.find('details', '履歴と設定');
  const nodes = page.nodes();
  const example = page.find('button', '会議を整理')[0];
  assert.ok(example && nodes.indexOf(example) < nodes.indexOf(history));
  const controls = page.nodes(history);
  assert.ok(controls.includes(page.find('button', '新しい相談')[0]));
  assert.ok(controls.some(node => node.props.href === '/noah?view=discover'));
  assert.ok(controls.some(node => node.props.href === '/noah/saved?tab=results'));
  assert.ok(controls.includes(page.find('select', saved.title)[0]));
  await page.click('設計を読み込む');
  assert.ok(page.find('form').some(node => node.props.id === 'eve-design-import'));
  assert.equal(page.find('summary', '履歴と設定').length, 1);
  assert.equal(page.find('button', '設計を読み込む').length, 1);
  await page.click('設計を読み込む');
  await page.click(saved.title);
  assert.equal(page.find('summary', '履歴と設定').length, 1);
  assert.equal(page.find('textarea')[0].props.value, saved.draft);
  await page.click('新しい相談');
  assert.equal(page.find('textarea')[0].props.value, '');
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});

void test('設定のない相談では端末のWhisperが選ばれ、マイクはまだ開始しない', async () => {
  const { page, ui } = setup({ buildHome: true });
  await page.flush();
  await page.press(page.find('button').find(node => node.props['aria-label'] === '音声入力の設定'));
  await page.flush();
  assert.match(page.text(), /Whisperが言語を自動判定して端末内で行います/u);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});

async function speakingEve(draft, options = {}) {
  let voice, stops = 0;
  const { page, ui } = setup({ buildHome: true, ...options, async startEveDictation(_engine, signal, handlers) {
    voice = { signal, ...handlers };
    return () => { stops++; };
  } });
  await page.flush();
  const field = () => page.find('textarea').find(node => node.props.id === 'eve-question');
  const button = label => page.find('button').find(node => node.props['aria-label'] === label);
  await page.change(field(), draft);
  await page.press(button('声で言う'));
  assert.ok(voice);
  return { page, ui, field, button, voice, stops: () => stops };
}

void test('Eve の音声入力は下書きを残し、停止後に届いた確定文で途中の文だけを直す', async () => {
  const { page, ui, field, button, voice, stops } = await speakingEve('会議メモから');
  const send = () => button('相談を送信').props;
  voice.heard('担当車', false);
  await page.flush();
  assert.match(field().props.value, /^会議メモから\s*担当車$/u);
  assert.equal(send().disabled, true);
  voice.heard('担当者ごとに', false);
  await page.flush();
  assert.match(field().props.value, /^会議メモから\s*担当者ごとに$/u);
  await page.press(button('聞くのを止める'));
  assert.equal(stops(), 1);
  assert.equal(voice.signal.aborted, false);
  assert.equal(send().disabled, true);
  voice.heard('担当者ごとにまとめて。', true);
  await page.flush();
  assert.equal(send().disabled, true);
  voice.ended();
  await page.flush();
  assert.match(field().props.value, /^会議メモから\s*担当者ごとにまとめて。$/u);
  assert.equal(field().props.disabled, false);
  assert.equal(send().disabled, false);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});

void test('Eve の文脈補正は認識した部分だけを本人が選んだ時に置き換える', async () => {
  const session = { [voiceContext.EVE_CONTEXT_KEY]: 'on' };
  const original = '先生に合う予定です。';
  const candidate = '先生に会う予定です。';
  let passage;
  const { page, ui, field, voice } = await speakingEve('病院で', { session,
    async eveVoiceContext(_, input) { passage = input; return candidate; },
  });
  voice.heard(original, true);
  voice.ended();
  await page.flush();
  assert.equal(passage.text, original);
  assert.ok(passage.before.includes('病院で'));
  assert.ok(passage.alternatives.includes(candidate));
  assert.ok(page.text().includes(candidate));
  assert.ok(field().props.value.endsWith(original));
  await page.click('候補を使う');
  await page.flush();
  assert.equal(field().props.value, passage.before + candidate);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});

void test('Eve は本人が書き直したら文脈補正を中止し、遅れた候補を捨てる', async () => {
  let finish, work;
  const { page, field, voice } = await speakingEve('メモ', {
    session: { [voiceContext.EVE_CONTEXT_KEY]: 'on' },
    eveVoiceContext(signal) { work = signal; return new Promise(resolve => { finish = resolve; }); },
  });
  voice.heard('内容を各人してください。', true);
  voice.ended();
  await page.flush();
  await page.change(field(), '手で直した文章');
  assert.equal(work.aborted, true);
  finish('内容を確認してください。');
  await page.flush();
  assert.equal(field().props.value, '手で直した文章');
  assert.equal(page.find('button', '候補を使う').length, 0);
});

void test('Eve で別の相談を開いたら、前のマイクを止め、遅れて届いた文を混ぜない', async () => {
  const { page, ui, field, voice } = await speakingEve('最初の相談');
  await page.click('新しい相談');
  assert.equal(voice.signal.aborted, true);
  assert.equal(field().props.value, '');
  await page.change(field(), '次の相談');
  voice.heard('前の相談の続き', true);
  voice.ended('前のマイクのエラー');
  await page.flush();
  assert.equal(field().props.value, '次の相談');
  assert.doesNotMatch(page.text(), /前のマイクのエラー/u);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});

void test('connect inside the composer preserves the draft and selects cloud without posting', async () => {
  const { ui, page } = setup({ buildHome: true });
  await page.flush();
  await page.change(page.find('textarea')[0], '週報をまとめたい');
  await page.click('このMac・MCPの設定');
  assert.match(page.text(), /Mac版のNoahが必要/);
  await page.click('GPT-OSS 20B');
  assert.equal(page.find('textarea')[0].props.value, '週報をまとめたい');
  assert.match(page.text(), /ビルド用LLM · GPT-OSS 20B/);
  assert.deepEqual(ui.visits, []);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
});

void test('device preparation needs confirmation and a matching ready inventory before selection', async () => {
  let state = 'absent';
  const model = { id: 'qwen3:4b', digest: 'a'.repeat(64), bytes: 2497293931, license: 'Apache-2.0' };
  const { ui, page } = setup({ buildHome: true, inventory(method, body, headers) {
    if (method === 'POST') {
      assert.equal(headers[intent.OWNER_SCOPE_HEADER], scope);
      assert.deepEqual(body, { action: 'prepare', model: model.id, digest: model.digest, accepted: true });
      state = 'preparing';
      return { status: 202, body: { ownerScope: scope, accepted: true } };
    }
    return { body: { ownerScope: scope, models: [{ ...model, state, prepared: state === 'ready' }] } };
  } });
  await page.flush();
  await page.click('このMac・MCPの設定');
  await page.click('Qwen 3 4B');
  assert.match(page.text(), /2.33 GiB/);
  assert.ok(ui.calls.every(call => call.method === 'GET'));
  await page.click('ダウンロードして準備');
  await page.flush();
  assert.equal(page.find('button', 'Qwen 3 4B')[0].props.disabled, true);
  state = 'ready';
  await page.tick(2100);
  await page.click('Qwen 3 4B');
  assert.match(page.text(), /ビルド用LLM · Qwen 3 4B/);
  assert.equal(ui.calls.filter(call => call.method === 'POST').length, 1);
});
void test('the first model menu reuses a connected account and picks its only keyless text tool without sending', async () => {
  const connection = { id:'one', name:'Claude bridge', state:'connected', revision:1, agentId:'demo' };
  const field = { name:'prompt', kind:'text', required:true };
  const tool = { name:'generate_text', sha256:'b'.repeat(64), usable:true, form:{ usable:true, fixed:{}, fields:[field] } };
  let revision = 1;
  const { ui, page } = setup({ buildHome:true, mcp:url => ({ body:{ ownerScope:scope, ...(url.endsWith('/tools')
    ? { host:'example.test', tools:[tool, { ...tool, name:'chat', form:{...tool.form, fields:[field,{name:'api-key',kind:'text'}]} }] }
    : { connections:[{...connection, revision}, {...connection, id:'two', name:'Gemini'}, {...connection,id:'off',name:'Disconnected',state:'blocked'}] }) } }) });
  await page.flush();
  const open = async () => {
    page.nodes().find(n => n.props.popover === 'auto' && n.props.id.startsWith('eve-build-model-')).props.onBeforeToggle({newState:'open'});
    await page.flush();
  };
  await page.change(page.find('textarea')[0], 'この原稿はまだ送らない');
  assert.ok(!ui.calls.some(c => c.url.startsWith('/api/noah/connect')));
  await open();
  assert.equal(page.find('button','Disconnected').length, 0);
  assert.equal(page.find('button','Gemini').length, 1);
  assert.ok(!ui.calls.some(c => c.url.endsWith('/tools')));
  await page.click('Claude bridge');
  assert.match(page.text(), /ビルド用LLM · example.test · generate_text/);
  assert.equal(page.find('textarea')[0].props.value,'この原稿はまだ送らない');
  assert.deepEqual(ui.calls.filter(c => c.url.endsWith('/tools')).map(c => c.url), ['/api/noah/connect/one/tools']);
  revision++;
  await open();
  assert.equal(page.find('button', '最近使ったMCP').length, 0);
  assert.ok(ui.calls.every(c => c.method === 'GET'));
  assert.deepEqual(ui.visits, []);
});

void test('the quick picker asks which text tool to use and rejects stale account data', async () => {
  const connection = { id:'one', name:'Writer', state:'connected', revision:1, agentId:'demo' };
  const tool = { name:'chat', sha256:'a'.repeat(64), usable:true, form:{ usable:true, fields:[{name:'message', kind:'text'}] } };
  for (const owner of [scope, 'changed-owner']) {
    const {ui, page} = setup({buildHome:true, mcp:url => ({body: url.endsWith('/tools')
      ? {ownerScope:owner, host:'example.test', tools:[tool, {...tool, name:'generate_content', sha256:'b'.repeat(64)}]}
      : {ownerScope:scope, connections:[connection]} })});
    await page.flush();
    page.nodes().find(n => n.props.popover === 'auto' && n.props.id.startsWith('eve-build-model-')).props.onBeforeToggle({newState:'open'});
    await page.flush();
    await page.click('Writer');
    assert.doesNotMatch(page.text(), /ビルド用LLM · example.test/);
    if (owner === scope) {
      await page.click('generate_content');
      assert.match(page.text(), /ビルド用LLM · example.test · generate_content/);
    } else {
      assert.doesNotMatch(page.text(), /example.test|generate_content/);
      assert.match(page.text(), /ログイン状態を確認/);
    }
    assert.ok(ui.calls.every(c => c.method === 'GET'));
  }
});

void test('selecting an MCP generation tool only reads the chosen connection and preserves the draft', async () => {
  const connection = { id:'one', name:'Claude bridge', state:'connected', revision:1, agentId:'demo' };
  const tool = { name:'generate_text', sha256:'b'.repeat(64), usable:true, form:{ usable:true, fixed:{}, omitted:0, fields:[{name:'prompt',label:'prompt',help:'',kind:'text',required:true}] } };
  let operation;
  const { ui,page } = setup({buildHome:true, mcp:(url,body)=>{
    if (url.endsWith('/profile')) return {body:{ownerScope:scope,grants:[],available:true}};
    if (url.endsWith('/ask')) { operation=body.id; return {status:202,body:{ownerScope:scope}}; }
    if (url.endsWith('/ask/'+operation)) return {body:{ownerScope:scope,id:operation,mode:'form',connectionId:'one',host:'example.test',tool:tool.name,state:'succeeded',result:{text:'確認する手順',attachments:0,truncated:false}}};
    return {body:{ownerScope:scope,...(url.endsWith('/tools') ? {host:'example.test',tools:[tool]} : {connections:[connection,{...connection,id:'two',name:'Gemini'}]})}};
  }});
  await page.flush();
  await page.change(page.find('textarea')[0], 'テストの下書き');
  await page.click('このMac・MCPの設定');
  await page.click('Claude');
  await page.click('Claude bridge');
  await page.click('generate_text');
  assert.match(page.text(),/example.test · generate_text/);
  assert.equal(page.find('textarea')[0].props.value,'テストの下書き');
  assert.ok(ui.calls.every(call=>call.method==='GET'));
  assert.deepEqual(ui.calls.filter(c=>c.url.endsWith('/tools')).map(c=>c.url), ['/api/noah/connect/one/tools']);
  await page.submit(page.find('form')[0]);
  await page.flush();
  const form=page.find('form').find(node=>node.props.noValidate);
  assert.ok(form);
  await page.submit(form);
  assert.equal(operation,undefined);
  await page.click('確かめて頼む');
  await page.flush();
  const posted=ui.calls.find(call=>call.url==='/api/noah/ask');
  assert.ok(posted.body.form.input.prompt.includes(plan.name));
  assert.ok(!posted.body.form.input.prompt.includes('テストの下書き'));
  assert.match(page.text(), /確認する手順/);
  assert.ok(!ui.calls.some(call=>call.url==='/api/noah/personal-agents'));
  await page.click('この手順で自分用Agentを作る');
  assert.equal(ui.calls.at(-1).body.mcpAskId,operation);
});

void test('manual model requires a versioned opt-in and local trial never submits the composer', async () => {
  const { NOAH_MODELS, NOAH_UNFILTERED_CONSENT, NOAH_UNFILTERED_NOTICE } = await import('../lib/noah-model-catalog.mjs');
  const model = NOAH_MODELS.find(m => m.unfiltered);
  let ready = false;
  const { ui,page } = setup({buildHome:true, inventory(method,body,headers,url) {
    if (url.endsWith('/trial')) {
      assert.equal(body.prompt,'短い例');
      assert.equal(body.model,model.id);
      assert.equal(headers[intent.OWNER_SCOPE_HEADER],scope);
      return {body:{ownerScope:scope,answer:'このMacからの返答'}};
    }
    if (method==='POST') {
      assert.equal(body.consent,NOAH_UNFILTERED_CONSENT);
      assert.equal(body.digest,model.digest);
      ready=true;
      return {status:202,body:{ownerScope:scope,accepted:true}};
    }
    return {body:{ownerScope:scope,models:[{...model,consented:ready,prepared:ready,state:ready?'ready':'absent'}]}};
  }});
  await page.flush();
  await page.change(page.find('textarea')[0],'相談の下書き');
  await page.click('このMac・MCPの設定');
  await page.click('Huihui');
  assert.ok(NOAH_UNFILTERED_NOTICE.every(line=>page.text().includes(line)));
  assert.ok(page.find('button','ダウンロードして準備')[0].props.disabled);
  assert.ok(ui.calls.every(call=>call.method==='GET'));
  page.find('input').find(node=>node.props.type==='checkbox').props.onChange({target:{checked:true}});
  await page.flush();
  await page.click('ダウンロードして準備');
  await page.flush();
  await page.change(page.find('textarea').find(n=>n.props['aria-label']==='試す文章'),'短い例');
  await page.click('このMacで試す');
  assert.match(page.text(),/このMacからの返答/);
  assert.ok(ui.calls.filter(c=>c.method==='POST').every(c=>c.url.startsWith('/__noah/models')));
  await page.click('Huihui');
  assert.match(page.text(),/ビルド用LLM · Huihui/);
  assert.equal(page.find('textarea').find(n=>n.props.id==='eve-question').props.value,'相談の下書き');
});

void test('timeline returns to the saved design, with only the selected model sent on explicit Build', async () => {
  const { ui, page, storage } = setup({ buildHome: true });
  await page.flush();
  await page.change(page.find('textarea').find(node => node.props.id === 'eve-question'), '会議の担当者を決める');
  await page.submit(page.find('form')[0]);
  await page.flush();
  await page.change(page.find('textarea').find(node => node.props.id === 'eve-question'), '未送信のメモ');
  await page.click('モデルを繋ぐ');
  await page.flush();
  const url = new URL(ui.visits.at(-1), 'https://noah.test');
  assert.equal(url.pathname, '/noah');
  assert.equal(url.searchParams.get('q'), 'LLM');
  assert.equal(url.hash, '#timeline-llm');
  const token = url.searchParams.get('evePick');
  const key = 'noah.eve.timeline-model';
  assert.ok(token);
  assert.ok(!ui.storage.get(key).includes('未送信'));
  const saved = [...storage.values()];
  assert.equal(JSON.parse(ui.storage.get(key)).design, saved[0].messages.at(-1).id);
  const timeline = screen({ storage: Object.fromEntries(ui.storage), fetch: () => ({ body: { ownerScope: scope, connections: [] } }) });
  const list = timeline.mount('components/noah-timeline-models.tsx', { token, onClose() {} });
  await list.flush();
  await list.click('GPT-OSS 120B');
  const back = new URL(timeline.visits.at(-1), 'https://noah.test');
  assert.equal(back.pathname, '/noah/engineering');
  const restored = setup({ saved, search: back.search, session: Object.fromEntries(timeline.storage), buildHome: true });
  await restored.page.flush();
  assert.equal(restored.page.find('textarea').find(node => node.props.id === 'eve-question').props.value, '未送信のメモ');
  assert.equal(restored.ui.storage.has(key), false);
  assert.ok(restored.ui.calls.every(call => call.method === 'GET'));
  await restored.page.click('この設計で自分用Agentを作る');
  assert.equal(restored.ui.calls.find(call => call.url === '/api/noah/personal-agents').body.buildModel, '@cf/openai/gpt-oss-120b');
});

void test('timeline selection rejects another owner before inspecting MCP tools', async () => {
  const saved = [local.newEveChat(scope)];
  const visit = { token: 'test', owner: 'other', chat: saved[0].id, expires: Date.now()+60000, available: [], selection: { connectionId: 'one' } };
  const { page, ui } = setup({ saved, search: '?eveChat='+visit.chat+'&eveSelection=test', session: { 'noah.eve.timeline-model': JSON.stringify(visit) } });
  await page.flush();
  assert.match(page.text(), /選んだモデルを確認できません/);
  assert.ok(!ui.calls.some(call => call.url.includes('/connect')));
});

void test('sample comparison sends only the confirmed design and sample, not the chat, then lets the owner choose',async()=>{
  const calls=[], selected=[],reviewed=[];
  const ui=screen({modules:{'@/lib/owner-intent':intent},fetch({body}){
    calls.push(body);
    if(body.action==='connect')return {body:{ownerScope:scope,connection:{id:'link',state:'connected'}}};
    return {body:{ownerScope:scope,job:{id:body.jobId,state:'returned',result:{text:'一覧 '+body.trialModel}}}};
  }});
  const page=ui.mount('components/eve-studio.tsx#EveTrial',{owner:scope,plan,onSelect:m=>selected.push(m),onReview:r=>reviewed.push(r)});
  await page.flush();
  await page.change(page.find('textarea')[0],'テスト用のメモ');
  assert.equal(calls.length,0);
  await page.click('20Bと120Bを比較');
  assert.deepEqual(calls.map(c=>c.action),['connect','start','connect','start']);
  assert.ok(calls.every(c=>c.confirm && !('messages' in c)));
  assert.equal(calls[1].prompt,calls[3].prompt);
  assert.notEqual(calls[1].jobId,calls[3].jobId);
  assert.equal(page.find('pre').length,2);
  await page.press(page.find('button','結果を確認して採用')[1]);
  assert.equal(selected.at(-1),'@cf/openai/gpt-oss-120b');
  assert.equal(reviewed.at(-1),true);
  await page.change(page.find('textarea')[0],'別の入力');
  assert.equal(page.find('pre').length,0);
  assert.equal(reviewed.at(-1),false);
});

void test('published feedback uses an owned release, hides deleted and own voices and only prepares a draft',async()=>{
  const draft=[],digest='a'.repeat(64);
  const ui=screen({fetch({url}){
    if(url==='/api/noah/publisher')return {body:{ownerScope:scope,packages:[
      {status:'verified',installable:true,manifestSha256:digest,manifest:{name:'公開した整理係',version:'1.0.0'}},
      {status:'revoked',installable:true,manifestSha256:'b'.repeat(64)}]}};
    assert.equal(url,'/api/noah/feedback?agent=release-'+digest);
    return {body:{summary:{ownerScope:scope,agentId:'release-'+digest,comments:3,users:2,crowns:1},
      comments:[{id:'1',content:'削除済み本文',deleted:true},{id:'2',content:'自分自身',mine:true},{id:'3',content:'担当が空のときに困ります',createdAt:123}]}};
  }});
  const page=ui.mount('components/eve-studio.tsx#EveReactions',{owner:scope,onDraft:text=>draft.push(text)});
  await page.flush();assert.equal(ui.calls.length,0);
  page.find('details')[0].props.onToggle({currentTarget:{open:true}});await page.flush();
  assert.doesNotMatch(page.text(),/削除済み本文|自分自身/);
  assert.match(page.text(),/担当が空/);
  assert.equal(draft.length,0);
  await page.click('この声を改善案の下書きに');
  assert.match(draft[0],/担当が空/);
  assert.ok(ui.calls.every(c=>c.method==='GET'));
});

void test('creation assistant is chat-local, preserves user input and only requests advice on submit', async () => {
  const { ui, page, storage } = setup({buildHome: true});
  await page.flush();
  await page.change(page.find('textarea').find(node => node.props.id === 'eve-question'), '会議を整理');
  await page.press(page.find('button').find(button => button.props['aria-label'] === 'Agentを作る'));
  await page.click('質問から始める');
  assert.ok(ui.calls.every(call => call.method === 'GET'));
  assert.match(page.find('textarea').find(node => node.props.id === 'eve-question').props.value, /^会議を整理\n.*一問ずつ/);
  await page.submit(page.find('form')[0]); await page.flush();
  assert.equal(ui.calls.at(-1).body.assist, true);
  assert.ok(page.find('details', '設計の詳細と合格条件')[0].props.open);
  assert.equal(page.find('a', 'Noahホームの成果のタイムライン')[0].props.href, '/noah#noah-results');
  assert.match(page.text(), /整理 → 一覧.*タスク.*合格条件.*担当者がある/s);
  assert.match(page.text(), /手順づくり · 自動選択 · 情報の抽出 · 標準候補 GPT-OSS 20B/);
  const saved = [...storage.values()][0];
  assert.equal(saved.assist, true);
  assert.equal(saved.messages[0].content, ui.calls.at(-1).body.messages[0].content);
  await page.click('テストを作る');
  assert.equal(ui.calls.filter(call => call.method === 'POST').length, 1);
  await page.submit(page.find('form')[0]); await page.flush();
  assert.match(ui.calls.at(-1).body.messages[1].content, /議事録/);
  assert.match(ui.calls.at(-1).body.messages[2].content, /具体的な入力例と期待する出力例.*正常.*入力不足.*矛盾/);
  await page.press(page.find('button').find(button => button.props['aria-label'] === 'ふつうに相談'));
  await page.change(page.find('textarea').find(node => node.props.id === 'eve-question'), '普通の相談');
  await page.submit(page.find('form')[0]); await page.flush();
  assert.equal(ui.calls.at(-1).body.assist, undefined);
  assert.equal(ui.calls.at(-1).body.consult, true);
  assert.ok(ui.calls.filter(call => call.method === 'POST').every(call => call.url === '/api/noah/eve-chat'));
});


void test('Agent mode keeps device-only goals and designs out of chat, including after a failed request', async () => {
  const { NOAH_MODELS } = await import('../lib/noah-model-catalog.mjs');
  const model = NOAH_MODELS.find(m => m.unfiltered);
  const goal = '端末限定の目的';
  const privatePlan = { ...plan, name: '端末限定の案' };
  let fail = false;
  const { ui, page, storage } = setup({ buildHome: true, inventory(method, body, headers, url) {
    if (method === 'GET') return { body: { ownerScope: scope, models: [{ ...model, consented: true, prepared: true, state: 'ready' }] } };
    assert.equal(url, '/__noah/models/design-agent');
    assert.equal(headers[intent.OWNER_SCOPE_HEADER], scope);
    assert.deepEqual({ ...body }, { prompt: goal, model: model.id, digest: model.digest });
    return { body: { ownerScope: fail ? 'different' : scope, reply: '設計案', plan: privatePlan } };
  } });
  await page.flush();
  assert.equal(page.find('button', 'Huihuiで設計する').length, 0);
  await page.press(page.find('button').find(button => button.props['aria-label'] === 'Agentを作る'));
  const field = id => page.find('textarea').find(n => n.props.id === id);
  await page.change(field('eve-question'), '普通の相談');
  await page.change(field('eve-local-goal'), goal);
  assert.ok(ui.calls.every(c => c.method === 'GET'));
  await page.click('Huihuiで設計する');
  assert.match(page.text(), /端末限定の案/);
  assert.equal(field('eve-question').props.value, '普通の相談');
  fail = true;
  await page.click('Huihuiで設計する');
  assert.doesNotMatch(page.text(), /端末限定の案/);
  assert.match(page.text(), /クラウドには送っていません/);
  assert.equal(field('eve-local-goal').props.value, goal);
  assert.ok(ui.calls.filter(c => c.method === 'POST').every(c => c.url === '/__noah/models/design-agent'));
  await page.submit(page.find('form')[0]); await page.flush();
  const cloud = ui.calls.filter(c => c.method === 'POST' && c.url === '/api/noah/eve-chat');
  assert.equal(cloud.length, 1);
  assert.doesNotMatch(JSON.stringify([cloud, ...storage.values()]), /端末限定/);
});

void test('the work planner starts in Agent mode without sending and respects a saved opt-out', async () => {
  const starter = 'work-planner';
  const { ui, page, storage } = setup({ starter, buildHome: true });
  await page.flush();
  assert.equal(page.find('button').find(button => button.props['aria-label'] === 'Agentを作る').props['aria-pressed'], true);
  assert.ok(page.find('textarea')[0].props.value?.trim());
  await page.press(page.find('button').find(button => button.props['aria-label'] === 'ふつうに相談'));
  assert.ok(ui.calls.every(c => c.method === 'GET'));
  const resumed = setup({ starter, buildHome: true, saved: [...storage.values()] });
  await resumed.page.flush();
  assert.equal(resumed.page.find('button').find(button => button.props['aria-label'] === 'Agentを作る').props['aria-pressed'], false);
  assert.ok(resumed.ui.calls.every(c => c.method === 'GET'));
});

void test('設計が手を持つ時だけ「予定（まだ使えません）」の行が出る。並ぶのは台帳の予定の手だけ。文と名前は全部の言葉にある', async (t) => {
  // 台帳の予定の手は、今は 0。予定の手が在る時の動きは残すので、2 つを、この試験の間だけ予定にして確かめる。
  for (const hand of ['earn.reply.send', 'earn.delivery.submit']) { const entry = NOAH_HAND_LEDGER[hand], before = entry.status; entry.status = 'planned'; t.after(() => { entry.status = before; }); }
  const planned = Object.values(NOAH_HAND_LEDGER).filter(hand => hand.status === 'planned').map(hand => hand.label);
  const ready = Object.values(NOAH_HAND_LEDGER).filter(hand => hand.status === 'ready').map(hand => hand.label);
  assert.ok(planned.length && ready.length);
  const row = async (hands, locale) => {
    const { page } = setup({ replyPlan: { ...plan, ...(hands ? { hands } : {}) }, locale });
    await page.flush();
    await page.change(page.find('textarea').find(node => node.props.id === 'eve-question'), '仕事を取ってきて');
    await page.submit(page.find('form')[0]);
    await page.flush();
    return page.nodes().filter(node => node.props['data-eve-hands-planned'] !== undefined).map(node => page.text(node));
  };
  assert.deepEqual(await row(['earn.sources.read', 'earn.payment.readback'], 'ja'), ['予定（まだ使えません）: ' + planned.join('・')]);
  assert.deepEqual(await row(undefined, 'ja'), []);
  for (const locale of NOAH_LOCALES.filter(value => value !== 'ja')) {
    const words = ['予定（まだ使えません）', ...planned].map(source => noahTranslate(locale, source));
    words.forEach((word, i) => assert.notEqual(word, ['予定（まだ使えません）', ...planned][i], locale));
    assert.deepEqual(await row(['earn.sources.read'], locale), [words[0] + ': ' + words.slice(1).join('・')], locale);
  }
});

void test('相談の返答（設計案の無い物）は、渡した資料の出どころを付けた形で外へ出せる。設計案の返答には出さない（W-noah-deep-9）', async () => {
  const said = (id, role, content, more = {}) => ({ id, role, content, ...more });
  const saved = [{ ...local.newEveChat(scope), messages: [
    said('1', 'user', 'これを短くして\n甲の話 https://example.org/a'), said('2', 'assistant', '甲の話の短い文。https://made-up.example/x'),
    said('3', 'user', '設計にして'), said('4', 'assistant', '案を作りました。', { plan }),
  ] }];
  const { page, ui } = setup({ saved, search: '?eveChat=' + saved[0].id });
  await page.flush();
  assert.equal(page.find('summary', 'この文を外へ出す').length, 1);
  assert.match(page.text(), /甲の話の短い文。[\s\S]*出どころ: 甲の話／example\.org https:\/\/example\.org\/a/u);
  assert.match(page.text(), /渡した資料に無い URL を 1 件/u);
  assert.ok(ui.calls.every((call) => call.method === 'GET'));
});

void test('Eve starts local dictation once for opted-in home launches only', async () => {
  for (const [launch, search, enabled, expected] of [
    [{ installed: true }, '', true, 0],
    [{ installed: true }, '?eveVoice=1', true, 1],
    [{}, '?eveVoice=1', true, 1],
    [{}, '?eveVoice=1', false, 0],
    [{}, '', true, 0],
    [{ draft: '相談中' }, '?eveVoice=1', true, 0],
    [{ provider: 'soniox' }, '?eveVoice=1', true, 0],
    [{ installed: true }, '?starter=club-agenda', true, 0],
    [{ type: 'reload' }, '?eveVoice=1', true, 0],
    [{ type: 'back_forward' }, '?eveVoice=1', true, 0],
    [{ document: { hidden: true } }, '?eveVoice=1', true, 0],
    [{ document: { referrer: 'https://example.com/' } }, '?eveVoice=1', true, 0],
  ]) {
    let starts = 0;
    const { page, ui } = setup({ launch, search, buildHome: true,
      saved: launch.draft ? [{ ...local.newEveChat(scope), draft: launch.draft }] : [],
      session: { 'eve.voice.launch.v1': enabled ? 'on' : 'off', 'eve:voice-provider': launch.provider },
      async startEveDictation() { starts++; return () => {}; },
    });
    await page.flush();
    await page.flush();
    assert.equal(starts, expected, JSON.stringify({ launch, search, enabled }));
    assert.equal(ui.calls.some(call => call.method === 'POST'), false);
  }
});
void test('authorized browser consult chooses once, saves the reply and keeps those turns out of cloud design', async () => {
  const sent = [];
  const web = { providers:['codex'], select(text) {
    if (text.includes('Agent')) return null;
    return { name:'Codex', ask:async valid => {
      assert.equal(valid(),true); sent.push(text); return {reply:'done',model:'Codex'};
    }};
  }};
  const { ui, page, storage } = setup({web}); await page.flush();
  await page.change(page.find('textarea')[0],'write a function');
  await page.submit(page.find('form')[0]); await page.flush();
  assert.deepEqual(sent,['write a function']);
  assert.equal(ui.calls.some(call=>call.method==='POST'),false);
  assert.equal([...storage.values()][0].messages[1].webModel,'Codex');
  await page.change(page.find('textarea')[0],'Agent を作る');
  await page.submit(page.find('form')[0]); await page.flush();
  const posts=ui.calls.filter(call=>call.method==='POST');
  assert.equal(posts.length,1);
  assert.equal(posts[0].body.messages.length,1);
  assert.equal(posts[0].body.messages[0].content,'Agent を作る');
});
void test('no replay to cloud on a failed browser consult',async()=>{
  const web={providers:['codex'],select:()=>({name:'Codex',ask:async()=>{throw Error('private error');}})};
  const {ui,page}=setup({web}); await page.flush();
  await page.change(page.find('textarea')[0],'write a function');
  await page.submit(page.find('form')[0]);await page.flush();
  assert.equal(ui.calls.some(call=>call.method==='POST'),false);
  assert.match(page.text(),/再送していません/);
  assert.doesNotMatch(page.text(),/private error/);
  assert.equal(page.find('textarea')[0].props.value,'write a function');
});

void test('担当のいない工程は提案だけを表示し、本人が編集して送るまで依頼を作らない', async () => {
  const { ui, page } = setup();
  await page.flush();
  await page.click('会議メモから担当者別のタスクを作りたい');
  await page.submit(page.find('form')[0]); await page.flush();
  const requests = () => ui.calls.filter(call => call.url.startsWith('/api/eve/need-requests'));
  assert.equal(requests().length,0);
  await page.press(page.find('button','担当の候補がない工程をEveに作ってもらう')[0]);
  await page.flush();
  const field = page.find('textarea').find(item => item.props.value.includes('整理'));
  assert.ok(field);
  await page.change(field,'日報の中から未完了の仕事をまとめて');
  assert.equal(requests().length,0);
  await page.click('この一文を送って試作を頼む'); await page.flush();
  assert.equal(requests().length,1);
  assert.equal(requests()[0].body.brief,'日報の中から未完了の仕事をまとめて');
  assert.equal(requests()[0].body.sensitive,true);
  assert.equal('messages' in requests()[0].body,false);
  assert.match(page.text(),/Eveに頼みました/);
});
