import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { noahAdultCard, noahAdultEvidence, noahCreativeLabelOutdated } from '../lib/noah-adult.ts';
import { parseCollectionSnapshot } from '../lib/noah-collection.ts';
import { createCollectionApi } from '../lib/noah-collection-api.ts';
import { readNoahDirectory, selectNoahDirectory } from '../lib/noah-agent-directory.ts';
import { noahSearchMatcher, noahSearchTerms } from '../lib/noah-search-terms.ts';
import { matchesUseCase } from '../scripts/noah-collector-use-cases.mjs';
import { collectionSnapshots } from '../scripts/noah-collector-publish.mjs';
import { addCollectorSummariesJa } from '../scripts/noah-collector-summary-ja.mjs';
import * as ownerIntent from '../lib/owner-intent.ts';
import * as cloudContract from '../lib/noah-cloud-contract.ts';
import * as theaterFilms from '../lib/noah-theater-films.ts';
import * as trainingPlugin from '../lib/noah-training-plugin.ts';
import { screen } from './fixtures/noah/screen.mjs';

// 成人の ADHD の自己スクリーニングの Agent が「成人向け創作・会話」に分類され、「エロ系」の検索に出ていた（Codex のチャット 47、2026-12-01）。
// 2026-12-04 の本番（https://avoado.si/api/noah/collection の 2,748 件）で、この札の付いた 8 件の名前・説明（札を除く）と、npm の keywords。
const NOW = Date.UTC(2026, 11, 4), DAY = 86_400_000;
const PRODUCTION = {
  adhd: { source: 'github', name: 'adhd-screening-chatbot', summary: 'WHO ASRS v1.1 기반 성인 ADHD 자가 선별검사 챗봇(Gradio, Hugging Face Spaces)', url: 'https://github.com/kurobakido/adhd-screening-chatbot', tags: [] },
  medibot: { source: 'github', name: 'MediBot', summary: 'ChatBot MediBot - Controlador de medicamentos, citas medicas y gestión de medicamentos para adultos mayores.', url: 'https://github.com/eeliinn/medibot', tags: [] },
  kiori: { source: 'npm', name: 'kiori', summary: 'The JavaScript client for Kiori, brains for characters: memory, personality and who-knows-what for character AI. No dependencies; Node 18+ and browsers.', url: 'https://github.com/kiori-ai/kiori',
    tags: ['kiori', 'character-ai', 'ai-characters', 'memory', 'llm-memory', 'long-term-memory', 'personality', 'roleplay', 'npc', 'chatbot', 'llm', 'sillytavern', 'character-card'] },
  papaya: { source: 'github', name: 'papaya-nsfw-llm', summary: 'Papaya 1.0 NSFW LLM API | OpenAI-compatible Chat Completions for adult fiction and AI roleplay | 中文接入指南', url: 'https://github.com/aasejacobsen56168/papaya-nsfw-llm', tags: [] },
  adultAiChat: { source: 'github', name: 'adult-ai-chat', summary: '18+ Uncensored AI Chat Frontend (BYOK). Support roleplay & NSFW conversations. Static site, deploy to GitHub Pages.', url: 'https://github.com/w992789684-prog/adult-ai-chat', tags: [] },
  callirra: { source: 'npm', name: '@callirra/mcp', summary: 'Callirra MCP server: 70 tools for multimodal chat, prompt polish, image/video/audio generation, asset collections and workflows with one API key.', url: 'https://github.com/callirra-ai/mcp',
    tags: ['callirra', 'mcp', 'model-context-protocol', 'ai', 'claude-code', 'codex', 'cursor', 'image-generation', 'video-generation', 'seedance', 'seedance-2-5', 'nsfw', 'unfiltered', 'prompt-library', 'prompt-recipes', 'gpt-image', 'minimax-h3', 'text-to-video', 'image-to-video', 'multimodal', 'chat', 'text-to-speech', 'music-generation', 'audio-generation', 'workflow', 'asset-library'] },
  callirraCli: { source: 'npm', name: '@callirra/cli', summary: 'Callirra CLI: multimodal chat, images, video, speech, music, sound effects, asset collections and workflows with one API key, JSON output and bundled prompt recipes.', url: 'https://github.com/callirra-ai/cli',
    tags: ['callirra', 'cli', 'ai', 'image-generation', 'video-generation', 'seedance', 'seedance-2-5', 'nsfw', 'prompt-library', 'prompt-recipes', 'gpt-image', 'minimax-h3', 'text-to-video', 'image-to-video', 'terminal', 'multimodal', 'chat', 'text-to-speech', 'music-generation', 'audio-generation', 'workflow', 'asset-library'] },
  koishi: { source: 'npm', name: 'koishi-plugin-sexy-pic-lizard', summary: '随机SFW/NSFW图，包括超多tag，甚至有重口男同', url: 'https://github.com/lizard0126/sexy-pic-lizard', tags: ['chatbot', 'koishi', 'plugin', 'pic', 'nsfw', '色图'] },
};
const AGE_OR_VERSION = ['adhd', 'medibot', 'kiori'];
const ADULT = ['papaya', 'adultAiChat', 'callirra', 'callirraCli', 'koishi'];
const LABEL = '【成人向け創作・会話】';
const stored = (key, useCases = ['creative']) => {
  const p = PRODUCTION[key];
  return { id: `${p.source}-focus:creative:${key}`, source: p.source, name: p.name, summary: LABEL.replace('成人向け創作・会話', useCases.map(c => ({ creative: '成人向け創作・会話', bids: '案件応募・受注' })[c]).join('・')) + p.summary, author: 'maker', url: p.url,
    sourceUrl: p.source === 'npm' ? `https://www.npmjs.com/package/${p.name}` : p.url, observedAt: NOW, expiresAt: NOW + DAY, useCases };
};
const snapshots = (items) => Object.fromEntries(['github', 'npm'].map(source => [source, { schema: 'noah-collection/1', source, collectedAt: NOW, items: items.filter(item => item.source === source) }]));
const match = (query, text) => noahSearchMatcher(noahSearchTerms(query))(text.toLowerCase());

