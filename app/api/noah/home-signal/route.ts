import { env, waitUntil } from 'cloudflare:workers';
import { createNoahHomeSignalApi } from '@/lib/noah-home-signals-server';

// ホームの数（docs/noah/spec-250-first-look.md の 5 章）。cookie は読まない。数と分野の id だけを R2 に残す。
export const POST = (request: Request) => {
  const { BUCKET: bucket } = env as unknown as { BUCKET?: R2Bucket };
  return createNoahHomeSignalApi({ bucket, now: Date.now, waitUntil })(request);
};
