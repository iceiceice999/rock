import cardsFile from '../../../../data/noah-part-cards.json';
import { evePainPlan } from '../../../../lib/eve-pain-intake.ts';

const cards = cardsFile.cards;

// JavaScriptCoreから呼ぶ端末内の純粋関数。通信・保存・時計・LLMを使わない。
(globalThis as typeof globalThis & {
  noahEvePainPlan?: (raw: unknown) => string;
}).noahEvePainPlan = (raw) => JSON.stringify(evePainPlan(String(raw ?? ''), cards));
