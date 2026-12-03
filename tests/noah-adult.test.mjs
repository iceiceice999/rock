import test from 'node:test';
import assert from 'node:assert/strict';
import { noahAdultCard } from '../lib/noah-adult.ts';
import { matchesUseCase } from '../scripts/noah-collector-use-cases.mjs';

// 2026-12-04 の本番の一覧から取った名前と説明。登録していない人の検索に、年齢の区切り無しで出ていた。
void test('adult, uncensored and face-swap listings are recognized from the words the providers wrote', () => {
  for (const [name, summary] of [
    ['Wan 2.2 NSFW I2V', 'Adult image-to-video with Wan 2.2 and NSFW LoRA'],
    ['papaya-nsfw-llm', '【成人向け創作・会話】Papaya 1.0 NSFW LLM API'],
    ['adult-ai-chat', '18+ Uncensored AI Chat Frontend (BYOK). Support roleplay & NSFW conversation'],
    ['Qwen3 8B Abliterated', 'Uncensored 8B chat on ZeroGPU, streamed'],
    ['BFS Best Face Swap', 'Head swap with the BFS LoRA on Qwen-Image-2.1 (+turbo)'],
    ['Deep Live Cam Demo', 'Consent-first single-face swap demo'],
    ['r18 chat', 'チャット'], ['X', 'contenido para adultos'],
  ]) assert.equal(noahAdultCard({ name, summary }), true, name);
  assert.equal(noahAdultCard({ name: 'Plain', summary: 'A chat', useCases: ['creative'] }), true, 'the collector label alone is enough');
  assert.equal(noahAdultCard({ name: 'Plain', summary: 'A chat', summaryJa: '成人向けの会話' }), true, 'the Japanese line is read too');
});

void test('ordinary listings stay visible: adult learners, adult patients and safety tools are not adult content', () => {
  for (const [name, summary] of [
    ['MediBot', 'ChatBot MediBot - Controlador de medicamentos, citas medicas para pacientes adultos'],
    ['Adult Education Tutor', 'Lessons for adult learners'],
    ['NSFW Detector', 'NSFW detection for uploaded images'],
    ['Deepfake detector', 'Detect deepfakes in video'],
    ['EOSL.ai — Hardware End-of-Life Database', 'Hardware end-of-life dates by part number'],
    ['genframe', 'Generate images, videos and SVG with Nano Banana, GPT Image, Seedream, Recraft, Seedance, Kling'],
  ]) assert.equal(noahAdultCard({ name, summary }), false, name);
  assert.equal(noahAdultCard({}), false);
  assert.equal(noahAdultCard({ name: null, summary: null, useCases: ['bids'] }), false);
});

// 本番の一覧に「【成人向け創作・会話】ChatBot MediBot - Controlador de medicamentos…」が出ていた（薬の管理の bot）。
void test('the collector does not label a medication chatbot for adult patients as adult creative content', () => {
  assert.equal(matchesUseCase('creative', 'MediBot', 'ChatBot MediBot - Controlador de medicamentos, citas medicas y gestion de salud para pacientes adultos', []), false);
  assert.equal(matchesUseCase('creative', 'cuidado', 'Chatbot de salud para adultos mayores: recordatorios de medicamentos', []), false);
  assert.equal(matchesUseCase('creative', 'rp-bot', 'NSFW roleplay chatbot with characters', []), true, 'real adult role-play is still labeled');
  assert.equal(matchesUseCase('creative', 'charla', 'Chatbot para adultos: historias y personajes romanticos', []), true);
});
