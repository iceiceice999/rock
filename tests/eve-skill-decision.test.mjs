import test from 'node:test';
import assert from 'node:assert/strict';
import { skillFits } from '../lib/eve-skill-fit.ts';
import { eveSkillDecisions, eveSkillHints } from '../lib/eve-skill-decision.ts';
import { eveAgentModeMessages, eveConsultMessages, parseEveChatReply, validEveMessages } from '../lib/eve-chat.ts';
import { eveChatCandidates } from '../lib/eve-chat-api.ts';
import { eveProposalBrief } from '../lib/eve-consultation-proposal.ts';
import { NOAH_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';
import { EveInBrowser, eveBrowserDesign } from '../lib/eve-in-browser.ts';

const request = content => [{ role: 'user', content }];

void test('all 130 uses reach both Eve design modes without conferring an Agent ID or a permission', () => {
  const decisions = new Set();
  for (const fit of skillFits) {
    const turn = request(fit.goal);
    assert.deepEqual(eveSkillDecisions(fit.id).map(p => p.fit.id), [fit.id]);
    const [proposal] = eveSkillDecisions(fit.goal);
    assert.equal(proposal.fit.id, fit.id);
    if (fit.owner !== 'noah') decisions.add(proposal.decision);
    for (const build of [eveConsultMessages, eveAgentModeMessages]) {
      const sent = build(turn);
      assert.ok(validEveMessages(sent));
      const message = sent.at(-1).content;
      assert.ok(message.endsWith(fit.goal));
      assert.ok(message.includes(fit.input) && message.includes(fit.check) && message.includes(proposal.decision), fit.id);
      if (fit.owner === 'shared') assert.ok(fit.handoff && message.includes(fit.handoff));
      assert.doesNotMatch(message, /project-[a-f0-9]{64}|market:tool:/u);
    }
    const local = eveBrowserDesign(fit.goal, '[["write"]]', 'ja');
    assert.ok(local.reply.includes(fit.method), fit.id);
    assert.ok(local.plan.acceptance.includes(fit.check), fit.id);
    assert.ok(local.plan.steps.every(step => step.agentId === null));
    const brief = eveProposalBrief(fit.goal, 'ja', {});
    assert.ok(brief.includes(fit.check), fit.id);
    assert.ok(brief.endsWith('Author request:\n'));
  }
  assert.equal(decisions.size, 25);
});

void test('Eve considers the current request, not a previous model response, and hands off only once per skill', () => {
  const text = 'ローカルLLMのOllamaは未起動です';
  const proposals = eveSkillDecisions(text);
  assert.deepEqual(proposals.map(p => p.fit.id), ['T28']);
  assert.match(proposals[0].decision, /外部の代替先に切り替えない/u);
  assert.match(eveSkillHints('LangGraphで結果不明の仕事を再開する'), /再送せず/u);
  assert.match(eveSkillHints('OpenRouterの候補。外部送信禁止'), /外部推論の経路を候補から除外/u);
  assert.match(eveSkillHints('ComfyUIの未確認の拡張'), /実行候補から外し/u);
  assert.match(eveSkillHints('Qdrantで他人の情報は除く'), /本人以外の記録を検索前に除く/u);
  assert.match(eveSkillHints('Anthropic API の引数を確認'), /許された引数/u);
  assert.equal(eveSkillHints('S05'), '');
  assert.equal(eveSkillHints('T27'), '');
  assert.match(eveBrowserDesign('Check Ollama', '[["search"]]').reply, /existing options for Ollama/);
  assert.match(eveBrowserDesign('请检查 Ollama', '[["search"]]').reply, /候选项.*Ollama/);
  const protectedText = 'project-' + 'a'.repeat(64);
  assert.ok(!eveSkillHints(text + protectedText).includes(protectedText));
  const turns = [{ role: 'assistant', content: 'Ollama' }, ...request('こんにちは')];
  assert.doesNotMatch(eveConsultMessages(turns).at(-1).content, /Ollama/);
  const plan = eveBrowserDesign(text, '[["chores"]]', 'ja');
  assert.equal(plan.plan.steps[0].agentId, null);
  assert.equal(plan.plan.hands, undefined);
  assert.match(plan.plan.acceptance, /外部通信なしで応答/u);
  assert.match(plan.reply, /Noahが起動記録を返す/u);
  assert.ok(parseEveChatReply(plan, []));
  const skipped = eveBrowserDesign('Ollamaは使わないで。翻訳して。', '["no",["write"]]', 'ja');
  assert.doesNotMatch(skipped.reply, /Ollama/u);
  assert.match(skipped.plan.acceptance, /通貨・数量・変数の欠落0/u);
});

void test('optional references never evict the instruction or author request at byte limits', () => {
  const content = '翻訳を依頼。' + 'あ'.repeat(5450);
  const sent = eveAgentModeMessages(request(content));
  assert.ok(validEveMessages(sent));
  assert.ok(sent[0].content.endsWith(content));
  const limit = NOAH_CLOUD_LIMITS.promptBytes - new TextEncoder().encode(eveProposalBrief('x', 'ja', {})).length;
  const prompt = 'Ollama '.padEnd(limit, 'x');
  assert.ok(eveSkillHints(prompt));
  const brief = eveProposalBrief(prompt, 'ja', {});
  assert.doesNotMatch(brief, /Optional design references/);
  assert.equal(new TextEncoder().encode(brief + prompt).length, NOAH_CLOUD_LIMITS.promptBytes);
});

void test('in-browser talk uses static hints without a second model call or network access', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected network request'));
  const model = new EveInBrowser(), calls = [];
  model.engine = {
    async tokenize() { return [1]; },
    async *createChatCompletion(options) { calls.push(options); yield { choices: [{ delta: { content: '提案です' } }] }; },
  };
  const messages = request('Hugging Faceのモデルを比較したい。機密名XYZ');
  assert.deepEqual(await model.talk(messages), { reply: '提案です', plan: null });
  assert.equal(calls.length, 1);
  assert.match(calls[0].messages[0].content, /取得を保留/u);
  assert.doesNotMatch(calls[0].messages[0].content, /機密名XYZ/u);
  assert.deepEqual(calls[0].messages.slice(1), messages);
  assert.deepEqual(calls[0].lora.map(m => m.scale), [0, 0]);
});

