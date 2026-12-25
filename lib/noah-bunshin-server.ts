import { env } from 'cloudflare:workers';
import { requestUser } from './fund-store';
import { NOAH_CLOUD_MODEL } from './noah-cloud-contract';
import { noahPushService } from './noah-push-server';
import { noahReviewerAccess } from './noah-reviewer';
import { noahSnsCipher } from './noah-sns-accounts';
import { NOAH_BUNSHIN_CIPHER_INFO } from './noah-bunshin';
import { closedNoahBunshin, createNoahBunshinService } from './noah-bunshin-api';
import { createNoahBunshinStore } from './noah-bunshin-store';
import type { BunshinGenerate } from './noah-bunshin-model';

type AiBinding = { run(model: string, input: Record<string, unknown>): Promise<unknown> };
type Config = { DB?: D1Database; AI?: AiBinding; NOAH_BUNSHIN?: string; NOAH_BUNSHIN_KEY?: string;
  NOAH_REVIEWER_USER_IDS?: string; NOAH_REVIEWER_OWNER_SCOPES?: string };

function modelText(value: unknown): string {
  const reply = value as { output_text?: unknown; response?: unknown; output?: { content?: { text?: unknown }[] }[] } | null;
  if (typeof reply?.output_text === 'string') return reply.output_text;
  if (typeof reply?.response === 'string') return reply.response;
  for (const item of Array.isArray(reply?.output) ? reply.output : []) {
    for (const part of Array.isArray(item?.content) ? item.content : []) {
      if (typeof part?.text === 'string') return part.text;
    }
  }
  return '';
}

function generator(ai: AiBinding | undefined): BunshinGenerate | null {
  if (!ai || typeof ai.run !== 'function') return null;
  return async ({ system, user, maxOutputTokens }) => modelText(await ai.run(NOAH_CLOUD_MODEL, {
    instructions: system, input: user, max_output_tokens: maxOutputTokens,
  }));
}

export function noahBunshinService() {
  const config = env as unknown as Config;
  try {
    if (config.NOAH_BUNSHIN !== 'on' || !config.DB) return closedNoahBunshin();
    const cipher = noahSnsCipher(config.NOAH_BUNSHIN_KEY, NOAH_BUNSHIN_CIPHER_INFO);
    if (!cipher) return closedNoahBunshin();
    return createNoahBunshinService({
      open: true,
      authenticate: requestUser,
      store: createNoahBunshinStore({ db: config.DB }),
      cipher,
      generate: generator(config.AI),
      notify: async (owner, source) => { await noahPushService().notifyOwner(owner, source); },
      isOperator: async (owner) => {
        const access = noahReviewerAccess(async () => owner, config.NOAH_REVIEWER_USER_IDS, config.NOAH_REVIEWER_OWNER_SCOPES);
        await access.authenticate(new Request('https://avoado.si/api/noah/bunshin'));
        return access.reviewers.includes(owner);
      },
    });
  } catch {
    return closedNoahBunshin();
  }
}
