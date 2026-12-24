import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectMiiLidar, summarizeMiiDepth } from '../lib/mii-lidar.ts';
import { createWorkJob } from '../lib/workflow.ts';

function packet(type, seq, atUs, payload) {
  const bytes = Buffer.alloc(24 + payload.length);
  bytes.set([0xa5, 0x5a, type, 1]);
  bytes.writeUInt32LE(seq, 4);
  bytes.writeBigUInt64LE(BigInt(atUs), 8);
  bytes.writeUInt32LE(payload.length, 16);
  bytes.set(payload, 20);
  bytes.writeUInt32LE(crc32(bytes.subarray(0, -4)), bytes.length - 4);
  return bytes;
}

function frame(seq = 41, atUs = 990, count = 7, width = 54) {
  const payload = Buffer.alloc(12 + 14842, 0xcc);
  payload.writeUInt32LE(count);
  payload.writeUInt16LE(width, 4);
  payload.writeUInt16LE(42, 6);
  payload.writeUInt32LE(14842, 8);
  return packet(0x20, seq, atUs, payload);
}
function imu(seq = 40, atUs = 1000, count = 12, temp = 24) {
  const payload = Buffer.alloc(32);
  payload.writeUInt32LE(count);
  [1, 2, -1000, 0.5, 4, 6, temp].forEach((x, i) => payload.writeFloatLE(x, i * 4 + 4));
  return packet(0x10, seq, atUs, payload);
}
const info = packet(1, 2, 42, Buffer.from('serial=private-serial'));
const calib = packet(0x21, 4, 41, Buffer.alloc(2332, 0xdd));
const recording = Buffer.concat([info, calib, imu(), frame()]);

void test('official viewer prelude, separate sensor clocks and fragmented USB edges feed a local Work draft', () => {
  const bytes = Buffer.concat([info, calib, Buffer.from([0, 0xa5, 0x5a, 0, 0]), imu(), frame(), imu(42, 1020, 13).subarray(0, 22)]);
  const report = inspectMiiLidar(bytes);
  assert.deepEqual([report.frameCount, report.imuCount, report.firstUs, report.lastUs], [1, 1, 990, 1000]);
  assert.deepEqual(report.imu.accelMg, [1, 2, -1000]);
  assert.deepEqual(report.imu.gyroMdps, [0.5, 4, 6]);
  assert.deepEqual([report.leadingBytes, report.trailingBytes], [5, 22]);
  assert.equal(report.lastFrame.depth, null);
  assert.equal(report.hardwareAccepted, false);
  assert.equal(report.executionAuthorized, false);
  assert.doesNotMatch(JSON.stringify(report), /private-serial|\braw\b|Buffer/);
  const job = createWorkJob({ ...report.draft, id: '6e113689-c29b-48f8-9fb0-16f431d2eb6f' }, '2026-12-22T05:00:00.000Z');
  assert.equal(job.templateId, 'mii-sensor-observation');
  assert.match(job.plan.objective, /距離は未変換/);
  assert.deepEqual(job.plan.approvalGates, []);
});

void test('the optional transform gets only validated recording data, ignores invalid depth zones and never guesses millimetres', () => {
  const xyzc = new Float32Array(54 * 42 * 4), status = new Uint32Array(54 * 42);
  [100, 500, 300, 200, NaN, Infinity, -1].forEach((z, i) => xyzc[4 * i + 2] = z);
  status[1] = 1;
  const depth = inspectMiiLidar(recording, (cal, raw) => {
    assert.deepEqual([cal.length, cal[0], raw.length, raw[0]], [2332, 0xdd, 14842, 0xcc]);
    return summarizeMiiDepth(xyzc, status);
  });
  assert.deepEqual(depth.lastFrame.depth, {
    validZones: 3, minMm: 100, medianMm: 200, maxMm: 300,
    sensorTilesMm: [200, null, null, null, null, null, null, null, null],
  });
  assert.match(depth.draft.plan.objective, /200 mm/);
  assert.throws(() => summarizeMiiDepth(xyzc.slice(1), status), /DEPTH_SHAPE/);
  assert.throws(() => summarizeMiiDepth(xyzc, status.fill(1)), /DEPTH_EMPTY/);
  assert.throws(() => inspectMiiLidar(frame(), () => assert.fail()), /CALIBRATION_REQUIRED/);
});

void test('the 3 by 3 sensor view keeps empty zones unknown, including at image boundaries', () => {
  const xyzc = new Float32Array(54 * 42 * 4);
  for (const [i, z] of [[17, 101], [18, 102], [53, 103], [54 * 14, 104], [54 * 42 - 1, 109]]) {
    xyzc[i * 4 + 2] = z;
  }
  assert.deepEqual(summarizeMiiDepth(xyzc, new Uint32Array(54 * 42)).sensorTilesMm,
    [101, 102, 103, 104, null, null, null, null, 109]);
});

void test('rejects malformed, corrupt, stale and mixed sessions before transformation', () => {
  const corrupt = frame();
  corrupt[32] ^= 1;
  const version = frame();
  version[3] = 2;
  const oversize = frame();
  oversize.writeUInt32LE(16385, 16);
  for (const [input, reason] of [
    [Buffer.alloc(0), /SIZE/], [version, /HEADER/], [oversize, /BOUNDS/], [corrupt, /CRC/],
    [recording.subarray(0, -1), /TRUNCATED/], [imu(), /NO_FRAME/], [imu(1, 2, 3, NaN), /IMU_VALUE/],
    [frame(1, 2, 3, 42), /FRAME_SHAPE/], [Buffer.concat([recording, calib]), /CALIBRATION/],
    [Buffer.concat([recording, frame(43, 1040, 8)]), /SEQUENCE_GAP/],
    [Buffer.concat([recording, frame(42, 980, 8)]), /FRAME_ORDER/],
    [Buffer.concat([recording, frame(42, 1040, 7)]), /FRAME_ORDER/],
    [Buffer.concat([recording, imu(42, 900, 13)]), /IMU_ORDER/],
    [Buffer.concat([recording, packet(0xfe, 42, 1200, Buffer.alloc(0))]), /PACKET_TYPE/],
  ]) assert.throws(() => inspectMiiLidar(input, () => assert.fail()), reason);
});

void test('the local CLI reads viewer binaries, refuses unverified modules and prints no draft on errors', t => {
  const dir = mkdtempSync(join(tmpdir(), 'mii-lidar-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const file = join(dir, 'session.bin');
  writeFileSync(file, recording);
  const run = (...args) => spawnSync(process.execPath, ['--experimental-strip-types', 'scripts/mii-lidar.mjs', file, ...args], {encoding:'utf8'});
  const ok = run();
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout), inspectMiiLidar(recording));
  const bad = run(file);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /MII_ST_MODULE/);
  assert.equal(bad.stdout, '');
});

void test('even depth counts average both central samples for a tile and the full field', () => {
  const xyzc = new Float32Array(4 * 54 * 42);
  xyzc[2] = 900;
  xyzc[6] = 100;
  const summary = summarizeMiiDepth(xyzc, new Uint32Array(54 * 42));
  assert.equal(summary.medianMm, 500);
  assert.equal(summary.sensorTilesMm[0], 500);
  assert.equal(summary.sensorTilesMm[1], null);
});
