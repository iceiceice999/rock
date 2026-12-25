// Reproduce the Mac worker and its on-demand browser connectors outside a temporary Git worktree.
// Build a fresh private folder, without reading or copying account state.
import { cpSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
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
  const modules = realpathSync(join(root, 'node_modules'));
  const connector = 'toolkits/noah-coconala/';
  const paths = new Set([
    connector + 'browser.mjs', connector + 'server.mjs', connector + 'mac.mjs',
    connector + 'node_modules/playwright-core',
    ...['read_only.py', 'application_eligibility.py', 'apply_planner.py', 'LICENSE']
      .map(file => connector + 'anicca/' + file),
    'toolkits/noah-registration/Registration.swift', device + 'work_relay.py', device + 'work_report.py',
  ]);
  const hooks = registerHooks({
    load(url, context, next) {
      if (url.startsWith('file:')) {
        const file = fileURLToPath(url);
        const path = file.startsWith(modules + '/')
          ? join('node_modules', relative(modules, file))
          : relative(root, file);
        if (path !== 'services/sky-web/noah-page-routes.mjs' && !/^(lib|scripts|toolkits|data|node_modules)\//u.test(path)) throw Error('実行ファイルの参照先が不正です ' + path);
        paths.add(path.startsWith('node_modules/') ? path.split('/').slice(0, 2).join('/') : path);
      }
      return next(url, context);
    },
  });
  await import('./eve-revenue-run.mjs');
  await import('./eve-revenue-loop.mjs');
  await import('../toolkits/sky-mcp-connector/server.mjs');
  hooks.deregister();
  for (const path of paths) cpSync(join(root, path), join(output, path), { recursive: true, errorOnExist: true, force: false });
  writeFileSync(join(output, 'package.json'), '{"type":"module","private":true}\n');
  // Resolve even the lazy dependencies in isolation, without starting Chrome.
  const imports = ['scripts/eve-revenue-run.mjs', 'scripts/eve-revenue-loop.mjs',
    connector + 'server.mjs', connector + 'browser.mjs', 'toolkits/sky-mcp-connector/server.mjs'];
  const check = imports.map(path => 'await import("./' + path + '")').join(';');
  execFileSync(process.execPath, ['--input-type=module', '-e', check],
    { cwd: output, env: { PATH: '/usr/bin:/bin' } });
  // Launchers resolve from this copy, even when the development worktree is gone.
  const node = "'" + process.execPath.replaceAll("'", "'\\''") + "'";
  for (const [name, action] of [
    ['coconala-login', 'toolkits/noah-coconala/mac.mjs login'],
    ['connection', 'scripts/eve-revenue-run.mjs --connection'],
    ...['cloud-start', 'cloud-status', 'cloud-stop', 'cloud-review']
      .map(cmd => [cmd, 'scripts/eve-revenue-loop.mjs ' + cmd]),
  ]) {
    writeFileSync(join(output, name + '.command'),
      '#!/bin/zsh\ncd -- "$(dirname "$0")" || exit 1\nexec ' + node + ' ' + action + '\n',
      { mode: 0o700, flag: 'wx' });
  }
  console.log(output);
}
