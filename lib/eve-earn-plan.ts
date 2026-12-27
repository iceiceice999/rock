/**
 * 「稼ぎたい」の一言への答え（W-eve-earn-phrase-1・4。R-eve-earn-phrase-02・03）。登録情報の「ある・無い」から、今できる稼ぎ方を 3 つまで選ぶ。
 *
 * - 受け取るのは、登録情報の「ある・無い」の印・スキルから読んだ役割・つながっている売り場の番号だけ。氏名・番号・住所・書類の中身は受け取らない。
 * - 通信しない。学習も乱数も使わない。同じ入力なら、同じ答え。
 * - 売り場の要る物と設計図は、今ある表（lib/noah-business.ts の noahPlanBlueprints・noahAccountKit）を使う。増える数も noahAccountGain が数える。ここに 2 つ目の表・数え方を作らない。
 * - 金額は扱わない。見込みの額・約束の文を、答えに入れない。
 */
import capabilities from '../data/noah-business-capabilities.json' with { type: 'json' };
import { roles as revenueRoles } from './eve-revenue-roles.ts';
import {
  NOAH_ACCOUNTS, NOAH_BUILTIN_CAPABILITIES, NOAH_CAPABILITIES, noahAccountGain, noahAccountKit, noahBlueprintReady, noahPlanBlueprints,
  type NoahBlueprintPlan, type NoahCapability, type NoahVerifiedCapabilities,
} from './noah-business.ts';
import { noahVenue, venueSendMode } from './noah-hands.ts';
import { personNeeded } from './sky-gig-desk.ts';

/** 登録情報の印。並びは、画面に出す順。 */
export const EVE_EARN_NEEDS = ['email', 'phone', 'address', 'bank', 'identity'] as const;
export type EveEarnNeed = (typeof EVE_EARN_NEEDS)[number];
/** 足りない登録の名前（画面の文の元）。 */
export const EVE_EARN_NEED_LABELS: Readonly<Record<EveEarnNeed, string>> = {
  email: 'メール', phone: '電話番号', address: '住所', bank: '受取口座', identity: '本人確認書類',
};
export type EveEarnFacts = {
  /** ok: 使ってよい。stopped: 登録情報はあるが、再利用に同意していないか、止めている。unknown: 本人を確かめられない（登録情報があるかどうかも分からない）。 */
  reuse: 'ok' | 'stopped' | 'unknown';
  has: Readonly<Record<EveEarnNeed, boolean>>;
  /** スキルから読んだ役割（lib/eve-revenue-cloud.ts の revenueSkills）。 */
  roles: readonly string[];
  /** つながっている売り場・場所の番号（NOAH_ACCOUNTS の id）。 */
  accounts: readonly string[];
};
export type EveEarnKind = 'job' | 'work' | 'shop';
/**
 * 応募を、だれが送るか（売り場の表 lib/noah-hands.ts の venueSendMode から）。owner: 本人が送る。consent: 注意に同意した時だけ本人の端末が送り、無ければ本人が送る。
 * confirm: 本人が 1 件ずつ確かめて押すと、公式の口から送る。
 */
export type EveEarnSend = 'owner' | 'consent' | 'confirm';
export type EveEarnOption = {
  id: string;
  /** job: 仕事を受ける。work: 作った物を売る。shop: 店を出す。 */
  kind: EveEarnKind;
  /** 何を・どこで（設計図の名前の「×」の左と右）。 */
  what: string; where: string;
  /** 要る登録情報が全部ある。「今すぐ稼げる」の意味ではない（売り場の登録などは yours、Eve がまだできない所は gaps）。 */
  ready: boolean;
  /** 選んだ理由。skill: スキルに合う。picked: 4 択の答えに合う。kind: 仕事・作品・店の形から 1 つずつ選んだ。 */
  why: 'skill' | 'picked' | 'kind';
  /** why が skill・picked の時の、役割の名前。 */
  skill?: string;
  /** 登録も本人の操作も待たずに始められる工程。 */
  steps: string[];
  /** 本人がする工程（売り場の登録・顔の撮影・公開・納品の前の確かめ・入金の確かめ）。place は {place} に入る名前。 */
  yours: { text: string; place?: string }[];
  /** 確かめた部品が無く、まだ Eve ができない所。 */
  gaps: string[];
  /** 仕事を受ける形だけ。応募を、だれが送るか。 */
  send?: EveEarnSend;
  missing: EveEarnNeed[];
};
/** add を足すと、応募できる売り場が markets（送り方の印つき）、稼ぎ方が ways（売り場ごとに 1 つ）だけ増える（数は noahAccountGain）。 */
export type EveEarnGain = { add: EveEarnNeed[]; markets: { place: string; send: EveEarnSend }[]; ways: number };
export type EveEarnPlan = {
  /** ready: 登録情報から選んだ。empty: 登録情報が無い。stopped・unknown は EveEarnFacts の reuse と同じ。 */
  state: 'ready' | 'empty' | 'stopped' | 'unknown';
  /** 登録情報が 1 つも無い時だけの、1 問（得意な事を 1 つ選ぶ）。答えなくても、options は出る。 */
  ask: { id: string; label: string }[];
  options: EveEarnOption[];
  gains: EveEarnGain[];
  /** 登録情報はあるが、仕事を選べるスキルがまだ読めない。 */
  needSkill: boolean;
};

