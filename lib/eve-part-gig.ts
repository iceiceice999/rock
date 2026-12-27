/** 作業票415。既存の募集判定・応募文・納品の手の引数検査で、本人が確かめる下書きを作る。 */
import { handArgs, NOAH_VENUES, readableVenue, type ProposalSendArgs } from './noah-hands.ts';
import { proposalContentOk } from './noah-hand-gate.ts';
import { COCONALA_DESK_POLICY, draftProposal, orderPersonHold, triageGig, type GigPosting } from './sky-gig-desk.ts';
import { SKY_GIG_CAPABILITIES, SKY_GIG_OFFERS } from './sky-gig-offers.ts';
import { jevTrialNeeds, jevTrialVerdict } from './jev-trial.ts';

type Input = Readonly<Record<string, unknown>>;
function fields(value: unknown, keys: readonly string[]): Input {
  if (!value || typeof value !== 'object' || Array.isArray(value) || keys.length !== Object.keys(value).length ||
    keys.some((key) => !Object.hasOwn(value, key))) throw Error('募集・受注の入力欄を確認できません。');
  return value as Input;
}
const signal = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 1500 &&
  !/[\p{Cc}<>{}@%]|[:：]|(?:\d[\s().-]*){7,}|(?:https?|www[.]|暗証|パスワード|口座|秘密鍵|氏名|電話|メール|住所|見込|予測|推定|概算|連絡先|api[\s_-]*key|secret|pass(?:word|wd|code)|token|(?:bank|card|account|routing)[\s_-]*(?:account|number)|private[\s_-]*key|\bsk-|\bAKIA|\bgh[pousr]_|\bxox[abprs]-)/iu.test(value.normalize('NFKC'));
/**
 * 依頼者が書いた募集の題と本文。改行・コロン・記号・URL は、本物の募集に普通にある。
 * 原文は応募文・画面・記録へ写さない（下の draftProposal には型の名前だけを渡す）ので、ここでは、
 * 読める長さか、応募の外でのやり取りや秘密を含まないかだけを見る。受けるかどうかは triageGig が決める。
 */
const postingText = (value: unknown, max: number): value is string => typeof value === 'string' && value.trim().length > 0 &&
  value.length <= max && !/[^\s@]+@[^\s@]+\.[^\s@]+|(?:api[\s_-]*key|private[\s_-]*key|\bsk-|\bAKIA|\bgh[pousr]_|\bxox[abprs]-)|秘密鍵/iu.test(value.normalize('NFKC'));
const postingTitle = (value: unknown): value is string => postingText(value, 200) &&
  !/\p{Cc}|https?:|www[.]|パスワード|暗証/iu.test(value.normalize('NFKC'));
/** 予算と納品希望日は、書かれていない募集がある（null）。書かれている時だけ、値を確かめる。 */
const yenOrNone = (value: unknown) => value === null || (Number.isSafeInteger(value) && Number(value) >= 1);

function route(blueprint: unknown, source: unknown) {
  if (typeof source !== 'string' || typeof blueprint !== 'string' || !readableVenue(source) ||
      !Object.hasOwn(NOAH_VENUES, source) || !handArgs('earn.sources.read', { source, max: 1 })) throw Error('確認された募集の読み取り口がありません。');
  const venue = NOAH_VENUES[source];
  if (blueprint !== 'gig:writing:' + venue.account || (venue.terms.state !== 'allowed' && venue.terms.state !== 'silent')) {
    throw Error('この売り場・仕事の委任範囲を確認できません。');
  }
  return { source, venue };
}
const dateOk = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