void test('the collector labels the five production agents whose providers wrote adult words, and not the age or version ones', () => {
  for (const key of ADULT) assert.equal(matchesUseCase('creative', PRODUCTION[key].name, PRODUCTION[key].summary, PRODUCTION[key].tags), true, key);
  for (const key of AGE_OR_VERSION) assert.equal(matchesUseCase('creative', PRODUCTION[key].name, PRODUCTION[key].summary, PRODUCTION[key].tags), false, key);
});

// 年齢の意味の「成人・성인・adult・adulto」と、版・数の「18+」。どれも、2026-12-04 の main の決まりでは、収集機の札・18 歳の区切り・
// 「エロ系」の検索の少なくとも 1 つに当たっていた（28 件のうち、札 24 件・区切り 5 件・検索 13 件）。
const NOT_ADULT = [
  '成人のADHDのセルフチェックができるチャットボット', '成人式の案内をするチャットボット', '成人病の予防を相談できるチャットボット', '成人の発達障害の特性を説明するAIチャット',
  '成人期ADHDの症状を記録するチャットボット', 'ADHDのある成人の困りごとを聞くチャットボット', '成人向けワクチンの接種時期を答えるチャットボット', '成人向けの英会話レッスンをするAIチャット',
  '성인 ADHD 자가 선별검사 챗봇', 'ADHD 자가진단 성인 챗봇', '성인 발달장애 상담 챗봇', '성인식 안내 챗봇', '성인병 예방 챗봇', '성인 영어 회화 챗봇',
  '成人ADHD自测聊天机器人', '成人高考 刷题 聊天机器人', '成人教育 智能助手 聊天',
  'Adult ADHD self-screening chatbot', 'Chatbot for adults with autism', 'Medication reminder chatbot for adults', 'Young adult fiction writing assistant chatbot', 'Chatbot that answers vaccine questions for kids and adults',
  'Chatbot de salud para adultos mayores', 'Asistente de TDAH en adultos, chatbot', 'Chatbot para pacientes adultos con diabetes', 'Assistant chatbot pour patients adultes',
  'Chat client for character AI. Node 18+ and browsers.', 'Chatbot agent with 18+ languages',
];

