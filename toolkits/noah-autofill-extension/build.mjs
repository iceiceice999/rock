/**
 * 拡張機能を 1 つのフォルダに組み立てる。
 *   node toolkits/noah-autofill-extension/build.mjs [出力先]
 * 出力先を省くと toolkits/noah-autofill-extension/dist（Git には入れない）。
 */
import { cp, mkdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] ?? path.join(here, 'dist'));
const esbuild = createRequire(import.meta.url)('esbuild');

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const common = { bundle: true, target: 'es2022', logLevel: 'warning', legalComments: 'none' };
await esbuild.build({ ...common, entryPoints: [path.join(here, 'src/background.ts')], outfile: path.join(out, 'background.js'), format: 'esm' });
for (const name of ['content', 'popup', 'options', 'agent-power-bridge', 'deep-bridge']) {
  await esbuild.build({ ...common, entryPoints: [path.join(here, `src/${name}.ts`)], outfile: path.join(out, `${name}.js`), format: 'iife' });
}
await cp(path.join(here, 'manifest.json'), path.join(out, 'manifest.json'));
await cp(path.join(here, '../../public/brand/noah-icon-v2.png'), path.join(out, 'icon.png'));
await cp(path.join(here, '../noah-ios-autofill/SafariWeb/connection-background.jpg'), path.join(out, 'connection-background.jpg'));
for (const file of ['popup.html', 'options.html', 'ui.css']) await cp(path.join(here, 'src', file), path.join(out, file));
console.log(out);
