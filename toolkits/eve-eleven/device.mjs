/*
 * Eve 10/11 browser device adapter.
 *
 * This file intentionally has no network, geolocation, service-worker push, or
 * persistence side effects.  The caller explicitly opts in to every browser
 * permission and owns persistence.  It is usable from a browser module and
 * from Node tests by passing an `env` object to createDeviceAdapter().
 *
 * Typical integration:
 *
 *   const device = createDeviceAdapter({
 *     sensorId: 'mii-home',
 *     onEvent: ({ eventId, kind, sensorId, at, warning, streak }) =>
 *       run('10', { action: 'event', eventId, kind, sensorId,
 *                   recipientId: 'owner' }, state, { now: at }),
 *   });
 *   await device.requestMotionPermission(); // from a user gesture on iOS
 *   device.startMotion();
 *
 * `requestBluetooth()` only opens the browser's device chooser when called.
 * It does not scan or connect at module load time.  The Bluetooth decoder is
 * deliberately injectable because sensor payload formats are device-specific.
 */

const VALID_KINDS = new Set([
  'motion',
  'heartbeat',
  'signal_ok',
  'no_signal',
  'low_battery',
  'no_detect',
]);

const SIGNAL_KINDS = new Set(['motion', 'heartbeat', 'signal_ok', 'low_battery', 'no_detect']);

export const DEVICE_ADAPTER_VERSION = '1.0.0';

