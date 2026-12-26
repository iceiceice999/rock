import { noahMakeAdoptApi } from '@/lib/noah-make-candidates-server';

export const POST = (request: Request) => noahMakeAdoptApi()(request);
