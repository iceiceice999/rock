import { openSync, fstatSync, closeSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { constants } from 'node:fs';

const root = 'C:\\Users\\Administrator\\AppData\\Local\\Temp\\test-root';
const lock = join(root, '.supervisor-lock');
const owner = join(lock, 'owner.json');

console.log('Root exists:', existsSync(root));
console.log('Lock exists:', existsSync(lock));
console.log('Owner exists:', existsSync(owner));

// Check with openSync directly
const fd = openSync(owner, constants.O_RDONLY);
try {
  const info = fstatSync(fd);
  console.log('Fstat:', info.isFile(), 'Size:', info.size);
  
  // Read the whole thing
  const buffer = Buffer.alloc(64 * 1024);
  const bytesRead = openSync(owner, constants.O_RDONLY).then(fd2 => {
    const info2 = fstatSync(fd2);
    console.log('Second fstat:', info2.isFile(), 'Size:', info2.size);
    closeSync(fd2);
  });
} finally {
  closeSync(fd);
}