/**
 * 試作が止まる所（W-eve-earn-phrase-3。読みの 7）。始められる工程が終わった後に、次に来る工程と、進めない理由。
 * yours: 本人がする工程。gap: まだ Eve ができない工程。outside: 外へ出す工程（応募・公開・出品など）。本人の許し（委任状）が要る。
 */
export type EveEarnStopWhy = 'yours' | 'gap' | 'outside';
export type EveEarnStop = { text: string; place?: string; why: EveEarnStopWhy };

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
/** 登録情報が 1 つも無い人に、作品と一緒に出す仕事の形。出品の文は、文だけで本当に作れる。 */
const ANY_GIG = ['writing'];
/** 文だけで、できあがる工程（「稼ぐ」の Agent は、文を返すだけで、調べる道具も絵を作る道具も持たない）。 */
const TEXT_WORK: ReadonlySet<NoahCapability> = new Set<NoahCapability>(['content.script', 'content.article']);
const ROLE_LABEL = new Map(revenueRoles.map(([id, , label]) => [id, label]));

/**
 * 一言で進めてよい工程は、調べる・作るまで（R-04）。応募・公開・返信・発送は入れない。
 * 画像・動画・声・商品ファイルを作る工程（MEDIA）も入れない。「稼ぐ」の Agent は文しか返せないので、始められる所には出さず、止まる所に「まだ Eve ができない」と出す。
 */
// 旧412の画面は文だけを返す運転。product.digital は束4-2の新エンジンで使うが、旧画面の候補には進めない。
const START: ReadonlySet<NoahCapability> = new Set<NoahCapability>(['research.market', 'research.offer', 'content.script', 'content.article']);
const MEDIA: ReadonlySet<NoahCapability> = new Set<NoahCapability>(['content.image', 'content.video', 'content.voice', 'product.digital']);
const KIND = { gig: 'job', digital: 'work', commerce: 'shop' } as const;
const verified = capabilities.verified as NoahVerifiedCapabilities;
const hasTools = (capability: NoahCapability) => (verified[capability]?.length ?? 0) > 0;
const isNeed = (need: string): need is EveEarnNeed => (EVE_EARN_NEEDS as readonly string[]).includes(need);

