import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const localeModule = await import(pathToFileURL(resolve(root, 'lib/noah-i18n.ts')).href);
const output = resolve(root, 'lib/generated');
mkdirSync(output, { recursive: true });
for (const locale of localeModule.NOAH_LOCALES.slice(1)) {
  const index = localeModule.NOAH_LOCALES.indexOf(locale) - 1;
  const table = Object.fromEntries(Object.entries(localeModule.NOAH_MESSAGES)
    .flatMap(([source, values]) => typeof values[index] === 'string' ? [[source, values[index]]] : []));
  writeFileSync(resolve(output, `noah-locale-${locale}.json`), `${JSON.stringify(table)}\n`);
}
