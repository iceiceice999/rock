import { createNoahAkiraApi } from '@/lib/noah-akira-api';
import { noahAkiraDependencies } from '@/lib/noah-akira-server';
export const GET = (request: Request) => createNoahAkiraApi(noahAkiraDependencies())(request);
export const POST = (request: Request) => createNoahAkiraApi(noahAkiraDependencies())(request);
