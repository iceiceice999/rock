/**
 * 裏で動く部分。ページから届いた「本人が送ったフォーム」から、覚える候補を作る。
 * 普通の項目の新しい値は保存し、重要な項目と保存済みと違う値は、確かめ待ちに置く（ポップアップで本人が決める）。
 */
import type { AutofillFieldSignals } from '../../../lib/noah-autofill-classify.ts';
import { planAutofillLearning } from '../../../lib/noah-autofill-plan.ts';
import { chrome } from './chrome.ts';
import { addPending, getSettings, getVault, putValue } from './storage.ts';

type LearnMessage = { type: 'noah:learn'; fields: AutofillFieldSignals[]; touched: number[] };

const isLearn = (message: unknown): message is LearnMessage => {
  const m = message as Partial<LearnMessage> | null;
  return !!m && m.type === 'noah:learn' && Array.isArray(m.fields) && m.fields.length <= 200 && Array.isArray(m.touched);
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // ページの側（content script）から届いた物だけを扱う。送り先の名前は、ブラウザが付けた送り主の URL から取る。
  if (!isLearn(message) || sender.id !== chrome.runtime.id || !sender.tab || !sender.url) return;
  void learn(message, sender.url).then(
    () => sendResponse({ ok: true }),
    () => sendResponse({ ok: false }),
  );
  return true;
});

async function learn(message: LearnMessage, url: string): Promise<void> {
  const settings = await getSettings();
  if (!settings.consented || !settings.enabled) return;
  const origin = new URL(url).origin;
  const plan = planAutofillLearning({ origin, fields: message.fields, touched: message.touched }, await getVault(), { enabled: true, learnBasic: settings.learnBasic });
  for (const item of plan.save) await putValue(item.key, item.value);
  await addPending(plan.ask.map(item => ({ ...item, host: new URL(origin).host })));
}
