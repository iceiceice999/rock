import { createEveStepShadowApi } from '@/lib/eve-step-shadow-api';
import { eveStepShadowApiDependencies } from '@/lib/eve-step-shadow-server';

// Eve の工程 1 件の値段の、影の計算（請求は変えない）。審査者だけが読む（lib/eve-step-shadow-api.ts）。画面は無い。
export const GET = (request: Request) => createEveStepShadowApi(eveStepShadowApiDependencies())(request);
