import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';
import { POOL_PROGRAMS_SHA256 } from '../../lib/noah-compute-pool-digest.ts';
import { EVE_AGENT_SHA256 } from '../../lib/noah-eve-agent-digest.ts';

const local = file => fileURLToPath(new URL(file, import.meta.url));
export function buildTrial() {
  for (const [file, digest] of [['pool-programs', POOL_PROGRAMS_SHA256], ['eve-agents', EVE_AGENT_SHA256]]) {
    const bytes = readFileSync(local('../../public/noah-shared-compute/' + file + '.mjs'));
    if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error(file + ' の版が一致しません。');
  }
  const { outputFiles } = buildSync({
    entryPoints: [local('app.mjs')], bundle: true, format: 'iife', write: false,
    target: 'es2020', charset: 'utf8', minify: true, legalComments: 'inline',
  });
  const license = readFileSync(local('../../public/noah-shared-compute/eve-agents.mjs'), 'utf8').split('*/')[0];
  const js = license + '*/\n' + outputFiles[0].text;
  const digest = createHash('sha256').update(js).digest('base64');
  return readFileSync(local('trial.html'), 'utf8').replace('__DIGEST__', digest).replace('__APP__', () => js);
}

if (process.argv[1] && resolve(process.argv[1]) === local('build.mjs')) {
  if (!process.argv[2]) throw new Error('出力するHTMLのパスを指定してください。');
  writeFileSync(process.argv[2], buildTrial());
}
