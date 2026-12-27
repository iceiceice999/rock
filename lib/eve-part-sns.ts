/** 作業票 415。外に出す前の一式。予約と送信は既存の本人確認・SNS の門だけを通す。 */
import { eveCheckAd } from './eve-part-adcheck.ts';
import { evePublicImage } from './eve-part-public-image.ts';
import { eveAffiliateUrl, eveRequireAdCheck } from './eve-part-host.ts';
import { EVE_AFFILIATE_PLACEHOLDER as link } from './eve-part-shared.ts';
import { NOAH_SNS_PROVIDERS, noahSnsReplyLength, type NoahSnsProvider } from './noah-sns-core.ts';
import { noahSnsPostProblem, noahSnsPostTargets, NOAH_SNS_POST_CONFIRMATION, NOAH_SNS_POST_UNCHECKED,
  requireNoahSnsPost, type NoahSnsPostDraft, type NoahSnsPostRules } from './noah-sns-post-draft.ts';
import type { createNoahSnsPosts } from './noah-sns-posts.ts';

export const EVE_PART_SNS_REF = 'eve-part:sns-package';
type Input = Readonly<Record<string, unknown>>;
type Place = NoahSnsProvider | 'pinterest';
/**
 * 投稿先ごとの本文の長さ。X と Threads の値と数え方は、送る側（lib/noah-sns-x.ts・lib/noah-sns-threads.ts）と同じ
 * （試験で照合する）。ほかは、本人が手で貼る時にはみ出さないための目安。送る時の上限は、送る側がもう一度確かめる。
 */
export const EVE_SNS_POST_LIMITS: Readonly<Partial<Record<Place, NoahSnsPostRules>>> = {
  x: { maxChars: 280, weight: 'x', maxImages: 0 },
  threads: { maxChars: 500, weight: 'threads', maxImages: 0 },
  instagram: { maxChars: 2_200, maxImages: 0 },
  tiktok: { maxChars: 2_200, maxImages: 0 },
  line: { maxChars: 5_000, maxImages: 0 },
  youtube: { maxChars: 5_000, maxImages: 0 },
  pinterest: { maxChars: 500, maxImages: 0 },
};
const ownerLink = '（公開前に販売ページのリンクを入れてください）';

/**
 * 長い原稿は、文の区切りで、前から入る所まで残す。文の途中では切らない。言葉も足さない。
 * 長さは、広告の表示と、実際に入るリンクも入れて数える。1 文も入らない時は、できた事にしない。
 */
function fitPost(text: string, place: Place, real: (body: string) => string): { text: string; shortened: boolean } {
  const rules = EVE_SNS_POST_LIMITS[place];
  if (!rules) throw Error('この投稿先の文字数が分かりません。');
  const problem = noahSnsPostProblem(text, { maxChars: 20_000, maxImages: 0 });
  if (problem) throw Error(problem);
  const fits = (body: string) => noahSnsReplyLength(real(body), rules.weight) <= rules.maxChars;
  if (fits(text)) return { text, shortened: false };
  const hasLink = text.includes(link);
  const sentences = text.replace(link, '').match(/[^。！？!?\n]*[。！？!?]+[」』）)]*\n?|[^\n]*\n|[^\n]+$/gu) ?? [];
  // 広告の表示（1 行目の PR）は、必ず残す。
  const label = /^PR[｜|：:\s]*(?:(?:この投稿は)?広告(?:を含みます|です)[。！]?)?\s*$/u.test(sentences[0] ?? '') ? 1 : 0;
  const build = (n: number) => sentences.slice(0, n).join('').trim() + (hasLink ? '\n' + link : '');
  let keep = sentences.length;
  while (keep > label && !fits(build(keep))) keep--;
  if (keep <= label) throw Error('投稿先の文字数に入りません。本文を短くしてください。');
  return { text: build(keep), shortened: true };
}

function object(v: unknown): Input {
  return v && typeof v === 'object' && !Array.isArray(v) ? v as Input : {};
}