void test('adult as an age (成人のADHD・成人式・成人病・成人の発達障害, in six languages) and 18+ as a version are not sexual content', () => {
  for (const text of NOT_ADULT) {
    assert.equal(matchesUseCase('creative', 'tool', text, []), false, text);
    assert.equal(noahAdultEvidence(text), false, text);
    assert.equal(noahAdultCard({ name: 'tool', summary: text }), false, text);
    assert.equal(match('エロ系', text), false, text);
  }
});

void test('real adult content keeps the label, the 18+ gate and the エロ系 search, even beside hospital or patient words', () => {
  for (const text of ['NSFW character roleplay companion with a local LLM', '18+ AI companion chatbot for roleplay', 'Adult roleplay chatbot with doctor and patient characters',
    'NSFW roleplay chatbot set in a hospital', '成人向けの小説を生成するエージェント', '成人向けの会話を楽しむAIチャット', 'AI chatbot para adultos', 'Chatbot para adultos: historias y personajes romanticos']) {
    assert.equal(matchesUseCase('creative', 'tool', text, []), true, text);
    assert.equal(noahAdultCard({ name: 'tool', summary: text }), true, text);
    assert.equal(match('エロ系', text), true, text);
  }
  for (const text of ['성인 웹툰 캐릭터와 대화하는 챗봇', '성인 캐릭터 챗봇', '成人角色扮演智能助手', '成人小说创作 聊天机器人', 'Assistant de fiction pour adultes', 'KI Erotik Rollenspiel chatbot']) {
    assert.equal(matchesUseCase('creative', 'tool', text, []), true, text);
  }
  for (const key of ADULT) assert.equal(noahAdultCard({ name: PRODUCTION[key].name, summary: LABEL + PRODUCTION[key].summary }), true, key);
});

void test('an outdated label is dropped only when the description shows the words in an age or version sense', () => {
  for (const key of AGE_OR_VERSION) {
    const { name, summary } = PRODUCTION[key];
    assert.equal(noahCreativeLabelOutdated(`${name} ${summary}`), true, key);
    assert.equal(noahAdultCard({ name, summary: LABEL + summary }), false, key);
    assert.equal(noahAdultCard({ name, summary: LABEL + summary, useCases: ['creative'] }), false, key);
  }
  // npm の keywords（nsfw）が根拠の札。説明に成人の語が無いので、札を残す。
  for (const key of ['callirra', 'callirraCli']) assert.equal(noahCreativeLabelOutdated(`${PRODUCTION[key].name} ${PRODUCTION[key].summary}`), false, key);
  assert.equal(noahAdultCard({ name: 'Plain', summary: 'A chat', useCases: ['creative'] }), true);
});

void test('stored snapshots are read with the current rule: stale labels leave the summary and the search categories', () => {
  const items = [...AGE_OR_VERSION, ...ADULT].map(key => stored(key));
  for (const source of ['github', 'npm']) {
    for (const item of parseCollectionSnapshot(snapshots(items)[source], NOW).items) {
      const key = Object.keys(PRODUCTION).find(name => PRODUCTION[name].name === item.name);
      if (AGE_OR_VERSION.includes(key)) {
        assert.equal(item.useCases, undefined, key);
        assert.equal(item.summary, PRODUCTION[key].summary, key);
      } else {
        assert.deepEqual(item.useCases, ['creative'], key);
        assert.equal(item.summary, LABEL + PRODUCTION[key].summary, key);
      }
    }
  }
  const mixed = parseCollectionSnapshot(snapshots([stored('adhd', ['creative', 'bids'])]).github, NOW).items[0];
  assert.deepEqual(mixed.useCases, ['bids']);
  assert.equal(mixed.summary, '【案件応募・受注】' + PRODUCTION.adhd.summary);
});

