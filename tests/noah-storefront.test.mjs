import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_LOCALES, NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { NOAH_STOREFRONT_MESSAGES } from '../lib/noah-i18n-storefront.ts';
import {
  NOAH_CLAUDE_MCP_URL, NOAH_PROBLEM_FILTERS, NOAH_STORE_GUIDES, noahStoreFilterHref,
} from '../lib/noah-storefront.ts';

void test('storefront guide rail and problem filters use the canonical destinations', () => {
  assert.deepEqual(NOAH_STORE_GUIDES.map(item => item.id), ['eve-workshop', 'claude-mcp', 'agent-gif', 'how-to-use-noah']);
  assert.equal(NOAH_STORE_GUIDES[0].href, '/noah/learn#eve-workshop');
  assert.equal(NOAH_STORE_GUIDES[1].href, '/noah/learn?guide=claude-mcp');
  assert.equal(NOAH_STORE_GUIDES[2].href, '/noah/learn?guide=agent-gif');
  assert.equal(new Set(NOAH_STORE_GUIDES.map(item => item.href)).size, 4);
  assert.ok(NOAH_STORE_GUIDES.filter(item => item.video).every(item => item.video.endsWith('.mp4') && item.captions.endsWith('.vtt')));
  assert.equal(NOAH_STORE_GUIDES.find(item => item.id === 'claude-mcp').video, null, 'a CowAgent recording is not relabelled as a Claude recording');
  assert.equal(NOAH_PROBLEM_FILTERS.length, 14);
  assert.equal(new Set(NOAH_PROBLEM_FILTERS.map(item => item.id)).size, 14);
  assert.equal(NOAH_CLAUDE_MCP_URL, 'https://sky-marketplace.noellesugar1.chatgpt.site/mcp');
});

void test('problem links preserve search context and keep source and topic mutually exclusive', () => {
  const initial = 'q=%E8%B3%87%E6%96%99&collectionSource=github&collectionTopic=work&tag=a&tag=b&guide=agent-gif';
  const ready = new URL(noahStoreFilterHref(NOAH_PROBLEM_FILTERS[1], initial), 'https://avoado.si');
  assert.equal(ready.pathname, '/noah');
  assert.equal(ready.searchParams.get('q'), '資料');
  assert.deepEqual(ready.searchParams.getAll('tag'), ['a', 'b']);
  assert.equal(ready.searchParams.get('collectionSource'), 'noah');
  assert.equal(ready.searchParams.has('collectionTopic'), false);
  assert.equal(ready.searchParams.has('guide'), false);
  assert.equal(ready.hash, '#noah-collection');
  const research = new URL(noahStoreFilterHref(NOAH_PROBLEM_FILTERS[5], initial), 'https://avoado.si');
  assert.equal(research.searchParams.get('collectionTopic'), 'research');
  assert.equal(research.searchParams.has('collectionSource'), false);
  const all = new URL(noahStoreFilterHref(NOAH_PROBLEM_FILTERS[0], initial), 'https://avoado.si');
  assert.equal(all.searchParams.has('collectionSource'), false);
  assert.equal(all.searchParams.has('collectionTopic'), false);
});

void test('all six menu languages cover storefront labels and descriptions', () => {
  const fields = [...NOAH_PROBLEM_FILTERS, ...NOAH_STORE_GUIDES].flatMap(({ title, summary }) => [title, summary]);
  fields.push(...Object.keys(NOAH_STOREFRONT_MESSAGES));
  for (const source of fields) {
    assert.equal(noahTranslate('ja', source), source);
    for (const [index, locale] of NOAH_LOCALES.slice(1).entries()) {
      const translated = noahTranslate(locale, source);
      assert.ok(NOAH_MESSAGES[source]?.[index], `${locale} falls back to Japanese for ${source}`);
      if (locale === 'en') assert.doesNotMatch(translated, /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u);
    }
  }
  assert.equal(noahTranslate('en', '困りごとから選ぶ'), 'Start from a problem');
  assert.equal(noahTranslate('en', '月{yen}円', { yen: '800' }), '¥800 per month');
  assert.equal(noahTranslate('en', '{title}を開く', { title: 'Eve Workshop' }), 'Open Eve Workshop');
});
