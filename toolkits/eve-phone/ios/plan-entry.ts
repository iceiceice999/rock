import { buildPhonePlan, phoneGrammar, phoneLines, phonePlanText, phonePrompt, phoneRequest, readPhoneLabels } from '../../../lib/eve-phone.ts';

// JavaScriptCore から呼ぶ、端末の中だけの純粋な関数。通信・保存・時計・乱数を使わない。
(globalThis as unknown as { evePhone: unknown }).evePhone = {
  request: (raw: unknown) => phoneRequest(String(raw ?? '')),
  prompt: (raw: unknown) => phonePrompt(String(raw ?? '')),
  grammar: (raw: unknown) => phoneGrammar(String(raw ?? '')),
  design: (raw: unknown, answer: unknown) => {
    const text = String(raw ?? ''), labels = readPhoneLabels(text, String(answer ?? '')), plan = buildPhonePlan(text, labels);
    return JSON.stringify({ lines: phoneLines(text), labels, agents: plan.agents, text: phonePlanText(text, plan) });
  },
};
