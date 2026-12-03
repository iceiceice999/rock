import { createNoahPackageRunApi } from '@/lib/noah-package-run-api';
import { noahPackageRunDependencies } from '@/lib/noah-package-run-server';
type Context = { params: Promise<{ id: string }> };
export const GET = async (request: Request, { params }: Context) => createNoahPackageRunApi(noahPackageRunDependencies()).item(request, (await params).id);
export const POST = async (request: Request, { params }: Context) => createNoahPackageRunApi(noahPackageRunDependencies()).item(request, (await params).id);
