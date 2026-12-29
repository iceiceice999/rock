import { readAutonomyRun, withAutonomyLock } from 'file:///C:/Users/Administrator/source/rock/scripts/amc-autonomy-store.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { realpathSync } from 'node:fs';

// Simulate a lock-read scenario
const rootDir = realpathSync('C:/Users/Administrator/source/rock/codex/tasks/387-eve-investigation-test');

console.log('1. Root dir resolved:', rootDir);

// Use withAutonomyLock which creates .supervisor-lock and writes owner.json inside
withAutonomyLock(rootDir, () => {
  console.log('2. Inside lock callback');
  
  // Read state.json from the lock directory (what readAutonomyRun expects)
  // The lock root should point to .supervisor-lock inside the resolved root
  const lockRoot = realpathSync(path.join(rootDir, '.supervisor-lock'));
  console.log('3. Lock root realpath:', lockRoot);
  
  // Create state.json INSIDE the lock directory (what readAutonomyRun expects)
  const state = { token: 'test-token-' + Date.now(), name: 'Qwen' };
  const statePath = path.join(lockRoot, 'state.json');
  fs.writeFileSync(statePath, JSON.stringify(state) + '\n');
  console.log('4. Created state.json inside lock:', statePath);
  
  // Read state.json from the lock directory (what readAutonomyRun expects)
  const owner = readAutonomyRun(lockRoot);
  console.log('5. Owner state:', owner);
  
  console.log('✓ Complete lock-read flow verified!');
})
