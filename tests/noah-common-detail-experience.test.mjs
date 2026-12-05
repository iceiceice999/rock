import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (name) => readFileSync(new URL(`../components/${name}`, import.meta.url), 'utf8');

void test('detail pages render a related rail only when the caller supplies one', () => {
  const template = source('noah-detail-template.tsx');
  assert.doesNotMatch(template, /NoahRelatedPublicAgents/);
  assert.match(template, /related && <aside[^>]*>\{related\}<\/aside>/);
});

void test('registered media stays owned by the detail template and non-video public records get a truthful labeled guide', () => {
  const template = source('noah-detail-template.tsx');
  const publicDetail = source('noah-public-detail.tsx');
  const fallback = source('noah-detail-fallback.tsx');
  assert.match(template, /assignedVideo \? <video[^>]+autoPlay loop muted playsInline/s);
  assert.match(publicDetail, /<NoahDetailFallback operation=\{entry\.summary\} runnable=\{runnable\} agent=\{agent\}/);
  for (const label of ['入力', '操作', '出力']) assert.match(fallback, new RegExp(`'${label}'`));
  assert.match(fallback, /公開されている設計図はまだありません/);
  assert.match(publicDetail, /<NoahRegistrationSheet agentId=\{id\}/, 'existing registration action remains');
  assert.match(publicDetail, /利用費用：/, 'existing cost display remains');
  assert.match(publicDetail, /配布元・出典/, 'source links remain');
});

void test('ready and discover text alternatives label input, operation and output without replacing their actions', () => {
  const ready = source('noah-detail-plain.tsx');
  const guided = source('noah-guided-detail.tsx');
  for (const label of ['入力', '操作', '出力']) assert.match(ready, new RegExp(`t\\('${label}'\\)`));
  assert.match(guided, /\['入力', '操作', '出力'\]\[index\]/);
  assert.match(guided, /action=\{workspace \? <button/);
});
