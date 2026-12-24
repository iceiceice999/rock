// Reproduce the preparation-only Mac worker outside a temporary Git worktree.
// Build a fresh private folder, without reading or copying account state.
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

if (import.meta.main) {
  if (process.argv.length !== 3) throw Error('出力先の親フォルダを指定してください');
  process.umask(0o077);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const output = mkdtempSync(join(resolve(process.argv[2]), 'order-worker-'));
  const device = 'systems/rock-star-os/targets/avocado-mini/noah-lite/';
  const paths = new Set([
    'toolkits/noah-registration/Registration.swift', device + 'work_relay.py', device + 'work_report.py',
  ]);
  const hooks = registerHooks({
    load(url, context, next) {
      if (url.startsWith('file:')) {
        const path = relative(root, fileURLToPath(url));
        if (!/^(lib|scripts|toolkits|data|node_modules)\//u.test(path)) throw Error('実行ファイルの参照先が不正です');
        paths.add(path.startsWith('node_modules/') ? path.split('/').slice(0, 2).join('/') : path);
      }
      return next(url, context);
    },
  });
  await import('./eve-revenue-run.mjs');
  hooks.deregister();
  for (const path of paths) cpSync(join(root, path), join(output, path), { recursive: true, errorOnExist: true, force: false });
  writeFileSync(join(output, 'package.json'), '{"type":"module","private":true}\n');
  // A fresh process must resolve fflate and every other startup dependency here.
  execFileSync(process.execPath, ['--input-type=module', '-e', "await import('./scripts/eve-revenue-run.mjs')"],
    { cwd: output, env: { PATH: '/usr/bin:/bin' } });
  console.log(output);
}
