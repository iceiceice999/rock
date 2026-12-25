import { eveEarnRequest } from '@/lib/eve-earn-server';

export const GET = (request: Request) => eveEarnRequest(request);
