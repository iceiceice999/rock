import { createEveSupportApi } from '@/lib/eve-support-api';
import { eveFundDependencies } from '@/lib/eve-fund-server';

// エージェントエンジニアへの支援の候補と、Agent ごとの計算量あたりの稼ぎ（指示書 4.13。記録の段）の運営の入口。
// 審査者だけ・読むだけ（lib/eve-support-api.ts）。依存は Eve のファンド（4.11）と同じ。
export const GET = (request: Request) => createEveSupportApi(eveFundDependencies())(request);
