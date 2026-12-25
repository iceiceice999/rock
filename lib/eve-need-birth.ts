/**
 * Eve の作る列（task 176。設計は docs/services/noah-need-signals.md の 5 章）。
 *
 * Noah が見つけた「合う物が無い負」（lib/noah-need-signals.ts の noahNeedGaps）を、本人が「Eve に作ってもらう」と押した時だけ受け取り、
 * 次に何を作るかを決める。元は 3 つある（docs/services/agent-engineering-rules.md の 8 章の 3 つのきっかけ）。
 *  - gap: 本人が押した「合う物が無い負」。
 *  - leftover: 動いているエージェントの道で、本人に残った手間（eveBirthCandidates）。
 *  - ledger: 負の台帳の行に、困っている人はいるのに、通った道が無い（evePainLedger）。
 *
 * 進め方は 3 つ。人数の線を当てるのは、負の数や中身をみんなに見せる 2 つ目だけ。
 *  - 確かめた型を使う（use-type）: 同じ粗い欄の型が棚にある頼み。1 人だけの頼みでも、慎重な負でも、作らずに型を使う。1 日の枠に数えない。
 *  - みんなの分（shared）: 同じ負を頼んだ人が 3 人以上で、慎重な負でない物。Eve は、負の印（言葉の並び）だけを材料に 1 つ作り、全員に届ける。
 *    本人の言葉は材料にしない（誰の言葉かがわからないように）。作者は Eve で、作者の分は「みんなの元」へ入る（evePayee）。
 *  - 本人の分（personal）: それ以外。Eve は、その本人が見て押した 1 文だけを材料に、本人のためだけに試運転まで作る。
 *
 * 決まり（agent-engineering-rules.md の 8 章を、そのまま守る）:
 *  - 作る番は、その日にまだ 1 つも作っていない人が先。1 人がいくつ頼んでも、ほかの人の 1 つ目を後ろへ押し出さない。
 *  - 作る前に負の台帳を引く。通った道があれば作らず、それを使う（reuse）。
 *  - 試運転まで。外への送信はしない。費用は無料の枠の内側だけ（1 日の枠を超える物は次の日へ回す）。
 *  - できた物は 1 文で差し出し、使い始めるのは本人が「うん」と言った後だけ。
 *  - Eve は自分が作った物を合格にしない（合否は Jev）。
 *  - 本人がやりたいと言った工程からは生まない（eveBirthCandidates が既に除く）。
 * ここは通信も保存も時計もしない。時刻は呼ぶ側が渡す。結果に人の印は出さない（人数だけ）。
 */

import { eveBirthCandidates, evePainLookup, type EveBirthCandidate, type EveLeftoverRecord, type EvePainRow } from './eve-agent-ecosystem.ts';
import { eveNeedCoarseFrom, eveNeedSpec, type EveNeedCoarseFrame, type EveNeedSpec } from './eve-need-spec.ts';
import { NOAH_CARD_ROLES, type NoahCardRole } from './noah-need-concepts.ts';

/** 負の数や中身をみんなに見せるのに要る、別々の人の数（候補。変えるのは本人）。確かめた型を次の人に使う事には当てない。 */
export const EVE_SHARED_BUILD_MIN_PEOPLE = 3;
/** 同じ負とみなす、言葉の重なり（lib/noah-need-signals.ts と同じ値）。 */
export const EVE_NEED_OVERLAP = 0.5;
/** 同じ人が同じ負を頼んでも、この日数の中では 1 回と数える。 */
export const EVE_NEED_REQUEST_DAYS = 30;
/** 1 日に作る数の上限（無料の枠。候補。変えるのは本人）。みんなの分と本人の分を合わせて数える。 */
export const EVE_NEED_DAILY_BUILDS = 20;
/** 1 人あたり 1 日に作る本人の分の上限（候補。変えるのは本人）。1 回押しで作る流れ（lib/eve-one-tap-quota.ts）も、この数と上の数を読む。 */
export const EVE_NEED_PERSONAL_PER_DAY = 5;
/** 本人が押した 1 文の長さの上限。 */
export const EVE_NEED_BRIEF_CHARS = 200;

const DAY = 86_400_000;

