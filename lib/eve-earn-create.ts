/** 作業票415。「仕事を作る」の計画と原稿の検査を、稼ぐ運転の同じ回の中で使う。 */
import { noahCreatePlan, noahCreateDayStart, type NoahCreatePlan } from './noah-create.ts';
import { noahCreateMark } from './noah-create-kinds.ts';
import { NOAH_CREATE_INFLUENCER, noahInfluencerDraft, noahInfluencerGuard } from './noah-create-influencer.ts';
import { NOAH_CREATE_DAILY_POST_LIMIT, checkNoahCreateDraft } from './noah-create-check.ts';
import { NOAH_CREATE_OFFICIAL_RULES, noahCreateOfficialGate, noahCreateOfficialMustReplace } from './noah-create-official-rules.ts';
import { evePublicImage } from './eve-part-public-image.ts';
import { EVE_AFFILIATE_PLACEHOLDER as link } from './eve-part-shared.ts';
import { eveStableJson } from './eve-glue.ts';
import type { EveCombination } from './eve-combination.ts';
import { eveRunInputHash, type EveRun } from './eve-combination-run.ts';
import type { EarnHistory } from './eve-earn-selection.ts';

export const eveCreates = (id?: string | null) => !!id && noahCreateMark(id) === NOAH_CREATE_INFLUENCER;

/** 種類自体の禁止と、必須の AI 表示の禁止は本人の番にも回さない。 */
export function eveCreateOfficial() {
  const rules = NOAH_CREATE_OFFICIAL_RULES.instagram;
  const label = noahCreateOfficialGate(rules, 'ai-label');
  if (noahCreateOfficialMustReplace(rules) || noahCreateOfficialGate(rules, 'account-count') === 'never' || label === 'never') return 'never';
  return label === 'owner' || noahCreateOfficialGate(rules, 'auto-post') === 'owner' ? 'unconfirmed' : 'owner-review';
}

const profile = {
  setting: '架空の案内役が、初めてAIの道具を選ぶ人に、公式の案内で確かめる点を一つずつ紹介します。',
  look: '題と色面だけのカード。実在の人物、他人の作品、写真、ロゴは使いません。',
  voice: '短い日本語で、手順と注意点を具体的に伝えます。料金・効果・稼ぎを約束しません。',
};

/** 1 回の組み合わせに 1 投稿。調査の生の文を命令にせず、関心のある項目を選ぶ。時刻は同じ運転の番から取る。 */
export function eveCreatePlanForRun(id: string, research: unknown, at: number): NoahCreatePlan {
  if (eveCreateOfficial() === 'never') throw Error('official-never');
  const keywords = (research as { keywords?: unknown } | null)?.keywords;
  if (!eveCreates(id) || !Array.isArray(keywords) || keywords.length < 5 ||
      !keywords.every((x) => typeof x === 'string' && x.trim()) || !Number.isSafeInteger(at)) throw Error('create-research');
  const interest = keywords.some((s) => /料金|費用|価格|無料/u.test(s)) ? '無料で使える範囲と解約の手順'
    : keywords.some((s) => /安全|情報|データ/u.test(s)) ? '入力した情報の保存と削除の方法' : '試す前の準備と利用条件';
  const minute = Math.floor((at - noahCreateDayStart(at)) / 60_000);
  return noahCreatePlan({ profile, items: [{ day: 1, minute, sponsored: true, brief: 'AIの道具を選ぶ前に、' + interest + 'を公式案内で確かめる方法。' }] });
}

export function eveCreateBrief(plan: NoahCreatePlan) {
  const p = noahCreatePlan(plan);
  if (p.items.length !== 1 || !p.items[0].sponsored || eveStableJson(p.profile) !== eveStableJson(profile)) throw Error('create-plan');
  return [profile.setting, profile.voice, p.items[0].brief].join('\n');
}

/** この運転で本人から公開結果を受け取った数。外の予約・送信枠を推測して自動投稿を許さない。 */
export function eveCreateDayCount(history: readonly EarnHistory[], now: number) {
  return history.filter(({ run, combination, createKind }) => {
    if (createKind !== NOAH_CREATE_INFLUENCER || !eveCreates(combination.blueprint)) return false;
    const step = run.steps['publish:instagram'];
    return combination.steps.some((s) => s.id === 'publish:instagram' && s.capability === 'publish.sns') &&
      step?.state === 'done' && noahCreateDayStart(Date.parse(step.at)) === noahCreateDayStart(now);
  }).length;
}

