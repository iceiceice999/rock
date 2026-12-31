import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = dirname(fileURLToPath(import.meta.url));
const { build } = createRequire(import.meta.url)('esbuild');
await build({ bundle: true, entryPoints: [join(root, 'plan-entry.ts')], outfile: join(root, '.generated', 'EvePhonePlan.js'), format: 'iife', target: 'safari16.4', charset: 'utf8', legalComments: 'none' });
