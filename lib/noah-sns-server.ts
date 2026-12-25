/**
 * SNS の拡張の組み立て（task 231）。環境変数・D1・本人の確かめ・つなぎ役をつなぐ。
 * 表・D1・鍵（NOAH_SNS_TOKEN_KEY）が無い環境でも、例外を外に出さない（画面は「準備中」と出る）。
 * モデル: Workers AI の結び付け（AI）がある時だけ generate を入れる。無ければ、ルールの「代わりの文」で動く。
 * 受け取り箱（task 234）は、SNS のルールが inbox の時だけ追加専用入口へ渡す。
 */
import { env, waitUntil } from 'cloudflare:workers';
import { database, requestUser } from './fund-store';
import { NOAH_CLOUD_MODEL } from './noah-cloud-contract';
import { createNoahSnsApi } from './noah-sns-api';
import { createNoahSnsEngine, type NoahSnsGenerate } from './noah-sns-engine';
import { createNoahSnsStore } from './noah-sns-store';
import { createNoahSnsPosts } from './noah-sns-posts';
import { noahPushService } from './noah-push-server';
import { noahSnsCipher, noahSnsTokenAad } from './noah-sns-accounts';
import { noahSnsAdapters } from './noah-sns-adapters';
import { mailInboundAccountId } from './noah-sns-mail.ts';
import { noahInboxReceiver } from './noah-inbox-server.ts';
import { xSnsBudget, xSnsOptOut, youTubeSnsQuota } from './noah-sns-provider-quota.ts';

type AiBinding = { run(model: string, input: Record<string, unknown>): Promise<unknown> };
/** Workers AI の返り値から文を取り出す（Responses の形と、response の形の両方）。 */
function modelText(result: unknown): string {
  const r = result as { output_text?: unknown; response?: unknown; output?: { content?: { text?: unknown }[] }[] } | null;
  if (typeof r?.output_text === 'string') return r.output_text;
  if (typeof r?.response === 'string') return r.response;
  for (const item of Array.isArray(r?.output) ? r.output : []) for (const part of Array.isArray(item?.content) ? item.content : []) if (typeof part?.text === 'string') return part.text;
  return '';
}
function generator(ai: AiBinding | undefined): NoahSnsGenerate | undefined {
  if (!ai || typeof ai.run !== 'function') return undefined;
  return async (prompt) => modelText(await ai.run(NOAH_CLOUD_MODEL, { instructions: prompt.system, input: prompt.user, max_output_tokens: 400 }));
}
function db(): D1Database | null {
  try { return database(); } catch { return null; }
}

export function noahSnsService() {
  const config = env as unknown as Record<string, string | undefined> & { AI?: AiBinding };
  const database = db();
  const store = createNoahSnsStore({ db: database });
  const cipher = noahSnsCipher(config.NOAH_SNS_TOKEN_KEY);
  const adapters = noahSnsAdapters(database ? youTubeSnsQuota(database, Date.now) : undefined);
  const fetcher = (input: string, init?: RequestInit) => fetch(input, init);
  const generate = generator(config.AI);
  const inbox = noahInboxReceiver();
  const reserveX = xSnsBudget(database, Date.now);
  const engine = createNoahSnsEngine({ store, adapters, cipher, fetch: fetcher, now: Date.now, config, generate, waitUntil, inbox,
    xOptOut: xSnsOptOut(database, config.NOAH_SNS_TOKEN_KEY, Date.now),
    budget: { async check(input) {
      return input.provider === 'x' && await reserveX(input.ownerId) ? { ok: true } : { ok: false, reason: 'budget' };
    } },
  });
  // 予約投稿。設定が on でない時は、合図も口も、表と相手の会社に触らない。
  const posts = createNoahSnsPosts({ open: config.NOAH_SNS_POSTS === 'on', db: database, accounts: store, adapters, config, fetch: fetcher, now: Date.now, openAccount: engine.openAccount,
    budget: async (input) => input.provider === 'x' && await reserveX(input.ownerId) ? { ok: true } : { ok: false, reason: 'budget' },
    notify: (input) => noahPushService().notifyOwner(input.ownerId, `sns-post:${input.postId}:${input.state}`) });
  const api = createNoahSnsApi({ ...(config.NOAH_SNS_POSTS === 'on' ? { posts } : {}), authenticate: requestUser, store, engine, adapters, cipher, stateKey: cipher ? config.NOAH_SNS_TOKEN_KEY ?? null : null, config, fetch: fetcher, now: Date.now, waitUntil, modelAvailable: !!generate });
  return {
    ...api,
    /** 返信と予約投稿は別に動かす。片方が失敗しても、もう片方は進む。 */
    async tick() {
      const [replies, scheduled] = await Promise.allSettled([engine.tick(), posts.tick()]);
      if (scheduled.status === 'rejected') console.info(JSON.stringify({ event: 'noah-sns-posts', error: 'tick' }));
      if (replies.status === 'rejected') throw replies.reason;
      return scheduled.status === 'fulfilled' && !('disabled' in scheduled.value) ? { ...replies.value, posts: scheduled.value } : replies.value;
    },
    receive: engine.receive,
    /** Cloudflare Email Routing supplies only the random recipient token. */
    async mailAccountFor(inboundToken: string) {
      const account = await store.accountByExternal('mail', await mailInboundAccountId(inboundToken));
      if (!account) return null;
      let emailAddress: string | undefined;
      if (cipher && account.tokenCipher) {
        try {
          const token = await cipher.open<Record<string, unknown>>(account.ownerId, noahSnsTokenAad('mail', account.accountId), account.tokenCipher);
          if (typeof token?.emailAddress === 'string' && token.emailAddress.length <= 320) emailAddress = token.emailAddress;
        } catch { /* malformed sealed setup stays inbox/notify-only */ }
      }
      return { accountId: account.accountId, ...(emailAddress ? { emailAddress } : {}) };
    },
  };
}
