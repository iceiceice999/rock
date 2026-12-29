import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

// The container receives only the bundled, fixed entry point and its pure dependencies.
await build({
  absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
  entryPoints: ['compare.mjs'],
  outfile: 'container/compute.mjs',
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node24',
  legalComments: 'inline',
});
