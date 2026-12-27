import { env } from 'cloudflare:workers';
import { noahSettingOpenFor, noahSettingOpenForSome } from './noah-setting-server';
import { requestUser } from './fund-store';
import { NOAH_CLOUD_MODEL } from './noah-cloud-contract';
import { noahPushService } from './noah-push-server';
import { noahReviewerAccess } from './noah-reviewer';
import { noahSnsCipher } from './noah-sns-accounts';
import { NOAH_BUNSHIN_CIPHER_INFO } from './noah-bunshin';
import { closedNoahBunshin, createNoahBunshinService } from './noah-bunshin-api';
import { createNoahBunshinStore } from './noah-bunshin-store';
import { bunshinModelText, type BunshinGenerate } from './noah-bunshin-model';

type AiBinding = { run(model: string, input: Record<string, unknown>): Promise<unknown> };
type Config = { DB?: D1Database; AI?: AiBinding; NOAH_BUNSHIN?: string; NOAH_BUNSHIN_KEY?: string; NOAH_BUNSHIN_ANSWER?: string; NOAH_BUNSHIN_PROVISIONAL?: string;
  NOAH_REVIEWER_USER_IDS?: string; NOAH_REVIEWER_OWNER_SCOPES?: string };

// 既定のモデル。Eve の役割表は本人の端末にだけ保存され、サーバーから読む口がまだ無い（作業票 328 の「モデルの 1 日の上限」）。
function generator(ai: AiBinding | undefined): BunshinGenerate | null {
  if (!ai || typeof ai.run !== 'function') return null;
  return async ({ system, user, maxOutputTokens }) => bunshinModelText(await ai.run(NOAH_CLOUD_MODEL, {
    instructions: system, input: user, max_output_tokens: maxOutputTokens,
  }));
}

/** 入口。設定が人を限っている時は、開いている人だけを通す。ほかの人への返事は、閉じている時と同じ。 */
export async function noahBunshinRequest(request: Request): Promise<Response> {
  const open = await noahSettingOpenFor(request, (env as unknown as Config).NOAH_BUNSHIN);
  return (open ? noahBunshinService() : closedNoahBunshin()).handle(request);
}

export function noahBunshinService() {
  const config = env as unknown as Config;
  try {
    if (!noahSettingOpenForSome(config.NOAH_BUNSHIN) || !config.DB) return closedNoahBunshin();
    const cipher = noahSnsCipher(config.NOAH_BUNSHIN_KEY, NOAH_BUNSHIN_CIPHER_INFO);
    if (!cipher) return closedNoahBunshin();
    return createNoahBunshinService({
      open: true, answerOpen: config.NOAH_BUNSHIN_ANSWER === 'on', provisionalOpen: config.NOAH_BUNSHIN_PROVISIONAL === 'on',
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