function objectLike(value) {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

function pickEnvironment(options = {}) {
  const env = objectLike(options.env) ? options.env : globalThis;
  const win = options.window || env.window || env;
  const nav = options.navigator || env.navigator || {};
  const motionType = options.DeviceMotionEvent || env.DeviceMotionEvent || win.DeviceMotionEvent;
  const notificationType = options.Notification || env.Notification || win.Notification;
  const decoder = options.TextDecoder || env.TextDecoder || globalThis.TextDecoder;
  return {
    env,
    win,
    nav,
    motionType,
    notificationType,
    decoder,
    setInterval: options.setInterval || env.setInterval || globalThis.setInterval,
    clearInterval: options.clearInterval || env.clearInterval || globalThis.clearInterval,
  };
}

function clockValue(now) {
  const value = typeof now === 'function' ? now() : Date.now();
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : Date.now();
  const number = Number(value);
  return Number.isFinite(number) ? number : Date.now();
}

function isoAt(milliseconds) {
  return new Date(milliseconds).toISOString();
}

function asPositiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function safePermission(notificationType) {
  if (!notificationType) return 'unsupported';
  const value = notificationType.permission;
  return value === 'granted' || value === 'denied' || value === 'default' ? value : 'default';
}

function hasMethod(value, name) {
  return objectLike(value) && typeof value[name] === 'function';
}

function eventValue(value) {
  return value && value.value ? value.value : value;
}

function decodeBluetoothValue(value, decoder) {
  const data = eventValue(value);
  if (!data) return { kind: 'signal_ok' };

  let bytes;
  try {
    if (data instanceof DataView) {
      bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    } else if (data instanceof ArrayBuffer) {
      bytes = new Uint8Array(data);
    } else if (ArrayBuffer.isView(data)) {
      bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
  } catch {
    bytes = undefined;
  }
  if (!bytes || !bytes.byteLength) return { kind: 'signal_ok' };

  if (typeof decoder === 'function') {
    try {
      const text = new decoder().decode(bytes).trim();
      if (text) {
        try {
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed === 'object') return parsed;
        } catch {
          // A non-JSON payload is still a valid heartbeat.  Do not expose it.
        }
      }
    } catch {
      // Some embedded/browser environments do not expose TextDecoder.
    }
  }
  return { kind: 'signal_ok' };
}

function numeric(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function motionMagnitude(input) {
  const acceleration = input && input.acceleration;
  const rotation = input && input.rotationRate;
  const source = acceleration || rotation;
  if (!source) return 0;
  const x = numeric(source.x);
  const y = numeric(source.y);
  const z = numeric(source.z);
  if (x === null && y === null && z === null) return 0;
  return Math.sqrt((x || 0) ** 2 + (y || 0) ** 2 + (z || 0) ** 2);
}

export function getDeviceCapabilities(options = {}) {
  const root = pickEnvironment(options);
  const bluetooth = root.nav && root.nav.bluetooth;
  const motion = root.motionType;
  const notification = root.notificationType;
  return Object.freeze({
    adapterVersion: DEVICE_ADAPTER_VERSION,
    webBluetooth: hasMethod(bluetooth, 'requestDevice'),
    motion: hasMethod(root.win, 'addEventListener') && !!motion,
    motionPermissionRequired: hasMethod(motion, 'requestPermission'),
    notifications: !!notification,
    notificationPermission: safePermission(notification),
    // Deliberately false: this adapter never requests or reads location.
    geolocation: false,
  });
}

export function createDeviceAdapter(options = {}) {
  const root = pickEnvironment(options);
  const sensorId = String(options.sensorId || 'default');
  const noSignalAfterMs = asPositiveNumber(options.noSignalAfterMs, 30_000);
  const noSignalCheckMs = asPositiveNumber(options.noSignalCheckMs, Math.min(noSignalAfterMs, 5_000));
  const motionThreshold = asPositiveNumber(options.motionThreshold, 0.15);
  const notificationTitle = String(options.notificationTitle || 'mii見守り');
  const now = () => clockValue(options.now);
  const emitHandler = typeof options.onEvent === 'function' ? options.onEvent : null;
  const warningHandler = typeof options.onWarning === 'function' ? options.onWarning : null;
  const decoder = typeof options.decodeBluetooth === 'function' ? options.decodeBluetooth : null;

  const seenEvents = new Set();
  const eventLog = [];
  const trackers = new Map();
  let eventSequence = 0;
  let motionListener = null;
  let bluetoothCharacteristic = null;
  let bluetoothDevice = null;
  let bluetoothListener = null;
  let disconnectListener = null;
  let noSignalTimer = null;
  let motionPermission = root.motionType && hasMethod(root.motionType, 'requestPermission') ? 'unknown' : 'granted';
  let destroyed = false;

  function trackerFor(source) {
    const key = String(source || 'unknown');
    let tracker = trackers.get(key);
    if (!tracker) {
      tracker = { source: key, lastSignalAt: now(), lastNoSignalAt: null, sequence: 0 };
      trackers.set(key, tracker);
    }
    return tracker;
  }

  function startTimerIfNeeded() {
    if (noSignalTimer !== null || trackers.size === 0 || typeof root.setInterval !== 'function') return;
    noSignalTimer = root.setInterval(checkNoSignal, noSignalCheckMs);
  }

  function stopTimerIfUnused() {
    if (trackers.size || noSignalTimer === null) return;
    if (typeof root.clearInterval === 'function') root.clearInterval(noSignalTimer);
    noSignalTimer = null;
  }

  function appendLog(record) {
    eventLog.push(record);
    if (eventLog.length > 100) eventLog.splice(0, eventLog.length - 100);
  }

  function normalizeEvent(input = {}, defaultSource = 'manual') {
    if (!objectLike(input)) return { ok: false, reason: 'event_object_required' };
    const kind = String(input.kind || '');
    if (!VALID_KINDS.has(kind)) return { ok: false, reason: 'invalid_event_kind' };
    const source = String(input.source || defaultSource);
    const id = String(input.eventId || input.id || `${source}:${sensorId}:${now()}:${++eventSequence}`);
    const at = input.at || isoAt(now());
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return { ok: false, reason: 'invalid_event_time' };
    return {
      ok: true,
      event: {
        eventId: id,
        kind,
        sensorId: String(input.sensorId || sensorId),
        source,
        at: date.toISOString(),
      },
    };
  }

  function ingest(input = {}) {
    if (destroyed) return { accepted: false, reason: 'destroyed' };
    const normalized = normalizeEvent(input, input.source || 'manual');
    if (!normalized.ok) return { accepted: false, ...normalized };
    const event = normalized.event;
    if (seenEvents.has(event.eventId)) return { accepted: false, duplicate: true, event };
    seenEvents.add(event.eventId);

    const tracker = trackerFor(event.source);
    const stateKey = event.sensorId;
    const current = trackers.get(`streak:${stateKey}`) || { count: 0, warned: false };
    let streak = current.count;
    let warned = current.warned;
    if (event.kind === 'no_signal') {
      streak += 1;
    } else if (SIGNAL_KINDS.has(event.kind)) {
      streak = 0;
      warned = false;
      tracker.lastSignalAt = now();
      tracker.lastNoSignalAt = null;
    }
    const warning = event.kind === 'no_signal' && streak === 3;
    if (warning) warned = true;
    trackers.set(`streak:${stateKey}`, { count: streak, warned });
    const record = { ...event, streak, warning };
    appendLog(record);

    if (typeof emitHandler === 'function') {
      try { emitHandler(record); } catch { /* caller errors must not break the sensor loop */ }
    }
    if (warning && typeof warningHandler === 'function') {
      try { warningHandler(record); } catch { /* caller errors must not break cleanup */ }
    }
    return { accepted: true, event: record, streak, warning };
  }

  function checkNoSignal() {
    if (destroyed) return [];
    const results = [];
    const at = now();
    for (const [key, tracker] of trackers.entries()) {
      if (key.startsWith('streak:')) continue;
      if (at - tracker.lastSignalAt < noSignalAfterMs) continue;
      if (tracker.lastNoSignalAt !== null && at - tracker.lastNoSignalAt < noSignalAfterMs) continue;
      tracker.lastNoSignalAt = at;
      tracker.sequence += 1;
      results.push(ingest({
        eventId: `${tracker.source}:${sensorId}:no-signal:${tracker.sequence}`,
        kind: 'no_signal',
        sensorId,
        source: tracker.source,
        at: isoAt(at),
      }));
    }
    return results;
  }

  function requestMotionPermission() {
    if (destroyed) return Promise.resolve({ granted: false, permission: 'destroyed' });
    if (!root.motionType) {
      motionPermission = 'unsupported';
      return Promise.resolve({ granted: false, permission: motionPermission });
    }
    if (!hasMethod(root.motionType, 'requestPermission')) {
      motionPermission = 'granted';
      return Promise.resolve({ granted: true, permission: motionPermission, required: false });
    }
    return Promise.resolve()
      .then(() => root.motionType.requestPermission())
      .then((permission) => {
        motionPermission = permission === 'granted' ? 'granted' : 'denied';
        return { granted: motionPermission === 'granted', permission: motionPermission, required: true };
      })
      .catch(() => {
        motionPermission = 'denied';
        return { granted: false, permission: motionPermission, required: true };
      });
  }

  function startMotion() {
    if (destroyed) return { started: false, reason: 'destroyed' };
    if (!hasMethod(root.win, 'addEventListener') || !root.motionType) return { started: false, reason: 'motion_unsupported' };
    if (motionPermission !== 'granted') return { started: false, reason: 'motion_permission_required', permission: motionPermission };
    if (motionListener) return { started: false, reason: 'already_started' };
    const tracker = trackerFor('motion');
    tracker.lastSignalAt = now();
    motionListener = (input) => {
      const magnitude = motionMagnitude(input);
      return ingest({
        kind: magnitude >= motionThreshold ? 'motion' : 'heartbeat',
        source: 'motion',
        sensorId,
      });
    };
    root.win.addEventListener('devicemotion', motionListener, { passive: true });
    startTimerIfNeeded();
    return { started: true, source: 'motion' };
  }

  function stopMotion() {
    if (!motionListener) return { stopped: false, reason: 'not_started' };
    if (hasMethod(root.win, 'removeEventListener')) root.win.removeEventListener('devicemotion', motionListener);
    motionListener = null;
    trackers.delete('motion');
    stopTimerIfUnused();
    return { stopped: true, source: 'motion' };
  }

  async function requestBluetooth(requestOptions = {}) {
    if (destroyed) return { granted: false, reason: 'destroyed' };
    const bluetooth = root.nav && root.nav.bluetooth;
    if (!hasMethod(bluetooth, 'requestDevice')) return { granted: false, reason: 'bluetooth_unsupported' };
    const filters = requestOptions.filters || options.bluetoothFilters;
    const acceptAllDevices = requestOptions.acceptAllDevices === true || options.acceptAllDevices === true;
    if (!acceptAllDevices && (!Array.isArray(filters) || filters.length === 0)) {
      return { granted: false, reason: 'bluetooth_filters_required' };
    }
    const chooser = acceptAllDevices
      ? { acceptAllDevices: true, optionalServices: requestOptions.optionalServices || options.optionalServices || [] }
      : { filters, optionalServices: requestOptions.optionalServices || options.optionalServices || [] };
    try {
      const device = await bluetooth.requestDevice(chooser);
      return { granted: true, device };
    } catch (error) {
      return { granted: false, reason: 'bluetooth_request_failed', error: error && error.name ? String(error.name) : 'unknown' };
    }
  }

  function characteristicEvent(value) {
    const decoded = decoder ? decoder(value) : decodeBluetoothValue(value, root.decoder);
    const candidate = objectLike(decoded) ? decoded : {};
    return ingest({
      eventId: candidate.eventId || candidate.id,
      kind: VALID_KINDS.has(String(candidate.kind || '')) ? String(candidate.kind) : 'signal_ok',
      sensorId: candidate.sensorId || sensorId,
      source: 'bluetooth',
      at: candidate.at || isoAt(now()),
    });
  }

  async function connectBluetooth(device, connectionOptions = {}) {
    if (destroyed) return { connected: false, reason: 'destroyed' };
    if (!device || !device.gatt || !hasMethod(device.gatt, 'connect')) return { connected: false, reason: 'bluetooth_device_required' };
    const service = connectionOptions.service || options.bluetoothService;
    const characteristic = connectionOptions.characteristic || options.bluetoothCharacteristic;
    if (!service || !characteristic) return { connected: false, reason: 'service_and_characteristic_required' };
    try {
      const server = await device.gatt.connect();
      const primary = await server.getPrimaryService(service);
      const char = await primary.getCharacteristic(characteristic);
      bluetoothDevice = device;
      bluetoothCharacteristic = char;
      bluetoothListener = () => characteristicEvent(char);
      if (hasMethod(char, 'addEventListener')) char.addEventListener('characteristicvaluechanged', bluetoothListener);
      else char.oncharacteristicvaluechanged = bluetoothListener;
      if (hasMethod(char, 'startNotifications')) await char.startNotifications();
      disconnectListener = () => ingest({ kind: 'no_signal', source: 'bluetooth', sensorId, eventId: `bluetooth:${sensorId}:disconnect:${now()}` });
      if (hasMethod(device, 'addEventListener')) device.addEventListener('gattserverdisconnected', disconnectListener);
      const tracker = trackerFor('bluetooth');
      tracker.lastSignalAt = now();
      startTimerIfNeeded();
      return { connected: true, device, service: String(service), characteristic: String(characteristic) };
    } catch (error) {
      return { connected: false, reason: 'bluetooth_connect_failed', error: error && error.name ? String(error.name) : 'unknown' };
    }
  }

  async function disconnectBluetooth() {
    const char = bluetoothCharacteristic;
    const device = bluetoothDevice;
    if (char && bluetoothListener) {
      if (hasMethod(char, 'removeEventListener')) char.removeEventListener('characteristicvaluechanged', bluetoothListener);
      else if (char.oncharacteristicvaluechanged === bluetoothListener) char.oncharacteristicvaluechanged = null;
    }
    if (char && hasMethod(char, 'stopNotifications')) {
      try { await char.stopNotifications(); } catch { /* disconnected devices may reject cleanup */ }
    }
    if (device && disconnectListener && hasMethod(device, 'removeEventListener')) device.removeEventListener('gattserverdisconnected', disconnectListener);
    if (device && device.gatt && device.gatt.connected && hasMethod(device.gatt, 'disconnect')) {
      try { device.gatt.disconnect(); } catch { /* cleanup is best effort */ }
    }
    bluetoothCharacteristic = null;
    bluetoothDevice = null;
    bluetoothListener = null;
    disconnectListener = null;
    trackers.delete('bluetooth');
    stopTimerIfUnused();
    return { disconnected: true };
  }

  function notificationPermission() {
    return safePermission(root.notificationType);
  }

  async function requestNotificationPermission() {
    const notification = root.notificationType;
    if (!notification) return { granted: false, permission: 'unsupported' };
    const current = safePermission(notification);
    if (current === 'granted' || current === 'denied') return { granted: current === 'granted', permission: current, requested: false };
    if (!hasMethod(notification, 'requestPermission')) return { granted: false, permission: current, requested: false };
    try {
      const permission = await notification.requestPermission();
      return { granted: permission === 'granted', permission: permission === 'granted' ? 'granted' : 'denied', requested: true };
    } catch {
      return { granted: false, permission: 'denied', requested: true };
    }
  }

  function notify(input = {}) {
    const notification = root.notificationType;
    if (!notification) return { sent: false, reason: 'notifications_unsupported' };
    if (safePermission(notification) !== 'granted') return { sent: false, reason: 'notification_permission_required' };
    const title = String(input.title || notificationTitle);
    const body = String(input.body || '');
    try {
      // This is the local Notification constructor only; no network or push is used.
      new notification(title, { body, tag: input.id ? String(input.id) : undefined, renotify: false });
      return { sent: true, local: true, title, body };
    } catch {
      return { sent: false, reason: 'notification_failed' };
    }
  }

  function snapshot() {
    const streaks = {};
    for (const [key, value] of trackers.entries()) if (key.startsWith('streak:')) streaks[key.slice(7)] = { ...value };
    return {
      version: DEVICE_ADAPTER_VERSION,
      sensorId,
      motionPermission,
      notificationPermission: notificationPermission(),
      streaks,
      events: eventLog.map((item) => ({ ...item })),
    };
  }

  function status() {
    return {
      destroyed,
      motion: !!motionListener,
      bluetooth: !!bluetoothCharacteristic,
      motionPermission,
      notificationPermission: notificationPermission(),
      capabilities: getDeviceCapabilities(options),
    };
  }

  async function destroy() {
    if (destroyed) return { destroyed: true };
    stopMotion();
    await disconnectBluetooth();
    if (noSignalTimer !== null && typeof root.clearInterval === 'function') root.clearInterval(noSignalTimer);
    noSignalTimer = null;
    trackers.clear();
    destroyed = true;
    return { destroyed: true };
  }

  return Object.freeze({
    version: DEVICE_ADAPTER_VERSION,
    capabilities: () => getDeviceCapabilities(options),
    status,
    ingest,
    checkNoSignal,
    requestMotionPermission,
    startMotion,
    stopMotion,
    requestBluetooth,
    connectBluetooth,
    disconnectBluetooth,
    notificationPermission,
    requestNotificationPermission,
    notify,
    snapshot,
    destroy,
  });
}

/**
 * Browser convenience entry point.  It only creates the adapter and exposes
 * it on the supplied target; it never asks for permission or starts a sensor.
 * The Eve page can therefore add its own consent buttons while UI code uses
 * `window.eveDevice.requestMotionPermission()`, `startMotion()`, and so on.
 */
export function attachDeviceAdapter(options = {}) {
  const adapter = createDeviceAdapter(options);
  const target = options.target || (objectLike(globalThis) ? globalThis : null);
  if (target && !options.noGlobal) target.eveDevice = adapter;
  return adapter;
}

export default createDeviceAdapter;
