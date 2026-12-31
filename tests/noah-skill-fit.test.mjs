import assert from 'node:assert/strict';
import test from 'node:test';
import { skillFits, skillMethod } from '../lib/eve-skill-fit.ts';
import { noahSkillCardMatches, noahSkillChecks } from '../lib/noah-skill-fit.ts';
import { searchNoahDirectory } from '../lib/noah-agent-directory.ts';
import { personalWorkPrompt } from '../lib/noah-personal-agents.ts';
import { noahReadWish } from '../lib/noah-wish.ts';
import { noahInstant } from '../lib/noah-wish-instant.ts';
import { NOAH_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';

const at = new Date(2026, 11, 31, 12);
const plan = { name: '作業', summary: '資料を確認', input: '資料', outcome: '一覧', acceptance: '出典あり', steps: [{ role: '整理', output: '一覧' }] };
const card = (id, name, summary = '') => ({ card: { id, name, summary, provider: 'sample' }, families: [id], observedAt: 1 });
const byId = id => skillFits.find(fit => fit.id === id);

void test('Noah reuses the same list helper and saved text workflow across all 116 eligible references', () => {
  const eligible = skillFits.filter(fit => fit.owner !== 'eve');
  assert.equal(eligible.length, 116);
  for (const fit of eligible) {
    assert.ok(noahSkillCardMatches(fit, {name: fit.name}), fit.id);
    const text = fit.id + 'の確認リスト';
    const reading = noahReadWish(text, at);
    assert.deepEqual(reading.helpers, [{kind:'instant', id:'list'}, {kind:'shelf', query: fit.name}, {kind:'eve'}], fit.id);
    const result = noahInstant('list', text, at);
    assert.ok(result.copy.includes(fit.input) && result.copy.includes(fit.check) && result.copy.includes(skillMethod(fit)), fit.id);
    assert.ok(result.copy.includes(fit.handoff), fit.id);
    const prompt = personalWorkPrompt({...plan, name: fit.id}, 'sample');
    for (const item of [fit.goal, fit.check, skillMethod(fit)]) assert.ok(prompt.includes(item), fit.id);
  }
  for (const fit of skillFits.filter(fit => fit.owner === 'eve')) {
    assert.equal(noahSkillChecks({...plan, name: fit.id}), '');
    assert.ok(noahInstant('list', fit.id + 'の段取り', at).ask);
    assert.equal(noahSkillCardMatches(fit, {name:fit.name}), false);
  }
});

void test('only a named request invokes preparation, and private or urgent requests retain precedence', () => {
  assert.match(noahInstant('list', '翻訳の確認リスト', at).copy, /通貨・数量・変数/);
  assert.match(noahInstant('list', 'Ollamaの段取り', at).copy, /分担案/);
  assert.equal(noahReadWish('翻訳の確認リストを覚えておいて', at).keep, true);
  assert.equal(noahReadWish('消えたい、翻訳の確認リスト', at).need, 'crisis');
  assert.deepEqual(noahInstant('list', '洗濯、翻訳、買い物', at).blocks[0].items, ['洗濯','翻訳','買い物']);
  assert.equal(noahReadWish('T10の確認リスト', at).helpers.some(x=>x.id==='list'),false);
  assert.deepEqual(noahReadWish('T28', at).helpers,[{kind:'shelf',query:'Ollama'},{kind:'eve'}]);
});

void test('near search reuses only visible entries and cannot grant execution or relax extra terms', () => {
  const one = card('a', 'review', 'translation and localization');
  const before = structuredClone(one);
  const absent = { ...card('b', '訳文'), families: [] };
  assert.deepEqual(searchNoahDirectory([one, absent], 'noah', '対訳'), {entries:[one],near:true});
  assert.deepEqual(searchNoahDirectory([one], '', '対訳 zzmissing'), {entries:[],near:false});
  assert.deepEqual(searchNoahDirectory([one], '', '対訳', 'month'), {entries:[],near:false});
  assert.deepEqual(searchNoahDirectory([one, card('c','対訳')], '', '対訳').entries.map(e=>e.card.id),['c']);
  assert.deepEqual(one, before);
  assert.equal(noahSkillCardMatches(byId('T28'), {name:'OllamaPlus', summary:'local LLM'}), false);
  assert.equal(noahSkillCardMatches(byId('T28'), {name:'Ollama'}), true);
  assert.equal(noahSkillCardMatches(byId('T34'), {name:'make new notes'}), false);
});

void test('the saved design selects optional references, not the material; explicit tools and existing checks win', () => {
  assert.equal(personalWorkPrompt(plan, '翻訳 Shopify'), personalWorkPrompt(plan, '翻訳 Shopify', ''));
  const fit = byId('T28');
  const merged = {...plan, outcome:'ローカルLLM', name:'Ollama', acceptance:fit.check};
  const checks = noahSkillChecks(merged);
  assert.ok(checks.includes(fit.goal) && !checks.includes(fit.check) && !checks.includes(byId('S57').goal));
  assert.equal(noahSkillChecks({...merged, build:{instructions:[fit.goal, skillMethod(fit)].join(' ')}}), '');
  const explicit = {...plan, name:'翻訳'};
  const remaining = NOAH_CLOUD_LIMITS.promptBytes - Buffer.byteLength(personalWorkPrompt(explicit,'',''));
  const input = 'a'.repeat(remaining);
  assert.equal(personalWorkPrompt(explicit,input), personalWorkPrompt(explicit,input,''));
});