async function outputHash(value: unknown) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(eveStableJson(value)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function madeBy(c: EveCombination, run: EveRun, id: string, ref: string) {
  const result = run.steps[id];
  const step = c.steps.find((s) => s.id === id);
  const agent = step?.agent;
  if (!step || !agent?.version || result?.state !== 'done' || result.part?.ref !== ref || agent.ref !== ref ||
      agent.version !== result.part.version || result.output === undefined) throw Error('create-unverified');
  if (await eveRunInputHash(step, run) !== result.inputSha256) throw Error('create-input');
  if (await outputHash(result.output) !== result.outputSha256) throw Error('create-material');
  return result.output;
}

/** 投稿先は本人。既存の紹介文・画像・広告点検からだけ作る。予約や投稿、別の台帳への保存はしない。 */
export async function eveCreateOwnerPost(c: EveCombination, run: EveRun, plan: NoahCreatePlan, postedToday: number) {
  const officialRules = eveCreateOfficial();
  if (officialRules === 'never') throw Error('official-never');
  if (!eveCreates(c.blueprint) || run.combinationId !== c.id || run.version !== c.version) throw Error('create-blueprint');
  const research = await madeBy(c, run, 'research', 'eve-part:keyword-research');
  const expected = eveCreatePlanForRun(c.blueprint!, research, Date.parse(run.steps.research.at));
  if (eveStableJson(plan) !== eveStableJson(expected)) throw Error('create-plan');
  const args = (id: string) => c.steps.find((s) => s.id === id)?.agent?.args;
  if (args('copy')?.brief !== eveCreateBrief(expected) || args('image')?.title !== expected.items[0].brief) throw Error('create-instructions');
  const source = await madeBy(c, run, 'copy', 'eve-part:script-writer');
  const madeImage = await madeBy(c, run, 'image', 'eve-part:eyecatch-image');
  if ((madeImage as { alt?: unknown })?.alt !== expected.items[0].brief) throw Error('create-image');
  const image = await evePublicImage(madeImage);
  const check = await madeBy(c, run, 'disclose', 'eve-part:ad-check') as { ok?: boolean };
  const step = run.steps['publish:instagram'];
  const selected = c.steps.find((s) => s.id === 'publish:instagram');
  const part = step?.prepared as { status?: string; text?: string; ownerRequired?: boolean; provider?: string; image?: { sha256: string } };
  if (step?.state !== 'owner' || step.part?.ref !== 'eve-part:sns-package' || !step.part.version ||
      selected?.agent?.ref !== step.part.ref || selected.agent.version !== step.part.version || check?.ok !== true ||
      typeof source !== 'string' || part?.status !== 'prepared' || part.ownerRequired !== true || part.provider !== 'instagram' ||
      part.image?.sha256 !== image.sha256 || typeof part.text !== 'string' || !/^PR[｜|：:\s]/u.test(part.text) ||
      run.steps.apply?.state !== 'done') throw Error('create-incomplete');
  if (await eveRunInputHash(selected, run) !== step.inputSha256) throw Error('create-input');
  if (await outputHash(part) !== step.outputSha256) throw Error('create-package');
  const text = source.normalize('NFC').trim();
  const template = text.includes(link) ? text : text + '\n' + link;
  if (part.text !== template.replace(link, '（公開前にリンクを入れてください）')) throw Error('create-changed');
  const caption = part.text.replace(/^PR[｜|：:\s]+/u, '').trim();
  if (!caption) throw Error('create-empty');
  // この版の見出し画像の描画材料は、題と色面だけ。写真や任意の素材の入力口は持たない。
  const draft = noahInfluencerDraft(run.runId, { caption, assets: [{ kind: 'image', url: image.path }],
    sponsored: true, likeness: { realPerson: false, copiedWork: false } }, expected.items[0]);
  const result = checkNoahCreateDraft(draft, { postedToday, dailyPostLimit: NOAH_CREATE_DAILY_POST_LIMIT });
  if (!result.ok || noahInfluencerGuard(draft).length) throw Error('create-inspection');
  return { status: 'prepared', text: draft.caption, ownerRequired: true, publish: 'owner-required', officialRules };
}
