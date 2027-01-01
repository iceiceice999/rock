import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceAdapter, getDeviceCapabilities } from './device.mjs';

function fakeWindow() {
  const listeners = new Map();
  return {
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    removeEventListener(type, handler) {
      listeners.get(type)?.delete(handler);
    },
    dispatch(type, value = {}) {
      for (const handler of listeners.get(type) || []) handler(value);
    },
    count(type) {
      return (listeners.get(type) || new Set()).size;
    },
  };
}

function makeMotionType() {
  return {
    permission: 'default',
    requests: 0,
    async requestPermission() {
      this.requests += 1;
      this.permission = 'granted';
      return this.permission;
    },
  };
}

function makeNotificationType() {
  const sent = [];
  function FakeNotification(title, options) {
    sent.push({ title, options });
  }
  FakeNotification.permission = 'default';
  FakeNotification.requests = 0;
  FakeNotification.sent = sent;
  FakeNotification.requestPermission = async () => {
    FakeNotification.requests += 1;
    FakeNotification.permission = 'granted';
    return 'granted';
  };
  return FakeNotification;
}

function baseEnvironment() {
  return {
    window: fakeWindow(),
    DeviceMotionEvent: makeMotionType(),
    Notification: makeNotificationType(),
    navigator: {},
    setInterval,
    clearInterval,
  };
}

test('capabilities are safe and location is never part of the adapter', () => {
  const env = { window: {}, navigator: {} };
  const capabilities = getDeviceCapabilities({ env });
  assert.equal(capabilities.webBluetooth, false);
  assert.equal(capabilities.motion, false);
  assert.equal(capabilities.notifications, false);
  assert.equal(capabilities.geolocation, false);
});

test('three no-signal events produce one warning and a good signal resets it', async () => {
  const events = [];
  const adapter = createDeviceAdapter({ env: baseEnvironment(), onEvent: (event) => events.push(event) });
  const first = adapter.ingest({ eventId: 'ns-1', kind: 'no_signal', source: 'fixture' });
  const second = adapter.ingest({ eventId: 'ns-2', kind: 'no_signal', source: 'fixture' });
  const third = adapter.ingest({ eventId: 'ns-3', kind: 'no_signal', source: 'fixture' });
  assert.equal(first.warning, false);
  assert.equal(second.warning, false);
  assert.equal(third.warning, true);
  assert.equal(adapter.ingest({ eventId: 'ns-3', kind: 'no_signal', source: 'fixture' }).duplicate, true);
  assert.equal(adapter.ingest({ eventId: 'signal-1', kind: 'heartbeat', source: 'fixture' }).streak, 0);
  assert.equal(adapter.ingest({ eventId: 'ns-4', kind: 'no_signal', source: 'fixture' }).warning, false);
  assert.equal(events.filter((event) => event.warning).length, 1);
  await adapter.destroy();
});

test('iPhone motion requires explicit permission, emits only local safe events, and cleans up', async () => {
  const env = baseEnvironment();
  let now = 1_000;
  const emitted = [];
  const adapter = createDeviceAdapter({
    env,
    now: () => now,
    noSignalAfterMs: 10,
    noSignalCheckMs: 10,
    onEvent: (event) => emitted.push(event),
  });

  assert.deepEqual(adapter.startMotion(), { started: false, reason: 'motion_permission_required', permission: 'unknown' });
  const permission = await adapter.requestMotionPermission();
  assert.equal(permission.granted, true);
  assert.equal(env.DeviceMotionEvent.requests, 1);
  assert.equal(adapter.startMotion().started, true);
  env.window.dispatch('devicemotion', { acceleration: { x: 1, y: 0, z: 0 } });
  assert.equal(emitted.at(-1).kind, 'motion');
  assert.equal(Object.hasOwn(emitted.at(-1), 'location'), false);

  // A missing sensor stream is a communication observation, not an absence/danger claim.
  now += 10;
  adapter.checkNoSignal();
  now += 10;
  adapter.checkNoSignal();
  now += 10;
  const results = adapter.checkNoSignal();
  assert.equal(results.at(-1).warning, true);
  assert.equal(emitted.at(-1).kind, 'no_signal');
  assert.match('センサー通信なし（人の不在や危険は判定していません）', /人の不在や危険は判定していません/);
  assert.equal(env.window.count('devicemotion'), 1);
  adapter.stopMotion();
  assert.equal(env.window.count('devicemotion'), 0);
  await adapter.destroy();
});

