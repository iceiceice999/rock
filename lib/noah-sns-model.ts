/**
 * SNS の返事の文を書くモデルの席（R-eve-sns-extension-09、W-eve-sns-extension-11）。
 * 席は、役割の分け方の並び（lib/eve-build-model-select.ts の「文章」）から選ぶ。ここにモデルの名前を書かない。Claude は候補に無い。
 * 結び付け（AI）があり、無料のクラウドの設定（NOAH_CLOUD_MODE が free）の時だけ使える。どちらも、開けるのは本人。
 */
import { orderEveBuildCandidates } from './eve-build-model-select.ts';
import type { NoahSnsGenerate } from './noah-sns-engine.ts';

export type NoahSnsAiBinding = { run(model: string, input: Record<string, unknown>): Promise<unknown> };
/** 1 回の返事の長さの上限（トークン）。 */
const OUTPUT_TOKENS = 400;

/** 文章の席の並び。先頭が最初に書く席、次が、返事が無い時に 1 回だけ引き継ぐ席。枠の消費が小さい順。 */
export const noahSnsModelSeats = (): string[] => orderEveBuildCandidates({ workload: 'synthesize', place: 'cloud', smallestFirst: true }).slice(0, 2);

export const noahSnsRefused = () => Object.assign(new Error('モデルが断りました。'), { refused: true });
/**
 * 断りだけの文か。主に見るのは、返り値の断りの印（下の noahSnsModelText）。印が無い時だけ、文で見る。
 * 文の全体が「（おわび）＋（その内容には）＋お答えできません」の決まり文句だけの時に限る。何が出来ないかや、次にどうするかを書いた文は、普通の返事である。
 */
const SORRY_JA = '(?:(?:大変|誠に)?(?:申し訳(?:ありません|ございません|ない)|恐れ入ります|すみません|ごめんなさい)(?:が|けど|けれども|のですが)?[、,。.\\s]*)?';
const ABOUT_JA = '(?:(?:その|この|そちらの|こちらの|そのような|このような|いただいた)?ご?(?:内容|質問|依頼|要望|リクエスト|お問い合わせ|件|話題)(?:に関して|について|に)(?:は|も)?[、\\s]*|(?:それ|これ)には[、\\s]*)?';
const CANNOT_JA = '(?:お(?:応え|答え|こたえ|手伝い)|ご?(?:対応|回答|協力))(?:する(?:こと|事)[はが]?|は)?(?:いた|致)?(?:できません|出来ません|できかねます|しかねます)';
const REFUSAL_JA = new RegExp(`^${SORRY_JA}${ABOUT_JA}${CANNOT_JA}[。.!！\\s]*$`, 'u');
const REFUSAL_EN = /^(?:(?:i['’]m|i am)? ?(?:very |so |really )?sorry|(?:my )?apologies|unfortunately)?[,.!]? ?(?:but )?i(?: cannot| can ?not| can['’]t|['’]m unable to| am unable to|['’]m not able to| am not able to) (?:assist|comply|help|answer|respond)(?: you)?(?: (?:with|to) (?:that|this|it|(?:that|this|your) (?:request|question|message)))?[.! ]*$/iu;
export const noahSnsRefusalText = (text: string) => { const said = text.trim(); return REFUSAL_JA.test(said) || REFUSAL_EN.test(said); };

/** Workers AI の返り値から、返事の文だけを取り出す。考えの途中の文は使わない。途中で切れた返事は、空として扱う。断りの印があれば投げる。 */
export function noahSnsModelText(result: unknown): string {
  const r = result as { status?: unknown; refusal?: unknown; output_text?: unknown; response?: unknown; output?: { type?: unknown; content?: { type?: unknown; text?: unknown; refusal?: unknown }[] }[] } | null;
  if (!r || typeof r !== 'object') return '';
  const items = (Array.isArray(r.output) ? r.output : []).filter((item) => item && item.type !== 'reasoning');
  const parts = items.flatMap((item) => (Array.isArray(item.content) ? item.content : [])).filter((part) => part && part.type !== 'reasoning_text');
  if (r.refusal || parts.some((part) => part.type === 'refusal' || part.refusal)) throw noahSnsRefused();
  if (r.status === 'incomplete') return '';
  if (typeof r.output_text === 'string') return r.output_text;
  if (typeof r.response === 'string') return r.response;
  const text = parts.find((part) => typeof part.text === 'string')?.text;
  return typeof text === 'string' ? text : '';
}

/** 本体に渡す 2 つの席。使えない時は空（画面では「モデルが書く」を選べない）。 */
export function noahSnsWriters(config: { AI?: NoahSnsAiBinding; NOAH_CLOUD_MODE?: string }): { generate?: NoahSnsGenerate; generateNext?: NoahSnsGenerate } {
  const ai = config.AI;
  if (!ai || typeof ai.run !== 'function' || config.NOAH_CLOUD_MODE !== 'free') return {};
  const writers = noahSnsModelSeats().map((model): NoahSnsGenerate => async (prompt) =>
    noahSnsModelText(await ai.run(model, { instructions: prompt.system, input: prompt.user, max_output_tokens: OUTPUT_TOKENS })));
  const generate = writers.at(0), generateNext = writers.at(1);
  return { ...(generate ? { generate } : {}), ...(generateNext ? { generateNext } : {}) };
}
