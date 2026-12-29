import { openSync, writeFileSync, closeSync, readSync, constants, fstatSync } from 'node:fs';
import { join } from 'node:path';

const root = 'C:/Users/Administrator/AppData/Local/Temp/simple-test';
const path = join(root, 'test.txt');

// Open with 'wx' flag and 0o600 mode (like durableWrite)
const fd = openSync(path, 'wx', 0o600);
console.log('FD opened:', fd);

const payload = '{\n  "test": true\n}\n';
console.log('Payload length:', Buffer.byteLength(payload));

// WriteFileSync takes the FD directly
writeFileSync(fd, payload);
console.log('Written via writeFileSync');

const info = fstatSync(fd);
console.log('After write, fstat:', info.size, 'bytes, isFile:', info.isFile());

closeSync(fd);
console.log('Closed FD');

// Now read with O_RDONLY | undefined | undefined
const noFollow = constants.O_NOFOLLOW;
const nonBlock = constants.O_NONBLOCK;
const mode = constants.O_RDONLY | noFollow | nonBlock;
console.log('\n=== Reading with O_RDONLY mode ===');
console.log('Mode:', mode, '| noFollow:', noFollow, '| nonBlock:', nonBlock);

const fd2 = openSync(path, mode);
const info2 = fstatSync(fd2);
console.log('Fstat (read):', info2.size, 'bytes, isFile:', info2.isFile());

const buffer = Buffer.alloc(64 * 1024);
const bytesToRead = Math.min(buffer.length, 100);
const bytes = readSync(fd2, buffer, 0, bytesToRead, 0);
console.log('Bytes read:', bytes);
console.log('Content:', buffer.slice(0, bytes).toString('utf8'));

closeSync(fd2);
console.log('Read successful!');