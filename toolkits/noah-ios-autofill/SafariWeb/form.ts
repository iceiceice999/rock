import { autofillNoahOwnOrigin } from '../../../lib/noah-autofill-plan.ts';
import { classifyAutofillForm } from '../../../lib/noah-autofill-classify.ts';
import { autofillRootOf, readAutofillForm, writeAutofillValues, type AutofillFormSnapshot } from '../../../lib/noah-autofill-dom.ts';
import { webExtension } from './web-extension.ts';

function hasEmptyField(snapshot: AutofillFormSnapshot) {
  return classifyAutofillForm(snapshot.fields).some((type, index) =>
    type.kind === 'fill' && snapshot.fields[index].visible && !snapshot.fields[index].value);
}

function readActiveForm(): AutofillFormSnapshot | null {
  const focus = document.activeElement;
  if (focus instanceof HTMLElement && focus.matches('input, select, textarea')) {
    return readAutofillForm(autofillRootOf(focus));
  }
  const forms = [...document.forms].map(form => readAutofillForm(form)).filter(hasEmptyField);
  if (forms.length === 1) return forms[0];
  if (document.forms.length === 0) return readAutofillForm(document.body);
  return null;
}

const isolated = globalThis as typeof globalThis & { noahFormInstalled?: boolean };
if (location.protocol === 'https:' && !autofillNoahOwnOrigin(location.origin) && !isolated.noahFormInstalled) {
  isolated.noahFormInstalled = true;
  let pending: { token: string; snapshot: AutofillFormSnapshot; expiresAt: number } | undefined;
  webExtension.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== webExtension.runtime.id || !message || typeof message !== 'object') return;
    const request = message as { type?: string; token?: string; fills?: { index: number; value: string }[] };
    if (request.type === 'noah:safari-collect') {
      const snapshot = readActiveForm();
      if (!snapshot || !hasEmptyField(snapshot)) return respond(null);
      const token = crypto.randomUUID();
      pending = { token, snapshot, expiresAt: Date.now() + 15_000 };
      // The UI only needs to know whether a field is empty.
      const fields = snapshot.fields.map(field => ({ ...field, value: field.value ? 'filled' : '' }));
      respond({ token, fields });
    } else if (request.type === 'noah:safari-write') {
      const previous = pending;
      pending = undefined;
      if (!previous || previous.token !== request.token || previous.expiresAt <= Date.now() || !Array.isArray(request.fills)) return respond(null);
      const { snapshot } = previous;
      const current = readActiveForm();
      const fills = request.fills.filter(({ index, value }) =>
        typeof value === 'string' && current?.elements[index] === snapshot.elements[index] &&
        JSON.stringify(current?.fields[index]) === JSON.stringify(snapshot.fields[index]));
      respond({ count: writeAutofillValues(snapshot, fills).length });
    }
  });
}
