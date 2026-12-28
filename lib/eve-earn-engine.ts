/** 作業票 415。続けて任せる「稼ぐ」の行から、時の来た回を 1 工程だけ進める。 */
import { eveAdvanceRun, eveNewRun, eveReadySteps, eveSubmitOwner, eveNeedsPageUrl, type EveRun } from './eve-combination-run.ts';
import { eveCombinationFromBlueprint, eveStepIsOutward, type EveCombination, type EveStep } from './eve-combination.ts';
import type { EveAgentCaller } from './eve-combination-paper.ts';
import { EVE_DEMAND_FILE, EVE_VERIFIED, eveCombinationFile } from './eve-combination-catalog.ts';
import { eveEarnActive as usable, eveEarnChoices, eveEarnOwned, eveEarnRegistration, registrationKey, eveEarnRevokedRows, eveEarnApprovalRows, type EarnHistory } from './eve-earn-selection.ts';
import { eveEarnTrial } from './eve-earn-trial.ts';
import { EVE_EARN_TERMS_URL } from './eve-earn-public-read.ts';
import { eveBoundDigitalFiles, eveDigitalFiles, eveEarnDigitalSteps } from './eve-earn-digital.ts';
import { eveInventWaiting, eveInvents } from './eve-earn-invent.ts';
import { eveInventAsksResult, eveInventResult } from './eve-invent-result.ts';
import { EVE_EARN_LIMIT } from './eve-earn-plan.ts';
import { eveListingPack } from './eve-earn-listing.ts';
import { eveToolReady } from './eve-part-tools.ts';
import { eveGigSource } from './eve-earn-gig.ts';
import { NOAH_CREATE_INFLUENCER } from './noah-create-influencer.ts';
import { eveCreates, eveCreateOfficial, eveCreateBrief, eveCreateDayCount, eveCreatePlanForRun, eveCreateOwnerPost } from './eve-earn-create.ts';
import { EveEarnPartPreparingError } from './eve-earn-parts.ts';
import { eveParseCsv, eveReadResults } from './eve-part-results.ts';
import { eveOfferFromDemand } from './eve-part-offers.ts';
import { EVE_VERIFY_TASKS } from './eve-verify.ts';
import { NOAH_ACCOUNTS, NOAH_BUILTIN_CAPABILITIES, noahBusinessAllowance, type NoahBlueprint } from './noah-business.ts';
import { NOAH_STANDING_LIMITS as L } from './noah-standing-contract.ts';
import type { NoahSnsCipher } from './noah-sns-accounts.ts';
import type { createEveEarnStore, EveEarnRow } from './eve-earn-store.ts';

export { parseNoahCreateFlag as eveEarnCreateOpen } from './noah-create.ts';

export type EarnParts = { call: EveAgentCaller; versionOf(ref: string): Promise<string | null> };
export type EarnIdentity = { ownerId: string; agentId: string };
export type EarnPayload = { combination: EveCombination; run: EveRun; ledger?: ReturnType<typeof eveEarnTrial>; approvalRevoked?: true; retryAfterRevoked?: true; createKind?: typeof NOAH_CREATE_INFLUENCER; createPlan?: ReturnType<typeof eveCreatePlanForRun> };
type Store = ReturnType<typeof createEveEarnStore>;
type EarnDeps = {
  /** 専用の運転を動かさず、計画を作る時も既存の NOAH_CREATE の門を通す。 */
  createOpen?: boolean;
  store: Store;
  cipher: NoahSnsCipher;
  parts: EarnParts;
  now: () => number;
  /** 設定を先に確認する。閉じた人の DB を読まない。 */
  open(owner: string): Promise<boolean>;
  live(who: EarnIdentity): Promise<boolean>;
  /** 本人が再利用を許した接続先の番号だけ。明示した回 1 つだけを進める従来の使い方では省略。 */
  gigAllowed?(who: EarnIdentity): Promise<boolean>;
  gigPosting?(blueprint: string): Promise<unknown>;
  gigReady?(blueprint: string): Promise<boolean>;
  /** 読める受注と、応募との対応が確かめられた時だけ使う。応募した URL は受注情報ではない。 */
  gigOrder?(row: EveEarnRow): Promise<{ '応募・受注情報': unknown; 交付要件: unknown } | null>;
  /** 既存の受信台帳がこの回との対応を確かめた1件だけ。本人の返事や公開 URL を相手の連絡として読まない。 */
  supportReceipt?(row: EveEarnRow): Promise<{
    ownerId: string; agentId: string; runId: string; blueprintId: string;
    channel: 'sns' | 'order'; receipt: unknown;
  } | null>;
  accounts?(owner: string): Promise<readonly string[]>;
  uuid?: () => string;
};
const aad = (row: Pick<EveEarnRow, 'id' | 'agentId' | 'blueprintId' | 'combinationVersion'>) =>
  ['eve-earn-run/1', row.agentId, row.id, row.blueprintId, row.combinationVersion].join('\0');
const OMIT = Symbol('eve-earn-omit');
const decodeRepeated = (value: string) => {
  let decoded = value;
  for (let i = 0; i < 8; i++) {
    let next: string;
    try { next = decodeURIComponent(decoded); } catch { return `${decoded}\u0000invalid-percent-escape`; }
    if (next === decoded) break;
    decoded = next;
  }
  return /%[a-f0-9]{2}/iu.test(decoded) ? decoded + '\u0000invalid-percent-escape' : decoded;
};

const estimateKey = (key: string) => {
  const normalized = decodeRepeated(key).normalize('NFKC').replace(/[\s_.-]+/gu, '').toLowerCase();
  return /^(?:expected|estimate|estimated|forecast|projected|predicted|potential)(?:amount|price|revenue|income|profit|earning|earnings|yen|jpy|value|charge|total|rate|sales)?(?:yen|jpy)?$/u.test(normalized) ||
    /^(?:見込み|推定|予想|想定|概算|見積(?:もり)?|予測)(?:額|金額|価格|単価|売上|収益|利益|報酬|円|合計|値)?$/u.test(normalized);
};

