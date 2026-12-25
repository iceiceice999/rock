/**
 * 「稼ぎたい」の一言への答え（W-eve-earn-phrase-1・4。R-eve-earn-phrase-02・03）。登録情報の「ある・無い」から、今できる稼ぎ方を 3 つまで選ぶ。
 *
 * - 受け取るのは、登録情報の「ある・無い」の印・スキルから読んだ役割・つながっている売り場の番号だけ。氏名・番号・住所・書類の中身は受け取らない。
 * - 通信しない。学習も乱数も使わない。同じ入力なら、同じ答え。
 * - 売り場の要る物と設計図は、今ある表（lib/noah-business.ts の noahPlanBlueprints・noahAccountKit）を使う。ここに 2 つ目の表を作らない。
 * - 金額は扱わない。見込みの額・約束の文を、答えに入れない。
 */
import capabilities from '../data/noah-business-capabilities.json' with { type: 'json' };
import { roles as revenueRoles } from './eve-revenue-roles.ts';
import {
  noahAccountKit, noahBlueprintReady, noahPlanBlueprints,
  type NoahBlueprintPlan, type NoahCapability, type NoahVerifiedCapabilities,
} from './noah-business.ts';
import { personNeeded } from './sky-gig-desk.ts';

/** 登録情報の印。並びは、画面に出す順。 */
export const EVE_EARN_NEEDS = ['email', 'phone', 'address', 'bank', 'identity'] as const;
export type EveEarnNeed = (typeof EVE_EARN_NEEDS)[number];
/** 足りない登録の名前（画面の文の元）。 */
export const EVE_EARN_NEED_LABELS: Readonly<Record<EveEarnNeed, string>> = {
  email: 'メール', phone: '電話番号', address: '住所', bank: '受取口座', identity: '本人確認書類',
};
export type EveEarnFacts = {
  /** ok: 使ってよい。stopped: 登録情報はあるが、再利用に同意していないか、止めている。 */
  reuse: 'ok' | 'stopped';
  has: Readonly<Record<EveEarnNeed, boolean>>;
  /** スキルから読んだ役割（lib/eve-revenue-cloud.ts の revenueSkills）。 */
  roles: readonly string[];
  /** つながっている売り場・場所の番号（NOAH_ACCOUNTS の id）。 */
  accounts: readonly string[];
};
export type EveEarnKind = 'job' | 'work' | 'shop';
export type EveEarnOption = {
  id: string;
  /** job: 仕事を受ける。work: 作った物を売る。shop: 店を出す。 */
  kind: EveEarnKind;
  /** 何を・どこで（設計図の名前の「×」の左と右）。 */
  what: string; where: string;
  /** 要る登録情報が全部ある。 */
  now: boolean;
  /** 選んだ理由。skill: スキルに合う。picked: 4 択の答えに合う。ready: 要る物がそろっている。start: 登録を待たずに始められる工程がある。 */
  why: 'skill' | 'picked' | 'ready' | 'start';
  /** why が skill・picked の時の、役割の名前。 */
  skill?: string;
  /** 登録も本人の操作も待たずに始められる工程。 */
  steps: string[];
  /** 本人が押す工程。 */
  taps: string[];
  missing: EveEarnNeed[];
};
/** add を足すと、今できる売り場が more だけ増える（数は表から数えた物）。 */
export type EveEarnGain = { add: EveEarnNeed[]; more: number };
export type EveEarnPlan = {
  state: 'ready' | 'empty' | 'stopped';
  /** 登録情報が 1 つも無い時だけの、1 問（得意な事を 1 つ選ぶ）。 */
  ask: { id: string; label: string }[];
  options: EveEarnOption[];
  gains: EveEarnGain[];
  /** 登録情報はあるが、仕事を選べるスキルがまだ読めない。 */
  needSkill: boolean;
};

export const EVE_EARN_LIMIT = 3;
export const EVE_EARN_PICKS = [
  { id: 'writing', label: '文章を書く' }, { id: 'design', label: '絵やデザインを作る' },
  { id: 'video', label: '動画を作る' }, { id: 'code', label: 'プログラムを作る' },
] as const;

/**
 * 役割と、設計図の番号の対応。設計図は「技能 × 売り場」「題材 × 売り場」の総当たりなので、売り場に合わない組（写真の売り場に電子書籍、など）を選ばないよう、
 * 作品の方は組の番号で書く。gig は、仕事を受ける設計図の技能の番号。
 */
