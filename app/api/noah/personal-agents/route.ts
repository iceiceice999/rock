import { env } from 'cloudflare:workers';
import { createNoahAskService } from '@/lib/noah-ask';
import { noahIntakeDependencies } from '@/lib/noah-intake-server';
import { database, requestUser } from '@/lib/fund-store';
import { createNoahPersonalAgentsApi } from '@/lib/noah-personal-agents';
import { noahCloudRuntime } from '@/lib/noah-cloud-api';
import { NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT, noahCloudDigest } from '@/lib/noah-cloud-contract';
import { noahProfileStore } from '@/lib/noah-profile-server';
import { eveShelfServer } from '@/lib/eve-shelf-server';
import { eveNeedTypeTrialOpen, eveOneTapConfigFor } from '@/lib/eve-one-tap-server';
import { eveBuildRecorder } from '@/lib/eve-build-record-server';
import { eveAgentRecordsPort } from '@/lib/eve-agent-records';
import { noahHandConnected, noahHandsOpenFor } from '@/lib/noah-hands-server';

async function handle(request: Request) {
  const config = env as unknown as { NOAH_CLOUD_URL?: string; NOAH_CLOUD_KEY?: string };
  return createNoahPersonalAgentsApi({
    authenticate: requestUser,
    db: database(),
    readMcpAsk: async (owner, id) => (await createNoahAskService(noahIntakeDependencies()).get(owner, id)).body,
    authorizeBuild: async owner => noahProfileStore().authorize(owner, NOAH_EVE_HERMES_PROJECT, 'run',
      await noahCloudDigest(JSON.stringify(NOAH_CLOUD_PROFILES.hermes)), true),
    runtime: noahCloudRuntime({ url: config.NOAH_CLOUD_URL, key: config.NOAH_CLOUD_KEY, timeoutMs: 55000 }),
    shelf: eveShelfServer().choose,
    // Eve の精度の記録（作業票 295）。EVE_BUILD_RECORD が閉なら undefined。
    buildRecord: eveBuildRecorder(),
    handsOpen: noahHandsOpenFor,
    handConnected: noahHandConnected,
    oneTapOpen: (await eveOneTapConfigFor(() => request)).open,
    typeTrialOpen: eveNeedTypeTrialOpen(),
    // 自分の Agent の名義と成績を受け取る口（W-company-role-5）。EVE_BUILD_RESULTS が閉なら undefined。
    records: eveAgentRecordsPort(env as unknown as Record<string, string | undefined>, database()),
  })(request);
}
export const GET = handle;
export const POST = handle;