function prepare(input: Input, listing = false) {
  const extra = Object.keys(input).filter((k) => !['account', '図・画像素材', '公開用コンテンツ', '広告表示・表現の確認結果', '提携承認または申請結果',
    ...(listing ? ['販売ページ文', '公開中の販売商品', '表紙・見本画像'] : []), 'provider', 'ownerConfirmed', 'accountId', 'officialRules', 'connection', 'localTime', 'timeZone', 'now', 'imageRefs'].includes(k));
  if (extra.length) throw Error('秘密・個人情報・推定値などの追加の入力は使いません。');
  const check = object(input['広告表示・表現の確認結果']);
  for (const [key, allowed] of [
    ['connection', ['provider', 'accountId', 'status', 'sending', 'scopes']],
    ['officialRules', ['checkedOn', 'scope', 'maxChars', 'maxImages', 'weight']],
    ['提携承認または申請結果', ['status', 'affiliateUrl']],
    ['広告表示・表現の確認結果', ['ok', 'problems', 'documents']],
    ['図・画像素材', ['width', 'height', 'mime', 'bytes', 'sha256', 'base64', 'alt']],
    ['表紙・見本画像', ['width', 'height', 'mime', 'bytes', 'sha256', 'base64', 'alt']],
    ['公開中の販売商品', ['url', 'publishedBy', 'prepared']],
  ] as [string, string[]][]) {
    if (Object.keys(object(input[key])).some((name) => !allowed.includes(name))) throw Error('秘密や個人情報を受け取る欄はありません。');
  }
  eveRequireAdCheck(check);
  if (!Array.isArray(check.problems) || check.problems.length) throw Error('広告表示の点検結果を確認できません。');
  const provider = input.account === 'line-official' ? 'line' : input.account;
  // Pinterest は公式の口が無いので、本人に渡す原稿だけにする。
  if (provider !== 'pinterest' && (!NOAH_SNS_PROVIDERS.includes(provider as NoahSnsProvider) ||
    provider === 'mail' || provider === 'slack')) throw Error('SNS の投稿先が分かりません。');
  const raw = listing ? input['販売ページ文'] : input['公開用コンテンツ'];
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 20_000) throw Error('公開する文を確かめてください。');
  const text = raw.normalize('NFC').trim();
  const normalized = text.normalize('NFKC');
  if (/%[a-f0-9]{2}|&#|&(?:commat|colon|lt|gt);|password|passwd|api[_-]?key|token|secret|パスワード|暗証番号|口座|秘密鍵/iu.test(normalized)) {
    throw Error('秘密や個人情報を含む文は使えません。');
  }
  if (/[<>]/u.test(normalized)) throw Error('HTML は使えません。');
  if (/(?:https?|mailto|tel|data|javascript):|www\./iu.test(normalized)) throw Error('実 URL を直接書けません。');
  if (/[@]|(?:\d[ ().-]*){7,}|(?:氏名|住所|電話|メール|名前)\s*[:：]/iu.test(normalized)) throw Error('個人情報は書けません。');
  if (/(?:見込|推定|予想|概算|forecast|estimated|projected).{0,60}(?:[0-9]|円|金額)/iu.test(normalized)) throw Error('推定値は書けません。');
  if (!/^PR(?:[｜|：:\s]|$)/u.test(normalized) || !eveCheckAd(text).ok) throw Error('広告の表示・表現の点検に通っていません。');
  if (text.split(link).length > 2 || /[{}]/u.test(text.replace(link, ''))) throw Error('リンクの置き場を確かめてください。');
  const product = object(input['公開中の販売商品']);
  if (listing && (product.publishedBy !== 'owner' || typeof product.url !== 'string' || !input['表紙・見本画像'] ||
    Object.hasOwn(input, '図・画像素材') || text.includes(link) ||
    provider !== 'x' || !Object.hasOwn(input, '販売ページ文') || Object.hasOwn(input, '公開用コンテンツ') ||
    Object.hasOwn(input, '提携承認または申請結果'))) throw Error('紹介する自分の商品の公開を確認できません。');
  const approval = object(input['提携承認または申請結果']);
  const url = listing ? new URL(String(product.url)) : eveAffiliateUrl(approval);
  if (url.protocol !== 'https:' || url.href.length > 8192) throw Error('公開したページの URL を確かめてください。');
  let decoded = url.href;
  for (let i = 0; i < 8 && /%[a-f0-9]{2}/iu.test(decoded); i++) decoded = decodeURIComponent(decoded);
  if (/%[a-f0-9]{2}|@|(?:token|password|secret|api[_-]?key|email|tel|phone|address|口座|暗証番号)\s*=/iu.test(decoded.normalize('NFKC'))) {
    throw Error('紹介リンクに秘密や個人情報を含めないでください。');
  }
  if (url.username || url.password || approval.status !== undefined && approval.status !== 'approved') {
    throw Error('承認を受けた紹介リンクが要ります。');
  }
  const place = provider as Place;
  const fitted = fitPost(listing || text.includes(link) ? text : text + '\n' + link, place,
    (body) => listing ? body + '\n' + url.href : body.replace(link, () => url.href));
  // 短くした後の文も、広告の表示と表現の点検を通す。
  if (!eveCheckAd(fitted.text).ok) throw Error('広告の表示・表現の点検に通っていません。');
  if (listing) return { provider: 'x' as const, bodyTemplate: fitted.text + '\n' + ownerLink, url: null, shortened: fitted.shortened };
  return { provider: place, url, bodyTemplate: fitted.text, shortened: fitted.shortened };
}

