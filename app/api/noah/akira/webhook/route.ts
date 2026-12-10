import { createNoahAkiraWebhook } from '@/lib/noah-akira-collect';
import { noahAkiraWebhookDependencies } from '@/lib/noah-akira-server';
export const POST = (request: Request) => createNoahAkiraWebhook(noahAkiraWebhookDependencies())(request);
