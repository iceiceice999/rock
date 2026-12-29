import { withAutonomyLock } from './amc-autonomy-store.mjs';

const dir = 'C:\\Users\\Administrator\\AppData\\Local\\Temp\\test-lock-123';
console.log('Creating lock for:', dir);

withAutonomyLock(dir, (result) => {
  console.log('Result:', result);
}).catch(err => {
  console.log('Error:', err.message);
  console.log('Stack:', err.stack);
});