void test('Eve reuses one eligible Noah card via a skill, never a fabricated or Eve-only ID', () => {
  const id = 'project-' + 'e'.repeat(64);
  const asset = {card: {name: 'Notes', summary: 'Team', id}, searchWords: '議事録'};
  const duplicate = {card: {...asset.card, id: 'dupe', feedbackId: id}, searchWords: '会議メモ'};
  const spoof = {card: {name: '会議メモ', summary: '議事録', id: 'S04'}};
  const candidates = eveChatCandidates([asset, duplicate, spoof], 'S04');
  assert.deepEqual(candidates.map(c => c.id), [id]);
  assert.deepEqual(eveChatCandidates([asset], 'S04', 'S01'), []);
  assert.deepEqual(eveChatCandidates([{...asset, searchWords: 'LangGraph'}], 'T36'), []);
  assert.deepEqual(eveChatCandidates([], 'S04'), []);
});

void test('each Eve or shared use changes its next check in response to a specific condition', () => {
  const conditions = {
    S01: 'したい', S02: '禁止', S07: '対象', S11: '未接続', S12: 'タイムアウト', S14: '期限',
    S16: '予算は500円', S38: '商用', S54: '共通課題', S57: 'オフライン', S59: '実機', S71: '受入',
    S74: '添付', S75: '誤答', S76: '消去', T15: '転送禁止', T20: '引数', T25: '出典', T28: '未起動',
    T29: '許諾', T35: '必須', T36: 'タイムアウト', T37: '権限なし', T50: '別アカウント', T69: '未確認',
  };
  for (const fit of skillFits.filter(f => f.owner !== 'noah')) {
    const request = fit.id === 'S59' ? 'モバイルAI' : fit.name;
    const original = eveSkillDecisions(request).find(p => p.fit.id === fit.id);
    const changed = eveSkillDecisions(request + 'の条件は' + conditions[fit.id]).find(p => p.fit.id === fit.id);
    assert.ok(original && changed, fit.id);
    assert.notEqual(original.decision, changed.decision, fit.id);
  }
});