const estimateText = (value: string) => {
  const text = decodeRepeated(value).normalize('NFKC');
  if (!/見込み|推定|予想|想定|概算|見積|予測|estimate|expected|forecast|projected|predicted|potential/iu.test(text)) return false;
  const word = '(?:見込み|推定|予想|想定|概算|見積(?:もり)?|予測|estimate(?:d)?|expected|forecast|projected|predicted|potential)';
  const money = '(?:(?:¥|￥|\\$|€|£)\\s*[0-9][0-9,]{0,24}(?:\\.[0-9]+)?|[0-9][0-9,]{0,24}(?:\\.[0-9]+)?\\s*(?:円|円相当|JPY|YEN|USD|ドル|dollars?))';
  const amountWord = '(?:額|金額|価格|単価|売上|収益|利益|報酬|amount|price|revenue|income|profit|earning|earnings|yen|jpy|value|charge)';
  return new RegExp(`${word}[^\\n]{0,80}${money}|${money}[^\\n]{0,80}${word}|${word}[^\\n]{0,60}${amountWord}[^\\n]{0,60}[0-9][0-9,]{0,24}(?:\\.[0-9]+)?`, 'iu').test(text);
};

const sanitizeEstimates = (key: string | undefined, value: unknown): unknown => {
  if (key !== undefined && estimateKey(key)) return OMIT;
  if (typeof value === 'string' && ((key === 'basis' && /(?:見込み|推定|予想|想定|概算|見積|予測|estimate|expected|forecast|projected|predicted|potential)/iu.test(decodeRepeated(value))) || estimateText(value))) return OMIT;
  if (Array.isArray(value)) return value.map((item, index) => sanitizeEstimates(String(index), item)).filter((item) => item !== OMIT);
  if (value && typeof value === 'object') {
    const result = Object.create(null) as Record<string, unknown>;
    for (const [childKey, child] of Object.entries(value)) {
      const clean = sanitizeEstimates(childKey, child);
      if (clean !== OMIT) result[childKey] = clean;
    }
    if (Object.keys(value).length > 0 && Object.keys(result).length === 0) return OMIT;
    return result;
  }
  return value;
};

// 見込みは選択にだけ使う。本人が後で読む出力や暗号化する記録には移さない。
export const withoutEstimates = (value: unknown) => {
  const clean = sanitizeEstimates(undefined, value);
  return clean === OMIT || clean === undefined ? undefined : JSON.parse(JSON.stringify(clean)) as unknown;
};

