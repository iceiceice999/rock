import { noahGeneApi } from '@/lib/noah-gene-server';
export const GET = (request: Request) => noahGeneApi()(request);
export const POST = (request: Request) => noahGeneApi()(request);
