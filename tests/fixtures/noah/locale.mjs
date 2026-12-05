import { noahTranslate } from '../../../lib/noah-i18n.ts';

const t = (source, values) => noahTranslate('ja', source, values);

export const japaneseNoahLocale = {
  useNoahLocale: () => ({ locale: 'ja', t }),
  NoahText: ({ text, values }) => t(text, values),
};