const SECRET_TEXT = /password|passwd|passcode|secret|token|api[_-]?key|private[_-]?key|\b(?:pin|card(?:[_-]?number)?|credit[_-]?card|account[_-]?number|bank(?:ing)?(?:[ _-]+(?:account|information|info|details))?|routing[_-]?number|sort[_-]?code)\b|パスワード|暗証(?:番号)?|口座(?:番号|情報)?|銀行(?:情報|口座|番号)|カード番号|秘密鍵|-----BEGIN/iu;
const SECRET_VALUE = /(?<!\d)(?:\d[ -]?){13,19}(?!\d)|(?:pin|passcode|暗証(?:番号)?|口座(?:番号|情報)?|銀行(?:情報|口座|番号)|account[_-]?number|routing[_-]?number|sort[_-]?code)\s*[:=：]\s*[\p{N}A-Za-z][\p{N}A-Za-z -]{2,}/iu;
const hasSecret = (value: string) => {
  const decoded = decodeRepeated(value).normalize('NFKC');
  return decoded.includes('\u0000invalid-percent-escape') || SECRET_TEXT.test(decoded) || SECRET_VALUE.test(decoded);
};
// 埋め込み URL・フラグメントも同じ検査を通す。問い合わせ先や見込み額を回に残さない。
function privateUrlPart(value: string) {
  if (hasSecret(value)) return true;
  const decoded = decodeRepeated(value).normalize('NFKC').replace(/\+/gu, ' ');
  if (/[^\s/?#=&@]+@[^\s/?#=&@]+\.[^\s/?#=&@]+|(?:^|[^\d])(?:0|\+?81)[\d ()-]{8,15}\d(?!\d)/u.test(decoded) || estimateText(decoded)) return true;
  return decoded.split(/[?&#;=]/u).some((piece) => {
    const key = piece.replace(/[\s_.-]+/gu, '');
    return estimateKey(key) || /^(?:(?:contact|user|owner|billing|shipping|home|mobile)?(?:email|mail|emailaddress|phone|phonenumber|telephone|tel|address|postcode|zipcode|fullname|firstname|lastname)|氏名|電話(?:番号)?|住所|郵便番号|メール(?:アドレス)?)$/iu.test(key);
  });
}
/** 本人に返せる公開用の本文だけを残す。入力・添付一式・連絡先・返事の URL や CSV は画面へ戻さない。 */
export function eveEarnMaterial(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const item = value as Record<string, unknown>;
  if (item.status !== 'prepared') return;
  const instructions = Array.isArray(item.instructions) && item.instructions.every((part) => typeof part === 'string')
    ? item.instructions.join('\n') : undefined;
  const source = typeof item.text === 'string' ? item.text : typeof item.html === 'string' ? item.html : instructions;
  if (!source || source.length > 100_000) return;
  // HTML は文章と改行だけを残す。属性・埋め込み・実行できる物は返さない。
  const text = source.replace(/<a\s[^>]*href="[^"]*"[^>]*>([^<>]*)<\/a>/giu, '$1（公開前にリンクを入れてください）')
    .replace(/<(?:br\s*\/?|\/p|\/h[1-6])>/giu, '\n')
    .replace(/<(?:p(?: class="pr")?|h[1-6]|\/?small)>/giu, '').trim();
  const decoded = decodeRepeated(text).normalize('NFKC');
  if (!decoded || privateUrlPart(decoded) || /[<>@]|&#|&(?:commat|colon|lt|gt);|(?:https?|mailto|tel):|www\./iu.test(decoded) || /\p{Cc}/u.test(decoded.replace(/[\r\n\t]/gu, ''))) return;
  if (/(?:[0-9][ .()-]*){7,}|(?:氏名|住所|電話|メール|名前|氏姓|name|address|phone|email)\s*[:=：]|(?:^|\n)[^\n]*[,\t][^\n]*[,\t]/iu.test(decoded)) return;
  return text;
}

/**
 * 画面では本文のみ。本人のダウンロード時に、暗号内の済んだ工程から同じ一式を
 * 組み直す。出力の hash を照合し、検収前のもの・別のリンク・入力原本は渡さない。
 */
export async function eveEarnPublication(item: EarnHistory, stepId: string): Promise<Uint8Array | null> {
  const { row, run, combination } = item;
  const step = combination.steps.find(s => s.id === stepId), current = run.steps[stepId];
  if (item.approvalRevoked || !usable(row) || current?.state !== 'owner' || !current.outputSha256 ||
    !step || !['site.host', 'publish.blog'].includes(step.capability ?? '') || !eveStepIsOutward(step)) return null;
  const input: Record<string, unknown> = {};
  for (const { from, material } of step.flow?.dataFrom ?? []) {
    if (run.steps[from]?.state !== 'done') return null;
    input[material] = run.steps[from].output;
  }
  try {
    const approval = input['提携承認または申請結果'] as { status?: unknown; affiliateUrl?: unknown } | undefined;
    const apply = combination.steps.find(s => s.flow?.outputs?.includes('提携承認または申請結果'));
    if (!apply || approval?.status !== 'approved') return null;
    const validated = eveEarnAnswer(apply, { affiliateUrl: approval.affiliateUrl });
    const { eveAffiliateUrl, evePrepareBundle } = await import('./eve-part-host.ts');
    const url = eveAffiliateUrl(validated).href;
    const { evePrepareBlogPost } = await import('./eve-part-blog.ts');
    const { eveStableJson } = await import('./eve-glue.ts');
    const result = step.capability === 'site.host' ? await evePrepareBundle(input) : await evePrepareBlogPost(input);
    const digest = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))),
      b => b.toString(16).padStart(2, '0')).join('');
    const enc = new TextEncoder();
    if (await digest(enc.encode(eveStableJson(withoutEstimates(result)))) !== current.outputSha256) return null;
    const html = 'files' in result ? result.files.find(f => f.path === 'index.html')?.text : result.html;
    if (!html || html.length > 100_000 || /<(?:script|iframe|object|embed|form|link|base|img)\b|\bon[a-z]+\s*=|@import|url\(/iu.test(html)) return null;
    const escaped = url.replace(/&/gu, '&amp;').replace(/"/gu, '&quot;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
    const links = [...html.matchAll(/\bhref="([^"]*)"/gu)];
    if (!links.length || links.some(link => link[1] !== escaped)) return null;
    const { eveHtmlText, eveCheckAd } = await import('./eve-part-adcheck.ts');
    if (!eveCheckAd(html).ok || !eveEarnMaterial({ status: 'prepared', text: eveHtmlText(html) })) return null;
    const files: { name: string; bytes: Uint8Array; attrs: number; os: number }[] = [];
    const add = (name: string, bytes: Uint8Array) => files.push({ name, bytes, attrs: 0, os: 0 });
    add('index.html', enc.encode(html));
    if ('wxr' in result) {
      if (!eveEarnMaterial({ status: 'prepared', text: result.title })) return null;
      add('post.xml', enc.encode(result.wxr));
    }
    const image = input['図・画像素材'] as { mime?: unknown; base64?: unknown; sha256?: unknown; bytes?: unknown } | undefined;
    if (!image || image.mime !== 'image/png' || typeof image.base64 !== 'string' || image.base64.length > 7_000_000) return null;
    const png = Uint8Array.from(atob(image.base64), c => c.charCodeAt(0));
    if (png.length > 5_000_000 || png.length !== image.bytes || await digest(png) !== image.sha256
       || ![137,80,78,71,13,10,26,10].every((b, i) => png[i] === b)) return null;
    add('eyecatch.png', png);
    add('README.txt', enc.encode(result.instructions.join('\n')));
    const { writeNoahArchive } = await import('./noah-source-archive.ts');
    return writeNoahArchive(files);
  } catch { return null; }
}

const free = { perRunYen: noahBusinessAllowance({ seedYen: 0, approvedYen: 0, spentYen: 0 }), trialYen: 0 };

function partArgs(step: EveStep, steps: readonly EveStep[], blueprint?: string) {
  const args: Record<string, string> = { ...step.agent?.args };
  if (step.capability === 'research.market') args.topic = '{テーマ}';
  if (['tool.spec', 'gig.apply', 'gig.deliver'].includes(step.capability ?? '') && blueprint) args.blueprint = blueprint;
  if (step.capability === 'research.terms' && step.account) {
    args.account = step.account;
    if (Object.hasOwn(EVE_EARN_TERMS_URL, step.account)) args.url = EVE_EARN_TERMS_URL[step.account];
  }
  if (step.capability === 'research.offer') {
    const asp = NOAH_ACCOUNTS.find((a) => a.kind === 'asp' && steps.some((s) => s.account === a.id));
    if (asp) args.asp = asp.label;
  }
  if (step.capability === 'content.script') {
    args.brief = step.id === 'store-text' && blueprint?.startsWith('tool:')
      ? '{テーマ}の説明を書く。端末内で処理する点、必要な権限、無料回数と料金は本人が確認する点を明記する。'
      : step.id === 'write' ? '{テーマ}の作業用シートの使い方を書く。手順を挙げ、初めての人にも分かる例を入れる。'
      : step.id === 'listing' && blueprint?.startsWith('gig:') ? '{テーマ}で引き受ける仕事の内容と、納品前に人が確認する点を書く。価格や日程を約束しない。'
      : step.id === 'listing' ? '{テーマ}の作業用シートの使い方を紹介する。PDF・表・テンプレートが含まれる。'
      : '{テーマ}を比べる時に公式案内で確かめる事を短く書く。';
  }
  if (step.capability === 'content.image' && (step.after?.includes('copy') || step.id === 'cover' || step.id === 'listing-image')) args.title = '{テーマ}';
  if (step.capability === 'publish.sns' && step.account) args.account = step.account;
  return args;
}

/** 現行の需要台帳に、この設計図の ASP の案件があるかだけを先に確かめる。 */
function offerLedgerReady(step: EveStep, steps: readonly EveStep[]) {
  if (step.capability !== 'research.offer') return true;
  const asp = step.agent?.args?.asp ?? NOAH_ACCOUNTS.find((account) =>
    account.kind === 'asp' && steps.some((candidate) => candidate.account === account.id))?.label;
  if (!asp) return true;
  return EVE_DEMAND_FILE.some((demand) => eveOfferFromDemand(demand)?.place === asp);
}

/** 登録や外へ出す工程を自動に替えない。確認済みの部品と、同じ見本の検査を一緒に当てる。 */
export async function eveEarnCombination(plan: NoahBlueprint, parts: Pick<EarnParts, 'versionOf'>): Promise<EveCombination> {
  const { combination } = eveCombinationFromBlueprint(plan, { budget: free });
  const steps: EveStep[] = [];
  // A8 ブログの接続済みの工程を使う。登録・媒体の先後は設計図のまま、
  // 公開物を組む前に広告の検査と本人の提携結果がそろう形にする。
  const template = eveCombinationFile('affiliate:ai-agent-cloud:blog:a8')!;
  const wired = plan.model === 'affiliate' && plan.accounts.includes('asp-a8') && plan.id.endsWith(':blog');
  const original = new Map(combination.steps.map((s) => [s.id, s]));
  const fromSample = (id: string) => template.steps.find((s) => s.id === id)!;
  // SNS の紹介も同じ無料部品を使う。案件は設計図が選んだ ASP の物だけ。
  const sns = plan.model === 'affiliate' && combination.steps.some((s) => s.capability === 'publish.sns');
  const hasImage = sns && original.has('image');
  const prepared = combination.steps.map((step): EveStep => {
    if (!sns) return step;
    if (step.id === 'offers') return { ...fromSample('offers'), after: step.after };
    if (step.id === 'lp') return fromSample(step.id);
    if (step.id === 'copy') return { ...step, flow: { ...step.flow!, outputs: ['文章・コピー', '公開用コンテンツ'] } };
    if (step.id === 'image') return { ...fromSample('image'), after: ['copy'],
      flow: { inputs: ['文章・コピー'], outputs: ['図・画像素材'], dataFrom: [{ from: 'copy', material: '文章・コピー' }] } };
    if (step.id === 'disclose') return { ...step, after: ['copy', 'lp'], flow: {
      inputs: ['公開用コンテンツ', '紹介 LP'], outputs: ['広告表示・表現の確認結果'], gate: true,
      dataFrom: [{ from: 'copy', material: '公開用コンテンツ' }, { from: 'lp', material: '紹介 LP' }],
    } };
    if (step.capability === 'publish.sns') {
      const dataFrom = [
        { from: 'disclose', material: '広告表示・表現の確認結果' },
        { from: 'apply', material: '提携承認または申請結果' },
        { from: 'copy', material: '公開用コンテンツ' },
        ...(hasImage ? [{ from: 'image', material: '図・画像素材' }] : []),
      ];
      const inputs = [...new Set([
        ...(step.flow?.inputs?.filter((input) => input !== '金融表現の承認') ?? []),
        '広告表示・表現の確認結果',
        ...(hasImage ? ['図・画像素材'] : []),
      ])];
      return { ...step, after: [...new Set([...step.after ?? [], 'copy', 'disclose', 'lp-host', ...(hasImage ? ['image'] : [])])],
        flow: { ...step.flow!, inputs, dataFrom } };
    }
    return step;
  });
  const source = wired ? [
    ...combination.steps.filter((s) => s.id.startsWith('rules:') || s.id.startsWith('signup:') || s.id.startsWith('media:')),
    original.get('research')!,
    { ...fromSample('offers'), after: original.get('offers')!.after },
    original.get('apply')!, ...template.steps.slice(template.steps.findIndex((s) => s.id === 'brief')),
  ] : (plan.model === 'digital' ? eveEarnDigitalSteps(prepared) : prepared).flatMap((s): EveStep[] => {
    // 紹介文・LP の点検を済ませてから、本人が公開する一式を作る。文字だけの媒体で画像を待たない。
    if (sns && s.id === 'lp-host') return [];
    if (sns && s.id === 'disclose') {
      const host = fromSample('lp-host');
      if (original.has('image')) return [s, host];
      const flow = host.flow!;
      return [s, { ...host, after: host.after?.filter((id) => id !== 'image'), flow: {
        ...flow, inputs: flow.inputs.filter((key) => key !== '図・画像素材'),
        dataFrom: flow.dataFrom?.filter(({ from }) => from !== 'image'),
      } }];
    }
    if (s.capability !== 'tracking.results') return [s];
    const id = 'export:results';
    return [{ id, kind: 'human', label: '成果の CSV を書き出す', reason: '売り場にログインして書き出すのは本人です。',
      after: s.after, flow: { inputs: [], outputs: ['成果の CSV'] } },
    { ...s, after: [id], flow: { inputs: ['成果の CSV'], outputs: ['成果・売上の集計'], dataFrom: [{ from: id, material: '成果の CSV' }] } }];
  });
  for (const step of source) {
    const ref = step.capability && EVE_VERIFIED[step.capability]?.[0];
    const accept = step.accept ?? EVE_VERIFY_TASKS.find((t) => t.capability === step.capability)?.accept;
    if (step.kind !== 'auto' || !ref || !accept) { steps.push(step); continue; }
    const version = await parts.versionOf(ref).catch(() => null);
    const args = partArgs(step, source, plan.id);
    steps.push({ ...step, accept: step.capability === 'compliance.check' && accept.type === 'json'
      ? { ...accept, mustBeTrue: ['ok'] } : accept, agent: version ? { ref, version, tool: 'run', args } : undefined });
  }
  // 売り場を通さず相手に渡すので、終わりの証拠は相手の支払いと銀行の入金。
  return { ...combination, steps, ...(eveInvents(plan.id) ? { exit: { ...combination.exit, source: '相手からの支払いの記録と、銀行の入金' } } : {}) };
}

/** 値は暗号の中だけ。画面からは 1 項目、決めた形だけを受け取り、最後に既存の検査を通す。 */
export function eveEarnAnswer(step: EveStep, given: unknown) {
  if (!given || typeof given !== 'object' || Array.isArray(given) || Object.keys(given).length !== 1) throw Error('invalid-answer');
  const outputs = step.flow?.outputs ?? [];
  const field = eveInventAsksResult(step) ? 'result' : outputs.includes('提携承認または申請結果') ? 'affiliateUrl' : outputs.includes('成果の CSV') ? 'csv'
    : eveNeedsPageUrl(step) ? 'url' : 'note';
  const value = (given as Record<string, unknown>)[field];
  if (typeof value !== 'string' || !value.trim() || !Object.hasOwn(given, field)) throw Error('invalid-answer');
  if (field === 'note' && value !== '済んだ') throw Error('invalid-answer');
  if (field === 'result' && !eveInventResult(value)) throw Error('invalid-answer');
  if (hasSecret(value)) throw Error('invalid-answer');
  if (field === 'csv') {
    if (new TextEncoder().encode(value).length > 500_000) throw Error('invalid-answer');
    const [heading, ...rows] = eveParseCsv(value);
    const result = eveReadResults({ csv: value });
    const width = result.format === 'daily' ? 5 : 4;
    // 成果に不要な個人情報の列を保管しない。件数や報酬を推測で埋めない。
    if (!heading || heading.length !== width || !rows.length || rows.some((r) => r.length !== width)) throw Error('invalid-answer');
    const date = heading.findIndex((v) => v.trim() === (result.format === 'daily' ? '日付' : '売上日時'));
    const id = heading.findIndex((v) => v.trim() === '売上番号');
    if (rows.some((r) => !/^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?: \d{1,2}:\d\d(?::\d\d)?)?$/u.test(r[date]) ||
      (id >= 0 && !/^[a-zA-Z0-9_-]{1,64}$/u.test(r[id])))) throw Error('invalid-answer');
  }
  if (field === 'url' || field === 'affiliateUrl') {
    if (value.length > 8192) throw Error('invalid-answer');
    let url: URL;
    try { url = new URL(value); } catch { throw Error('invalid-answer'); }
    const parts = [url.href, url.search, url.hash, ...Array.from(url.searchParams).flatMap(([key, item]) => [key, item, `${key}=${item}`])];
    if (url.protocol !== 'https:' || url.username || url.password || parts.some(privateUrlPart)) throw Error('invalid-answer');
  }
  return { [field]: value };
}