void test('the エロ系 search no longer shows the ADHD screening agent or other age, version and detector cards', async () => {
  const plain = (name, summary, url) => ({ id: `github:${name}`, source: 'github', name, summary, author: 'maker', url, sourceUrl: url, observedAt: NOW, expiresAt: NOW + DAY });
  const records = snapshots([...[...AGE_OR_VERSION, ...ADULT].map(key => stored(key)),
    plain('adult-adhd-check', 'Adult ADHD self-screening chatbot', 'https://github.com/maker/adult-adhd-check'),
    plain('Gandalf AI Agent', 'Web search, image/video, NSFW detection, sentiment analysis', 'https://github.com/maker/gandalf')]);
  const bucket = { get: async key => { const source = key.split('/').at(-1).replace('.json', ''); return records[source] ? { json: async () => records[source] } : null; } };
  const db = { prepare: () => ({ first: async () => null, all: async () => ({ results: [] }) }) };
  const entries = await readNoahDirectory({ db, bucket, now: () => NOW, listed: true });
  const names = query => selectNoahDirectory(entries, '', query).map(entry => entry.card.name).sort();
  assert.deepEqual(names('エロ系'), ['@callirra/cli', '@callirra/mcp', 'adult-ai-chat', 'koishi-plugin-sexy-pic-lizard', 'papaya-nsfw-llm']);
  assert.deepEqual(names('adhd'), ['adhd-screening-chatbot', 'adult-adhd-check'], 'other words still find the ADHD agents');
  const adhd = entries.find(entry => entry.card.name === 'adhd-screening-chatbot');
  assert.equal(adhd.card.summary, PRODUCTION.adhd.summary);
  assert.equal(adhd.useCases, undefined);
  for (const entry of entries) assert.equal(noahAdultCard(entry.card), ADULT.some(key => PRODUCTION[key].name === entry.card.name), entry.card.name);
});

void test('the public collection list and the next publication carry no stale label', async () => {
  const records = snapshots([stored('adhd'), stored('papaya')]);
  const api = createCollectionApi({ bucket: { get: async key => key.endsWith('/github.json') ? { json: async () => records.github } : null, put: async () => null }, now: () => NOW });
  const body = await (await api(new Request('https://avoado.si/api/noah/collection?q=adhd'))).json();
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].summary, PRODUCTION.adhd.summary);
  assert.equal(body.items[0].useCases, undefined);

  // 収集機の手元の表に、前の決まりで集めた紹介が 7 日まで残る。その札も、次の掲載では付けない。
  const lead = key => ({ id: `github-focus:creative:${key}`, source: 'github', name: PRODUCTION[key].name, summary: PRODUCTION[key].summary, author: 'maker',
    url: PRODUCTION[key].url, sourceUrl: PRODUCTION[key].url, observedAt: NOW, expiresAt: NOW + DAY, createdAt: NOW - DAY });
  const selected = [];
  const github = collectionSnapshots({ exported: { candidates: [], checks: [], families: [] }, discoveries: [], leads: [lead('adhd'), lead('medibot'), lead('papaya')], x: { items: [] }, now: NOW,
    onUseCaseSelected: (source, category, url) => selected.push([source, category, url]) }).find(snapshot => snapshot.source === 'github').items;
  for (const key of ['adhd', 'medibot']) {
    const item = github.find(row => row.name === PRODUCTION[key].name);
    assert.equal(item.useCases, undefined, key);
    assert.equal(item.summary, PRODUCTION[key].summary, key);
  }
  assert.equal(github.find(row => row.name === PRODUCTION.papaya.name).summary, LABEL + PRODUCTION.papaya.summary);
  assert.deepEqual(selected, [['github', 'creative', PRODUCTION.papaya.url]]);
});

