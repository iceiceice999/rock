/**
 * 「使われた」の数の、本番のつなぎ（lib/noah-link-use.ts）。開いているのは NOAH_LINK_USE_STATS === 'on' の時だけ（既定は閉。開けるのは本人）。
 */
import { env, waitUntil } from 'cloudflare:workers';
import { database } from './fund-store';
import { createNoahLinkUseRecorder, noahLinkUseOpen, sweepNoahLinkUses } from './noah-link-use';
import { noahReferralUseRecorder } from './noah-referral-link-server';
import { noahReferralLinkStore } from './noah-referral-server';
import type { NoahLinkUseRecorder } from './noah-link-use';
import { readNoahLinkPageOwner } from './noah-profile-sharing-server';

const open = () => noahLinkUseOpen((env as unknown as Record<string, string | undefined>).NOAH_LINK_USE_STATS);

export function noahLinkUseRecorder(): NoahLinkUseRecorder {
  const page = createNoahLinkUseRecorder({ open: open(), db: database, readPage: readNoahLinkPageOwner, waitUntil });
  // 紹介リンク（作業票 402）の「使われた」も、同じ所で数える。片方が開いていなくても、もう片方は動く。
  return async (request, use) => { await Promise.all([page(request, use), noahReferralUseRecorder(request, use)]); };
}

/** 定期の合図（app/api/noah/automation/tick）。閉じている時は D1 に触らない。 */
export async function tickNoahLinkUses() {
  if (open()) await sweepNoahLinkUses(database());
  // 指紋の表は、紹介リンク（作業票 402）も使う。
  else if (noahReferralLinkStore()) await sweepNoahLinkUses(database());
}
