import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const dir = resolve(import.meta.dirname, '..');
const opts = {
  absWorkingDir: dir,
  bundle: true,
  minify: true,
  write: false,
  legalComments: 'eof',
};
export async function bundleEve() {
  const ui = await build({
    ...opts,
    entryPoints: ['scripts/eve-mac-ui.tsx'],
    jsx: 'automatic',
    // The other languages load on demand on the Web. Eve for Mac is Japanese only.
    external: ['@/lib/generated/*'],
    outfile: 'eve.js',
    format: 'iife',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const read = (suffix) =>
    ui.outputFiles.find((file) => file.path.endsWith(suffix)).text;
  const assets = {
    '/': [
      'text/html',
      '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Eve · このMac</title><link rel="stylesheet" href="/eve.css"></head><body><div id="root"></div><script src="/eve.js"></script></body></html>',
    ],
    '/eve.css': ['text/css', read('.css')],
    '/eve.js': ['text/javascript', read('.js')],
  };
  const built = await build({
    ...opts,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    define: { 'import.meta.main': 'false' },
    stdin: {
      contents:
        "import {launchEve} from './scripts/eve-mac.mjs';await launchEve(" +
        JSON.stringify(assets) +
        ');',
      resolveDir: dir,
    },
  });
  return built.outputFiles[0].contents;
}

if (import.meta.main) {
  const output = process.argv[2];
  if (!output?.endsWith('.mjs'))
    throw Error('出力先の.mjsを指定してください。');
  await writeFile(output, await bundleEve(), { mode: 0o600, flag: 'wx' });
}
