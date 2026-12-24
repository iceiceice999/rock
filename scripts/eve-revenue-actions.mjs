// Exactly the same action must be committed, signed, and later attributed.
import { actionInput } from '../toolkits/noah-coconala/jobs.mjs';

export function applyAction(r) {
  return actionInput('apply', {
    requestId: r.apply,
    target: r.id,
    message: r.offer.message,
    price: r.offer.price,
    due: r.offer.due,
  });
}

export function deliverAction(r) {
  return actionInput('deliver', {
    requestId: r.deliver,
    target: r.room,
    message: 'ご依頼の' + r.offer.unit + 'をお送りします。内容をご確認ください。',
    filename: 'avokado-' + r.id + '.txt',
    sha256: r.artifact,
  });
}
