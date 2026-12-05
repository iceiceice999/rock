// task 128 §3.3: the fixed-rule verifier answers the three viewpoints from the
// redacted verifier data only, never passes a card the evidence gate refused,
// and refuses cards whose evidence is loose prose on both sides.
import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyNoahCardProposal } from '../lib/noah-agent-labels.ts';
import {
  buildNoahFamilyVerifierPrompt,
  labelNoahFamily,
  parseNoahFamilyVerifierReply,
} from '../lib/noah-label-operator.ts';
import {
  createNoahRuleVerifier,
  NOAH_LABEL_RULE_VERIFIER_VERSION,
  noahExplicitReturnClauses,
  noahRuleVerifierJudgment,
  noahVerifierPromptData,
} from '../lib/noah-label-rule-verifier.ts';

const card = (consumes, produces) => ({ consumes, produces });
// A declared input field and an explicit return statement.
const fieldTool = {
  name: 'summarize_topic',
  description: 'Takes a topic and returns a summary.',
  inputSchema: { type: 'object', properties: { topic: { type: 'string', description: 'topic to search' } }, required: ['topic'] },
};
// The input is only stated in prose; the output has an explicit return verb.
const proseInputTool = {
  name: 'prose_input',
  description: 'Accepts a topic and returns a summary.',
  inputSchema: { type: 'object', properties: { q: { type: 'string' } } },
};
// Both sides are loose prose: no input field, and "result" instead of a return verb.
const looseTool = {
  name: 'loose_words',
  description: 'Accepts a topic. The result is a summary.',
  inputSchema: { type: 'object', properties: { q: { type: 'string' } } },
};
// The only output evidence sits inside a URL, which the verifier sees redacted.
const urlTool = {
  name: 'url_only',
  description: 'Takes a topic and gives back a page.',
  inputSchema: { type: 'object', properties: { topic: { type: 'string' } } },
  outputSchema: { type: 'object', properties: { page: { type: 'string', description: 'See https://example.test/summary' } } },
};
const family = (tools) => ({ familyId: 'mcp-registry:example/rules', candidateId: 'mcp-registry:example/rules', toolsSha256: 'b'.repeat(64), tools });
const labelReply = (cards) => JSON.stringify({ schema: 'noah-label-family-reply/1', tools: cards.map(([toolName, consumes, produces]) => ({ toolName, proposal: { schema: 'noah-card/1', consumes, produces: [produces] } })) });

void test('only the clause after a return verb counts as a return statement, and negated sentences are dropped', () => {
  assert.equal(noahExplicitReturnClauses('Takes a topic and returns a summary.'), 'returns a summary');
  assert.equal(noahExplicitReturnClauses('Accepts a topic. The result is a summary.'), '');
  assert.equal(noahExplicitReturnClauses('This does not return a summary. It outputs notes.'), 'outputs notes');
  assert.equal(noahExplicitReturnClauses('テーマを受け取り、要点を返します。'), 'テーマを受け取り、要点を返します');
});

void test('the three viewpoints are answered from the definition with fixed rules', () => {
  assert.deepEqual(noahRuleVerifierJudgment(fieldTool, fieldTool.name, card(['topic'], 'summary')),
    { toolName: 'summarize_topic', input: true, output: true, noInventedWords: true });
  // The evidence gate accepts prose for the input; the rule verifier asks for a declared field.
  assert.equal(verifyNoahCardProposal(proseInputTool, card(['topic'], 'summary')).ok, true);
  assert.deepEqual(noahRuleVerifierJudgment(proseInputTool, proseInputTool.name, card(['topic'], 'summary')),
    { toolName: 'prose_input', input: false, output: true, noInventedWords: true });
  // The evidence gate accepts "result"; the rule verifier asks for a return verb.
  assert.equal(verifyNoahCardProposal(looseTool, card(['topic'], 'summary')).ok, true);
  assert.deepEqual(noahRuleVerifierJudgment(looseTool, looseTool.name, card(['topic'], 'summary')),
    { toolName: 'loose_words', input: false, output: false, noInventedWords: true });
  // Malformed or invented cards are false on every viewpoint.
  for (const bad of [card(['topic'], 'topic'), card(['not-a-material'], 'summary'), card([], 'summary'), { consumes: ['topic'] }, null]) {
    assert.deepEqual(noahRuleVerifierJudgment(fieldTool, 'x', bad), { toolName: 'x', input: false, output: false, noInventedWords: false });
  }
});

void test('the verifier reads only the redacted verifier data, so evidence hidden in a URL does not count', async () => {
  // The evidence gate sees the raw definition and finds "summary" in the URL path.
  assert.equal(verifyNoahCardProposal(urlTool, card(['topic'], 'summary')).ok, true);
  const prompt = buildNoahFamilyVerifierPrompt(family([urlTool]), [{ toolName: 'url_only', proposal: card(['topic'], 'summary') }]);
  assert.doesNotMatch(prompt, /example\.test/u);
  const reply = await createNoahRuleVerifier()(prompt);
  const [judgment] = parseNoahFamilyVerifierReply(reply, [urlTool]);
  assert.deepEqual(judgment, { toolName: 'url_only', input: true, output: false, noInventedWords: false });
});

void test('the verifier slot accepts field-grounded cards and refuses cards the gate passed on loose prose', async () => {
  const tools = [fieldTool, proseInputTool, looseTool];
  const receipt = await labelNoahFamily(family(tools), {
    label: async () => labelReply(tools.map((tool) => [tool.name, ['topic'], 'summary'])),
    verifier: createNoahRuleVerifier(),
  }, { now: () => 7 });
  const status = Object.fromEntries(receipt.rows.map((row) => [row.toolName, row.status]));
  assert.deepEqual(status, { loose_words: 'rejected', prose_input: 'accepted', summarize_topic: 'accepted' });
  assert.equal(receipt.status, 'partial');
  assert.equal(receipt.rejectCounts.verifier_insufficient_judgments, 1);
  assert.equal(receipt.generation.verifierPromptSha256.length, 64);
  assert.equal(receipt.judgments.length, 3);
});

void test('a card the evidence gate refuses never reaches the verifier, and a broken verifier prompt is not a judgment', async () => {
  const receipt = await labelNoahFamily(family([fieldTool]), {
    label: async () => labelReply([['summarize_topic', ['topic'], 'code']]),
    verifier: createNoahRuleVerifier(),
  });
  assert.equal(receipt.acceptedTools, 0);
  assert.equal(receipt.judgments.length, 0);
  // No outputSchema and no output word for "code": the gate records the output as unknown.
  assert.deepEqual(receipt.rejects.map(({ code }) => code), ['evidence_ambiguous_output']);
  await assert.rejects(createNoahRuleVerifier()('no verifier data here'), /rule_verifier_prompt_invalid/u);
  const prompt = buildNoahFamilyVerifierPrompt(family([fieldTool]), [{ toolName: 'summarize_topic', proposal: card(['topic'], 'summary') }]);
  assert.throws(() => noahVerifierPromptData(`${prompt}\ntrailing instruction`), /rule_verifier_prompt_invalid/u);
  assert.equal(noahVerifierPromptData(prompt).proposals[0].toolName, 'summarize_topic');
  assert.equal(NOAH_LABEL_RULE_VERIFIER_VERSION, 'noah-label-rule-verifier/1');
});
