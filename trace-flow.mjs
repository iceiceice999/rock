import { openSync, fstatSync, closeSync, readSync, constants, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { existsSync, mkdirSync, unlinkSync, realpathSync } from 'node:fs';

const root = 'C:/Users/Administrator/AppData/Local/Temp/trace-test';

// Helper from amc-autonomy-store
const directoryOf = (directory) => realpathSync(resolve(directory));

// Simulate withLockGuard
function withLockGuard(root, callback) {
  const path = join(root, '.lock-guard');
  console.log('withLockGuard: opening', path);
  let fd;
  try {
    fd = openSync(path, 'wx', 0o600);
    console.log('  FD opened:', fd);
  } catch (error) {
    console.log('  Open error:', error.message);
    if (error.code === 'EEXIST')
      throw new Error('Autonomy lock guard busy');
    throw error;
  }
  
  try {
    console.log('  Calling callback...');
    return callback();
  } finally {
    console.log('  Closing FD and unlinking...');
    closeSync(fd);
    unlinkSync(path);
    console.log('  Cleanup done');
  }
}

// Simulate readJson
function readJson(file) {
  const noFollow = constants.O_NOFOLLOW;
  const nonBlock = constants.O_NONBLOCK;
  console.error('readJson file:', file);
  console.error('O_NOFOLLOW:', noFollow, 'type:', typeof noFollow);
  console.error('O_NONBLOCK:', nonBlock, 'type:', typeof nonBlock);
  
  if (
    (!Number.isInteger(noFollow) || noFollow === 0) ||
    (!Number.isInteger(nonBlock) || nonBlock === 0)
  ) {
    console.log('  Passed the "is integer or zero" test');
  } else {
    console.log('  Failed - both must be integers or zero');
  }
  
  const fd = openSync(file, constants.O_RDONLY | noFollow | nonBlock);
  console.log('  FD opened for read:', fd);
  
  try {
    const info = fstatSync(fd);
    console.log('  Fstat:', info.size, 'bytes, isFile:', info.isFile());
    
    const buffer = Buffer.alloc(info.size);
    const bytes = readSync(fd, buffer, 0, info.size, 0);
    console.log('  Read chunk:', bytes, 'bytes');
    
    const result = JSON.parse(buffer.toString('utf8'));
    console.log('  Parsed JSON:', result);
    return result;
  } catch (e) {
    console.log('  Read error:', e.message, '| errno:', e.errno);
    throw e;
  }
}

// Setup
console.log('=== Setup ===');
if (existsSync(root)) mkdirSync(root, { recursive: true });

const lock = join(directoryOf(root), '.supervisor-lock');
console.log('Lock directory:', lock);

// Create lock directory
console.log('\n=== Creating lock directory ===');
try {
  mkdirSync(lock, { mode: 0o700 });
  console.log('Lock dir created');
} catch (e) {
  if (e.code === 'EEXIST') console.log('Lock dir exists');
}

// Write owner.json using durableWrite pattern
console.log('\n=== Writing owner.json ===');
const ownerPath = join(lock, 'owner.json');
const ownerToken = 'abc-123-token';
const ownerPayload = JSON.stringify({
  pid: process.pid,
  hostname: 'test',
  uid: process.getuid?.() ?? null,
  token: ownerToken,
  createdAt: new Date().toISOString(),
}, null, 2) + '\n';

const fd1 = openSync(ownerPath, 'wx', 0o600);
console.log('FD1 opened:', fd1);
writeFileSync(fd1, ownerPayload);
closeSync(fd1);
console.log('Owner written, size:', ownerPayload.length);

// Now read it back using readJson pattern
console.log('\n=== Reading owner.json ===');
try {
  const owner = readJson(join(lock, 'owner.json'));
  console.log('Owner token matches:', owner.token === ownerToken);
} catch (e) {
  console.log('Owner read error:', e.message);
  console.log('Stack:', e.stack);
}
