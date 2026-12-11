import { cp, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const source = join(root, 'SafariWeb');
const output = resolve(process.argv[2] ?? join(root, '.generated', 'SafariWeb'));
const localPainOutput = resolve(root, '.generated', 'LocalPainPlan.js');
const { build } = createRequire(import.meta.url)('esbuild');
await mkdir(output, { recursive: true });
const shared = { outdir: output, bundle: true, target: 'safari18', legalComments: 'none' };
await Promise.all([
  build({ ...shared, entryPoints: [join(source, 'popup.ts')], format: 'esm' }),
  build({ ...shared, entryPoints: [join(source, 'pair.ts'), join(source, 'form.ts')], format: 'iife' }),
  build({
    bundle: true,
    entryPoints: [join(root, 'Native', 'LocalPain', 'pain-plan-entry.ts')],
    outfile: localPainOutput,
    format: 'iife',
    target: 'safari18',
    legalComments: 'none',
  }),
]);
await Promise.all(['manifest.json', 'popup.html', 'popup.css', 'connection-background.jpg'].map(name => cp(join(source, name), join(output, name))));
await cp(join(root, '../../public/brand/noah-icon-v2.png'), join(output, 'icon.png'));
