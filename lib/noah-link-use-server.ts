/**
 * 「使われた」の数の、本番のつなぎ（lib/noah-link-use.ts）。開いているのは NOAH_LINK_USE_STATS === 'on' の時だけ（既定は閉。開けるのは本人）。
 */
import { env, waitUntil } from 'cloudflare:workers';
import { database } from './fund-store';
import { createNoahLinkUseRecorder, noahLinkUseOpen, sweepNoahLinkUses } from './noah-link-use';
import { readNoahLinkPageOwner } from './noah-profile-sharing-server';

const open = () => noahLinkUseOpen((env as unknown as Record<string, string | undefined>).NOAH_LINK_USE_STATS);

export function noahLinkUseRecorder() {
  return createNoahLinkUseRecorder({ open: open(), db: database, readPage: readNoahLinkPageOwner, waitUntil });
}

/** 定期の合図（app/api/noah/automation/tick）。閉じている時は D1 に触らない。 */
export async function tickNoahLinkUses() {
  if (open()) await sweepNoahLinkUses(database());
}