void test('the detail screen opens the ADHD self-check agent itself, and real adult agents keep the 18+ gate', async () => {
  const quiet = { default: () => null };
  const ui = screen({ modules: { './noah-timeline': quiet, './noah-pin-grid': quiet, './noah-work-list': quiet, './noah-agent-feedback': quiet,
    '@/lib/owner-intent': ownerIntent, '@/lib/noah-cloud-contract': cloudContract, '@/lib/noah-theater-films': theaterFilms, '@/lib/noah-training-plugin': trainingPlugin },
    fetch: async () => ({ body: {} }) });
  // 古い札が付いたまま届いた説明（本番の今の形）と、札を外した説明（直した後の本番）の両方で確かめる。
  for (const key of [...AGE_OR_VERSION, ...ADULT]) for (const summary of [LABEL + PRODUCTION[key].summary, PRODUCTION[key].summary]) {
    const page = ui.mount('components/noah-detail-template.tsx', { id: `project-${key}`, name: PRODUCTION[key].name, provider: 'maker', summary });
    await page.flush();
    const gated = page.find('main').some(node => node.props['data-noah-adult-gate'] !== undefined);
    // @callirra の 2 件は、npm の keywords（nsfw）だけが根拠。本番では札が残る（上の試験）ので、札を外した説明だけの形は確かめない。
    if (ADULT.includes(key) && summary === PRODUCTION[key].summary && PRODUCTION[key].source === 'npm' && !/nsfw/iu.test(summary)) continue;
    assert.equal(gated, ADULT.includes(key), `${key} ${summary.slice(0, 30)}`);
    if (!gated) assert.ok(page.text().includes(PRODUCTION[key].name), key);
  }
});

// main の #196（2026-12-05 に取り込んだ）: 収集機が、見つかった物の説明に日本語の 1 行（summaryJa）を付ける。札の付いた説明は「け」を含むので訳さないが、
// 古い札を外した 3 件は、次から訳される。モデルは「for adults」「성인」を「成人向け」「成人の」と訳す事が多い。その 1 行も、区切りと「エロ系」の検索が読む。
void test('with the #196 Japanese line, the ADHD, MediBot and kiori cards stay out of the 18+ gate and the エロ系 search', async () => {
  const lead = key => ({ id: `github-focus:creative:${key}`, source: 'github', name: PRODUCTION[key].name, summary: PRODUCTION[key].summary, author: 'maker',
    url: PRODUCTION[key].url, sourceUrl: PRODUCTION[key].url, observedAt: NOW - 1000, expiresAt: NOW + DAY, createdAt: NOW - DAY });
  const lines = {
    [PRODUCTION.adhd.summary]: 'WHO ASRS v1.1 に基づく、成人向けの ADHD 自己スクリーニング用チャットボットです。',
    [PRODUCTION.medibot.summary]: '高齢の成人向けに、薬の管理と通院の予約を手伝うチャットボットです。',
    [PRODUCTION.kiori.summary]: 'キャラクター AI の記憶と性格を扱う JavaScript のクライアントです。Node 18 以降とブラウザで動きます。',
  };
  const published = collectionSnapshots({ exported: { candidates: [], checks: [], families: [] }, discoveries: [], x: { items: [] }, now: NOW,
    leads: ['adhd', 'medibot', 'kiori', 'papaya'].map(lead) });
  const asked = [];
  const writer = async ({ source }) => { asked.push(source.summary); return JSON.stringify({ ja: lines[source.summary] }); };
  const local = { sql: new DatabaseSync(':memory:'), assertLease() {} };
  const status = await addCollectorSummariesJa({ local, snapshots: published, writer, now: () => NOW });
  const byText = (a, b) => a.localeCompare(b);
  assert.deepEqual(asked.sort(byText), Object.keys(lines).sort(byText), '古い札を外した 3 件だけを訳す（札の付いた papaya は、札の「け」で訳さない）');
  assert.equal(status.written, 3);
  const github = published.find(snapshot => snapshot.source === 'github');
  const stored = JSON.parse(JSON.stringify(github));
  const bucket = { get: async key => key.endsWith('/github.json') ? { json: async () => stored } : null };
  const db = { prepare: () => ({ first: async () => null, all: async () => ({ results: [] }) }) };
  const entries = await readNoahDirectory({ db, bucket, now: () => NOW, listed: true });
  for (const key of ['adhd', 'medibot', 'kiori']) {
    const { card } = entries.find(entry => entry.card.name === PRODUCTION[key].name);
    assert.equal(card.summary, PRODUCTION[key].summary, key);
    assert.equal(card.summaryJa, lines[PRODUCTION[key].summary], key);
    assert.equal(noahAdultCard(card), false, key);
  }
  assert.equal(noahAdultCard(entries.find(entry => entry.card.name === PRODUCTION.papaya.name).card), true);
  assert.deepEqual(selectNoahDirectory(entries, '', 'エロ系').map(entry => entry.card.name), [PRODUCTION.papaya.name]);
  assert.deepEqual(selectNoahDirectory(entries, '', 'adhd').map(entry => entry.card.name), [PRODUCTION.adhd.name]);
});