/** 同じ本人・同じ運転・同じ設計図の直前の回で、同じ案件に本人が返した承認だけ。 */
export function eveEarnReusableApproval(step: EveStep, current: EarnHistory, history: readonly EarnHistory[]) {
  if (step.id !== 'apply' || step.kind !== 'tap' || !step.flow?.outputs?.includes('提携承認または申請結果')) return;
  const prior = history.filter(h => h.row.id !== current.row.id && h.row.ownerId === current.row.ownerId
    && h.row.agentId === current.row.agentId && h.row.blueprintId === current.row.blueprintId).at(-1);
  if (!prior || prior.approvalRevoked || prior.row.state !== 'finished') return;
  const chosen = (item: EarnHistory) => {
    const box = item.run.steps.offers?.output as { chosen?: unknown; offers?: { id: string }[] } | undefined;
    return item.run.steps.offers?.state === 'done' && typeof box?.chosen === 'string' && box.offers?.some(o => o.id === box.chosen) ? box.chosen : null;
  };
  if (!chosen(current) || chosen(current) !== chosen(prior)) return;
  const prevStep = prior.combination.steps.find(s => s.id === step.id);
  const old = prior.run.steps[step.id];
  const approval = old?.output as { status?: unknown; affiliateUrl?: unknown } | undefined;
  if (!prevStep || prevStep.account !== step.account || old?.state !== 'done' || approval?.status !== 'approved'
    || (!prior.run.owner.some(o => o.step === step.id) && !old.approvalFrom)) return;
  try {
    const value = eveEarnAnswer(step, { affiliateUrl: approval.affiliateUrl });
    return { step: step.id, affiliateUrl: value.affiliateUrl, sourceRunId: old.approvalFrom ?? prior.row.id };
  } catch { return; }
}

