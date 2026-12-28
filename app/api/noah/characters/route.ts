import { createNoahCharacterApi } from '@/lib/noah-character-api';
import { noahCharacterDependenciesFor } from '@/lib/noah-character-server';

export const GET = async (request: Request) => createNoahCharacterApi(await noahCharacterDependenciesFor(request))(request);
export const POST = async (request: Request) => createNoahCharacterApi(await noahCharacterDependenciesFor(request))(request);
