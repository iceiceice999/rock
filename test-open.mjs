import { openSync, fstatSync, closeSync, readSync, constants } from 'node:fs';
import { Buffer } from 'node:buffer';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Check what's actually there
const root = 'C:\\Users\\Administrator\\AppData\\Local\\Temp';
console.log('Root exists:', existsSync(root));
const dirs = readdirSync(root);
console.log('Dirs:', dirs);

// Find the test file
dirs.forEach(d => {
  if (d.includes('test')) {
    const full = join(root, d);
    const info = statSync(full);
    console.log(`  ${d}: ${info.isFile() ? 'file' : 'dir'} (${info.size} bytes)`);
  }
});

// Now write with 'w' flag (like durableWrite) - write exclusive
const path = join(root, 'test-owner.json');
const payload = '{\n  "test": true,\n  "name": "owner"\n}\n';

console.log('\n=== Writing with "w" flag ===');
const fd1 = openSync(path, 'w', 0o600);
// 'w' writes exclusively - simpler than 'wx' on Windows
// EEXIST means file existed but mode didn't match exactly
try {
  // writeFileSync takes the FD, so we need to write to it
  const buf = Buffer.from(payload, 'utf8');
  const bytes = readSync(fd1, buf, 0, buf.length, 0);
  console.log('Bytes written:', bytes, '(expected:', buf.length, ')');
  closeSync(fd1);
  console.log('Written with w, closed FD1');
} catch (e) {
  console.log('Write error:', e.message, '| errno:', e.errno, '| code:', e.code);
}

// Now read with O_RDONLY mode (0 | undefined | undefined)
const noFollow = constants.O_NOFOLLOW; // undefined on Windows
const nonBlock = constants.O_NONBLOCK; // undefined on Windows

console.log('\n=== Reading with O_RDONLY mode ===');
console.log('Mode value:', constants.O_RDONLY, '|', noFollow, '|', nonBlock, '=', constants.O_RDONLY | noFollow | nonBlock);
const fd2 = openSync(path, constants.O_RDONLY | noFollow | nonBlock);
try {
  const info2 = fstatSync(fd2);
  console.log('Fstat (read):', info2.size, 'bytes, isFile:', info2.isFile());
  
  const buffer = Buffer.alloc(64 * 1024);
  const bytesToRead = Math.min(buffer.length, 100); // MAX_BYTES + 1 - size
  const bytesRead = readSync(
    fd2,
    buffer,
    0,
    bytesToRead,
    0,
  );
  console.log('Bytes read:', bytesRead);
  console.log('Content:', buffer.slice(0, bytesRead).toString('utf8'));
  closeSync(fd2);
  console.log('Read successful!');
} catch (e) {
  console.log('Read error:', e.message, e.stack);
}