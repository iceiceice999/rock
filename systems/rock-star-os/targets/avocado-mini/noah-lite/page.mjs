// 端末から頼んだ HTML を、合格の条件を満たすまで作り直す（R-eve-on-device-02）。作った物は、ここでは動かさない。
import { REFUSAL } from '../../../../../scripts/eve-operation.mjs';
import { decideCriteria, judgeDraft, leftover, Unmet, untilMet } from './until-met.mjs';

/** 返事から HTML を取り出す。形が違う時は、直す理由を付けて次の回へ回す。 */
export function readPage(text, previous) {
  const match = [...text.matchAll(/<html\b[^>]*>[\s\S]*?<\/html>/gi)].at(-1);
  // 断られた依頼は、くり返さず、ほかのモデルへも回さない。
  if (!match && REFUSAL.test(text)) throw new Error('Refused by the model');
  if (!match || match[0].length > 5900 || !/<body\b/i.test(match[0])) throw new Unmet('HTMLが最後までそろっていません');
  const page = '<!doctype html>\n' + match[0];
  if (page === previous) throw new Unmet('前の版から変わっていません');
  if (/https?:|\bfetch\s*\(|XMLHttpRequest|WebSocket|<iframe/i.test(page)) throw new Unmet('外への通信が入っています');
  return page;
}

/** ask は（渡す HTML、依頼の文）を受け取り、{ model, content } を返す。 */
export async function makePage({ request, previous, ask, tell, decide = decideCriteria, judge = judgeDraft,
  signal = AbortSignal.timeout(1500000) }) {
  const criteria = await decide(request, signal);
  let model;
  const { draft, missing } = await untilMet({
    criteria, signal, tell,
    async make({ draft: last, missing: short }) {
      const reply = await ask(last ?? previous, [request, '合格の条件: ' + criteria.join('／'), ...(short.length ? ['足りない所: ' + short.join('／')] : [])].join('\n'));
      model = reply.model;
      return readPage(reply.content, previous);
    },
    judge: page => judge({ request, criteria, draft: page }, signal),
  });
  if (!draft) return { task: 'refused', message: leftover(missing) };
  // 上限で止まった時も、最後の版は残す。本人が続けて直せる。残りと理由を必ず付ける。
  return { model, content: draft, ...(missing.length ? { left: leftover(missing) } : {}) };
}