/** 本人が「Eve に作ってもらう」と押した時に、端末から送る物。これ以外は送らない。 */
export type EveNeedRequest = {
  /** 負の印（noahNeedGaps の signature。並べた言葉、8 つまで）。 */
  signature: readonly string[];
  /** 本人が画面で見て、直して、押した 1 文。本人の分を作る時だけ材料にする。 */
  brief: string;
  /** 人に見られたくない負か（端末が付けた印）。慎重な負は、みんなの分にしない。 */
  sensitive: boolean;
  /** 粗い欄（種類・段階・分野・繰り返し・時間帯）。端末が付ける。無い時もある（願いの入口から来た物など）。 */
  frame?: EveNeedCoarseFrame | null;
  /** 道に足りない役割（Eve が作る段）。端末が付ける。負の周期表（lib/eve-need-cells.ts）が数える。 */
  missing?: NoahCardRole[];
  /** 数えるための本人の印（noahPainPerson と同じ形の hash）。結果には出さない。 */
  person: string;
  at: number;
};

export type EveBuildItem =
  | { action: 'use-type'; kind: 'gap'; key: string; person: string; typeKey: string }
  | { action: 'reuse'; kind: 'ledger' | 'leftover'; key: string; people: number; routeKey: string }
  | { action: 'build-shared'; kind: 'gap' | 'ledger' | 'leftover'; key: string; people: number; signature: string[]; weight: number; frame?: EveNeedCoarseFrame | null }
  | { action: 'trial-personal'; kind: 'gap' | 'leftover'; key: string; person: string; brief: string; weight: number; frame?: EveNeedCoarseFrame | null };

export type EveBuildPlan = {
  /** 今日進める物（作らずに使う物は全部。作る物は上限まで、みんなの分が先）。 */
  today: EveBuildItem[];
  /** 枠を超えて、明日以降に回した物。 */
  later: EveBuildItem[];
};

export class EveNeedRequestError extends Error {}

/** 負の印の 1 語（空白・コンマを含まない 24 字まで。制御文字は弾く）。 */
const SIGNATURE_TERM = /^[^\s,\p{Cc}]{1,24}$/u;

/** 端末から来た頼みを確かめる。形が違えば止める。 */
export function eveNeedRequest(value: unknown): Omit<EveNeedRequest, 'person' | 'at'> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new EveNeedRequestError('入力形式を確認してください。');
  const input = value as Record<string, unknown>;
  const allowed = new Set(['brief', 'sensitive', 'signature', 'frame', 'missing']);
  if (!['brief', 'sensitive', 'signature'].every((key) => key in input) || Object.keys(input).some((key) => !allowed.has(key))) throw new EveNeedRequestError('項目を確認してください（signature・brief・sensitive と、あれば frame・missing）。');
  const { signature, brief, sensitive } = input;
  if (!Array.isArray(signature) || signature.length < 1 || signature.length > 8 || !signature.every((term) => typeof term === 'string' && SIGNATURE_TERM.test(term)))
    throw new EveNeedRequestError('負の印を確認してください。');
  if (typeof brief !== 'string' || !brief.trim() || brief.length > EVE_NEED_BRIEF_CHARS) throw new EveNeedRequestError(`頼む 1 文は ${EVE_NEED_BRIEF_CHARS} 文字までです。`);
  if (typeof sensitive !== 'boolean') throw new EveNeedRequestError('慎重の印を確認してください。');
  const out: Omit<EveNeedRequest, 'person' | 'at'> = { signature: [...new Set(signature as string[])].sort(), brief: brief.normalize('NFKC').trim(), sensitive };
  if ('frame' in input) {
    const frame = input.frame === null ? null : eveNeedCoarseFrom(input.frame);
    if (input.frame !== null && !frame) throw new EveNeedRequestError('粗い欄を確認してください（kind・stage・domain・period・bucket）。');
    // 慎重な負は、分野と時間帯を受け取らない（端末も落とすが、ここでも落とす）。
    out.frame = frame && sensitive ? { ...frame, domain: null, bucket: null } : frame;
  }
  if ('missing' in input) {
    // 道に足りない役割（負の周期表のマスを数えるため）。申し込む・送るは本人が押すので受け取らない。
    const missing = input.missing;
    if (!Array.isArray(missing) || missing.length > 5 || !missing.every((role) => typeof role === 'string' && role !== 'act' && (NOAH_CARD_ROLES as readonly string[]).includes(role)))
      throw new EveNeedRequestError('足りない役割を確認してください。');
    out.missing = NOAH_CARD_ROLES.filter((role) => (missing as string[]).includes(role));
  }
  return out;
}

