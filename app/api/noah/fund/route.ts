import { createEveFundApi } from '@/lib/eve-fund-api';
import { eveFundDependencies } from '@/lib/eve-fund-server';

// Eve のファンド（PAPER）の運営の入口。審査者だけ（lib/eve-fund-api.ts）。
export const GET = (request: Request) => createEveFundApi(eveFundDependencies())(request);
export const POST = (request: Request) => createEveFundApi(eveFundDependencies())(request);
