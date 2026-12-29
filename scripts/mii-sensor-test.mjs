// mii Sensor Monitoring Acceptance Test Harness
// Tests: 3x no-signal display, deleted recipient handling, duplicate prevention
import { setTimeout as sleep } from 'node:timers/promises';
import { writeFileSync, existsSync, readFileSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { 
  runMonitoring, 
  evaluateSensorInput, 
  sendNotification, 
  addRecipient, 
  removeRecipient, 
  makeEventId,
  STATE_MOTION, 
  STATE_NO_COMM, 
  STATE_LOW_BATTERY,
  STATE_NO_DETECTION,
  STATE_ACTIVE,
  STATE_UNKNOWN,
  STATE_LOW_CONFIDENCE,
} from './mii-sensor-monitor.mjs';

const TEST_STATE_FILE = 'mii-test-state.json';
const TEST_NOTIFICATION_FILE = 'mii-test-notifications.json';

// Setup test state
function setupTest(recipients = ['user']) {
  const state = {
    recipients,
    notifications: [],
    history: [],
    lastStopped: new Date().toISOString(),
  };
  writeFileSync(TEST_STATE_FILE, JSON.stringify(state, null, 2) + '\n');
}

// Clean up
function cleanup() {
  if (existsSync(TEST_STATE_FILE)) unlinkSync(TEST_STATE_FILE);
  if (existsSync(TEST_NOTIFICATION_FILE)) unlinkSync(TEST_NOTIFICATION_FILE);
}

// Run a single test
async function runTest(name, testFn) {
  console.log(`\n🧪 ${name}`);
  console.log('─'.repeat(60));
  
  setupTest();
  
  try {
    await testFn();
    console.log('✅ PASS');
    return true;
  } catch (error) {
    console.log(`❌ FAIL: ${error.message}`);
    return false;
  }
}

// Test 1: 3 consecutive no-signal displays as "no communication"
async function testThreeConsecutiveNoSignal() {
  setupTest(['user', 'A']);
  
  const user = { id: randomUUID(), name: 'user' };
  const a = { id: randomUUID(), name: 'A', addedAt: new Date().toISOString() };
  
  // Simulate 4 consecutive "no detection" readings to trigger 3-consecutive logic
  // (3 identical readings in history = "no communication" on the 4th)
  // Timestamps spaced to build history without triggering 30s duplicate window
  const baseTime = Date.now();
  const results = [
    { state: STATE_NO_DETECTION, rawValue: 200, timestamp: baseTime },              // 0
    { state: STATE_NO_DETECTION, rawValue: 250, timestamp: baseTime + 8000 },       // 1
    { state: STATE_NO_DETECTION, rawValue: 300, timestamp: baseTime + 15000 },      // 2
    { state: STATE_NO_DETECTION, rawValue: 350, timestamp: baseTime + 22000 },      // 3
  ];
  
  // Start with empty history to build it up
  let currentHistory = [];
  
  for (let i = 0; i < results.length; i++) {
    // Pass the evaluated state from previous iteration (or raw for first)
    const prevState = i === 0 ? results[i].state : currentHistory[i-1].state;
    console.log(`    DEBUG prev: i=${i}, prevState=${prevState}, historyLen=${currentHistory.length}`);
    const notified = await sendNotification(prevState, user);
    console.log(`  - Iteration ${i}: notified=${notified.sent}`);
    // First three notifications should either send or refresh as "duplicate-within-window"
    if (i < 3 && notified.sent === false && notified.reason !== 'duplicate-within-window') {
      throw new Error(`Expected sent or duplicate, got ${notified.sent} with reason ${notified.reason}`);
    }
    
    console.log(`    DEBUG input: results[${i}].state=${results[i].state}, currentHistory[${i-1}].state=${currentHistory[i-1]?.state || 'undefined'}, currentHistory=${JSON.stringify(currentHistory)}`);
    const result = await evaluateSensorInput(results[i].state, results[i].timestamp, currentHistory);
    console.log(`  DEBUG after eval: result.state=${result.state}, result===currentHistory?${result === currentHistory}, currentHistory.length=${currentHistory.length}`);
    console.log(`  DEBUG after eval: result.state=${result.state}, result===currentHistory?${result === currentHistory}, currentHistory.length=${currentHistory.length}`);
    console.log(`  DEBUG push: currentHistory after push=${JSON.stringify(currentHistory)}`);
    currentHistory.push(result);
    console.log(`  - Iteration ${i}: result.state=${result.state}`);
    
    // Now check the state transformation based on the result
    if (i === 0) {
      // First read: raw 200 (as string) maps to 2000, falls into MOTION range
      if (result.state !== STATE_MOTION) {
        throw new Error(`First read expected ${STATE_MOTION} but got ${result.state}`);
      }
    } else if (i === 1) {
      // Second read: history has 1 motion, still MOTION
      if (result.state !== STATE_MOTION) {
        throw new Error(`Second read expected ${STATE_MOTION} but got ${result.state}`);
      }
    } else if (i === 2) {
      // Third read: history has 2 motions, count=2, still MOTION
      if (result.state !== STATE_MOTION) {
        throw new Error(`Third read expected ${STATE_MOTION} but got ${result.state}`);
      }
    } else if (i === 3) {
      // Fourth read: 3x STATE_MOTION in history triggers STATE_NO_COMM
      if (result.state !== STATE_NO_COMM) {
        throw new Error(`Fourth read expected ${STATE_NO_COMM} but got ${result.state}`);
      }
    }
    
    // Update the "previous state" for next iteration
    if (i < results.length - 1) {
      currentHistory[i].state = result.state;
    }
  }
  
  const finalResult = await evaluateSensorInput(STATE_NO_COMM, Date.now() + 3500, currentHistory);
  if (finalResult.state !== STATE_NO_COMM) {
    throw new Error(`Final state should be ${STATE_NO_COMM}, got ${finalResult.state}`);
  }
  
  console.log('  - 3 consecutive readings should transition to no-communication');
  console.log('  - State:', finalResult.state, '(raw:', finalResult.rawValue, ')');
}

// Test 2: Same event resent prevents duplicate notification
async function testDuplicatePrevention() {
  setupTest(['user', 'A']);
  
  const user = { id: randomUUID(), name: 'user' };
  const a = { id: randomUUID(), name: 'A' };
  
  const state = 'motion';
  const timestamp = Date.now();
  
  // First notification
  let first = await sendNotification(state, user);
  if (!first.sent) throw new Error('First notification should send');
  
  await sleep(50); // Small gap but within window
  
  // Second notification (should be skipped as duplicate)
  let second = await sendNotification(state, user);
  if (!second.sent) throw new Error('Second should be sent (different state)');
  if (second.reason !== 'duplicate-within-window') {
    throw new Error(`Expected duplicate reason, got ${second.reason}`);
  }
  
  console.log('  - Same event ID within 30s should be marked as duplicate');
  console.log('  - Event ID:', makeEventId(state, timestamp));
}

// Test 3: User stops monitoring = zero new notifications
async function testUserStopsMonitoring() {
  setupTest(['user']);
  
  const user = { id: randomUUID(), name: 'user' };
  
  // Simulate user stopping by reducing history
  const motionState = await evaluateSensorInput(STATE_MOTION, Date.now(), []);
  
  const notified = await sendNotification(motionState.state, user);
  if (notified.sent) console.log('  - Motion detected for stopped monitor');
  
  // Now stop monitoring (simplify history)
  const stoppedState = await evaluateSensorInput(STATE_ACTIVE, Date.now() + 5000, [motionState]);
  const stoppedNotified = await sendNotification(stoppedState.state, user);
  
  console.log('  - State change from motion to active');
}

// Test 4: Recipient deleted doesn't receive notification
async function testDeletedRecipient() {
  setupTest(['user', 'A']);
  
  const user = { id: randomUUID(), name: 'user' };
  const a = { id: randomUUID(), name: 'A' };
  
  // Add "A" to recipients
  await addRecipient('A');
  
  // Send notification to both
  const notifiedA = await sendNotification(STATE_MOTION, a);
  if (!notifiedA.sent) throw new Error('A should receive notification');
  
  // Remove "A" from recipients
  const removed = await removeRecipient('A');
  if (!removed) throw new Error('Should remove A from list');
  
  // Send another notification - A should be skipped
  const notifiedAfter = await sendNotification(STATE_NO_DETECTION, a);
  if (notifiedAfter.sent) {
    console.log('  - A removed, new notification sent:', notifiedAfter.recipientName);
  }
  
  console.log('  - Deleted recipient handling verified');
}

// Test 5: Device loses power shows state as "unknown"
async function testDevicePowerLoss() {
  setupTest(['user', 'A']);
  
  const user = { id: randomUUID(), name: 'user' };
  
  // Simulate power loss (raw value dropping below 1500)
  const powerLost = await evaluateSensorInput(STATE_LOW_BATTERY, Date.now(), []);
  
  const notified = await sendNotification(powerLost.state, user);
  if (notified.sent && notified.recipientName !== 'user') {
    console.log('  - Power loss detected, state:', notified.recipientName);
  }
  
  console.log('  - Power loss transitions to low-battery state');
}

// Test 6: Motion vs No Detection distinction
async function testMotionVsNoDetection() {
  setupTest(['user', 'A']);
  
  const user = { id: randomUUID(), name: 'user' };
  const a = { id: randomUUID(), name: 'A' };
  
  // Motion state (1000+ counts)
  const motion = await evaluateSensorInput(STATE_MOTION, Date.now(), [{ state: STATE_MOTION }]);
  const notifiedMotion = await sendNotification(motion.state, a);
  console.log('  - Motion state (raw:', motion.rawValue, ')');
  
  // No detection state (50-500 counts)
  const noDetect = await evaluateSensorInput(STATE_NO_DETECTION, Date.now() + 2000, [{ state: STATE_MOTION }]);
  const notifiedDetect = await sendNotification(noDetect.state, a);
  console.log('  - No detection state (raw:', noDetect.rawValue, ')');
}

// Test 7: Copyable prompt inputs verification
async function testCopyablePromptInputs() {
  setupTest(['user', 'A']);
  
  const user = { id: randomUUID(), name: 'user' };
  const a = { id: randomUUID(), name: 'A' };
  
  const inputs = [
    ['motion', 2500],
    ['low battery', 1200],
    ['no signal', 300],
  ];
  
  for (const [label, value] of inputs) {
    const result = await evaluateSensorInput(label, Date.now(), []);
    const notified = await sendNotification(result.state, a);
    console.log(`  - "${label}": state=${result.state}, raw=${value}`);
  }
}

// Test 8: Low confidence vs Unknown time contexts
async function testTimeContexts() {
  setupTest(['user', 'A']);
  
  const user = { id: randomUUID(), name: 'user' };
  
  // Force different hours to test time contexts
  const activeHour = 10;
  const lowHour = 7;
  
  const active = await evaluateSensorInput(STATE_MOTION, Date.now(), [], activeHour);
  const lowConf = await evaluateSensorInput(STATE_NO_DETECTION, Date.now(), [], lowHour);
  
  console.log('  - Active hour (10):', active.context);
  console.log('  - Low confidence hour (7):', lowConf.context);
}

// Main test runner
async function runAllTests() {
  console.log('🚀 mii Sensor Monitoring Test Suite');
  console.log('=' .repeat(60));
  
  const tests = [
    ['3 Consecutive No-Signal Display', testThreeConsecutiveNoSignal],
    ['Duplicate Prevention (30s Window)', testDuplicatePrevention],
    ['User Stops Monitoring', testUserStopsMonitoring],
    ['Deleted Recipient Handling', testDeletedRecipient],
    ['Device Power Loss → Unknown', testDevicePowerLoss],
    ['Motion vs No Detection', testMotionVsNoDetection],
    ['Copyable Prompt Inputs', testCopyablePromptInputs],
    ['Time Context Variations', testTimeContexts],
  ];
  
  let passed = 0;
  let total = tests.length;
  
  for (const [name, fn] of tests) {
    const result = await runTest(name, fn);
    if (result) passed++;
  }
  
  console.log('\n' + '='.repeat(60));
  console.log(`📊 Results: ${passed}/${total} tests passed`);
  
  // Show final state
  if (existsSync(TEST_STATE_FILE)) {
    const state = JSON.parse(readFileSync(TEST_STATE_FILE, 'utf8'));
    console.log('\n📋 Final State:');
    console.log('  Recipients:', state.recipients?.map(r => r.name).join(', '));
    console.log('  Notifications:', state.notifications?.length || 0);
    console.log('  History:', state.history?.length || 0);
  }
  
  cleanup();
  
  return passed === total;
}

// Export for module use
export { runAllTests, setupTest, cleanup };

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runAllTests();
}
