/** Compile and register the per-user macOS Contacts host for one Chrome extension. */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const [extensionId] = process.argv.slice(2);
if (process.platform !== 'darwin' || !/^[a-p]{32}$/.test(extensionId ?? '')) {
  throw new Error('Usage on macOS: node install.mjs <Chrome extension ID>');
}
const stage = mkdtempSync(join(tmpdir(), 'noah-contacts-'));
try {
  const appName = 'NoahContacts.app';
  const executable = 'Contents/MacOS/NoahContacts';
  const app = join(stage, appName);
  mkdirSync(join(app, 'Contents/MacOS'), { recursive: true });
  const origin = `chrome-extension://${extensionId}/`;
  const info = join(app, 'Contents/Info.plist');
  cpSync(join(import.meta.dirname, 'Info.plist'), info);
  execFileSync('/usr/libexec/PlistBuddy', ['-c', `Add :NoahAllowedChromeOrigin string ${origin}`, info]);
  execFileSync('xcrun', ['swiftc', '-parse-as-library', '-module-cache-path', join(stage, 'module-cache'), join(import.meta.dirname, 'ContactsHost.swift'), '-o', join(app, executable)], { stdio: 'inherit' });
  execFileSync('codesign', ['--force', '--sign', '-', app], { stdio: 'inherit' });
  const support = join(homedir(), 'Library', 'Application Support');
  const destination = join(support, 'Nöah', appName);
  const manifest = join(support, 'Google', 'Chrome', 'NativeMessagingHosts', 'si.avoado.noah.contacts.json');
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(app, destination, { recursive: true });
  execFileSync('codesign', ['--verify', destination], { stdio: 'inherit' });
  mkdirSync(dirname(manifest), { recursive: true });
  writeFileSync(manifest, JSON.stringify({
    name: 'si.avoado.noah.contacts',
    description: 'Nöah reads your macOS My Card on request',
    path: join(destination, executable),
    type: 'stdio',
    allowed_origins: [origin],
  }, null, 2) + '\n', { mode: 0o600 });
  console.log(manifest);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