export function createEveEarnEngine(deps: EarnDeps) {
  const { store, now, cipher, parts } = deps;
  const allowed = async (who: EarnIdentity, blueprint?: string) => await deps.open(who.ownerId) && await deps.live(who)
    && (!blueprint?.startsWith('gig:') || !!await deps.gigAllowed?.(who));
  async function read(row: EveEarnRow) {
    const data = await cipher.open<EarnPayload>(row.ownerId, aad(row), row.payloadCipher);
    if (data.run.runId !== row.id || data.combination.blueprint !== row.blueprintId || data.run.version !== row.combinationVersion
      || data.combination.id !== data.run.combinationId || data.combination.version !== row.combinationVersion) throw Error('wrong-run');
    return data;
  }
  async function start(who: EarnIdentity, combination: EveCombination, source: Record<string, unknown> | 'selected') {
    if (!combination.blueprint || combination.finance || !await allowed(who, combination.blueprint)) return false;
    const id = deps.uuid?.() ?? crypto.randomUUID(), at = now();
    const row: EveEarnRow = { ...who, id, blueprintId: combination.blueprint, combinationVersion: combination.version,
      state: 'running', nextAt: at, leaseUntil: null, revision: 1, payloadCipher: '', createdAt: at, updatedAt: at, inFlight: null };
    const c = { ...combination, demand: null, budget: free };
    // 同じ設計図でも、既存の回やテーマを指定した紹介を途中から「仕事を作る」に替えない。
    // 選択時にだけ種類を暗号内へ固定する。本人の入力・部品の出力から印を受け取らない。
    const inputs = source === 'selected' ? { テーマ: c.title, 需要の台帳: EVE_DEMAND_FILE } : source;
    const data: EarnPayload = { combination: c, run: eveNewRun(c, id, withoutEstimates(inputs) as Record<string, unknown>, at) };
    if (source === 'selected' && eveCreates(c.blueprint)) {
      if (deps.createOpen !== true || eveCreateOfficial() === 'never') return false;
      data.createKind = NOAH_CREATE_INFLUENCER;
    }
    row.payloadCipher = await cipher.seal(who.ownerId, aad(row), data);
    return store.create(row);
  }
  async function submit(who: EarnIdentity, id: string, stepId: string, given: unknown) {
    if (!await allowed(who)) return false;
    const row = (await store.list(who.ownerId, who.agentId)).find((r) => r.id === id && usable(r) && !r.inFlight);
    if (!row || !await allowed(who, row.blueprintId)) return false;
    const current = await read(row);
    if (current.createKind && (deps.createOpen !== true || eveCreateOfficial() === 'never')) return false;
    const { combination, run } = current;
    const step = combination.steps.find((s) => s.id === stepId);
    if (!step || run.steps[stepId]?.state !== 'owner') return false;
    if (stepId === 'publish' && row.blueprintId.startsWith('digital:') &&
        (await eveDigitalFiles({ row, combination, run })).length !== 4) return false;
    if (stepId === 'promote' && row.blueprintId.startsWith('digital:') &&
        (await eveBoundDigitalFiles({ row, combination, run })).length !== 4) return false;
    if (eveInvents(row.blueprintId) && ['check', 'hand'].includes(stepId) && (await eveBoundDigitalFiles({ row, combination, run })).length !== 4) return false;
    const updated = await eveSubmitOwner(combination, run, stepId, eveEarnAnswer(step, given), now());
    const payloadCipher = await cipher.seal(who.ownerId, aad(row), { ...current, run: updated });
    const held = await store.claim(row, now(), now() + L.tickMs);
    if (!held || !await allowed(who, row.blueprintId)) return false;
    const finished = combination.steps.every((s) => updated.steps[s.id]?.state === 'done');
    const saved = await store.save(held, { state: finished ? 'finished' : 'running', event: 'submitted', stepId, reason: 'owner-returned', payloadCipher, now: now(), nextAt: now() });
    const key = registrationKey(step, row.blueprintId);
    if (saved && key && await allowed(who)) {
      const waiting = (await store.list(who.ownerId, who.agentId)).filter(r => r.id !== row.id && r.state === 'preparing' && r.nextAt > now() && !r.inFlight);
      for (const other of await historyFor(waiting)) {
        if (eveReadySteps(other.combination, other.run).some(s => registrationKey(s, other.row.blueprintId) === key)
          && await allowed(who, other.row.blueprintId)) await store.wakeRegistration(other.row, now());
      }
    }
    return saved;
  }
  async function historyFor(rows: EveEarnRow[]): Promise<EarnHistory[]> {
    return Promise.all(rows.map(async (row) => ({ row, ...await read(row) })));
  }
  async function fill(who: EarnIdentity, rows: EveEarnRow[], owned: Set<string>, until: number, limit = 3, history: EarnHistory[] = []) {
    let started = 0;
    const allowGig = !!await deps.gigAllowed?.(who);
    for (const plan of eveEarnChoices(owned, rows, allowGig, eveEarnRevokedRows(history), deps.createOpen).slice(0, limit)) {
      if (now() >= until || !await allowed(who)) break;
      const c = await eveEarnCombination(plan, parts);
      if (now() >= until) break;
      if (await start(who, c, 'selected')) started++;
    }
    return started;
  }
  async function advance(who: EarnIdentity, until: number, notify: (at: number) => Promise<void>) {
    if (!await allowed(who) || now() >= until) return false;
    // 保存後・通知前に落ちても同じ日の報告番号で再開する。新しい印は古い便で消さない。
    const deliver = async () => {
      const pending = await store.pendingNotice(who.ownerId, who.agentId);
      if (!pending || !await allowed(who)) return;
      await notify(pending.at);
      await store.noticed(pending.id, who.ownerId, pending.at);
    };
    await deliver();
    let rows = await store.list(who.ownerId, who.agentId);
    let history: EarnHistory[] = [];
    let owned = new Set<string>();
    if (deps.accounts) {
      const connected = await deps.accounts(who.ownerId).catch(() => null);
      if (!connected || !await allowed(who)) return false;
      history = await historyFor(rows);
      owned = eveEarnOwned(connected, history);
      if (await fill(who, rows, owned, until, 3, history)) {
        rows = await store.list(who.ownerId, who.agentId);
        history = await historyFor(rows);
      }
    }
    if (!deps.accounts && rows.length > 1) history = await historyFor(rows);
    if (now() >= until) return false;
    const gigs = rows.some((r) => usable(r) && r.blueprintId.startsWith('gig:')) && await deps.gigAllowed?.(who);
    const active = rows.filter(usable);
    const row = rows.filter((r) => usable(r) && !eveInventWaiting(r, active, EVE_EARN_LIMIT) && (gigs || !r.blueprintId.startsWith('gig:')) && r.nextAt <= now() && (r.leaseUntil ?? 0) <= now())
      .sort((a, b) => a.nextAt - b.nextAt || a.createdAt - b.createdAt)[0];
    if (!row) return false;
    const held = await store.claim(row, now(), now() + L.leaseStuckMs);
    if (!held) return false;
    const payload = await read(held);
    let { combination: c } = payload;
    const { run } = payload;
    const save = async (state: EveEarnRow['state'], event: Parameters<Store['save']>[1]['event'], stepId: string | null, reason: string) => {
      const payloadCipher = await cipher.seal(who.ownerId, aad(row), payload);
      if (!await allowed(who, row.blueprintId)) return false;
      const nextAt = now() + (state === 'preparing' || state === 'owner' ? 86_400_000 : 0);
      return store.save(held, { state, event, stepId, reason, nextAt, now: now(), payloadCipher });
    };
    // 呼んだ印と結果の保存の間で落ちた回。届いていないと証明できないので呼び直さない。
    if (held.inFlight) return save('stopped', 'stopped', held.inFlight, 'unknown-result');
    const creating = payload.createKind === NOAH_CREATE_INFLUENCER;
    if (payload.createKind !== undefined && (!creating || !eveCreates(row.blueprintId))) return save('stopped', 'stopped', null, 'create-blueprint');
    if (creating && eveCreateOfficial() === 'never') return save('stopped', 'stopped', null, 'official-never');
    if (creating && deps.createOpen !== true) return save('preparing', 'preparing', null, 'create-closed');
    const ready = eveReadySteps(c, run);
    let next: EveStep | undefined;
    let registeredStep: string | undefined;
    let preparingStep: EveStep | undefined;
    let toolWaiting: EveStep | undefined;
    let gigWaiting: EveStep | undefined;
    let supportWaiting: EveStep | undefined;
    let support: Awaited<ReturnType<NonNullable<EarnDeps['supportReceipt']>>> | undefined;
    for (let step of ready) {
      if (step.capability === 'support.reply') {
        support = await deps.supportReceipt?.(row).catch(() => null);
        if (!support || support.ownerId !== row.ownerId || support.agentId !== row.agentId ||
            support.runId !== row.id || support.blueprintId !== row.blueprintId ||
            (support.channel === 'sns'
              ? !row.blueprintId.startsWith('tool:') || (support.receipt as { rule?: { ownerId?: string } })?.rule?.ownerId !== row.ownerId
              : support.channel !== 'order' || !row.blueprintId.startsWith('gig:'))) {
          supportWaiting ??= step;
          continue;
        }
      }
      if ((step.capability === 'gig.apply' && (!deps.gigPosting || !eveGigSource(row.blueprintId) ||
          !await deps.gigReady?.(row.blueprintId).catch(() => false))) ||
          (step.capability === 'gig.deliver' && !deps.gigOrder)) {
        gigWaiting ??= step;
        continue;
      }
      // 実物のない分類・配布先を別の道具に置き換えない。見出し画像で画面写真を代用しない。
      if (row.blueprintId.startsWith('tool:') && (!eveToolReady(row.blueprintId) || step.id === 'store-image')) {
        toolWaiting ??= step;
        continue;
      }
      if (deps.accounts) {
        const registration = eveEarnRegistration(step, row, history, owned);
        if (registration === 'defer') continue;
        if (registration === 'reuse') registeredStep = step.id;
      }
      // 案件の一覧がまだ台帳に無い ASP は、検索結果を作らず、部品も呼ばずに待つ。
      // beforeCall より前に判定するので、呼び出しの印（inFlight）も残さない。
      if (step.capability === 'research.offer' && !offerLedgerReady(step, c.steps)) {
        preparingStep ??= step;
        continue;
      }
      if (!step.agent && step.kind === 'auto' && step.accept && step.capability) {
        // まだ一度も版を選べなかった工程に限り、見本の合格後に初めて版を固定する。
        const ref = EVE_VERIFIED[step.capability]?.[0];
        const version = ref && await parts.versionOf(ref).catch(() => null);
        if (ref && version) {
          const bound = { ...step, agent: { ref, version, tool: 'run', args: partArgs(step, c.steps, c.blueprint ?? undefined) } };
          c = { ...c, steps: c.steps.map((s) => s.id === bound.id ? bound : s) };
          payload.combination = c;
          step = bound;
        }
      }
      if (step.kind !== 'auto' || step.glue || c.keepForSelf.includes(step.id) || NOAH_BUILTIN_CAPABILITIES.includes(step.capability as never)) { next = step; break; }
      if (!step.agent || !step.accept || (step.costYen ?? 0) > 0 || !EVE_VERIFIED[step.capability ?? '']?.includes(step.agent.ref)) continue;
      if (await parts.versionOf(step.agent.ref).catch(() => null) === step.agent.version) { next = step; break; }
    }
    if (!next) {
      if (supportWaiting) return save('preparing', 'preparing', supportWaiting.id, 'support-receipt');
      if (gigWaiting) return save('preparing', 'preparing', gigWaiting.id,
        gigWaiting.capability === 'gig.apply' ? 'gig-source' : 'gig-order');
      if (toolWaiting) return save('preparing', 'preparing', toolWaiting.id,
        toolWaiting.id === 'store-image' ? 'tool-screenshot' : 'tool-not-checked');
      if (preparingStep) return save('preparing', 'preparing', preparingStep.id, 'offer-ledger-unavailable');
      if (ready.length) return save('preparing', 'preparing', ready[0].id, 'unverified-or-unavailable');
      if (Object.values(run.steps).some((s) => s.state === 'owner')) return save('owner', 'advanced', null, 'awaiting-owner');
      return save('finished', 'finished', null, 'complete');
    }
    if (now() >= until || !await allowed(who, row.blueprintId)) return false;
    if (creating && (next.id === 'copy' || next.id === 'image')) {
      const research = run.steps.research;
      if (research?.state !== 'done' || !next.agent) return save('preparing', 'preparing', next.id, 'create-research');
      try {
        const plan = eveCreatePlanForRun(row.blueprintId, research.output, Date.parse(research.at));
        payload.createPlan = plan;
        const args: Record<string, string> = next.id === 'copy' ? { brief: eveCreateBrief(plan) } : { title: plan.items[0].brief };
        // 版を変えず、実際に渡す指示をこの1工程の入力の指紋にも含める。
        const bound = { ...next, agent: { ...next.agent, args: { ...next.agent.args, ...args } } };
        c = { ...c, steps: c.steps.map((s) => s.id === bound.id ? bound : s) };
        payload.combination = c;
      } catch { return save('stopped', 'stopped', next.id, 'create-plan'); }
    }
    if (next.id === 'promote' && row.blueprintId.startsWith('digital:') &&
        (await eveBoundDigitalFiles({ row, combination: c, run })).length !== 4) {
      return save('stopped', 'stopped', next.id, 'invalid-product');
    }
    const trial = deps.accounts && next.capability === 'optimize.rules'
      ? eveEarnTrial(history.filter((h) => h.row.blueprintId === row.blueprintId), now()) : null;
    // 見積もりは持たず、本人の暗号化した回に実測と判定だけを残す。
    if (trial) payload.ledger = trial;
    const controller = new AbortController();
    const cancelled = Error('not-dispatched');
    const expired = () => controller.signal.aborted || now() >= until || now() >= held.leaseUntil!;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(Error('deadline')); }, Math.max(1, until - now()));
      });
      payload.run = await Promise.race([deadline, eveAdvanceRun(c, run, {
        onlyStep: next.id, now, registeredStep, affiliateApproval: eveEarnReusableApproval(next, { row, ...payload }, history),
        ...(trial ? { trial: { 判断: ({ stop: '止める', continue: '続ける', scale: '増やす', wait: '待つ' })[trial.decision], 理由: trial.reason } } : {}),
        preparing: (err) => err instanceof EveEarnPartPreparingError,
        call: async (agent, input) => {
          // ここは呼出し印と委任状の再確認の後。本人の返事を募集本文や受注の代わりにしない。
          let verifiedInput = input;
          if (next.capability === 'support.reply') {
            if (!support || expired() || !await allowed(who, row.blueprintId)) throw Error('support-not-confirmed');
            verifiedInput = { channel: support.channel, receipt: support.receipt, blueprint: row.blueprintId, now: now() };
          }
          if (next.capability === 'gig.apply') {
            const posting = await deps.gigPosting?.(row.blueprintId);
            if (!posting || expired() || !await allowed(who, row.blueprintId)) throw Error('gig-source-not-confirmed');
            verifiedInput = { blueprint: row.blueprintId, '公開募集・応募条件': posting };
          }
          if (next.capability === 'gig.deliver') {
            const order = await deps.gigOrder?.(row);
            if (!order || expired() || !await allowed(who, row.blueprintId)) throw Error('gig-order-not-confirmed');
            verifiedInput = { ...order, blueprint: row.blueprintId };
          }
          const result = await parts.call(agent, verifiedInput);
          return { ...result, output: withoutEstimates(result.output) };
        },
        versionOf: async (ref) => await parts.versionOf(ref) ?? '',
        beforeCall: async (step) => {
          if (expired() || !await allowed(who, row.blueprintId) || !await store.mark(held, step.id, now())) throw cancelled;
          // 印の保存中に、停止・同意の取り消し・期限切れが起きることがある。
          // この時点でだけ未送信を保証できる。部品に渡した後の失敗では印を戻さない。
          if (expired() || !await allowed(who, row.blueprintId).catch(() => false) || expired()) {
            await store.releaseUnsent(held, step.id, now());
            throw cancelled;
          }
        },
      })]);
    } catch (error) {
      if (error === cancelled) return false;
      throw error;
    } finally { clearTimeout(timer); }
    const outcome = payload.run.steps[next.id];
    if (outcome.state === 'failed' || outcome.state === 'refused') return save('stopped', 'stopped', next.id, outcome.state);
    if (outcome.state === 'waiting') return save('preparing', 'preparing', next.id, 'version');
    if (trial?.decision === 'stop' && outcome.state === 'done') {
      const saved = await save('stopped', 'stopped', next.id, trial.reason);
      if (saved && now() < until) {
        // ここでは回の用意だけ。新しい部品を呼ぶのは次の合図。
        await fill(who, await store.list(who.ownerId, who.agentId), owned, until, 1, history);
      }
      return saved;
    }
    const owner = outcome.state === 'owner';
    if (creating && owner && next.id === 'publish:instagram') {
      try {
        if (!payload.createPlan) throw Error('create-plan');
        const count = eveCreateDayCount(deps.accounts ? history : await historyFor(rows), now());
        const draft = await eveCreateOwnerPost(c, payload.run, payload.createPlan, count);
        if (!eveEarnMaterial(draft)) throw Error('create-material');
        outcome.prepared = draft;
      } catch {
        // 検査を通らなかった一式は本人の番にも履歴にも置かない。再実行もしない。
        payload.run = run;
        return save('stopped', 'stopped', next.id, 'create-inspection');
      }
    }
    if (owner && next.id === 'publish' && row.blueprintId.startsWith('digital:') &&
        (await eveDigitalFiles({ row, combination: c, run: payload.run })).length !== 4) {
      return save('stopped', 'stopped', next.id, 'invalid-product');
    }
    if (owner && next.id === 'check' && eveInvents(row.blueprintId) && (await eveBoundDigitalFiles({ row, combination: c, run: payload.run })).length !== 4) {
      return save('stopped', 'stopped', next.id, 'invalid-product');
    }
    if (owner) {
      // prepared は表示用。返事の原本は前の工程で検査した物だけを使い、ここに複写しない。
      const text = next.id === 'price' && c.blueprint?.startsWith('tool:')
        ? eveEarnMaterial({ status: 'prepared', text: (payload.run.steps.spec?.output as { job?: string })?.job })
        : next.id === 'check' && eveInvents(c.blueprint) ? eveEarnMaterial({ status: 'prepared', text: payload.run.steps.write?.output })
        : next.id === 'deliver-check' && c.blueprint?.startsWith('gig:') ? eveEarnMaterial(payload.run.steps.deliver?.output)
        : next.capability === 'publish.listing' && (c.blueprint?.startsWith('digital:') || c.blueprint?.startsWith('gig:'))
        // 一式が画面の検査に通らない時は、今までどおり説明だけを渡す。
        ? eveEarnMaterial({ status: 'prepared', text: eveListingPack(c, payload.run) }) ?? eveEarnMaterial({ status: 'prepared', text: payload.run.steps.listing?.output })
        : eveEarnMaterial(outcome.prepared);
      outcome.prepared = text ? { status: 'prepared', text } : { status: 'prepared' };
    }
    const remaining = eveReadySteps(c, payload.run);
    const waiting = Object.values(payload.run.steps).some((s) => s.state === 'owner');
    const state = remaining.length ? 'running' : waiting ? 'owner' : 'finished';
    const saved = await save(state, owner ? 'owner' : state === 'finished' ? 'finished' : 'advanced', next.id, outcome.state);
    if (saved && owner) await deliver();
    return saved;
  }
  async function revokeApproval(who: EarnIdentity, id: string, revision: number) {
    if (!await allowed(who)) return false;
    const history = await historyFor(await store.list(who.ownerId, who.agentId));
    const item = eveEarnApprovalRows(history).find(h => h.row.id === id && h.row.revision === revision);
    if (!item || !await allowed(who, item.row.blueprintId)) return false;
    const { row, combination, run, ledger } = item;
    const payloadCipher = await cipher.seal(who.ownerId, aad(row), { combination, run, ledger, approvalRevoked: true, ...(usable(row) ? { retryAfterRevoked: true } : {}) });
    return await allowed(who, row.blueprintId) && await store.revokeApproval(row, payloadCipher, now());
  }
  return { start, advance, submit, read, revokeApproval };
}
