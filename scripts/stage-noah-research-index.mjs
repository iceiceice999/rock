#!/usr/bin/env node
// Puts the research index next to the other static files instead of inside the Web Worker.
// The Worker reads it through ASSETS (lib/noah-research-index-loader.ts).
//
//   node scripts/stage-noah-research-index.mjs           build step: copy the index into dist/client
//   node scripts/stage-noah-research-index.mjs --write   after data/noah-research-index.json changed:
//                                                        rewrite data/noah-research-index-asset.json
//   node scripts/stage-noah-research-index.mjs --check   after the build (release:web-assets:check):
//                                                        the built site has the index at the recorded path
//
// The build runs this before scripts/stage-secure-assets.mjs. That step moves every client file
// to /_site-assets/<sha256 of its bytes>/<path>, so the index lands at the path recorded in
// data/noah-research-index-asset.json. If the client files were already moved, the index is
// copied straight to that path.
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const NOAH_RESEARCH_INDEX = 'data/noah-research-index.json';
export const NOAH_RESEARCH_INDEX_ASSET = 'data/noah-research-index-asset.json';
export const NOAH_RESEARCH_INDEX_CLIENT_PATH = 'noah-research-index.json';

export function noahResearchIndexPointer(root) {
  const bytes = readFileSync(resolve(root, NOAH_RESEARCH_INDEX));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const { revision } = JSON.parse(bytes.toString('utf8'));
  if (typeof revision !== 'string' || !/^[a-z0-9]{1,64}$/.test(revision))
    throw new Error(`${NOAH_RESEARCH_INDEX} has no usable revision.`);
  return { revision, sha256, bytes: bytes.length, path: `/_site-assets/${sha256}/${NOAH_RESEARCH_INDEX_CLIENT_PATH}` };
}

const same = (a, b) => ['revision', 'sha256', 'bytes', 'path'].every((key) => a?.[key] === b?.[key]);

export function writeNoahResearchIndexPointer(root) {
  const pointer = noahResearchIndexPointer(root);
  writeFileSync(resolve(root, NOAH_RESEARCH_INDEX_ASSET), `${JSON.stringify(pointer, null, 1)}\n`);
  return pointer;
}

export function stageNoahResearchIndex(root) {
  const pointer = noahResearchIndexPointer(root);
  const recorded = JSON.parse(readFileSync(resolve(root, NOAH_RESEARCH_INDEX_ASSET), 'utf8'));
  if (!same(pointer, recorded))
    throw new Error(`${NOAH_RESEARCH_INDEX_ASSET} does not match ${NOAH_RESEARCH_INDEX}. Run: node scripts/stage-noah-research-index.mjs --write`);
  const client = resolve(root, 'dist/client');
  if (!existsSync(client)) throw new Error('dist/client is missing. Run the Web build first.');
  const relocated = existsSync(resolve(root, 'dist/server/asset-map.json'));
  const target = resolve(client, relocated ? `.${pointer.path}` : NOAH_RESEARCH_INDEX_CLIENT_PATH);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(resolve(root, NOAH_RESEARCH_INDEX), target);
  return { ...pointer, target, relocated };
}

export function checkStagedNoahResearchIndex(root) {
  const recorded = JSON.parse(readFileSync(resolve(root, NOAH_RESEARCH_INDEX_ASSET), 'utf8'));
  const file = resolve(root, 'dist/client', `.${recorded.path}`);
  if (!existsSync(file)) throw new Error(`The built site has no research index at ${recorded.path}. Build with: npm run build`);
  const bytes = readFileSync(file);
  if (bytes.length !== recorded.bytes || createHash('sha256').update(bytes).digest('hex') !== recorded.sha256)
    throw new Error(`The research index at ${recorded.path} does not match ${NOAH_RESEARCH_INDEX_ASSET}.`);
  return recorded;
}

// `vinext dev` stages nothing into dist/client. Serve the index at the same path, so the
// Worker's ASSETS read works in development too.
export function createNoahResearchIndexDevPlugin(root = process.cwd()) {
  return {
    name: 'noah-research-index-dev',
    apply: 'serve',
    configureServer(server) {
      const recorded = JSON.parse(readFileSync(resolve(root, NOAH_RESEARCH_INDEX_ASSET), 'utf8'));
      server.middlewares.use((request, response, next) => {
        if ((request.url ?? '').split('?')[0] !== recorded.path || !['GET', 'HEAD'].includes(request.method ?? 'GET')) return next();
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Content-Length', String(statSync(resolve(root, NOAH_RESEARCH_INDEX)).size));
        if (request.method === 'HEAD') return response.end();
        createReadStream(resolve(root, NOAH_RESEARCH_INDEX)).pipe(response);
      });
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  if (process.argv.includes('--write')) {
    const pointer = writeNoahResearchIndexPointer(root);
    console.log(`${NOAH_RESEARCH_INDEX_ASSET}: ${pointer.path} (${pointer.bytes} bytes)`);
  } else if (process.argv.includes('--check')) {
    const checked = checkStagedNoahResearchIndex(root);
    console.log(`Research index in the built site: ${checked.path} (${checked.bytes} bytes)`);
  } else {
    const staged = stageNoahResearchIndex(root);
    console.log(`Research index staged for ${staged.path} (${staged.bytes} bytes)`);
  }
}
