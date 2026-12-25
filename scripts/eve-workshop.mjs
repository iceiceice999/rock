import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { compareFreeCatalog } from '../lib/eve-llm-free-catalog.ts';

// A self-contained file, including the reviewed snapshot only. No account, model keys or local ledger.
export async function buildWorkshop() {
  const snapshot = JSON.parse(await readFile(new URL('./eve-llm-free-catalog.json', import.meta.url), 'utf8'));
  const { source, routes } = compareFreeCatalog(snapshot, null, { step:'extract', inputBytes:4096 });
  const { outputFiles } = await build({
    absWorkingDir:resolve(import.meta.dirname, '..'),
    entryPoints:['scripts/eve-workshop-entry.tsx'], outfile:'workshop.js', bundle:true, format:'iife',
    jsx:'automatic', minify:true, write:false, legalComments:'eof',
    define:{ 'process.env.NODE_ENV':'"production"', WORKSHOP_CATALOG:JSON.stringify({
      source, routes:routes.map(({provider,model,family,tier,card,flags,checked,callNeuronsCap})=>
        ({provider,model,family,tier,card,flags,checked,callNeuronsCap})),
    }) },
  });
  const content = ext=>outputFiles.find(file=>file.path.endsWith(ext)).text;
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>Eve · 制作室</title>
<style>${content('.css')}</style></head>
<body><div id="root"></div><script>${content('.js').replace(/<\/script/giu,'<\\/script')}</script></body></html>`;
}
