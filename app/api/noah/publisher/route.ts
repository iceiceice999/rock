import { database, requestUser } from '@/lib/fund-store';
import { noahGeneOpen } from '@/lib/noah-gene-server';
import { createNoahPublisherApi } from '@/lib/noah-publisher';
import { noahTitleLockFrom } from '@/lib/noah-title-lock';
import { env } from 'cloudflare:workers';
const api=()=>createNoahPublisherApi({db:database(),authenticate:requestUser,bucket:(env as unknown as {BUCKET?:R2Bucket}).BUCKET,geneOpen:noahGeneOpen(),titleLock:noahTitleLockFrom(database(),env as unknown as Record<string,string|undefined>)});
export async function GET(r: Request) { return api().list(r); }
export async function POST(r: Request) { return api().create(r); }
export async function PATCH(r: Request) { return api().transition(r); }
