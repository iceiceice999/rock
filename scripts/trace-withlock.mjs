import { openSync, closeSync, fsyncSync, unlinkSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const testDir = join(__dirname, 'C', 'test-withLock-trace');

console.log('Test dir:', testDir);
console.log('Creating withAutonomyLock...');

// Simulate withAutonomyLock structure
const root = testDir;
const lock = join(root, '.supervisor-lock');
const token = 'token-123';

console.log('[TRACE] root:', root, 'lock:', lock, 'token:', token);

// The outer callback - line 159 equivalent
const callback = () => {
  console.log('[TRACE] callback called');
};

withLockGuard(root, () => {
  console.log('[TRACE-1] entering first withLockGuard callback');
  
  // Try to create the lock directory
  try {
    console.log('[TRACE-2] mkdirSync target:', lock);
    mkdirSync(lock, { mode: 0o700, recursive: true });
    console.log('[TRACE-3] mkdir succeeded');
  } catch (error) {
    console.log('[TRACE-ERROR] mkdirSync error:', error.code, error.message);
    throw error;
  }
  
  // Now write the owner.json
  const ownerPath = join(lock, 'owner.json');
  console.log('[TRACE-4] writing owner.json to:', ownerPath);
  durableWrite(ownerPath, {
    pid: process.pid,
    hostname: hostname(),
    uid: process.getuid?.() ?? null,
    token,
    createdAt: new Date().toISOString(),
  }, 'w');
  console.log('[TRACE-5] after durableWrite');
  
  // Call the outer callback
  callback();
});

console.log('[TRACE-OUTER] after withLockGuard');

function withLockGuard(root, callback) {
  console.log('[WITHLOCK] callback function received');
  return callback();
}

function durableWrite(path, data, flag = 'a') {
  console.log('[DURABLE] writing to:', path, 'with flag:', flag);
  const fd = openSync(path, flag);
  const payload = `${JSON.stringify(data, null, 2)}\n`;
  writeFileSync(fd, payload);
  console.log('[DURABLE] wrote:', payload);
  console.log('[DURABLE] fd type:', typeof fd, 'fd value:', fd);
}

function hostname() {
  return 'localhost';
}
