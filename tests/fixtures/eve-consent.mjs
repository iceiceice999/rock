import { NOAH_UNFILTERED_CONSENT } from '../../lib/noah-model-catalog.mjs';

/** Synthetic record for isolated fixtures. Never touches a browser or storage. */
export function seedEveConsent(base, answer) {
  if (!/^[0-9a-f]{64}$/u.test(base) || !['agreed', 'declined'].includes(answer)) throw Error('invalid-fixture');
  return JSON.stringify({
    schema: 'eve-unfiltered-consent-record/1',
    notice: NOAH_UNFILTERED_CONSENT, base, answer, adult: answer === 'agreed',
    at: '2027-01-02T00:00:00.000Z',
  });
}
