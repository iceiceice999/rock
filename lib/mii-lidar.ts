import { crc32 } from 'node:zlib';
import { MII_SENSOR_TEMPLATE } from './mii-sensor-work.ts';

// RemiFM/USB-LiDAR-VL53L9, firmware/app/protocol.h v1. Local recordings only.
export const MII_LIDAR_LIMIT = 32 * 1024 * 1024;
const HEADER = 20, CRC = 4, MAX_PAYLOAD = 16_384;
const WIDTH = 54, HEIGHT = 42, RAW = 14_842, CALIBRATION = 2_332;
const INFO = 0x01, LOG = 0x02, STATUS = 0x03, IMU = 0x10, FRAME = 0x20, CALIB = 0x21;

export function summarizeMiiDepth(xyzc: Float32Array, status: Uint32Array) {
  if (status.length !== WIDTH * HEIGHT || xyzc.length !== 4 * status.length) throw Error('MII_DEPTH_SHAPE');
  const valid: number[] = [];
  // Thirds of the sensor image in row-major order. No mounting or room transform.
  const tiles = Array.from({ length: 9 }, (): number[] => []);
  for (let i = 0; i < status.length; i++) {
    const z = xyzc[i * 4 + 2];
    if (status[i] !== 0 || !Number.isFinite(z) || z <= 0) continue;
    const row = Math.floor(i / (WIDTH * HEIGHT / 3)), col = Math.floor((i % WIDTH) / (WIDTH / 3));
    tiles[3 * row + col].push(z);
    valid.push(z);
  }
  if (!valid.length) throw Error('MII_DEPTH_EMPTY');
  function median(values: number[]) {
    values.sort((a,b) => a-b);
    const midpoint = Math.floor(values.length / 2);
    return values.length % 2 ? values[midpoint] : (values[midpoint-1] + values[midpoint]) / 2;
  }
  const medianMm = median(valid);
  return {
    validZones: valid.length,
    sensorTilesMm: tiles.map(tile => tile.length ? median(tile) : null),
    minMm: valid[0], medianMm, maxMm: valid[valid.length - 1],
  };
}

type DepthReader = (calibration: Uint8Array, raw: Uint8Array) => ReturnType<typeof summarizeMiiDepth>;