test('notification permission is explicit and no notification is sent before it', async () => {
  const env = baseEnvironment();
  const adapter = createDeviceAdapter({ env });
  assert.deepEqual(adapter.notify({ id: 'n1', body: '未許可' }), { sent: false, reason: 'notification_permission_required' });
  assert.equal(env.Notification.sent.length, 0);
  const permission = await adapter.requestNotificationPermission();
  assert.equal(permission.granted, true);
  const sent = adapter.notify({ id: 'n1', title: 'mii見守り', body: '通信なし' });
  assert.equal(sent.sent, true);
  assert.equal(sent.local, true);
  assert.equal(env.Notification.sent.length, 1);
  await adapter.destroy();
});

function makeBluetoothFixture() {
  const listeners = new Map();
  const characteristic = {
    value: new DataView(new Uint8Array([1]).buffer),
    started: 0,
    stopped: 0,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    removeEventListener(type, handler) {
      if (listeners.get(type) === handler) listeners.delete(type);
    },
    async startNotifications() { this.started += 1; },
    async stopNotifications() { this.stopped += 1; },
    dispatch() { listeners.get('characteristicvaluechanged')?.({ target: characteristic }); },
  };
  const deviceListeners = new Map();
  const device = {
    gatt: {
      connected: true,
      async connect() {
        return { getPrimaryService: async () => ({ getCharacteristic: async () => characteristic }) };
      },
      disconnect() { this.connected = false; },
    },
    addEventListener(type, handler) { deviceListeners.set(type, handler); },
    removeEventListener(type, handler) { if (deviceListeners.get(type) === handler) deviceListeners.delete(type); },
    disconnect() { deviceListeners.get('gattserverdisconnected')?.(); },
  };
  const bluetooth = {
    calls: [],
    async requestDevice(options) { this.calls.push(options); return device; },
  };
  return { characteristic, device, bluetooth };
}

test('Bluetooth chooser and connection are explicit and cleaned up', async () => {
  const env = baseEnvironment();
  const fixture = makeBluetoothFixture();
  env.navigator.bluetooth = fixture.bluetooth;
  const events = [];
  const adapter = createDeviceAdapter({ env, onEvent: (event) => events.push(event) });

  const blocked = await adapter.requestBluetooth();
  assert.equal(blocked.reason, 'bluetooth_filters_required');
  assert.equal(fixture.bluetooth.calls.length, 0);
  const chosen = await adapter.requestBluetooth({ filters: [{ services: ['service-1'] }] });
  assert.equal(chosen.granted, true);
  assert.deepEqual(fixture.bluetooth.calls[0].filters, [{ services: ['service-1'] }]);
  const connected = await adapter.connectBluetooth(chosen.device, { service: 'service-1', characteristic: 'characteristic-1' });
  assert.equal(connected.connected, true);
  assert.equal(fixture.characteristic.started, 1);
  fixture.characteristic.dispatch();
  assert.equal(events.at(-1).kind, 'signal_ok');
  await adapter.disconnectBluetooth();
  assert.equal(fixture.characteristic.stopped, 1);
  await adapter.destroy();
});

test('destroy removes motion and timer resources', async () => {
  const env = baseEnvironment();
  let intervalCount = 0;
  let clearedCount = 0;
  env.setInterval = () => { intervalCount += 1; return 'timer'; };
  env.clearInterval = () => { clearedCount += 1; };
  const adapter = createDeviceAdapter({ env, noSignalAfterMs: 10 });
  await adapter.requestMotionPermission();
  adapter.startMotion();
  assert.equal(intervalCount, 1);
  await adapter.destroy();
  assert.equal(clearedCount, 1);
  assert.equal(adapter.status().destroyed, true);
  assert.equal(adapter.ingest({ kind: 'heartbeat' }).accepted, false);
});
