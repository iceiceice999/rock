// Eve for Mac を 1 つのファイルにする: node scripts/build-eve-mac-installer.mjs 出力先.sh
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundleEve } from './build-eve-mac.mjs';

const output = process.argv[2];
if (!output?.endsWith('.sh')) throw Error('出力先の.shを指定してください。');
const dir = mkdtempSync(join(tmpdir(), 'eve-installer-'));
try {
  writeFileSync(join(dir, 'eve.mjs'), await bundleEve(), { mode: 0o600 });
  copyFileSync(join(import.meta.dirname, 'eve-mac.command'), join(dir, 'Eve.command'));
  const packed = execFileSync('tar', ['-czf', '-', '-C', dir, 'eve.mjs', 'Eve.command'], { maxBuffer: 64 * 1024 * 1024 });
  const lines = packed.toString('base64').replace(/.{76}/gu, '$&\n');
  writeFileSync(output, readFileSync(join(import.meta.dirname, 'eve-mac-install.sh'), 'utf8') + lines + '\n', { mode: 0o600 });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
