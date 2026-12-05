import { noahProfileApi } from '@/lib/noah-profile-server';
export const GET = (request: Request) => noahProfileApi().agentPower(request);
export const POST = GET;