/** A replay cannot refresh tracking or imply user consent. No serial number or raw frame is included in the report. */
export function inspectMiiLidar(data: Uint8Array, readDepth?: DepthReader) {
  if (!data.length || data.length > MII_LIDAR_LIMIT) throw Error('MII_SESSION_SIZE');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u32 = (at: number) => view.getUint32(at, true);
  const sync = (at: number) => data[at] === 0xa5 && data[at + 1] === 0x5a;
  const completePacketAt = (at: number) => {
    if (!sync(at) || at + HEADER > data.length || data[at + 3] !== 1) return false;
    const size = u32(at + 16), end = at + HEADER + size;
    return size <= MAX_PAYLOAD && end + CRC <= data.length && crc32(data.subarray(at, end)) === u32(end);
  };
  let calibration: Uint8Array | undefined;
  let firstUs: number | undefined, lastUs = 0, previousSeq: number | undefined;
  let frameCount = 0, imuCount = 0, leadingBytes = 0, trailingBytes = 0;
  let frame: { counter: number; atUs: number; raw: Uint8Array } | undefined;
  let imu: { counter: number; atUs: number; accelMg: number[]; gyroMdps: number[]; tempC: number } | null = null;

  for (let pos = 0; pos < data.length;) {
    // The viewer prepends cached INFO/CALIB, then copies arbitrary USB chunks.
    // Only the recording edges can contain fragments. Never resync inside the stream.
    if (!sync(pos) && calibration && previousSeq === undefined) {
      const start = pos;
      const limit = Math.min(data.length, pos + HEADER + MAX_PAYLOAD + CRC);
      while (pos < limit && !completePacketAt(pos)) pos++;
      if (pos === limit) throw Error('MII_PACKET_HEADER');
      leadingBytes = pos - start;
    }
    if (frame && data.length - pos < HEADER && data[pos] === 0xa5 && (data.length - pos === 1 || sync(pos))) {
      trailingBytes = data.length - pos;
      break;
    }
    if (!sync(pos) || data.length - pos < HEADER || data[pos + 3] !== 1) throw Error('MII_PACKET_HEADER');
    const type = data[pos + 2], length = u32(pos + 16), seq = u32(pos + 4);
    const atUs = u32(pos + 8) + u32(pos + 12) * 2 ** 32;
    const body = pos + HEADER, end = body + length;
    if (length > MAX_PAYLOAD || !Number.isSafeInteger(atUs)) throw Error('MII_PACKET_BOUNDS');
    if (end + CRC > data.length) {
      const partial = (type === FRAME && length === RAW + 12) || (type === IMU && length === 32) ||
        (type === STATUS && length === 36) || type === LOG;
      if (!frame || !partial || previousSeq === undefined || seq !== ((previousSeq + 1) >>> 0)) {
        throw Error('MII_PACKET_TRUNCATED');
      }
      trailingBytes = data.length - pos;
      break;
    }
    if (crc32(data.subarray(pos, end)) !== u32(end)) throw Error('MII_PACKET_CRC');
    if (type === CALIB) {
      if (calibration || previousSeq !== undefined || length !== CALIBRATION) throw Error('MII_CALIBRATION');
      calibration = data.subarray(body, end);
    } else if (type !== INFO || pos !== 0) {
      if (previousSeq !== undefined && seq !== ((previousSeq + 1) >>> 0)) throw Error('MII_SEQUENCE_GAP');
      previousSeq = seq;
      // USB sends small packets ahead of queued frames. Check clocks per sensor.
      firstUs = Math.min(firstUs ?? atUs, atUs);
      lastUs = Math.max(lastUs, atUs);
      if (type === FRAME) {
        if (length !== RAW + 12 || view.getUint16(body + 4, true) !== WIDTH ||
            view.getUint16(body + 6, true) !== HEIGHT || u32(body + 8) !== RAW) throw Error('MII_FRAME_SHAPE');
        if (frame && (atUs <= frame.atUs || u32(body) !== ((frame.counter + 1) >>> 0))) throw Error('MII_FRAME_ORDER');
        frame = { counter: u32(body), atUs, raw: data.subarray(body + 12, end) };
        frameCount++;
      } else if (type === IMU) {
        if (length !== 32) throw Error('MII_IMU_SIZE');
        if (imu && (atUs <= imu.atUs || u32(body) !== ((imu.counter + 1) >>> 0))) throw Error('MII_IMU_ORDER');
        const fields = Array.from({ length: 7 }, (_, i) => view.getFloat32(body + 4 + 4 * i, true));
        if (!fields.every(Number.isFinite)) throw Error('MII_IMU_VALUE');
        imu = { counter: u32(body), atUs, accelMg: fields.slice(0, 3), gyroMdps: fields.slice(3, 6), tempC: fields[6] };
        imuCount++;
      } else if (type === STATUS) {
        if (length !== 36 || data[body + 3] >= 3) throw Error('MII_DEVICE_STATUS');
      } else if (type !== LOG) throw Error('MII_PACKET_TYPE');
    }
    pos = end + CRC;
  }

  if (!frame) throw Error('MII_NO_FRAME');
  if (readDepth && !calibration) throw Error('MII_CALIBRATION_REQUIRED');
  const depth = readDepth && calibration ? readDepth(calibration, frame.raw) : null;
  const objective = [
    'mii の USB-LiDAR-VL53L9 録画を確認（再生試験のみ）',
    `距離計 ${frameCount} 枚、IMU ${imuCount} 件、最終フレームは起動後 ${frame.atUs} µs`,
    `記録の両端で除外した断片は先頭 ${leadingBytes} B、末尾 ${trailingBytes} B`,
    depth ? `最終フレームの有効領域 ${depth.validZones}/2268、奥行きの中央値 ${depth.medianMm} mm` : '距離は未変換',
  ].join('\n');
  return {
    mode: 'recording', hardwareAccepted: false, executionAuthorized: false,
    frameCount, imuCount, firstUs, lastUs, leadingBytes, trailingBytes, imu,
    lastFrame: { counter: frame.counter, atUs: frame.atUs, calibrationPresent: !!calibration, depth },
    draft: {
      templateId: MII_SENSOR_TEMPLATE, title: 'mii の距離計の記録',
      plan: { schemaVersion: 1, objective },
    },
  } as const;
}