const ROLE_WORK: Readonly<Record<string, { gig: string; digital: readonly string[] }>> = {
  web: { gig: 'web', digital: ['digital:templates:booth'] },
  code: { gig: 'app', digital: ['digital:ai-howto:note'] },
  writing: { gig: 'writing', digital: ['digital:ebook:note'] },
  slides: { gig: 'research', digital: ['digital:templates:note'] },
  design: { gig: 'logo', digital: ['digital:design-assets:pixta', 'digital:design-assets:booth'] },
  video: { gig: 'video-edit', digital: ['digital:design-assets:booth'] },
  translation: { gig: 'translation', digital: ['digital:language:note'] },
};
const ANY_WORK = ['digital:templates:note'];
const ROLE_LABEL = new Map(revenueRoles.map(([id, , label]) => [id, label]));

/** 一言で進めてよい工程は、調べる・作るまで（R-04）。応募・公開・返信・発送は入れない。 */
const START: ReadonlySet<NoahCapability> = new Set<NoahCapability>([
  'research.market', 'research.offer', 'content.script', 'content.article', 'content.image', 'content.video', 'content.voice', 'product.digital',
]);
const KIND = { gig: 'job', digital: 'work', commerce: 'shop' } as const;
const verified = capabilities.verified as NoahVerifiedCapabilities;
const hasTools = (capability: NoahCapability) => (verified[capability]?.length ?? 0) > 0;
const isNeed = (need: string): need is EveEarnNeed => (EVE_EARN_NEEDS as readonly string[]).includes(need);

type Candidate = {
  plan: NoahBlueprintPlan; kind: EveEarnKind;
  /** 持っていない売り場ごとの、要る登録情報。 */
  needs: ReadonlyMap<string, readonly EveEarnNeed[]>;
  steps: string[]; taps: string[];
};

/**
 * 選んでよい設計図か。遠隔で終わり、AI だけで作れる物だけ（R-03）。
 * 登録と入金の確かめのほかに本人の手が要る物・金融（本人が表現を確かめる）・後回しの印がある物は外す。
 */
function allowed(plan: NoahBlueprintPlan): boolean {
  if (plan.hold || plan.finance) return false;
  if (plan.steps.some((step) => step.kind === 'human' && step.id !== 'payout' && !step.id.startsWith('signup:'))) return false;
  return !personNeeded({ title: plan.label, body: plan.steps.map((step) => step.label).join('\n') });
}

/** 何も待たずに始められる工程。本人の操作・登録・確かめていない能力で止まる所まで。 */
function startSteps(plan: NoahBlueprintPlan): string[] {
  const done = new Set<string>(), labels: string[] = [];
  for (;;) {
    const next = noahBlueprintReady(plan.steps, done).filter((step) => step.kind === 'auto' && step.capability && START.has(step.capability) && hasTools(step.capability));
    if (!next.length) return labels;
    for (const step of next) { done.add(step.id); labels.push(step.label); }
  }
}

/**
 * つながっている売り場の組ごとに、候補を 1 回だけ作る（設計図の全部の計算は重いので、人の数だけ計算しない）。
 * 鍵は売り場の番号だけで、人の情報は入らない。
 */
const cache = new Map<string, Candidate[]>();
const CACHE_LIMIT = 32;
function candidates(accounts: readonly string[]): Candidate[] {
  const owned = [...new Set(accounts)].sort();
  const key = JSON.stringify(owned);
  const found = cache.get(key);
  if (found) return found;
  const connected = new Set(owned);
  const plans = noahPlanBlueprints(verified, connected).filter((plan) => Object.hasOwn(KIND, plan.model) && allowed(plan));
  const kit = new Map(noahAccountKit(plans, plans.length).map((account) => [account.id, account.needs]));
  const list = plans.flatMap((plan): Candidate[] => {
    const needs = new Map<string, readonly EveEarnNeed[]>();
    for (const account of plan.accounts) {
      if (connected.has(account)) continue;
      const wanted = kit.get(account)!;
      // 登録情報に欄が無い物（税の情報・載せる場所）が要る売り場は、足りない物を埋める道が無いので出さない。
      if (!wanted.every(isNeed)) return [];
      needs.set(account, wanted);
    }
    const steps = startSteps(plan);
    return steps.length ? [{ plan, kind: KIND[plan.model as keyof typeof KIND], needs, steps, taps: plan.steps.filter((step) => step.kind === 'tap').map((step) => step.label) }] : [];
  });
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, list);
  return list;
}

const missingOf = (candidate: Candidate, has: EveEarnFacts['has']): EveEarnNeed[] => {
  const wanted = new Set([...candidate.needs.values()].flat());
  return EVE_EARN_NEEDS.filter((need) => wanted.has(need) && !has[need]);
};

