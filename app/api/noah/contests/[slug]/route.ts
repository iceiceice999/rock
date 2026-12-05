import { noahContestApi } from '@/lib/noah-contest-server';

type Context = { params: Promise<{ slug: string }> };
export const dynamic = 'force-dynamic';
export const GET = async (request: Request, context: Context) => noahContestApi().get(request, (await context.params).slug);
export const POST = async (request: Request, context: Context) => noahContestApi().post(request, (await context.params).slug);
export const DELETE = async (request: Request, context: Context) => noahContestApi().remove(request, (await context.params).slug);
