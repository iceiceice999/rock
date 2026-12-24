import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { inspectMiiLidar, MII_LIDAR_LIMIT, summarizeMiiDepth } from '../lib/mii-lidar.ts';

function readBounded(path, limit) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || !stat.size || stat.size > limit) throw Error('MII_INPUT_SIZE');
    const data = Buffer.alloc(stat.size);
    for (let pos = 0; pos < data.length;) {
      const n = readSync(fd, data, pos, data.length - pos, pos);
      if (!n) throw Error('MII_INPUT_CHANGED');
      pos += n;
    }
    if (fstatSync(fd).size !== data.length) throw Error('MII_INPUT_CHANGED');
    return data;
  } finally {
    closeSync(fd);
  }
}

// Optional, local ST sensor module. No imports, network, device access or bundled vendor code.
// RemiFM/USB-LiDAR-VL53L9 @ ba859fc2532783c2bff23a17267c933cf14fe245
// application/src/processing/wasm/vl53l9.wasm and application/wasm/l9_bridge.c
function transform(path, calibration, raw) {
  const wasm = readBounded(path, 85_234);
  if (createHash('sha256').update(wasm).digest('hex') !==
      'fe8f69d294518687c8c76fd1c3f6bc1fc9f96cd21214f90d83e51a04b738cc3d') throw Error('MII_ST_MODULE');
  const st = new WebAssembly.Instance(new WebAssembly.Module(wasm), {}).exports;
  st._initialize();
  // One short-lived instance per CLI invocation. No temporal filter on the last frame.
  const zones = 54 * 42;
  const cal = st.l9_alloc(calibration.length), frame = st.l9_alloc(raw.length);
  const xyzc = st.l9_alloc(16 * zones), status = st.l9_alloc(4 * zones), reflectance = st.l9_alloc(4 * zones);
  if (!cal || !frame || !xyzc || !status || !reflectance) throw Error('MII_ST_MEMORY');
  new Uint8Array(st.memory.buffer, frame, raw.length).set(raw);
  if (st.l9_validate_frame(frame, raw.length) !== 0) throw Error('MII_ST_METADATA');
  new Uint8Array(st.memory.buffer, cal, calibration.length).set(calibration);
  const handle = st.l9_create(cal, calibration.length, 0);
  if (!handle) throw Error('MII_ST_CALIBRATION');
  try {
    if (st.l9_process(handle, frame, raw.length, xyzc, status, reflectance) !== 0) throw Error('MII_ST_PROCESS');
    return summarizeMiiDepth(new Float32Array(st.memory.buffer, xyzc, zones * 4),
      new Uint32Array(st.memory.buffer, status, zones));
  } finally {
    st.l9_destroy(handle);
  }
}

const [recording, modulePath] = process.argv.slice(2);
if (!recording || process.argv.length > 4 || recording === '--help') {
  console.error('node --experimental-strip-types scripts/mii-lidar.mjs session-*.bin [vl53l9.wasm]');
  process.exitCode = recording === '--help' ? 0 : 1;
} else {
  try {
    const data = readBounded(recording, MII_LIDAR_LIMIT);
    const report = inspectMiiLidar(data, modulePath ? (cal, raw) => transform(modulePath, cal, raw) : undefined);
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(/^MII_[A-Z_]+$/.test(error.message) ? error.message : 'MII_RECORDING_READ_FAILED');
    process.exitCode = 1;
  }
}
