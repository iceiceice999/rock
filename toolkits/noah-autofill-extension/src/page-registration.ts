import { classifyAutofillForm, type AutofillFieldSignals } from '../../../lib/noah-autofill-classify.ts';
import { autofillTier } from '../../../lib/noah-autofill-fields.ts';

const NAME_FIELDS = new Set(['fullName', 'familyName', 'givenName', 'fullNameRoman', 'familyNameRoman', 'givenNameRoman']);
const CONTACT_FIELDS = new Set(['email', 'phone']);

export function isPageRegistration(fields: readonly AutofillFieldSignals[]): boolean {
  if (fields.some(field => /(?:^|\s)(?:current-password|one-time-code)(?:\s|$)/i.test(field.autocomplete ?? ''))) return false;
  const classes = classifyAutofillForm(fields);
  if (classes.some((field, index) => fields[index].visible &&
    ((field.kind === 'fill' && autofillTier(field.key) === 'sensitive') ||
      (field.kind === 'never' && /^card/.test(field.never))))) return false;
  const keys = classes.flatMap((field, index) =>
    fields[index].visible && field.kind === 'fill' && field.confidence === 'high' ? [field.key] : []);
  return keys.some(key => NAME_FIELDS.has(key)) && keys.some(key => CONTACT_FIELDS.has(key));
}
