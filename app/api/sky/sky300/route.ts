import { requestUser } from '@/lib/request-auth';
import { createSky300FindApi } from '@/lib/sky300-find-api';

export const POST = createSky300FindApi(requestUser);
