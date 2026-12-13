import { createNoahCharacterApi } from '@/lib/noah-character-api';
import { noahCharacterDependencies } from '@/lib/noah-character-server';

export const GET = (request: Request) => createNoahCharacterApi(noahCharacterDependencies())(request);
export const POST = (request: Request) => createNoahCharacterApi(noahCharacterDependencies())(request);
