// eSIM の案内の画面を、通信なしで HTML にする（試験だけで使う）。
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInThisContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { noahTranslate } from '../../../lib/noah-i18n.ts';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const require = createRequire(import.meta.url);
const css = new Proxy({}, { get: (_, key) => String(key) });
// ここで見ない部品。
const EMPTY = ['noah-reward-preview', 'noah-art-motion', 'noah-store-community-home', 'noah-store-editorial-home'];

export async function renderEsimComponent(file, { locale = 'ja', available = false, exportName = 'default', props = {} } = {}) {
  const modules = new Map();
  async function load(path) {
    if (modules.has(path)) return modules.get(path);
    const exports = {};
    modules.set(path, exports);
    const code = ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const deps = new Map();
    for (const [, id] of code.matchAll(/require\("([^"]+)"\)/gu)) deps.set(id, await resolveModule(id, path));
    runInThisContext(`(function (exports, require) {${code}\n})`)(exports, (id) => deps.get(id));
    return exports;
  }
  async function resolveModule(id, from) {
    if (id.endsWith('.module.css')) return { __esModule: true, default: css };
    if (id === 'next/navigation') return { usePathname: () => '/noah/esim' };
    if (id === 'next/link') return { __esModule: true, default: 'a' };
    // The eSIM offer is independent of the optional, lazy Learn panel.
    if (id === 'next/dynamic') return { __esModule: true, default: () => () => { throw new Error('Unexpected lazy guide in the eSIM offer'); } };
    if (id === 'next/image') return { __esModule: true, default: () => null };
    if (id.endsWith('/noah-locale')) return { useNoahLocale: () => ({ locale, t: (text, values) => noahTranslate(locale, text, values) }) };
    if (id.endsWith('/use-esim-cancellation')) return { useEsimCancellationAvailable: () => available };
    if (EMPTY.some((name) => id.endsWith(`/${name}`)))
      return { __esModule: true, default: () => null, NoahPinMotion: () => null, NoahHomeBlog: () => null, NoahHomeContests: () => null };
    if (!id.startsWith('.') && !id.startsWith('@/')) return require(id);
    const base = id.startsWith('@/') ? resolve(root, id.slice(2)) : resolve(dirname(from), id);
    const path = [`${base}.tsx`, `${base}.ts`, base].find(existsSync);
    return path.endsWith('.tsx') ? load(path) : import(pathToFileURL(path));
  }
  const component = (await load(resolve(root, file)))[exportName];
  return renderToStaticMarkup(React.createElement(component, props));
}
