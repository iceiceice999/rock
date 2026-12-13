import { createNoahArkApi } from '@/lib/noah-ark-api';
import { noahArkDependencies } from '@/lib/noah-ark-server';

export const GET = (request: Request) => createNoahArkApi(noahArkDependencies())(request);
export const POST = (request: Request) => createNoahArkApi(noahArkDependencies())(request);