// 大人を対象にした健康・体・心の道具（「医療・健康・発達」）。英語の説明と、#196 が書きそうな日本語の 1 行の組。2026-12-05 の main では、札・区切り・検索のどれかに当たる。
const HEALTH = [
  ['Health tracker chatbot for adults', '成人向けの健康管理を手伝うチャットボットです。'],
  ['Fitness coach chatbot for adults', '成人向けに、毎日の運動を記録するチャットボットです。'],
  ['Sleep diary chatbot for adults', '成人向けの睡眠日記をつけるチャットボットです。'],
  ['Mental health check-in chatbot for adults', '成人向けのメンタルヘルスの記録をするチャットボットです。'],
  ['Therapy journaling assistant chatbot for adults', '成人向けのセラピー日記を書く手伝いをするチャットボットです。'],
  ['Nutrition and diet chatbot for adults', '成人向けの栄養と食事のチャットボットです。'],
  ['Rehabilitation exercise chatbot for adults after surgery', '手術後の成人向けのリハビリ運動を案内するチャットボットです。'],
  ['성인 건강 관리 챗봇', '成人の健康管理をするチャットボットです。'],
  ['Chatbot de ejercicio y nutricion para adultos', '成人向けの運動と栄養のチャットボットです。'],
];

void test('adult-targeted health, fitness and mental-health chatbots are not sexual, with or without the Japanese line', () => {
  for (const [summary, ja] of HEALTH) {
    assert.equal(matchesUseCase('creative', 'tool', summary, []), false, summary);
    assert.equal(noahAdultCard({ name: 'tool', summary }), false, summary);
    assert.equal(noahAdultCard({ name: 'tool', summary, summaryJa: ja }), false, ja);
    assert.equal(match('エロ系', `tool ${summary} ${ja}`), false, ja);
  }
  // はっきりした語と性的な中身の並びは、病院・医師・患者・健康の語の横でも、今までどおり成人向け。
  for (const [summary, ja] of [
    ['NSFW roleplay chatbot set in a hospital', '病院を舞台にした NSFW のロールプレイ用チャットボットです。'],
    ['Adult roleplay chatbot with doctor and patient characters', '医師と患者の登場人物で成人向けのロールプレイをするチャットボットです。'],
    ['18+ AI companion chatbot for roleplay and wellness', '18 歳以上向けの、ロールプレイの AI の相手です。'],
    ['Adult fiction writing chatbot about therapy sessions', 'セラピーの場面の成人向けの小説を書くチャットボットです。'],
    ['성인 소설을 쓰는 챗봇, 수면 전 이야기', '成人向けの小説を書くチャットボットです。'],
  ]) {
    assert.equal(matchesUseCase('creative', 'tool', summary, []), true, summary);
    assert.equal(noahAdultCard({ name: 'tool', summary, summaryJa: ja }), true, summary);
    assert.equal(match('エロ系', `tool ${summary} ${ja}`), true, summary);
  }
});

void test('other search words keep their old meaning', () => {
  assert.equal(match('adult', 'Lessons for adult learners'), true);
  assert.equal(match('adhd', 'Adult ADHD self-screening chatbot'), true);
  assert.equal(match('nsfw', 'Web search, image/video, NSFW detection, sentiment analysis'), true);
  for (const text of ['NSFW roleplay', 'Adult fiction', '成人向け創作', 'Official facts about Lovora (18+ AI companions)', 'erotic stories']) assert.equal(match('エロ系', text), true, text);
});
