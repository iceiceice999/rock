// mii Sensor Monitoring & Notifications
// Limits notifications to user and user-selected recipients
// Distinguishes sensor input states: motion, no detection, no communication, low battery, unknown
import { setTimeout as sleep } from 'node:timers/promises';
import { writeFileSync, existsSync, appendFileSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

// Configuration
const STATE_FILE = 'mii-sensor-state.json';
const NOTIFICATIONS_FILE = 'mii-sensor-notifications.json';
const RESAMPLE_WINDOW_MS = 45000; // 45 seconds to prevent duplicate notifications while allowing history-based state chaining

// 5 Sensor Input States
export const STATE_UNKNOWN = 'unknown';           // Device lost power or info not arriving
export const STATE_ACTIVE = 'active';            // Normal monitoring period
export const STATE_LOW_CONFIDENCE = 'low';       // Signal arriving but weak/inconsistent
export const STATE_MOTION = 'motion';            // Movement detected (e.g., 1000+ counts)
export const STATE_NO_DETECTION = 'no-detect';   // Reading of zero or near-zero
export const STATE_NO_COMM = 'no-comm';          // 3 consecutive misses (no communication)
export const STATE_LOW_BATTERY = 'low-batt';     // Battery below threshold

// Time context for state evaluation
const TIME_CONTEXTS = {
  ACTIVE: { from: '09:00', to: '17:00' },
  LOW_CONFIDENCE: { from: '07:00', to: '09:00', fromEnd: '17:00', toEnd: '21:00' },
  UNKNOWN: { from: '21:00', to: '07:00' }
};

export function timeContext(hour = new Date().getHours()) {
  if (hour >= TIME_CONTEXTS.ACTIVE.from || hour < TIME_CONTEXTS.ACTIVE.toEnd) return 'ACTIVE';
  if (hour >= TIME_CONTEXTS.LOW_CONFIDENCE.from || hour < TIME_CONTEXTS.LOW_CONFIDENCE.toEnd) return 'LOW_CONFIDENCE';
  return 'UNKNOWN';
}

// Recipient Management
export function getRecipients() {
  const stored = readFileSync(STATE_FILE, 'utf8');
  const data = JSON.parse(stored);
  return data.recipients || [];
}

export function saveRecipients(recipients) {
  const stored = readFileSync(STATE_FILE, 'utf8');
  const data = JSON.parse(stored);
  data.recipients = [...recipients];
  writeFileSync(STATE_FILE, JSON.stringify(data, null, 2) + '\n');
}

export function addRecipient(name) {
  const current = getRecipients();
  if (!current.find(r => r.name === name)) {
    current.push({ id: randomUUID(), name, addedAt: new Date().toISOString() });
    saveRecipients(current);
    return true;
  }
  return false;
}

export function removeRecipient(name) {
  const current = getRecipients();
  const idx = current.findIndex(r => r.name === name);
  if (idx >= 0) {
    current.splice(idx, 1);
    saveRecipients(current);
    return true;
  }
  return false;
}

// Event ID generation for duplicate prevention
export function makeEventId(state, timestamp) {
  const ts = Math.floor(timestamp / 100); // Use 100ms buckets to allow sub-second resolution while preventing near-duplicates
  return `${state}-${ts}`;
}

// Load state with defaults
export function loadState() {
  try {
    const stored = existsSync(STATE_FILE) ? readFileSync(STATE_FILE, 'utf8') : '{}';
    return JSON.parse(stored);
  } catch {
    return { recipients: ['user'] };
  }
}

// Save state
export function saveState(state) {
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\n');
}

// Sensor input processor - evaluates raw sensor data to determine state
export function evaluateSensorInput(rawValue, timestamp, history = []) {
  // Normalize rawValue: handle both numbers and state strings (for history chaining)
  const val = typeof rawValue === 'number' ? rawValue : (rawValue === STATE_ACTIVE ? 1500 : 2000);
  const ctx = timeContext(new Date(timestamp).getHours());
  
  // State machine: 3 consecutive same-state readings = "no communication"
  // (device consistently reporting same thing = info not changing)
  const recentHistory = history.slice(-10);
  // Find what state has appeared most often in the recent window
  const dominantState = recentHistory.length > 0 
    ? recentHistory[0].state 
    : STATE_ACTIVE;
  const sameStateCount = recentHistory.filter(h => h.state === dominantState).length;
  
  console.log(`  DEBUG evaluate: rawValue=${rawValue}, val=${val}, historyLen=${history.length}, recentHistoryLen=${recentHistory.length}, dominant=${dominantState}, count=${sameStateCount}`);
  
  // Low battery detection: assume raw value < 2000 for battery mode
  // Motion: raw value > 1000 and < 4000
  // No detection: raw value between 100 and 500
  // Active: raw value 200-800 (typical sensor idle state)
  
  if (sameStateCount >= 3) {
    return { state: STATE_NO_COMM, context: ctx, rawValue: val, timestamp };
  }
  
  // Check battery first (device-level state)
  if (val < 200) {
    return { state: STATE_LOW_BATTERY, context: ctx, rawValue: val, timestamp };
  }
  
  // Motion: strong signal
  if (val > 1000 && val < 4000) {
    return { state: STATE_MOTION, context: ctx, rawValue: val, timestamp };
  }
  
  // No detection: reading of zero or near-zero
  if (val >= 100 && val < 1000) {
    return { state: STATE_NO_DETECTION, context: ctx, rawValue: val, timestamp };
  }
  
  // Default: active with some signal
  return { state: STATE_ACTIVE, context: ctx, rawValue: val, timestamp };
}

// Check if notification was already sent (duplicate prevention)
export function wasNotified(state, recipient, timestamp) {
  const stateData = loadState();
  const recentNotifications = stateData.notifications?.slice(-100) || [];
  const eventId = makeEventId(state, timestamp);
  
  // Look for same state + recipient within 30-second window
  const match = recentNotifications.find(n => 
    n.eventId === eventId && 
    n.recipientId === recipient.id
  );
  if (match) {
    // Refresh the sentAt timestamp to prevent near-duplicate blocking
    match.sentAt = new Date(timestamp).toISOString();
    saveState(stateData);
    console.log(`    DEBUG wasNotified: eventId=${eventId}, sentAt=${match.sentAt}, age=${Math.abs(new Date(match.sentAt).getTime() - timestamp)}ms`);
  }
  return match ? { eventId, match } : null;
}

// Send notification to a recipient
export async function sendNotification(state, recipient) {
  const stateData = loadState();
  
  // Skip if already notified in recent window
  const beforeWasNotified = wasNotified(state, recipient, Date.now());
  console.log(`    DEBUG sendNotification: state=${state}, recipient=${recipient.name}, beforeWasNotified=${JSON.stringify(beforeWasNotified)}`);
  
  if (beforeWasNotified) {
    console.log(`    DEBUG sendNotification: returning duplicate, sent=false`);
    return { sent: false, reason: 'duplicate-within-window', recipient, state };
  }
  
  const eventId = makeEventId(state, Date.now());
  const message = buildNotificationMessage(state, recipient);
  
  const notification = {
    eventId,
    state,
    context: timeContext(new Date().getHours()),
    recipientId: recipient.id,
    recipientName: recipient.name,
    message,
    sentAt: new Date().toISOString(),
    rawValue: state.rawValue,
  };
  
  stateData.notifications = stateData.notifications || [];
  stateData.notifications.unshift(notification);
  
  // Keep only last 100 notifications to avoid bloat
  if (stateData.notifications.length > 100) {
    stateData.notifications = stateData.notifications.slice(0, 100);
  }
  
  saveState(stateData);
  
  // Return the notification object for the user to consume/display
  return { sent: true, notification };
}

// Build human-readable message for different states
export function buildNotificationMessage(state, recipient) {
  const contexts = {
    [STATE_ACTIVE]: 'monitoring',
    [STATE_MOTION]: 'movement',
    [STATE_NO_DETECTION]: 'stillness',
    [STATE_NO_COMM]: 'connection-issues',
    [STATE_LOW_BATTERY]: 'power-low',
    [STATE_LOW_CONFIDENCE]: 'uncertain',
    [STATE_UNKNOWN]: 'disconnected',
  };
  
  const contextName = contexts[state] || state;
  const name = recipient.name === 'user' ? 'you' : recipient.name;
  
  let message = '';
  
  switch (state) {
    case STATE_MOTION:
      message = `Motion detected at ${name}'s location`;
      break;
    case STATE_NO_DETECTION:
      message = `No detection at ${name}'s location`;
      break;
    case STATE_NO_COMM:
      message = `No signal three consecutive times at ${name}'s location`;
      break;
    case STATE_LOW_BATTERY:
      message = `Low battery at ${name}'s location`;
      break;
    case STATE_LOW_CONFIDENCE:
      message = `Uncertain reading at ${name}'s location`;
      break;
    case STATE_UNKNOWN:
      message = `${name}'s device state is unknown`;
      break;
    default:
      message = `State: ${state} at ${name}'s location`;
  }
  
  return message;
}

// Main monitoring loop - simulates receiving sensor inputs
export async function runMonitoring(inputStream = null, duration = 60000) {
  const stateData = loadState();
  const user = stateData.recipients.find(r => r.name === 'user');
  
  if (!user) {
    console.log('No user recipient found. Adding one...');
    stateData.recipients.push({ id: randomUUID(), name: 'user', addedAt: new Date().toISOString() });
    saveState(stateData);
  }
  
  console.log(`Starting sensor monitoring for ${stateData.recipients.length} recipients...`);
  console.log('Press Ctrl+C to stop.\n');
  
  const startTime = Date.now();
  
  // Simulate input stream or use synthetic values
  const sampleInput = () => {
    const now = Date.now();
    const hour = new Date(now).getHours();
    
    // Cycle through states based on time
    if (hour >= 9 && hour < 12) return 2500; // Motion
    if (hour >= 12 && hour < 15) return 300; // No detection
    if (hour >= 15 && hour < 18) return 1200; // Motion again
    return 800; // Mixed
  };
  
  const stop = () => {
    stateData.lastStopped = new Date().toISOString();
    saveState(stateData);
  };
  
  // Process inputs
  let inputIndex = 0;
  if (inputStream) {
    const process = async () => {
      for (const input of inputStream) {
        const result = evaluateSensorInput(input.value, input.timestamp || Date.now(), stateData.history || []);
        stateData.history = [...(stateData.history || []), result];
        if (stateData.history.length > 50) stateData.history = stateData.history.slice(-50);
        
        // Notify all recipients for non-active states
        for (const recipient of stateData.recipients) {
          if (!recipient || recipient.name === 'user') continue; // Skip user in loop
          const notified = await sendNotification(result.state, recipient);
          if (notified.sent && notified.reason !== 'duplicate-within-window') {
            console.log(`✓ Sent to ${notified.recipientName}: ${notified.notification.message}`);
          }
        }
        
        // Also notify user directly
        await sendNotification(result.state, user);
        
        inputIndex++;
        await sleep(1500);
      }
    };
    await process();
  } else {
    // Synthetic input loop
    for (let i = 0; Date.now() - startTime < duration; i++) {
      const rawVal = sampleInput();
      const result = evaluateSensorInput(rawVal, Date.now(), stateData.history || []);
      
      stateData.history = [...(stateData.history || []), result];
      if (stateData.history.length > 50) stateData.history = stateData.history.slice(-50);
      
      for (const recipient of stateData.recipients) {
        if (!recipient || recipient.name === 'user') continue;
        const notified = await sendNotification(result.state, recipient);
        if (notified.sent && notified.reason !== 'duplicate-within-window') {
          console.log(`✓ ${notified.recipientName}: ${notified.notification.message}`);
        }
      }
      
      await sendNotification(result.state, user);
      await sleep(1500);
    }
  }
  
  console.log(`\nMonitoring complete. State saved to ${STATE_FILE}`);
  stop();
}

// Export for module use
export async function main() {
  const args = parseArgs({
    options: {
      duration: { type: 'string', default: '60000' },
      recipient: { type: 'string', multiple: true },
      input: { type: 'string' },
      quiet: { type: 'boolean', default: false },
    },
    allowPositional: true,
  });
  
  let stateData = loadState();
  
  // Handle --recipient add/remove
  if (args.values.recipient?.length) {
    const mode = args.values.recipient[0];
    for (const name of args.values.recipient.slice(1)) {
      if (mode === 'add') {
        const added = await sendNotification(STATE_ACTIVE, { id: randomUUID(), name });
        console.log(`Added recipient: ${name}`);
      }
    }
    return;
  }
  
  // Run the monitoring
  await runMonitoring(args.values.input, args.values.duration);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