type Candidate = {
  plan: NoahBlueprintPlan; kind: EveEarnKind;
  /** 持っていない売り場ごとの、要る登録情報。 */
  needs: ReadonlyMap<string, readonly EveEarnNeed[]>;
  steps: string[]; yours: EveEarnOption['yours']; gaps: string[];
  /** 始められる工程に、文だけでできあがる物があるか。 */
  text: boolean;
  /** 始められる工程の次に来て、進めない工程（設計図の順）。 */
  stops: EveEarnStop[];
  /** まだ Eve ができない所と、本人がする工程の数。並べる時に使う。 */
  work: number;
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

/** 何も待たずに始められる工程（steps）と、その次に来て進めない工程（stops）。本人の操作・登録・確かめていない能力で止まる所まで。 */
function startSteps(plan: NoahBlueprintPlan): { steps: string[]; stops: EveEarnStop[]; text: boolean } {
  const done = new Set<string>(), labels: string[] = [];
  let text = false;
  for (;;) {
    const ready = noahBlueprintReady(plan.steps, done);
    const next = ready.filter((step) => step.kind === 'auto' && step.capability && START.has(step.capability) && hasTools(step.capability));
    if (!next.length) return { steps: labels, stops: ready.flatMap((step) => stopOf(step)), text };
    for (const step of next) { done.add(step.id); labels.push(step.label); text ||= TEXT_WORK.has(step.capability!); }
  }
}

/** 顔の撮影が要ると確かめてある売り場。確かめていない売り場（無印・null）は、要るとも要らないとも言わない。 */
const LIVE: ReadonlySet<string> = new Set(NOAH_ACCOUNTS.filter((account) => account.earn?.signup.live === true).map((account) => account.id));
const PLACE = new Map(NOAH_ACCOUNTS.map((account) => [account.id, account.label]));

/** 表に無い売り場と、言い方を決めていない送り方（聞かずに送る道）は null。その売り場は、選ばず、数にも入れない。 */
function sendOf(account: string): EveEarnSend | null {
  const venue = noahVenue(account);
  if (!venue) return null;
  const mode = venueSendMode(venue, false);
  if (mode === 'api-confirm') return 'confirm';
  return mode !== 'owner-manual' ? null : venueSendMode(venue, true) === 'owner-device' ? 'consent' : 'owner';
}

type PlanStep = NoahBlueprintPlan['steps'][number];
/** 本人がする工程 1 つを、画面の文にする。売り場の登録は、売り場の名前と、確かめてある時だけ顔の撮影を足す。 */
function ownerSteps(step: PlanStep): EveEarnOption['yours'] {
  if (!step.id.startsWith('signup:') || !step.account) return [{ text: step.label }];
  const place = PLACE.get(step.account)!;
  return [{ text: '{place}に登録する', place }, ...(LIVE.has(step.account) ? [{ text: '{place}の本人確認で、顔を撮影する', place }] : [])];
}
/** 本人がする工程。設計図の auto でない工程の全部を、設計図の順で。 */
function yourSteps(plan: NoahBlueprintPlan): EveEarnOption['yours'] {
  return plan.steps.filter((step) => step.kind !== 'auto').flatMap(ownerSteps);
}
/**
 * 進めない工程 1 つの、理由。本人の工程は yours。確かめた部品が無い工程と、文では作れない工程（MEDIA）は gap。
 * 部品はあるが、一言で進めてよい工程（START）に無い物は、外へ出す工程なので outside。
 */
function stopOf(step: PlanStep): EveEarnStop[] {
  if (step.kind !== 'auto') return ownerSteps(step).slice(0, 1).map((item) => ({ ...item, why: 'yours' as const }));
  const known = !step.capability || (!MEDIA.has(step.capability) && (NOAH_BUILTIN_CAPABILITIES.includes(step.capability) || hasTools(step.capability)));
  // 売り場の名前で始まる工程（規約を確かめる、など）は、名前を {place} に分ける（売り場の数だけ、訳を持たない）。
  const place = step.account ? PLACE.get(step.account) : undefined;
  const named = place && step.label.startsWith(place) ? { text: `{place}${step.label.slice(place.length)}`, place } : { text: step.label };
  return [{ ...named, why: known ? 'outside' : 'gap' }];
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
  const plans = noahPlanBlueprints(verified, connected).filter((plan) => Object.hasOwn(KIND, plan.model) && allowed(plan) && (plan.model !== 'gig' || plan.accounts.every(sendOf)));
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
    const { steps, stops, text } = startSteps(plan);
    return steps.length ? [{ plan, kind: KIND[plan.model as keyof typeof KIND], needs, steps, stops, text, yours: yourSteps(plan), gaps: plan.gaps.map((gap) => NOAH_CAPABILITIES[gap].label),
      // 顔の撮影は、確かめた売り場だけに印がある。数に入れると、確かめていない売り場が得をするので、ここでは数えない。
      work: plan.gaps.length + plan.steps.filter((step) => step.kind !== 'auto').length }] : [];
  });
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, list);
  return list;
}

const missingOf = (candidate: Candidate, has: EveEarnFacts['has']): EveEarnNeed[] => {
  const wanted = new Set([...candidate.needs.values()].flat());
  return EVE_EARN_NEEDS.filter((need) => wanted.has(need) && !has[need]);
};

