import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
await build({absWorkingDir:root,entryPoints:['scripts/eve-game/runner.mjs'],outfile:'public/eve-game-runner.mjs',
  bundle:true,format:'esm',platform:'node',target:'node22',legalComments:'inline',charset:'utf8',
  banner:{js:'#!/usr/bin/env node\n// Eve Game · run with Node.js 22+. No additional npm packages.'}});