/** 群の粗い欄（一番多い形。同数なら新しい頼みの物）。慎重な群は分野と時間帯を落とす。 */
function groupFrame(requests: readonly EveNeedRequest[], sensitive: boolean): EveNeedCoarseFrame | null {
  const counts = new Map<string, { frame: EveNeedCoarseFrame; count: number; at: number }>();
  for (const request of requests) {
    if (!request.frame) continue;
    const key = JSON.stringify(request.frame);
    const slot = counts.get(key) ?? { frame: request.frame, count: 0, at: 0 };
    slot.count += 1;
    slot.at = Math.max(slot.at, request.at);
    counts.set(key, slot);
  }
  const top = [...counts.values()].sort((a, b) => b.count - a.count || b.at - a.at)[0];
  if (!top) return null;
  return sensitive ? { ...top.frame, domain: null, bucket: null } : top.frame;
}

/** 型の鍵（棚は lib/eve-need-types.ts）。時間帯は人ごとの違いなので入れない。種類が読めない負は、型にしない（null）。 */
export function eveNeedTypeKey(coarse: EveNeedCoarseFrame | null | undefined): string | null {
  return coarse?.kind ? [coarse.kind, coarse.stage ?? 'any', coarse.domain ?? 'any', coarse.period ?? 'any'].join('.') : null;
}

const jaccard = (a: readonly string[], b: readonly string[]) => {
  const left = new Set(a);
  const both = b.filter((term) => left.has(term)).length;
  return both / (left.size + b.length - both || 1);
};

type GapGroup = { terms: Set<string>; signature: string[]; requests: EveNeedRequest[]; sensitive: boolean };

/**
 * 頼みを、同じ負ごとにまとめる。同じ人の同じ負は 30 日に 1 回と数える（何度押しても人数は増えない）。
 * まとめ方は、古い頼みから順に、重なりが一番大きい群へ入れる貪欲法。同じ入力なら同じ結果。
 */
export function eveNeedGroups(requests: readonly EveNeedRequest[], now: number): GapGroup[] {
  const live = requests
    .filter((request) => request.at <= now && now - request.at < EVE_NEED_REQUEST_DAYS * DAY)
    .sort((a, b) => a.at - b.at || a.person.localeCompare(b.person) || a.signature.join(',').localeCompare(b.signature.join(',')));
  const groups: GapGroup[] = [];
  for (const request of live) {
    let target: GapGroup | null = null;
    let overlap = 0;
    for (const group of groups) {
      const value = jaccard([...group.terms], request.signature);
      if (value >= EVE_NEED_OVERLAP && value > overlap) { target = group; overlap = value; }
    }
    if (!target) { target = { terms: new Set(request.signature), signature: [...request.signature], requests: [], sensitive: false }; groups.push(target); }
    // 同じ人の 2 回目からは、新しい 1 文だけを残す（人数は増やさない）。
    const index = target.requests.findIndex((item) => item.person === request.person);
    if (index >= 0) target.requests[index] = request; else target.requests.push(request);
    target.sensitive ||= request.sensitive;
  }
  return groups;
}

/**
 * 次に作る物を決める。
 *  1. 負の台帳に通った道がある物は作らず、使う（reuse）。
 *  2. 確かめた型（typed）がある頼みは、人数にかかわらず、その型を使う（use-type）。
 *  3. 3 人以上が頼んだ慎重でない負は、みんなの分（build-shared）。人数の多い順。
 *  4. 残りは本人の分（trial-personal）。1 人 1 日 EVE_NEED_PERSONAL_PER_DAY 個まで。本人が押して頼んだ物（新しい順）が先で、残った手間（分数 × 回数の大きい順）が後。
 *     そのどちらの中でも、その日にまだ 1 つも作っていない人の 1 つ目が先。
 *  5. 1 日の枠（無料の枠）を超えた物は later へ回す。
 */
