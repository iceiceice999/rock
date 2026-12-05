import type { ExtensionSettings } from './storage.ts';

export function describeAgent(settings: Pick<ExtensionSettings, 'enabled' | 'learnBasic' | 'inlineSuggest' | 'companionScope'>) {
  return {
    schemaVersion: 1,
    name: 'Nöah',
    kind: 'chrome-autofill',
    settings: {
      enabled: settings.enabled,
      learnBasic: settings.learnBasic,
      inlineSuggest: settings.inlineSuggest,
      companionConnected: Boolean(settings.companionScope),
    },
  };
}
