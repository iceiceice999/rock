import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile, mkdir, rename, unlink, copyFile } from 'node:fs/promises';
import { join, dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

// Only the browser instantiates these ONNX runtimes. Vinext also emits a second
// copy in the SSR bundle when rendering components that reference a worker.
const browserRuntime = /^_next\/static\/ort-wasm-simd-threaded(?:\.jsep)?-[\w-]+\.wasm$/;
// Compress the detail shards, which are served through the canonical asset handler.
// The aggregate research index is read directly from ASSETS and stays uncompressed.
const researchDetail = /^noah-research\/[a-f0-9]{16}\/[a-f0-9]{2}\.json$/;

export async function stageSecureAssets(root) {
  const client = join(root, 'dist/client'), server = join(root, 'dist/server');
  const entryFile = join(server, 'index.js');
  const entrySource = await readFile(entryFile, 'utf8');
  if (entrySource.includes('withAssetResponses(')) return;
  const entries = {};
  async function visit(folder, prefix = '') {
    for (const item of await readdir(folder, { withFileTypes: true })) {
      if (item.name.startsWith('.') || item.name === '_headers') continue;
      const relative = prefix + item.name, file = join(folder, item.name);
      if (item.isDirectory()) { await visit(file, relative + '/'); continue; }
      if (!item.isFile()) throw new Error('Unexpected asset type: ' + relative);
      const bytes = await readFile(file);
      const gzipWasm = browserRuntime.test(relative) || /^eve-local\/wllama(?:-compat)?\.wasm$/.test(relative);
      const gzipFont = /^fonts\/noah-noto-sans-jp-(?:regular|black)\.ttf$/.test(relative);
      const gzipJson = researchDetail.test(relative);
      const compressed = gzipWasm || gzipFont || gzipJson;
      const stored = compressed ? gzipSync(bytes, { level: 9 }) : bytes;
      const hash = createHash('sha256').update(stored).digest('hex');
      const path = '/' + relative;
      if (['.html', '.svg'].includes(extname(file)) || path === '/sw.js') {
        const types = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.js': 'application/javascript; charset=utf-8' };
        const gzipBody = path === '/noah-offline.html';
        const inline = gzipBody ? gzipSync(bytes, { level: 9 }) : bytes;
        entries[path] = { ...(gzipBody ? { gzipBody: true } : {}), body: inline.toString('base64'), type: types[extname(file)], etag: '"' + hash + '"' };
        await unlink(file);
      } else {
        const storage = '/_site-assets/' + hash + '/' + relative + (compressed ? '.bin' : '');
        await mkdir(dirname(join(client, storage)), { recursive: true });
        if (compressed) {
          await writeFile(join(client, storage), stored);
          entries[path] = gzipJson ? { storage, gzipJson: true } : gzipFont ? { storage, gzipFont: true } : { storage, gzipWasm: true };
          await unlink(file);
          const duplicate = join(server, 'ssr', relative);
          try {
            if ((await readFile(duplicate)).equals(bytes)) await unlink(duplicate);
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
          }
          continue;
        }
        await rename(file, join(client, storage));
        entries[path] = { storage };
        if (/^\/noah\/theater\/[\w-]+\.mp4$/.test(path)) entries[path].theaterVideoBytes = bytes.length;
      }
    }
  }
  await visit(client);
  await writeFile(join(server, 'asset-map.json'), JSON.stringify(entries));
  await writeFile(join(server, 'asset-map.mjs'), 'export default ' + JSON.stringify(entries) + ';\n');
  await copyFile(join(root, 'services/sky-web/asset-responses.mjs'), join(server, 'asset-responses.mjs'));
  await rename(entryFile, join(server, 'routed-worker.mjs'));
  await writeFile(entryFile, "import worker from './routed-worker.mjs';\nimport entries from './asset-map.mjs';\nimport {withAssetResponses} from './asset-responses.mjs';\nexport default withAssetResponses(worker, entries);\n");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await stageSecureAssets(process.cwd());