export function eveNeedBuildPlan(input: {
  requests: readonly EveNeedRequest[];
  leftovers?: readonly EveLeftoverRecord[];
  leftoverDeclined?: readonly { material: string; at: number }[];
  ledger?: readonly EvePainRow[];
  /** 棚にある確かめた型の鍵（eveNeedTypeKey）。渡さない時は、型が無い物として進める。 */
  typed?: ReadonlySet<string>;
  now: number;
  dailyBuilds?: number;
}): EveBuildPlan {
  const items: EveBuildItem[] = [];
  const ledger = input.ledger ?? [];

  // 合う物が無い負（本人が押した物）。
  for (const group of eveNeedGroups(input.requests, input.now)) {
    const people = group.requests.length;
    const key = group.signature.join(',');
    const frameOf = (request: EveNeedRequest) => (request.frame ? (group.sensitive ? { ...request.frame, domain: null, bucket: null } : request.frame) : null);
    const rest: EveNeedRequest[] = [];
    for (const request of group.requests) {
      const typeKey = eveNeedTypeKey(frameOf(request));
      if (typeKey && input.typed?.has(typeKey)) items.push({ action: 'use-type', kind: 'gap', key, person: request.person, typeKey });
      else rest.push(request);
    }
    if (!rest.length) continue;
    if (people >= EVE_SHARED_BUILD_MIN_PEOPLE && !group.sensitive) {
      items.push({ action: 'build-shared', kind: 'gap', key, people, signature: group.signature, weight: people, frame: groupFrame(rest, false) });
    } else {
      for (const request of rest)
        items.push({ action: 'trial-personal', kind: 'gap', key, person: request.person, brief: request.brief, weight: request.at, frame: frameOf(request) });
    }
  }

  // 本人に残った手間（素材の型ごと）。
  const leftovers: EveBirthCandidate[] = eveBirthCandidates(input.leftovers ?? [], input.leftoverDeclined ?? [], input.now);
  for (const candidate of leftovers) {
    const found = evePainLookup(ledger, candidate.material);
    if (found.action === 'reuse') { items.push({ action: 'reuse', kind: 'leftover', key: candidate.material, people: candidate.people, routeKey: found.route.key }); continue; }
    if (candidate.people >= EVE_SHARED_BUILD_MIN_PEOPLE) {
      items.push({ action: 'build-shared', kind: 'leftover', key: candidate.material, people: candidate.people, signature: [candidate.material], weight: candidate.people });
    } else {
      // 1〜2 人の残った手間は、その人ごとに試す。誰かは記録から引く（結果に印は出すが、画面には出さない）。
      for (const person of [...new Set((input.leftovers ?? []).filter((row) => row.material === candidate.material && !row.keepForSelf).map((row) => row.person))].sort())
        items.push({ action: 'trial-personal', kind: 'leftover', key: candidate.material, person, brief: `${candidate.material} を、毎回手で作っている手間をなくす`, weight: candidate.totalMinutes });
    }
  }

  // 負の台帳の、通った道が無い行。
  for (const row of ledger) {
    const found = evePainLookup(ledger, row.want);
    if (found.action === 'reuse') continue;
    if (items.some((item) => item.key === row.want)) continue;
    if (row.people >= EVE_SHARED_BUILD_MIN_PEOPLE)
      items.push({ action: 'build-shared', kind: 'ledger', key: row.want, people: row.people, signature: [row.want], weight: row.people });
  }

  // 本人が押して頼んだ負（gap）は、残った手間（leftover）より先に作る。同じ種類の中は weight の大きい順
  // （みんなの分は人数、本人が頼んだ物は新しい順、残った手間は分数 × 回数）。
  const order = (item: EveBuildItem) => (item.action === 'reuse' ? 0 : item.action === 'use-type' ? 1 : item.action === 'build-shared' ? 2 : item.kind === 'gap' ? 3 : 4);
  const weight = (item: EveBuildItem) => ('weight' in item ? item.weight : 0);
  const people = (item: EveBuildItem) => ('people' in item ? item.people : 0);
  items.sort((a, b) => order(a) - order(b) || weight(b) - weight(a) || people(b) - people(a) || a.key.localeCompare(b.key) || (('person' in a ? a.person : '').localeCompare('person' in b ? b.person : '')));
  // その日にまだ 1 つも作っていない人の 1 つ目を、同じ種類の中で先にする（sort は、同じ順位の物の並びを変えない）。
  const seen = new Set<string>(), second = new Set<EveBuildItem>();
  for (const item of items) if (item.action === 'trial-personal') { if (seen.has(item.person)) second.add(item); else seen.add(item.person); }
  items.sort((a, b) => order(a) - order(b) || Number(second.has(a)) - Number(second.has(b)));

  const limit = input.dailyBuilds ?? EVE_NEED_DAILY_BUILDS;
  const today: EveBuildItem[] = [];
  const later: EveBuildItem[] = [];
  const perPerson = new Map<string, number>();
  let builds = 0;
  for (const item of items) {
    if (item.action === 'reuse' || item.action === 'use-type') { today.push(item); continue; }
    const personCount = item.action === 'trial-personal' ? perPerson.get(item.person) ?? 0 : 0;
    if (builds >= limit || personCount >= EVE_NEED_PERSONAL_PER_DAY) { later.push(item); continue; }
    if (item.action === 'trial-personal') perPerson.set(item.person, personCount + 1);
    builds += 1;
    today.push(item);
  }
  return { today, later };
}

