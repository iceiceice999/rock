import { createNoahPackageRunApi } from '@/lib/noah-package-run-api';
import { noahPackageRunDependencies } from '@/lib/noah-package-run-server';
export const GET = (request: Request) => createNoahPackageRunApi(noahPackageRunDependencies()).collection(request);
export const POST = (request: Request) => createNoahPackageRunApi(noahPackageRunDependencies()).collection(request);