/** 実際の URL・アカウント識別子・予約時刻を見本の記録や画面に返さない。 */
export async function evePrepareSnsPost(input: Input) {
  const { provider, bodyTemplate, url, shortened } = prepare(input, Object.hasOwn(input, '販売ページ文'));
  const text = bodyTemplate.replace(link, '（公開前にリンクを入れてください）');
  const imageInput = input[url ? '図・画像素材' : '表紙・見本画像'];
  const image = imageInput === undefined ? null : await evePublicImage(imageInput);
  return {
    status: 'prepared', text, bodyTemplate, ownerRequired: true, provider, publish: 'owner-required',
    ...(image ? { image: { path: image.path, sha256: image.sha256 } } : {}),
    ...(url ? { affiliateHost: url.host } : {}), officialRules: 'unconfirmed', connection: 'missing',
    instructions: [
      ...(shortened ? ['投稿先の文字数に合わせて、後ろの文を省きました。足りない所が無いか読んでください。'] : []),
      url ? '投稿先で広告表示と本文を読み、承認された紹介リンクを入れてください。' : '紹介文を読み、公開した販売ページのリンクを入れてください。',
      '公式の投稿口を確認できない場合は、自分で投稿してください。投稿後に URL を返してください。',
    ],
  };
}

/** 本人が別途選んだ接続先と日時を、既存の予約投稿の下書きに変換する。権限は付与しない。 */
export function evePrepareSnsDraft(input: Input) {
  if (input.ownerConfirmed !== true) throw Error('本人の明示確認が必要です。');
  const { provider, bodyTemplate, url } = prepare(input);
  if (!url || Object.hasOwn(input, '販売ページ文')) throw Error('販売ページの紹介は本人が行います。');
  const rules = object(input.officialRules);
  if (provider === 'pinterest' || provider !== input.provider || typeof rules.checkedOn !== 'string' || !rules.checkedOn ||
      typeof rules.scope !== 'string' || !rules.scope || !Number.isSafeInteger(rules.maxChars) || !Number.isSafeInteger(rules.maxImages)) {
    throw Error(NOAH_SNS_POST_UNCHECKED);
  }
  const account = object(input.connection);
  const accountId = input.accountId;
  if (provider !== account.provider || typeof accountId !== 'string' || account.accountId !== accountId) throw Error('接続先が違います。');
  const posting = rules as NoahSnsPostRules & { scope: string };
  const { ready } = noahSnsPostTargets([{ provider, label: provider, status: 'ready', posting }], [{
    provider, accountId, username: '', status: String(account.status), sending: String(account.sending),
    scopes: Array.isArray(account.scopes) ? account.scopes.filter((s): s is string => typeof s === 'string') : [],
  }]);
  if (!ready.length) throw Error('接続先と投稿権限を確認してください。');
  if (typeof input.localTime !== 'string' || typeof input.timeZone !== 'string') throw Error('投稿日時が必要です。');
  const draft: NoahSnsPostDraft = {
    provider, accountId, body: bodyTemplate.replace(link, () => url.href),
    imageRefs: (input.imageRefs ?? []) as string[], localTime: input.localTime, timeZone: input.timeZone,
  };
  const validated = requireNoahSnsPost(draft, posting, typeof input.now === 'number' ? input.now : Date.now());
  return {
    draft, validated, confirmation: NOAH_SNS_POST_CONFIRMATION, input: draft, status: 'ready', ownerRequired: true,
    handoff: 'noah-sns-post/create', text: bodyTemplate.replace(link, '（紹介リンク）'),
    instructions: ['予約投稿の下書きで内容と日時を読み、予約するか決めてください。'],
  };
}

/** 投稿先の検査・権限・上限は create がサーバーの値でもう一度確かめる。予約・送信の口を受け取らない。 */
export function eveSaveSnsDraft(posts: Pick<ReturnType<typeof createNoahSnsPosts>, 'create'>,
  owner: string, draftId: string, input: Input) {
  return posts.create(owner, draftId, evePrepareSnsDraft(input).draft);
}
