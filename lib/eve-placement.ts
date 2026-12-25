import type { EveDevicePresence } from './eve-device-sync.ts';
import { LEGACY_PIXEL_PROFILE, parseDeviceProfile, type RockstarDeviceProfile } from './rockstar-device-profile.ts';

export type EvePlacementAgent = {
  id: string;
  sha256: string;
  modelId: string;
  keepOnDevice: boolean;
};

export type EvePlacementDevice = Pick<EveDevicePresence, 'deviceId' | 'phase' | 'agents' | 'preparedModels' | 'updatedAt'> & {
  profile?: RockstarDeviceProfile;
  /** Device rows are owner-scoped by eveDeviceSyncStore; a false value is an optional trust fence for callers. */
  trusted?: boolean;
};

export type EvePlacement =
  | { place: 'device'; deviceId: string }
  | { place: 'cloud' }
  | { place: 'none'; reason: string };

function readyFor(device: EvePlacementDevice, agent: EvePlacementAgent, now: number) {
  const profile = device.profile === undefined ? LEGACY_PIXEL_PROFILE : parseDeviceProfile(device.profile);
  return profile !== null && profile.connection !== 'relay' && device.trusted !== false &&
    device.phase === 'ready' && Number.isFinite(device.updatedAt) &&
    Number.isFinite(now) && now >= device.updatedAt && now - device.updatedAt <= 30_000 &&
    device.preparedModels.includes(agent.modelId) &&
    device.agents.some(candidate => candidate.id === agent.id && candidate.sha256 === agent.sha256 && candidate.modelId === agent.modelId);
}

/** Select a current, owner-scoped execution location without dispatching work or charging. */
export function chooseEvePlacement({
  requesterDeviceId,
  devices,
  agent,
  allowCloud,
  now = Date.now(),
}: {
  requesterDeviceId: string;
  devices: readonly EvePlacementDevice[];
  agent: EvePlacementAgent;
  /** 本人がクラウドを選んだ時だけ true。既定の値や、端末の遅さを理由に true にしない（W-eve-local-llm-1）。 */
  allowCloud: boolean;
  now?: number;
}): EvePlacement {
  const requester = devices.find(device => device.deviceId === requesterDeviceId);
  if (requester && readyFor(requester, agent, now)) return { place: 'device', deviceId: requester.deviceId };

  const other = devices
    .filter(device => device.deviceId !== requesterDeviceId && readyFor(device, agent, now))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.deviceId.localeCompare(b.deviceId));
  if (other[0]) return { place: 'device', deviceId: other[0].deviceId };
  if (allowCloud && !agent.keepOnDevice) return { place: 'cloud' };
  return {
    place: 'none',
    reason: agent.keepOnDevice ? 'この担当は端末の外へ出さない設定です。' : '端末の準備ができていません。',
  };
}
