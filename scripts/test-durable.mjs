// Test arrow param with durableWrite object
import { openSync } from 'node:fs';

function outer(callback) {
  callback();
}

outer(() => {
  console.log('Inside arrow block');
  durableWrite('owner.json', {
    pid: process.pid,
    token: 'test-token',
  }, 'w');
  console.log('After durableWrite');
});

console.log('After outer');

function durableWrite(path, data, flag = 'a') {
  const fd = openSync(path, flag);
  const content = JSON.stringify(data);
  fd.write(Buffer.from(content, 'utf8'));
  fd.close();
}