/**
 * Eve が試運転まで作った後に、本人へ差し出す 1 文。使い始めるのは、本人が「うん」と言った後だけ。
 * みんなの分は、頼んだ人それぞれの画面に、同じ文で出す（誰が頼んだかは書かない）。
 */
export function eveNeedOffer(item: Extract<EveBuildItem, { action: 'build-shared' | 'trial-personal' }>, agentName: string): string {
  const name = agentName.trim().slice(0, 40) || '新しいエージェント';
  if (item.action === 'build-shared') return `同じ事で困っている人が${item.people}人いたので、「${name}」を作りました。試してみる？`;
  return `合う物が無かったので、「${name}」を試しに作っておきました。使う？`;
}

/** Eve が作る時の約束（画面と指示書に出す。コードの判定は、それぞれの場所で行う）。 */
export const EVE_NEED_BUILD_RULES = Object.freeze([
  '試運転まで。外への送信・登録・課金はしない。',
  '費用は無料の枠の内側だけ。枠を超えた物は次の日へ回す。',
  'できた物は 1 文で差し出し、使い始めるのは本人が「うん」と言った後だけ。',
  'Eve は自分が作った物を合格にしない。合否は Jev が決める。',
  'みんなの分は、負の印だけを材料にする。本人の言葉は、その本人の分にだけ使う。',
  '断られた物は、同じ形では 30 日出さない。',
] as const);

/** 残った手間と台帳の空いた行の粗い欄（手間の負・続けて管理する所）。 */
const CHORE: EveNeedCoarseFrame = Object.freeze({ kind: 'time', stage: 'keep', domain: null, period: null, bucket: null });

/**
 * 今日作る物ごとに、Eve の設計図（7 つの欄）を付ける。
 * みんなの分は、負の印と粗い欄だけを材料にする（本人の言葉を使わない）。本人の分は、その本人が押した 1 文も使う。
 */
export function eveNeedPlanSpecs(plan: EveBuildPlan): { item: Extract<EveBuildItem, { action: 'build-shared' | 'trial-personal' }>; spec: EveNeedSpec }[] {
  const out: { item: Extract<EveBuildItem, { action: 'build-shared' | 'trial-personal' }>; spec: EveNeedSpec }[] = [];
  for (const item of plan.today) {
    if (item.action === 'reuse' || item.action === 'use-type') continue;
    const coarse = item.kind === 'gap' ? item.frame ?? { ...CHORE, kind: null, stage: null } : CHORE;
    const signature = item.action === 'build-shared' ? item.signature : item.key.split(',');
    out.push({ item, spec: eveNeedSpec({ mode: item.action === 'build-shared' ? 'shared' : 'personal', coarse, signature, brief: item.action === 'trial-personal' ? item.brief : null }) });
  }
  return out;
}