/** 足りない登録を足した時に、増える数。1 つ足すだけで増える物を 2 つまで。1 つでは増えない時は、一番少ない組を 1 つ。 */
function gainsOf(plans: readonly NoahBlueprintPlan[], facts: EveEarnFacts): EveEarnGain[] {
  const have = EVE_EARN_NEEDS.filter((need) => facts.has[need]), lack = EVE_EARN_NEEDS.filter((need) => !facts.has[need]), owned = new Set(facts.accounts);
  for (let size = 1; size <= lack.length; size++) {
    const gains = Array.from({ length: 2 ** lack.length }, (_, bits) => lack.filter((_need, index) => (bits >> index) & 1))
      .filter((add) => add.length === size)
      .map((add) => ({ add, ...noahAccountGain(plans, have, add, owned) }))
      .filter((gain) => gain.ways > 0)
      .map((gain) => ({ ...gain, markets: gain.markets.map((id) => ({ place: PLACE.get(id)!, send: sendOf(id)! })) }))
      .sort((x, y) => y.markets.length - x.markets.length || y.ways - x.ways || lack.indexOf(x.add[0]) - lack.indexOf(y.add[0]));
    if (gains.length) return gains.slice(0, size === 1 ? 2 : 1);
  }
  return [];
}

const NOTHING: EveEarnFacts['has'] = { email: false, phone: false, address: false, bank: false, identity: false };
/** 本人を確かめられない時の入力。 */
export const EVE_EARN_UNKNOWN: EveEarnFacts = { reuse: 'unknown', has: NOTHING, roles: [], accounts: [] };

/** pick は、1 問の答え（EVE_EARN_PICKS の id）。登録情報から役割が読めた時は使わない。 */
export function eveEarnPlan(facts: EveEarnFacts, pick?: string | null): EveEarnPlan {
  const open = facts.reuse === 'ok';
  const has = open ? facts.has : NOTHING;
  const known = open ? facts.roles.filter((role) => Object.hasOwn(ROLE_WORK, role)) : [];
  const picked = known.length === 0 && EVE_EARN_PICKS.some((item) => item.id === pick) ? [pick!] : [];
  const roles = known.length ? known : picked;
  const empty = known.length === 0 && EVE_EARN_NEEDS.every((need) => !has[need]);

  const gigs = roles.length || !empty ? roles.map((role) => ROLE_WORK[role].gig) : ANY_GIG;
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
    const role = roleOf(candidate);
    return {
      id: candidate.plan.id, kind: candidate.kind, what, where, ready: missing.length === 0,
      why: role ? (picked.length ? 'picked' : 'skill') : 'kind',
      ...(role ? { skill: ROLE_LABEL.get(role) } : {}),
      steps: [...candidate.steps], yours: candidate.yours.map((step) => ({ ...step })), gaps: [...candidate.gaps],
      ...(candidate.kind === 'job' ? { send: sendOf(candidate.plan.accounts[0])! } : {}),
      // 止めている人・本人が分からない人には、登録情報があるかどうかを言わない（空として扱っているだけで、足りないとは限らない）。
      missing: open ? missing : [],
    };
  });
  // 得意な事に合う物が先（合わない店を、書ける人の 1 つ目にしない）。その中では、登録情報がそろっている物、まだできない所と本人の工程が少ない物から。
  const work = new Map(best.map(({ candidate }) => [candidate.plan.id, candidate.work]));
  // 登録情報が 1 つも無い人は、そのままで本当に作れる物が先（1 つ目を、W-eve-earn-phrase-3 がすぐに作り始めるため）。
  const text = new Map(best.map(({ candidate }) => [candidate.plan.id, candidate.text]));
  const rank = (option: EveEarnOption) => [option.skill ? 0 : 1, empty && !text.get(option.id) ? 1 : 0, option.ready ? 0 : 1, work.get(option.id)!, option.missing.length];
  options.sort((a, b) => { const x = rank(a), y = rank(b); return x.reduce((order, value, index) => order || value - y[index], 0); });

  return {
    state: open ? (empty ? 'empty' : 'ready') : facts.reuse as 'stopped' | 'unknown',
    ask: empty && !picked.length ? EVE_EARN_PICKS.map((item) => ({ ...item })) : [],
    options: options.slice(0, EVE_EARN_LIMIT),
    gains: open ? gainsOf(list.map((item) => item.candidate.plan), facts) : [],
    needSkill: open && !empty && known.length === 0,
  };
}

/**
 * 試作が止まる所は、この 1 つの関数が決める（W-eve-earn-phrase-3）。稼ぎ方の番号（EveEarnOption の id）と、つながっている売り場から、
 * 始められる工程の次に来て、進めない工程を、設計図の順で返す。知らない番号の時は空。モデルの返事からは決めない。
 * 次の組（W-eve-earn-phrase-6）は、ここの why が outside の工程で、委任状を見せる。
 */
export function eveEarnStop(id: string, accounts: readonly string[]): EveEarnStop[] {
  return (candidates(accounts).find((candidate) => candidate.plan.id === id)?.stops ?? []).map((stop) => ({ ...stop }));
}
