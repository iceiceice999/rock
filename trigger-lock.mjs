import { recoverLocalSupervisorLock, withAutonomyLock } from './scripts/amc-autonomy-store.mjs';

const root = 'C:\\Users\\Administrator\\AppData\\Local\\Temp\\test-root';
const lock = 'C:\\Users\\Administrator\\AppData\\Local\\Temp\\test-root\\.supervisor-lock';

console.log('=== Step 1: Create lock ===');
await withAutonomyLock(root, async () => {
  console.log('Lock acquired');
  // Write a state file
  const statePath = 'C:\\Users\\Administrator\\AppData\\Local\\Temp\\test-root\\state.json';
  const payload = '{\n  "revision": 1,\n  "value": "test"\n}\n';
  const fs = await import('node:fs');
  fs.openSync(statePath, 'wx', 0o600);
  fs.writeFileSync(fs.openSync(statePath, 'wx', 0o600), payload);
  console.log('State written');
});

console.log('\n=== Step 2: Read back state ===');
try {
  const state = recoverLocalSupervisorLock(root, state => {
    console.log('State callback received root:', state);
  });
  console.log('Lock recovered, owner:', state.hostname, state.pid);
} catch (e) {
  console.log('Error:', e.message);
  console.log('Stack:', e.stack);
}
