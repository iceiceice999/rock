import { withAutonomyLock } from './amc-autonomy-store.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const testDir = join(__dirname, 'C', 'test-lock-debug');

console.log('Test dir:', testDir);
console.log('Creating lock structure...');

withAutonomyLock(testDir, (result) => {
  console.log('Got result:', result);
}).catch(err => {
  console.log('Caught error:', err.message);
  console.log('Stack:', err.stack);
});