/** 手が読んだ募集だけを使う。判定・受注の印・見込み額を入力から採用しない。 */
export function eveGigProposal(input: Input): ProposalSendArgs {
  const { blueprint, '公開募集・応募条件': request } = fields(input, ['blueprint', '公開募集・応募条件']);
  const { source, posting, today } = fields(request, ['source', 'posting', 'today']);
  const checked = route(blueprint, source);
  const p = fields(posting, ['id', 'channel', 'title', 'body', 'closesOn', 'deliveryOn', 'budgetMinYen', 'budgetMaxYen', 'clientRequiresNda']);
  if (typeof p.id !== 'string' || p.channel !== checked.venue.account || !dateOk(today) || !dateOk(p.closesOn) ||
      p.closesOn <= today || (p.deliveryOn !== null && (!dateOk(p.deliveryOn) || p.deliveryOn <= today)) ||
      !postingTitle(p.title) || !postingText(p.body, 10_000) || p.clientRequiresNda !== false ||
      !yenOrNone(p.budgetMinYen) || !yenOrNone(p.budgetMaxYen) ||
      (p.budgetMinYen !== null && p.budgetMaxYen !== null && Number(p.budgetMaxYen) < Number(p.budgetMinYen))) throw Error('未確認の条件では応募を作りません。');
  const job = { ...p, url: null, applicants: null, category: null } as GigPosting;
  const triage = triageGig({ posting: job, offers: SKY_GIG_OFFERS, capabilities: SKY_GIG_CAPABILITIES, policy: COCONALA_DESK_POLICY, today });
  const offer = SKY_GIG_OFFERS.find((o) => o.id === triage.offerId);
  if (triage.decision !== 'propose' || offer?.id !== 'manual-doc') throw Error('手順書の仕事として応募できません。');
  // 募集文や依頼者が付けた題を画面・記録へ複写しない。提案額と期日は既存の判定が決める。
  const draft = draftProposal({ ...job, title: offer.name }, triage, offer, { name: '制作担当' }, 'owner');
  // 納品日を日本語で示し、連続した数字を隠す画面の検査はそのまま通す。
  const [year, month, day] = draft.deliverOn.split('-');
  const text = draft.text.replace(draft.deliverOn, year + '年' + month + '月' + day + '日');
  const args = { source: checked.source, posting: p.id, offer: offer.id, priceYen: draft.priceYen, dueOn: draft.deliverOn, text };
  if (!handArgs('earn.proposal.send', args) || !proposalContentOk(args, today, (id) => id === offer.id ? offer.floorYen : null)) {
    throw Error('既存の応募の検査を通りません。');
  }
  return args;
}

export function evePrepareApplication(input: Input) {
  const { text } = eveGigProposal(input);
  return { status: 'prepared', text, ownerRequired: true, hand: 'earn.proposal.send', sent: false,
    instructions: ['応募の内容を本人が確かめてください。応募しただけでは受注になりません。'] };
}

// 売り場の自由記述を原稿に複写しない。確認済みの操作を、定義した日本語の説明に組み立てる。
const operations = {
  open: '集計表を開きます。', date: '日付の欄を記入します。', total: '数値の合計を計算します。',
  sort: '日付の古い順に並べます。', filter: '対象の期間で行を絞り込みます。',
};
const checks = {
  empty: '空欄を調べます。', save: '集計表を保存します。', match: '合計が元の表と合うことを確かめます。',
  duplicate: '同じ行が重複していないか調べます。',
};
const notes = { saved: '次の担当者には保存した日付を伝えます。', period: '次の担当者には集計した期間を伝えます。' };
function phrase(table: Record<string, string>, key: unknown) {
  if (typeof key !== 'string' || !Object.hasOwn(table, key)) throw Error('確認できた操作だけを使います。');
  return table[key];
}
function phrases(table: Record<string, string>, keys: unknown) {
  if (!Array.isArray(keys) || keys.length < 2 || keys.length > Object.keys(table).length || new Set(keys).size !== keys.length) {
    throw Error('手順と検査の項目を確かめてください。');
  }
  return Array.from(keys, (key) => phrase(table, key));
}

/** 受注済みの手順書。本人が先に確かめた資料からだけ作る。納品の手は再度、保存された条件で検収する。 */
export function evePrepareDelivery(input: Input) {
  fields(input, ['blueprint', '応募・受注情報', '交付要件']);
  const proposal = fields(input['応募・受注情報'], ['source', 'posting', 'order', 'offer']);
  const { source } = route(input.blueprint, proposal.source);
  const brief = fields(input['交付要件'], ['source', 'posting', 'order', 'version', 'steps', 'checks', 'notes', 'acceptance']);
  if (source !== brief.source || brief.posting !== proposal.posting || brief.order !== proposal.order || proposal.offer !== 'manual-doc' ||
     typeof proposal.posting !== 'string' || !readableVenue(source)?.posting.test(proposal.posting) ||
     !signal(brief.acceptance)) throw Error('受注と手順書の資料を確認できません。');
  const steps = phrases(operations, brief.steps), tests = phrases(checks, brief.checks), note = phrase(notes, brief.notes);
  if (orderPersonHold([...steps, ...tests, note])) throw Error('本人の対応が必要です。');
  const needs = jevTrialNeeds(brief.acceptance);
  const words = (needs ?? []).flatMap((need) => need.kind === 'include' ? [need.word] : []);
  if (!words.some((a) => words.some((b) => !a.includes(b) && !b.includes(a)))) throw Error('納品の検収条件を読めません。');
  const text = ['手順書', ...steps.map((line, i) => String(i + 1) + '. ' + line), '', '確認リスト',
    ...tests.map((line) => '□ ' + line), '', '引き継ぎの注意点', note].join('\n');
  if (!handArgs('earn.delivery.submit', { source, order: brief.order, version: brief.version, text }) ||
    jevTrialVerdict(brief.acceptance, text).verdict !== 'pass') throw Error('納品前の検査に通りません。');
  return { status: 'prepared', text, hand: 'earn.delivery.submit', checked: true, ownerRequired: true, sent: false };
}
