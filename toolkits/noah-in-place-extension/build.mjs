import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const output = path.resolve(process.argv[2] ?? path.join(here, 'dist'));
const esbuild = createRequire(import.meta.url)('esbuild');
// Noah の側の設定 EVE_MAKE_ONE_TAP を開けた後に配る版だけ、NOAH_IN_PLACE_ONE_TAP=true で組み立てる。既定は閉（前の「作る」のまま）。
const define = { NOAH_IN_PLACE_ONE_TAP: String(process.env.NOAH_IN_PLACE_ONE_TAP === 'true') };
const settings = { define, bundle: true, target: 'chrome114', logLevel: 'warning', legalComments: 'none' };

await mkdir(output, { recursive: true });
await esbuild.build({ ...settings, entryPoints: [path.join(here, 'src/background.ts')], outfile: path.join(output, 'background.js'), format: 'esm' });
await esbuild.build({ ...settings, entryPoints: ['side-panel', 'office-card'].map((name) => path.join(here, `src/${name}.ts`)), outdir: output, format: 'iife', tsconfigRaw: '{}' });

// Chrome returns the injected script's last expression with executeScript.
const reader = await readFile(path.join(here, 'src/page-reader.ts'), 'utf8');
const { code } = await esbuild.transform(reader, { loader: 'ts', target: 'chrome114' });
await writeFile(path.join(output, 'page-reader.js'), code);
await cp(path.join(here, 'manifest.json'), path.join(output, 'manifest.json'));
await cp(path.join(here, '../../public/brand/noah-icon-v2.png'), path.join(output, 'icon.png'));
await cp(path.join(here, '../../data/noah-part-cards.json'), path.join(output, 'part-cards.json'));
for (const file of ['side-panel.html', 'side-panel.css']) await cp(path.join(here, 'src', file), path.join(output, file));
console.log(output);
