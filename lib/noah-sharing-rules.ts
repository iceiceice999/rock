export type SharingRules = {
  version: 1;
  idleSeconds: number;
  phone: {
    onBattery: {
      enabled: boolean;
      startPercent: number;
      stopPercent: number;
      maxSessionMinutes: number;
      workers: number;
    };
    onPower: { maxSessionMinutes: number; workers: number };
    stopInLowPowerMode: boolean;
    resumeAfterCoolMinutes: number;
  };
  computer: {
    onBattery: { enabled: boolean };
    onPower: { keepAwakeWithLidClosed: boolean; workersFraction: number };
    helperHeartbeatSeconds: number;
  };
  network: { unmeteredOnly: boolean };
  invite: {
    maxPerDayWhenOn: number;
    minDaysBetweenWhenOff: number;
    delaySecondsAfterLeaving: number;
    skipIfSharedMinutesToday: number;
    pauseAfterIgnored: number;
    pauseDays: number;
  };
  apps: {
    ios: { min: string };
    android: { min: string };
    mac: { min: string };
    windows: { min: string };
  };
};

const DEFAULT_RULES: SharingRules = {
  version: 1,
  idleSeconds: 180,
  phone: {
    onBattery: { enabled: true, startPercent: 50, stopPercent: 40, maxSessionMinutes: 30, workers: 1 },
    onPower: { maxSessionMinutes: 0, workers: 2 },
    stopInLowPowerMode: true,
    resumeAfterCoolMinutes: 5,
  },
  computer: {
    onBattery: { enabled: false },
    onPower: { keepAwakeWithLidClosed: true, workersFraction: 0.5 },
    helperHeartbeatSeconds: 30,
  },
  network: { unmeteredOnly: true },
  invite: {
    maxPerDayWhenOn: 1,
    minDaysBetweenWhenOff: 7,
    delaySecondsAfterLeaving: 60,
    skipIfSharedMinutesToday: 10,
    pauseAfterIgnored: 3,
    pauseDays: 7,
  },
  apps: {
    ios: { min: '0.1.0' },
    android: { min: '0.1.0' },
    mac: { min: '0.1.0' },
    windows: { min: '0.1.0' },
  },
};

type Fields = Record<string, unknown>;
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;

function fields(value: unknown, keys: readonly string[]): Fields | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const object = value as Fields;
  return Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key))
    ? object
    : null;
}

function finiteInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function version(value: unknown): value is string {
  return typeof value === 'string' && VERSION_PATTERN.test(value);
}

function clamp(value: number, lower: number, upper: number) {
  return Math.min(upper, Math.max(lower, value));
}

function copyRules(rules: SharingRules): SharingRules {
  return {
    version: rules.version,
    idleSeconds: rules.idleSeconds,
    phone: {
      onBattery: { ...rules.phone.onBattery },
      onPower: { ...rules.phone.onPower },
      stopInLowPowerMode: rules.phone.stopInLowPowerMode,
      resumeAfterCoolMinutes: rules.phone.resumeAfterCoolMinutes,
    },
    computer: {
      onBattery: { ...rules.computer.onBattery },
      onPower: { ...rules.computer.onPower },
      helperHeartbeatSeconds: rules.computer.helperHeartbeatSeconds,
    },
    network: { ...rules.network },
    invite: { ...rules.invite },
    apps: {
      ios: { ...rules.apps.ios },
      android: { ...rules.apps.android },
      mac: { ...rules.apps.mac },
      windows: { ...rules.apps.windows },
    },
  };
}

