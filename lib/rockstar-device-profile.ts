export const DEVICE_PROFILE_SCHEMA = 'rockstar-device-profile/1' as const;

const CONNECTIONS = ['browser', 'app', 'runner', 'relay'] as const;
const OPERATING_SYSTEMS = ['android', 'ios', 'macos', 'windows', 'linux', 'web', 'other'] as const;
const ACCELERATORS = ['none', 'gpu', 'npu', 'unknown'] as const;
const SCREENS = ['none', 'small', 'phone', 'large', 'spatial'] as const;
const POWER_SOURCES = ['battery', 'mains', 'unknown'] as const;
const BACKGROUND_MODES = ['yes', 'limited', 'no'] as const;

type Connection = typeof CONNECTIONS[number];
type OperatingSystem = typeof OPERATING_SYSTEMS[number];
type Accelerator = typeof ACCELERATORS[number];
type Screen = typeof SCREENS[number];
type PowerSource = typeof POWER_SOURCES[number];
type BackgroundMode = typeof BACKGROUND_MODES[number];

export type RockstarDeviceProfile = {
  schema: typeof DEVICE_PROFILE_SCHEMA;
  connection: Connection;
  os: OperatingSystem;
  hardwareProfile: string | null;
  compute: {
    memoryMiB: number;
    accelerator: Accelerator;
    maxModelBytes: number;
  };
  io: {
    screen: Screen;
    microphone: boolean;
    speaker: boolean;
    camera: boolean;
  };
  power: PowerSource;
  background: BackgroundMode;
  budget: {
    promptBytes: number;
    outputTokens: number;
    planSeconds: number;
    maxTools: number;
  };
};

const LEGACY_PIXEL_PROFILE_VALUE: RockstarDeviceProfile = {
  schema: DEVICE_PROFILE_SCHEMA,
  connection: 'app',
  os: 'android',
  hardwareProfile: null,
  compute: { memoryMiB: 0, accelerator: 'unknown', maxModelBytes: 4 * 1024 * 1024 * 1024 },
  io: { screen: 'phone', microphone: true, speaker: true, camera: true },
  power: 'battery',
  background: 'limited',
  budget: { promptBytes: 2048, outputTokens: 512, planSeconds: 180, maxTools: 2 },
};

/** The profile inferred for an old Pixel report that predates rockstar-device-profile/1. */
export const LEGACY_PIXEL_PROFILE: RockstarDeviceProfile = Object.freeze({
  ...LEGACY_PIXEL_PROFILE_VALUE,
  compute: Object.freeze({ ...LEGACY_PIXEL_PROFILE_VALUE.compute }),
  io: Object.freeze({ ...LEGACY_PIXEL_PROFILE_VALUE.io }),
  budget: Object.freeze({ ...LEGACY_PIXEL_PROFILE_VALUE.budget }),
});

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  const present = Object.keys(value);
  return present.length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function integer(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function oneOf<T extends readonly string[]>(value: unknown, values: T): value is T[number] {
  return typeof value === 'string' && values.includes(value);
}

/** Parse the nine-key device declaration without accepting unknown capabilities or bounds. */
export function parseDeviceProfile(value: unknown): RockstarDeviceProfile | null {
  if (!record(value) || !exactKeys(value, ['schema', 'connection', 'os', 'hardwareProfile', 'compute', 'io', 'power', 'background', 'budget']) ||
      value.schema !== DEVICE_PROFILE_SCHEMA || !oneOf(value.connection, CONNECTIONS) || !oneOf(value.os, OPERATING_SYSTEMS) ||
      !(value.hardwareProfile === null || typeof value.hardwareProfile === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value.hardwareProfile)) ||
      !oneOf(value.power, POWER_SOURCES) || !oneOf(value.background, BACKGROUND_MODES) ||
      !record(value.compute) || !exactKeys(value.compute, ['memoryMiB', 'accelerator', 'maxModelBytes']) ||
      !integer(value.compute.memoryMiB, 0, 1_048_576) || !oneOf(value.compute.accelerator, ACCELERATORS) ||
      !integer(value.compute.maxModelBytes, 0, Number.MAX_SAFE_INTEGER) ||
      !record(value.io) || !exactKeys(value.io, ['screen', 'microphone', 'speaker', 'camera']) || !oneOf(value.io.screen, SCREENS) ||
      typeof value.io.microphone !== 'boolean' || typeof value.io.speaker !== 'boolean' || typeof value.io.camera !== 'boolean' ||
      !record(value.budget) || !exactKeys(value.budget, ['promptBytes', 'outputTokens', 'planSeconds', 'maxTools']) ||
      !integer(value.budget.promptBytes, 0, 65_536) || !integer(value.budget.outputTokens, 0, 8_192) ||
      !integer(value.budget.planSeconds, 0, 3_600) || !integer(value.budget.maxTools, 0, 8)) return null;

  if (value.connection === 'relay' && Object.values(value.budget).some(item => item !== 0)) return null;
  const compute = value.compute as { memoryMiB: number; accelerator: Accelerator; maxModelBytes: number };
  const io = value.io as { screen: Screen; microphone: boolean; speaker: boolean; camera: boolean };
  const budget = value.budget as { promptBytes: number; outputTokens: number; planSeconds: number; maxTools: number };
  return {
    schema: DEVICE_PROFILE_SCHEMA,
    connection: value.connection,
    os: value.os,
    hardwareProfile: value.hardwareProfile,
    compute: { memoryMiB: compute.memoryMiB, accelerator: compute.accelerator, maxModelBytes: compute.maxModelBytes },
    io: { screen: io.screen, microphone: io.microphone, speaker: io.speaker, camera: io.camera },
    power: value.power,
    background: value.background,
    budget: { promptBytes: budget.promptBytes, outputTokens: budget.outputTokens, planSeconds: budget.planSeconds, maxTools: budget.maxTools },
  };
}
