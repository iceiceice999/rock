export const MII_SENSOR_TEMPLATE = 'mii-sensor-observation';
export const MII_CAPTURE_SCHEMA = 'rockstaros.mii-esp32s3-temperature/1';
export const MII_CAPTURE_LIMIT = 1024;

export type MiiSensorCapture = { schema: typeof MII_CAPTURE_SCHEMA; observedAt: string; samples: number[] };

export function parseMiiSensorCapture(text: string): MiiSensorCapture {
  if (text.length > MII_CAPTURE_LIMIT) throw new Error('測定ファイルが大きすぎます。');
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || !('schema' in value) || value.schema !== MII_CAPTURE_SCHEMA ||
      !('observedAt' in value) || typeof value.observedAt !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.observedAt) ||
      !('samples' in value) || !Array.isArray(value.samples) || value.samples.length !== 8 ||
      value.samples.some(sample => !Number.isInteger(sample) || sample < 0 || sample > 255)) {
    throw new Error('mii の測定ファイルの形式を確認してください。');
  }
  const observedAt = new Date(value.observedAt);
  if (!Number.isFinite(observedAt.getTime()) || observedAt.toISOString() !== value.observedAt) {
    throw new Error('測定時刻の形式を確認してください。');
  }
  return { schema: MII_CAPTURE_SCHEMA, observedAt: value.observedAt, samples: [...value.samples] };
}

export function miiSensorObjective(instruction: string, capture: MiiSensorCapture): string {
  return [
    instruction.trim(),
    '',
    'ESP32-S3 内蔵温度センサー（未校正の ADC 値）',
    `取得時刻 UTC ${capture.observedAt}`,
    `ADC ${capture.samples.join(', ')}`,
  ].join('\n');
}

export function miiSensorJobId(value: unknown): string | null {
  return typeof value === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(value) ? value : null;
}

export function miiSensorJobHref(id: string) {
  return '/noah/activity?' + new URLSearchParams({ miiJob: id });
}
