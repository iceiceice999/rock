/**
 * エンジンの振り分けを、単体で先に出すための薄いラッパー（設計書 docs/noah/engine-router-design-20261219.md の 6 章）。
 * 認証・権限は、既存の /api/llm/select と同じ物をそのまま使う。
 *
 * 入力は工程の並び（または 1 つの依頼を amc で分けた結果）と、その時の棚の候補。
 * 出力は各工程の割り当てと、任意で節約の会計（SavingReport）。
 * この入口では、無検閲・みんなの計算（pool）・オフライン（offline）は付けない。
 * cloud / device / codex-local / claude-search の 4 つの置き場だけで出す。
 *
 * これはコードだけで、まだ配備しない。本番の設定（NOAH_* / EVE_*）は開かない。開くのは本人。
 */
import { env } from 'cloudflare:workers';
import { database } from '@/lib/fund-store';
import { authorizeRemoteAiRequest, RemoteAiGuardError } from '@/lib/remote-ai-guard';
import { missingRockstarServiceScope, rockstarServiceScopeAllowed } from '@/lib/rockstar-service-access';
import type { FreeCloudRuntime } from '@/lib/sky-free-cloud';
import type { LlmRuntimeEnv } from '@/lib/llm-providers';
import { LEGACY_PIXEL_PROFILE, parseDeviceProfile } from '@/lib/rockstar-device-profile';
import { assignEngine, tallySavings, validateStepProfile, type Place, type RouterCandidate, type StepCost } from '@/lib/eve-engine-router';

// この入口が扱う置き場（6 章。pool・offline は付けない）。
const ENTRY_PLACES: readonly Place[] = ['cloud', 'device', 'codex-local', 'claude-search'];

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const db = database();
    const owner = await authorizeRemoteAiRequest(request, 'eve-route-plan', db);
    const runtime = env as unknown as LlmRuntimeEnv & FreeCloudRuntime & { ROCKSTAR_SERVICE_ENTITLEMENTS_REQUIRED?: string };
    if (!(await rockstarServiceScopeAllowed(db, owner, 'rockstaros_access', runtime.ROCKSTAR_SERVICE_ENTITLEMENTS_REQUIRED, env, request)))
      return missingRockstarServiceScope('RockstarOS');

    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 28000) return Response.json({ error: '依頼が長すぎます。' }, { status: 413, headers });
    const value = JSON.parse(raw) as {
      steps?: unknown; candidatesByPlace?: unknown; deviceProfile?: unknown; costRows?: unknown; baselineModel?: unknown;
    };

    if (!Array.isArray(value.steps) || value.steps.length === 0 || value.steps.length > 64)
      return Response.json({ error: '工程の並びを 1〜64 件で入れてください。' }, { status: 400, headers });

    // 端末プロファイル。省いた時は、古い Pixel の既定を使う。渡して形が違う時は弾く。
    const deviceProfile = value.deviceProfile === undefined ? LEGACY_PIXEL_PROFILE : parseDeviceProfile(value.deviceProfile);
    if (!deviceProfile) return Response.json({ error: '端末プロファイルの形を確かめてください。' }, { status: 400, headers });

    // 候補は、この入口が扱う 4 つの置き場だけ取り出す（pool・offline は付けない）。
    const bag = (value.candidatesByPlace && typeof value.candidatesByPlace === 'object' && !Array.isArray(value.candidatesByPlace))
      ? value.candidatesByPlace as Record<string, unknown>
      : {};
    const candidatesByPlace = Object.fromEntries(ENTRY_PLACES.map((place) => {
      const here = bag[place];
      return [place, Array.isArray(here) ? here as RouterCandidate[] : []];
    })) as Record<Place, RouterCandidate[]>;

    // 各工程のカルテを検査し、エンジンを割り当てる。
    const assignments = value.steps.map((step) => {
      const profile = validateStepProfile(step);
      return { kind: profile.kind, ...assignEngine(profile, candidatesByPlace, deviceProfile) };
    });

    // 節約の会計は任意。記録と基準モデルがそろった時だけ出す。
    let saving = null;
    if (value.costRows !== undefined) {
      if (!Array.isArray(value.costRows) || typeof value.baselineModel !== 'string')
        return Response.json({ error: '節約の記録と基準モデルの名前を確かめてください。' }, { status: 400, headers });
      saving = tallySavings(value.costRows as StepCost[], value.baselineModel);
    }

    return Response.json({ assignments, saving }, { status: 200, headers });
  } catch (error) {
    if (error instanceof RemoteAiGuardError)
      return Response.json({ error: 'サインイン・操作権限を確認してください。' }, { status: error.status, headers });
    // 工程カルテや記録の形の誤りは、日本語のメッセージをそのまま返す。
    return Response.json({ error: error instanceof Error ? error.message : '入力を確認できませんでした。' }, { status: 400, headers });
  }
}