/** 足りない登録を足した時に、今できる売り場がいくつ増えるか。1 つで増える物を 2 つまで。1 つでは増えない時は、一番少ない組を 1 つ。 */
function gainsOf(list: readonly Candidate[], has: EveEarnFacts['has']): EveEarnGain[] {
  const venues = (extra: readonly EveEarnNeed[]) => {
    const next = { ...has, ...Object.fromEntries(extra.map((need) => [need, true])) };
    return new Set(list.filter((candidate) => missingOf(candidate, next).length === 0).map((candidate) => candidate.plan.accounts[0])).size;
  };
  const before = venues([]), lack = EVE_EARN_NEEDS.filter((need) => !has[need]);
  for (let size = 1; size <= lack.length; size++) {
    const gains = Array.from({ length: 2 ** lack.length }, (_, bits) => lack.filter((_need, index) => (bits >> index) & 1))
      .filter((add) => add.length === size)
      .map((add) => ({ add, more: venues(add) - before }))
      .filter((gain) => gain.more > 0)
      .sort((a, b) => b.more - a.more || lack.indexOf(a.add[0]) - lack.indexOf(b.add[0]));
    if (gains.length) return gains.slice(0, size === 1 ? 2 : 1);
  }
  return [];
}

const NOTHING: EveEarnFacts['has'] = { email: false, phone: false, address: false, bank: false, identity: false };

/** pick は、1 問の答え（EVE_EARN_PICKS の id）。登録情報から役割が読めた時は使わない。 */
export function eveEarnPlan(facts: EveEarnFacts, pick?: string | null): EveEarnPlan {
  const open = facts.reuse === 'ok';
  const has = open ? facts.has : NOTHING;
  const known = open ? facts.roles.filter((role) => Object.hasOwn(ROLE_WORK, role)) : [];
  const picked = known.length === 0 && EVE_EARN_PICKS.some((item) => item.id === pick) ? [pick!] : [];
  const roles = known.length ? known : picked;
  const empty = known.length === 0 && EVE_EARN_NEEDS.every((need) => !has[need]);

  const gigs = roles.map((role) => ROLE_WORK[role].gig);
  const works = [...roles.flatMap((role) => ROLE_WORK[role].digital), ...(roles.length ? [] : ANY_WORK)];
  const roleOf = (candidate: Candidate) => roles.find((role) => (candidate.kind === 'job' ? candidate.plan.id.split(':')[1] === ROLE_WORK[role].gig
    : candidate.kind === 'work' && ROLE_WORK[role].digital.includes(candidate.plan.id)));
  const wish = (candidate: Candidate) => (candidate.kind === 'job' ? gigs.indexOf(candidate.plan.id.split(':')[1]) : candidate.kind === 'work' ? works.indexOf(candidate.plan.id) : 0);
  const list = candidates(open ? facts.accounts : []).filter((candidate) => wish(candidate) >= 0)
    .map((candidate) => ({ candidate, missing: missingOf(candidate, has), wish: wish(candidate), uses: new Set([...candidate.needs.values()].flat()).size }));

  // 仕事・作品・店から、一番合う物を 1 つずつ。同じ種類ばかりを並べない。
  // 足りない物が少ない順 → 得意な事に近い順 → まだつながっていない場所が少ない順 → 今ある登録情報を多く生かせる順。
  const best = (['job', 'work', 'shop'] as const).flatMap((kind) => list.filter((item) => item.candidate.kind === kind)
    .sort((a, b) => a.missing.length - b.missing.length || a.wish - b.wish
      || a.candidate.needs.size - b.candidate.needs.size || b.uses - a.uses || b.candidate.plan.score - a.candidate.plan.score || (a.candidate.plan.id < b.candidate.plan.id ? -1 : 1))
    .slice(0, 1));
  const options = best.map(({ candidate, missing }): EveEarnOption => {
    const [what, where] = candidate.plan.label.split(' × ');
    const role = roleOf(candidate), now = missing.length === 0;
    return {
      id: candidate.plan.id, kind: candidate.kind, what, where, now,
      why: role ? (picked.length ? 'picked' : 'skill') : now ? 'ready' : 'start',
      ...(role ? { skill: ROLE_LABEL.get(role) } : {}),
      steps: [...candidate.steps], taps: [...candidate.taps],
      // 止めている人には、登録情報があるかどうかを言わない（空として扱っているだけで、足りないとは限らない）。
      missing: open ? missing : [],
    };
  });
  // 今できる物が先。本人が押さないと公開できない物は後ろ（設計の W-1）。その中では、得意な事に合う物・足りない物が少ない物から。
  const rank = (option: EveEarnOption) => [option.now ? 0 : 1, option.taps.length ? 1 : 0, option.skill ? 0 : 1, option.missing.length];
  options.sort((a, b) => { const x = rank(a), y = rank(b); return x.reduce((order, value, index) => order || value - y[index], 0); });

  return {
    state: open ? (empty ? 'empty' : 'ready') : 'stopped',
    ask: empty && !picked.length ? EVE_EARN_PICKS.map((item) => ({ ...item })) : [],
    options: options.slice(0, EVE_EARN_LIMIT),
    gains: open ? gainsOf(list.map((item) => item.candidate), has) : [],
    needSkill: open && !empty && known.length === 0,
  };
}