/** Return the bounded, typed rules. Invalid shape falls back to the candidate defaults. */
export function parseSharingRules(value: unknown): SharingRules {
  const root = fields(value, ['version', 'idleSeconds', 'phone', 'computer', 'network', 'invite', 'apps']);
  if (!root || root.version !== 1 || !finiteInteger(root.idleSeconds)) return copyRules(DEFAULT_RULES);

  const phone = fields(root.phone, ['onBattery', 'onPower', 'stopInLowPowerMode', 'resumeAfterCoolMinutes']);
  const phoneBattery = phone && fields(phone.onBattery, ['enabled', 'startPercent', 'stopPercent', 'maxSessionMinutes', 'workers']);
  const phonePower = phone && fields(phone.onPower, ['maxSessionMinutes', 'workers']);
  const computer = fields(root.computer, ['onBattery', 'onPower', 'helperHeartbeatSeconds']);
  const computerBattery = computer && fields(computer.onBattery, ['enabled']);
  const computerPower = computer && fields(computer.onPower, ['keepAwakeWithLidClosed', 'workersFraction']);
  const network = fields(root.network, ['unmeteredOnly']);
  const invite = fields(root.invite, [
    'maxPerDayWhenOn', 'minDaysBetweenWhenOff', 'delaySecondsAfterLeaving',
    'skipIfSharedMinutesToday', 'pauseAfterIgnored', 'pauseDays',
  ]);
  const apps = fields(root.apps, ['ios', 'android', 'mac', 'windows']);
  const ios = apps && fields(apps.ios, ['min']);
  const android = apps && fields(apps.android, ['min']);
  const mac = apps && fields(apps.mac, ['min']);
  const windows = apps && fields(apps.windows, ['min']);

  if (!phone || !phoneBattery || !phonePower || !computer || !computerBattery || !computerPower || !network || !invite || !apps || !ios || !android || !mac || !windows ||
      typeof phoneBattery.enabled !== 'boolean' || !finiteInteger(phoneBattery.startPercent) || !finiteInteger(phoneBattery.stopPercent) ||
      !finiteInteger(phoneBattery.maxSessionMinutes) || !finiteInteger(phoneBattery.workers) ||
      !finiteInteger(phonePower.maxSessionMinutes) || !finiteInteger(phonePower.workers) ||
      typeof phone.stopInLowPowerMode !== 'boolean' || !finiteInteger(phone.resumeAfterCoolMinutes) ||
      typeof computerBattery.enabled !== 'boolean' || typeof computerPower.keepAwakeWithLidClosed !== 'boolean' ||
      !finiteNumber(computerPower.workersFraction) || !finiteInteger(computer.helperHeartbeatSeconds) ||
      typeof network.unmeteredOnly !== 'boolean' ||
      !finiteInteger(invite.maxPerDayWhenOn) || !finiteInteger(invite.minDaysBetweenWhenOff) || !finiteInteger(invite.delaySecondsAfterLeaving) ||
      !finiteInteger(invite.skipIfSharedMinutesToday) || !finiteInteger(invite.pauseAfterIgnored) || !finiteInteger(invite.pauseDays) ||
      !version(ios.min) || !version(android.min) || !version(mac.min) || !version(windows.min))
    return copyRules(DEFAULT_RULES);

  const startPercent = clamp(phoneBattery.startPercent, 30, 100);
  return {
    version: 1,
    idleSeconds: clamp(root.idleSeconds, 60, 3600),
    phone: {
      onBattery: {
        enabled: phoneBattery.enabled,
        startPercent,
        stopPercent: clamp(phoneBattery.stopPercent, 20, startPercent - 5),
        maxSessionMinutes: clamp(phoneBattery.maxSessionMinutes, 0, 720),
        workers: clamp(phoneBattery.workers, 1, 4),
      },
      onPower: {
        maxSessionMinutes: clamp(phonePower.maxSessionMinutes, 0, 720),
        workers: clamp(phonePower.workers, 1, 4),
      },
      stopInLowPowerMode: phone.stopInLowPowerMode,
      resumeAfterCoolMinutes: clamp(phone.resumeAfterCoolMinutes, 1, 60),
    },
    computer: {
      onBattery: { enabled: computerBattery.enabled },
      onPower: {
        keepAwakeWithLidClosed: computerPower.keepAwakeWithLidClosed,
        workersFraction: clamp(computerPower.workersFraction, 0.1, 0.75),
      },
      helperHeartbeatSeconds: clamp(computer.helperHeartbeatSeconds, 10, 120),
    },
    network: { unmeteredOnly: network.unmeteredOnly },
    invite: {
      maxPerDayWhenOn: clamp(invite.maxPerDayWhenOn, 0, 3),
      minDaysBetweenWhenOff: clamp(invite.minDaysBetweenWhenOff, 1, 90),
      delaySecondsAfterLeaving: clamp(invite.delaySecondsAfterLeaving, 10, 600),
      skipIfSharedMinutesToday: invite.skipIfSharedMinutesToday,
      pauseAfterIgnored: invite.pauseAfterIgnored,
      pauseDays: invite.pauseDays,
    },
    apps: {
      ios: { min: ios.min },
      android: { min: android.min },
      mac: { min: mac.min },
      windows: { min: windows.min },
    },
  };
}

/** Check the exact three-component numeric version shape used by app minimums. */
export function isSharingVersion(value: unknown): value is string {
  return version(value);
}

/** Compare two three-component numeric versions, returning -1, 0 or 1. */
export function compareVersion(a: string, b: string): -1 | 0 | 1 {
  if (!version(a) || !version(b)) throw new TypeError('版は0.1.0の形で指定してください。');
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (left[i] < right[i]) return -1;
    if (left[i] > right[i]) return 1;
  }
  return 0;
}
