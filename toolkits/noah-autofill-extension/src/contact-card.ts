import { normalizeAutofillValue, type AutofillKey, type AutofillVault } from '../../../lib/noah-autofill-fields.ts';

function unescapeValue(value: string): string {
  return value.replace(/\\([\\;,n])/gi, (_, char: string) => char.toLowerCase() === 'n' ? ' ' : char).trim();
}

// Split before decoding escaped semicolons in structured vCard properties.
function parts(value = ''): string[] {
  return [...value.matchAll(/((?:\\.|[^\\;])*)(;|$)/g)].map(match => unescapeValue(match[1]));
}

export function parseContactCard(text: string): AutofillVault | undefined {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n|\r/g, '\n').replace(/\n[ \t]/g, '').split('\n').map(line => line.trim());
  const start = lines.findIndex(line => line.toUpperCase() === 'BEGIN:VCARD');
  const end = lines.findIndex(line => line.toUpperCase() === 'END:VCARD');
  if (start < 0 || end <= start || lines.slice(start + 1).some((line, index) =>
    /^BEGIN:VCARD$/i.test(line) || (index + start + 1 !== end && /^END:VCARD$/i.test(line)))) return;

  const properties = new Map<string, { value: string; rank: number }>();
  for (const line of lines.slice(start + 1, end)) {
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const [property, ...parameters] = line.slice(0, separator).toUpperCase().split(';');
    const key = property.split('.').at(-1)!;
    const value = line.slice(separator + 1).trim();
    const preference = parameters.find(parameter => /^PREF=\d+$/.test(parameter));
    const rank = preference ? Number(preference.slice(5)) : parameters.some(parameter => /(?:^|[=,])PREF(?:,|$)/.test(parameter)) ? 1 : 101;
    if (value && rank < (properties.get(key)?.rank ?? Infinity)) properties.set(key, { value, rank });
  }
  const raw = (key: string) => properties.get(key)?.value;
  const get = (key: string) => unescapeValue(raw(key) ?? '');
  const [familyName, givenName] = parts(raw('N'));
  const [, building, street, city, prefecture, postalCode] = parts(raw('ADR'));
  const allowed: AutofillVault = {
    fullName: get('FN'),
    familyName,
    givenName,
    familyNameKana: get('X-PHONETIC-LAST-NAME'),
    givenNameKana: get('X-PHONETIC-FIRST-NAME'),
    email: get('EMAIL').replace(/^mailto:/i, ''),
    phone: get('TEL').replace(/^tel:/i, '').split(';')[0],
    addressLine1: street,
    addressLine2: building,
    city,
    prefecture,
    postalCode,
  };
  const result: AutofillVault = {};
  for (const key of Object.keys(allowed) as AutofillKey[]) {
    const value = normalizeAutofillValue(key, allowed[key] ?? '');
    if (value) result[key] = value;
  }
  return Object.keys(result).length ? result : undefined;
}
