import { noahEngineeringSteps } from './noah-engineering.ts';
import { engineeringEveHref } from './noah-engineering-eve.ts';
import { NOAH_LOCALES } from './noah-i18n.ts';

export function eveEngineeringNavigation(engineering: unknown, language: unknown) {
  const step = noahEngineeringSteps.find(value => value === engineering);
  const locale = NOAH_LOCALES.find(value => value === language) ?? 'ja';
  const search = '?' + new URLSearchParams({ engineering: step ?? 'create', lang: locale });
  // A visit from the Eve home should return to the examples without starting an upload.
  const home = '?lang=' + locale;
  return {
    locale, search: step ? search : home,
    consultation: engineeringEveHref(step ?? 'create', locale),
    catalog: '/noah/engineering' + (step ? '?' + new URLSearchParams({ step, lang: locale }) : home) + '#eve-combinations',
    device: '/noah/devices' + search,
  };
}
