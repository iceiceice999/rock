import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { NOAH_PIN_TOPICS, NOAH_PIN_TOPIC_LABELS, noahCuratedTopic, noahPinTopic, noahTopicFromCategory } from '../lib/noah-pins.ts';
import { noahVerifiedDirectory } from '../lib/noah-verified-directory.ts';

// 2026-12-04: 本番の一覧の 41%（3,829 件中 1,585 件）が「いろいろ」だった。分類の直しの決まりを確かめる。
// 前からの決まり（tests/noah-pins.test.mjs の例）は変えない。

const registry = JSON.parse(readFileSync(new URL('../data/noah-agent-registry.json', import.meta.url), 'utf8'));

void test('everyday wording decides the category, not tool verbs or delivery channels', () => {
  assert.equal(noahPinTopic('Gmail', 'Gmail API: search, read and send email'), 'work');
  assert.equal(noahPinTopic('HeyRole', 'Search remote jobs, read postings and get application links.'), 'work');
  assert.equal(noahPinTopic('serper', 'Live Google search via the Serper.live SERP API'), 'research');
  assert.equal(noahPinTopic('Firebase', 'Firebase MCP server for Claude Code, Cursor, Copilot and five more AI agents.'), 'dev');
  assert.equal(noahPinTopic('PocketRL', 'Train a 7B LLM with RL on one GPU'), 'dev');
  assert.equal(noahPinTopic('Brainy Prices', 'Source-backed UAE costs: groceries, schools, housing, transport'), 'life');
  assert.equal(noahPinTopic('Atlas', 'Software DevelopmentのリモートMCP（OAuth2.1）'), 'dev');
});

void test('weak words count half, so a purpose word wins over them', () => {
  // in your browser の browser だけなら、アシスタント・操作（0.5 点）。
  assert.equal(noahPinTopic('Tool', 'Runs in your browser'), 'assist');
  // 料理の語（1 点）があれば、browser（0.5 点）より料理（暮らし）が先。
  assert.equal(noahPinTopic('Tool', 'A recipe planner that runs in your browser'), 'life');
  // natural language の language（0.5 点）は、データの語（1 点）に勝たない。
  assert.equal(noahPinTopic('Ask', 'Natural language questions over your spreadsheet'), 'data');
  // browser automation は、言い回しとして 1 点。
  assert.equal(noahPinTopic('Pilot', 'Browser automation for your agent'), 'assist');
});

void test('a Hacker News boilerplate summary does not make an agent a research agent', () => {
  const boilerplate = 'Hacker Newsで紹介されたAgentです。内容と利用条件は配布元で確認できます。';
  assert.equal(noahPinTopic('Macotron', boilerplate), 'other');
  assert.equal(noahPinTopic('VisualCI – Visual regression and snapshot testing', boilerplate), 'dev');
});

void test('adult content stays out of the everyday categories', () => {
  assert.equal(noahPinTopic('Velvet', '架空の成人同士の恋愛を題材に、中国語の対話小説を進める成人向けゲームマスター'), 'other');
  assert.equal(noahPinTopic('pics', 'random SFW/NSFW images'), 'other');
  // 18 歳以上と答えた人にだけ見せる物（lib/noah-adult.ts）と同じ決め方。無検閲と顔の差し替えも普段の分野に出さない。
  assert.equal(noahPinTopic('Qwen3 8B Abliterated', 'Uncensored 8B chat on ZeroGPU, streamed'), 'other');
  assert.equal(noahPinTopic('BFS Best Face Swap', 'Head swap with the BFS LoRA on Qwen-Image-2.1 (+turbo)'), 'other');
  // 見張りの道具と、大人の学び手向けの物は、成人向けではない。
  assert.equal(noahPinTopic('NSFW Detector', 'NSFW detection for uploaded images'), 'media');
  assert.equal(noahPinTopic('Adult Education Tutor', 'Lessons for adult learners'), 'learn');
});

void test('every registry category maps to a Noah category, except the one with no matching shelf', () => {
  const categories = [...new Set(registry.products.map(product => product.category))].sort((a, b) => a.localeCompare(b, 'ja'));
  const unmapped = categories.filter(category => !noahTopicFromCategory(category));
  // 新しい分野の名前が台帳に増えたら、lib/noah-pins.ts の CATEGORY_TOPICS に足す。
  assert.deepEqual(unmapped, ['ゲーム・シミュレーション']);
  assert.equal(noahTopicFromCategory('開発・コード'), 'dev');
  assert.equal(noahTopicFromCategory('汎用・個人業務'), 'assist');
  assert.equal(noahTopicFromCategory(' データ分析 '), 'data');
  assert.equal(noahTopicFromCategory(undefined), null);
});

void test('curated agents use the name first, then the curated category, then the description', () => {
  assert.equal(noahCuratedTopic('Autonomous Trip Planner', '旅程用途の11役割は一つのアプリとして計上。', '汎用・個人業務'), 'life');
  assert.equal(noahCuratedTopic('Hermes OS', '公開元の資料に実行入口と複数段階の作業・ツール利用を確認。', '汎用・個人業務'), 'assist');
  assert.equal(noahCuratedTopic('Zeta', 'A recipe planner', '未知の分野'), 'life');
});

void test('the registry no longer falls into いろいろ because its summaries are verification notes', async () => {
  const entries = await noahVerifiedDirectory();
  assert.equal(entries.length, registry.products.length);
  const other = entries.filter(entry => entry.card.topic === 'other').length;
  // 2026-12-04 の台帳では 786 件中 1 件。前は確かめた事のメモで分けていたので、ほとんどが other だった。
  assert.ok(other <= Math.ceil(registry.products.length * 0.02), `台帳の ${other} 件が「いろいろ」です`);
});

void test('every category has words, no duplicated word, a color, an icon and translations', () => {
  const css = readFileSync(new URL('../components/noah-pins.module.css', import.meta.url), 'utf8');
  const icons = readFileSync(new URL('../components/noah-app-icon.tsx', import.meta.url), 'utf8');
  // 翻訳は lib/noah-i18n*.ts に分かれている。鍵は '調べもの': の形と 調べもの: の形の両方がある。
  const lib = new URL('../lib/', import.meta.url);
  const i18n = readdirSync(lib).filter(name => /^noah-i18n.*\.ts$/.test(name)).map(name => readFileSync(new URL(name, lib), 'utf8')).join('\n');
  for (const topic of NOAH_PIN_TOPICS) {
    const all = [...topic.words, ...topic.weak];
    assert.ok(topic.words.length > 0, `${topic.id} に語がありません`);
    assert.equal(new Set(all).size, all.length, `${topic.id} に同じ語が 2 回あります`);
    assert.match(css, new RegExp(`\\.tone\\[data-topic="${topic.id}"\\]`), `${topic.id} の色がありません`);
    assert.match(icons, new RegExp(`\\n  ${topic.id}: \\[`), `${topic.id} のアイコンがありません`);
    assert.ok(i18n.includes(`'${topic.label}': [`) || new RegExp(`\\n\\s+${topic.label}: \\[`).test(i18n), `${topic.label} の翻訳がありません`);
  }
  assert.equal(NOAH_PIN_TOPIC_LABELS.assist, 'アシスタント・操作');
  assert.equal(Object.keys(NOAH_PIN_TOPIC_LABELS).at(-1), 'other');
});
