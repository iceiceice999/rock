import { env } from 'cloudflare:workers';
import { database } from '@/lib/fund-store';
import { createNoahCloudResultApi } from '@/lib/noah-cloud-api';
import { eveShelfServer } from '@/lib/eve-shelf-server';
export const POST = (request: Request) => createNoahCloudResultApi({ db: database(), receiptKey: (env as unknown as { NOAH_CLOUD_KEY?: string }).NOAH_CLOUD_KEY, shelfShadow: eveShelfServer().shelfShadow })(request);
