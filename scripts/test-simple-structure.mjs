import { withLockGuard } from './amc-autonomy-store.mjs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const testDir = join(__dirname, 'C', 'test-simple-structure');

console.log('Test dir:', testDir);

withLockGuard(testDir, () => {
  console.log('[INNER] entering withLockGuard callback');
  try {
    console.log('[INNER] calling durableWrite');
    durableWrite(join(testDir, 'owner.json'), {
      pid: process.pid,
      token: 'test-token-123',
    }, 'w');
  } catch (e) {
    console.log('[INNER] durableWrite error:', e.message);
    throw e;
  }
  console.log('[INNER] after durableWrite');
});

console.log('After withLockGuard');

// Now define durableWrite at the end
function durableWrite(path, data, flag = 'a') {
  console.log('[DURABLE] writing to:', path, 'with flag:', flag);
  const fd = openSync(path, flag);
  const content = JSON.stringify(data);
  const bytes = Buffer.from(content, 'utf8');
  fd.write(bytes);
  fd.close();
  console.log('[DURABLE] wrote:', content);
}
