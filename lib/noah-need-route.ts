/**
 * agent の選び方（task 176。設計は docs/noah/spec-176-need-resolution.md の 5 章）。
 *
 * 1 つの負の流れ（lib/noah-need-frame.ts）に対して、1〜3 枚の部品のカードをつないだ「道」を出す。
 *
 *  1. 合い方: 流れの代表の文（本人の言葉、新しい順に 3 つ）と、カードの文（困りごと・名前・説明）の意味の近さ。
 *     本番は ruri-v3-30m（本人の文に「検索クエリ: 」、カードに「検索文書: 」）。合い方の点 fit = cos + 0.5 ×（cos − 2〜11 位の平均）。
 *     2026-12-09 の 47 問（合うカードがある 35 問・無い 12 問）で決めた 2 本の線:
 *       fit ≥ 0.875 … 確かに合う（35 問中 28 問。合わない問いは 0 問）
 *       fit ≥ 0.845 … 近いが確かでない（本人に「合ってる？」と聞く）
 *       それ未満   … 合う物が無い（Eve へ）。合う問いがここへ落ちたのは 0 問
 *     モデルが無い所では、今の言葉の重なりの照合（eveMatchPainCards）に戻す。言い換えがわからないので、確かな当たり（firm かつ受け止めた割合 0.5 以上）だけを
 *     「確か」にし、「近い」は作らない（「住民税の支払い」が「支払」の 1 語だけで別の国の支払いの道具に当たるため）。
 *  2. 役割の道筋: 負の種類と段階から、要る役割（集める → 比べる → 説明する → 作る → 見張って知らせる → 申し込む）を決める。
 *     1 位のカードが受け持たない役割は、同じ分野の別のカードで埋める。「申し込む・送る」は本人がやる（読み取りだけの道具しか並べないため）。
 *     埋まらない役割は「Eve が作る」にする（lib/eve-need-spec.ts の設計図になる）。
 *  3. 除外: 本人が断った・隠した物、この流れで試して消えなかった物、本人の地域と流れの文に出てこない国の人向けの道具。
 *  4. 並べ方: 流れの強さ × 気持ち × 期日 × 合い方の段 × 負の台帳の成績。同じ相手の道具は 1 つまで。3 つまで。
 *
 * ここは通信も保存も時計もしない。学習も乱数も使わない。同じ入力なら同じ結果。
 */

import { eveMatchPainCards, evePainCardKey, evePainCards, EVE_PAIN_MIN_COVERAGE } from './eve-pain-intake.ts';
import {
  NOAH_CARD_ROLES, NOAH_CARD_ROLE_LABEL, NOAH_PAIN_STAGE_LABEL,
  noahCardRoles, noahNeedConcepts, noahRegions, type NoahCardRole, type NoahNeedDomain, type NoahPainKind, type NoahPainStage,
} from './noah-need-concepts.ts';
import { noahCosine } from './noah-need-embed.ts';
import { noahNeedFrameEligible, type NoahNeedFrame } from './noah-need-frame.ts';
import { NOAH_NEED_SOURCE_INFO, type NoahNeedEvent } from './noah-need-sources.ts';
import type { NoahPartCard } from './noah-part-cards.ts';

export type NoahFitTier = 'sure' | 'maybe' | 'none';
export const NOAH_FIT = Object.freeze({ sure: 0.875, maybe: 0.845, lift: 0.5 });

/** カードを数にする時の文（scripts/noah-need-card-vectors.mjs と同じ物を使う）。 */
export const noahCardEmbedText = (card: Pick<NoahPartCard, 'pain' | 'name' | 'description'>) => `${card.pain ?? ''}。${card.name}: ${String(card.description ?? '').slice(0, 200)}`;

export type NoahCardProfile = {
  key: string;
  card: NoahPartCard;
  roles: NoahCardRole[];
  kinds: NoahPainKind[];
  domains: NoahNeedDomain[];
  regions: string[];
};

/** 並べてよいカード（困りごとが書かれ、読み取りだけの物）の、役割・種類・分野・地域。 */
export function noahCardProfiles(cards: readonly NoahPartCard[]): NoahCardProfile[] {
  return evePainCards(cards).map((card) => {
    const concepts = noahNeedConcepts(`${card.pain ?? ''} ${card.name}`);
    return {
      key: evePainCardKey(card),
      card,
      roles: noahCardRoles(card),
      kinds: Object.keys(concepts.kinds) as NoahPainKind[],
      domains: Object.keys(noahNeedConcepts(`${card.pain ?? ''} ${card.name} ${card.description ?? ''}`).domains) as NoahNeedDomain[],
      regions: [...new Set([...noahRegions(card.pain ?? ''), ...noahRegions(card.name)])],
    };
  });
}

/** 流れの代表の文（本人が言った物を先に、新しい順に 3 つ）。カードとの合い方に使う。端末の中だけで使う。 */
export function noahNeedFrameQueryTexts(frame: Pick<NoahNeedFrame, 'events'>, events: readonly NoahNeedEvent[]): string[] {
  const rank = (event: NoahNeedEvent) => ({ told: 0, searched: 1, did: 2, received: 3, measured: 4 })[NOAH_NEED_SOURCE_INFO[event.source].voice];
  const picked: string[] = [];
  for (const event of frame.events.map((index) => events[index]).sort((a, b) => rank(a) - rank(b) || b.at - a.at)) {
    if (!picked.includes(event.text)) picked.push(event.text);
    if (picked.length >= 3) break;
  }
  return picked;
}

/** 文ごとの合い方を、カードごとに一番良い値でまとめる（合い方の高い順）。 */
export function noahBestFits(lists: readonly (readonly NoahCardFit[])[]): NoahCardFit[] {
  const best = new Map<string, NoahCardFit>();
  for (const list of lists) for (const fit of list) { const before = best.get(fit.key); if (!before || before.fit < fit.fit) best.set(fit.key, fit); }
  return [...best.values()].sort((a, b) => b.fit - a.fit || a.key.localeCompare(b.key));
}

export type NoahCardFit = { key: string; cos: number; fit: number; tier: NoahFitTier };
const tierOf = (fit: number): NoahFitTier => (fit >= NOAH_FIT.sure ? 'sure' : fit >= NOAH_FIT.maybe ? 'maybe' : 'none');

/** 意味の近さでの合い方（本番）。query は流れの代表の文を kind 'query' で数にした物。cards はカードの前計算の数。 */
export function noahEmbeddingFits(query: Float32Array, cards: ReadonlyMap<string, Float32Array>): NoahCardFit[] {
  const scored = [...cards.entries()].map(([key, vector]) => ({ key, cos: noahCosine(query, vector) })).sort((a, b) => b.cos - a.cos || a.key.localeCompare(b.key));
  return scored.map((item, index) => {
    const rest = scored.filter((_, other) => other !== index).slice(0, 10);
    const lift = item.cos - rest.reduce((sum, other) => sum + other.cos, 0) / (rest.length || 1);
    const fit = Math.round((item.cos + NOAH_FIT.lift * lift) * 10_000) / 10_000;
    return { key: item.key, cos: Math.round(item.cos * 10_000) / 10_000, fit, tier: tierOf(fit) };
  }).sort((a, b) => b.fit - a.fit || a.key.localeCompare(b.key));
}

/** 言葉の重なりでの合い方（モデルが無い所）。確かな当たり（firm かつ受け止めた割合 0.5 以上）だけを「確か」にし、ほかは「無い」。 */
export function noahLexicalFits(text: string, profiles: readonly NoahCardProfile[]): NoahCardFit[] {
  const byCard = new Map(profiles.map((profile) => [profile.card, profile.key]));
  return eveMatchPainCards({ text }, profiles.map((profile) => profile.card), 20).map((match) => {
    const tier: NoahFitTier = match.firm && match.coverage >= EVE_PAIN_MIN_COVERAGE ? 'sure' : 'none';
    const fit = tier === 'sure' ? NOAH_FIT.sure + match.coverage / 10 : match.coverage / 10;
    return { key: byCard.get(match.card) as string, cos: match.coverage, fit, tier };
  });
}

/** 負の種類と段階から、要る役割を並べる（表の順）。 */
export function noahRoleChain(kind: NoahPainKind | null, stage: NoahPainStage | null, recurring: boolean): NoahCardRole[] {
  const base: Readonly<Record<NoahPainKind, NoahCardRole[]>> = {
    time: ['gather', 'make'], money: ['gather', 'compare'], forget: ['remind'], unknown: ['gather', 'explain'], decide: ['gather', 'compare'],
    find: ['gather'], worry: ['explain'], body: ['explain'], people: ['make'],
  };
  const fromStage: Readonly<Record<NoahPainStage, NoahCardRole>> = { notice: 'explain', research: 'gather', compare: 'compare', act: 'act', keep: 'remind' };
  const wanted = new Set<NoahCardRole>(kind ? base[kind] : ['gather']);
  if (stage) wanted.add(fromStage[stage]);
  if (recurring && kind && ['time', 'forget', 'money'].includes(kind)) wanted.add('remind');
  return NOAH_CARD_ROLES.filter((role) => wanted.has(role));
}

export type NoahNeedRouteStep = {
  role: NoahCardRole;
  /** 道具で埋めた段は key と名前と合い方。本人がやる段（owner）と、Eve が作る段（build）は null。 */
  key: string | null;
  name: string | null;
  fit: number | null;
  owner: boolean;
  build: boolean;
};

/** 奥の入口（検索に出ない正規の場所から、元の資料を探す）。部品のカードではないので、カードの一覧にも数のファイルにも入れない。 */
export const NOAH_NEED_DEEP_HREF = '/noah/pain#deep';

/** 店・場所・なくした物を探す言葉と、物の使い方の言葉。奥の入口（法令・統計・論文など）では済まない。 */
const NOT_LOOKUP = new RegExp([
  '(?<![年月日円人割%0-9])近く[のにで]', '近所', '最寄り', 'この辺', '在庫', '予約', 'お店', '(?<!書)店[のにでをが]', '売って(?:い?る|い?な)', '買える',
  '(?:な|無|失)くし(?:た(?![いら])|てしま|ちゃ|まし)', '紛失', '忘れ物', '落とし物', '財布', '(?<!公開|暗号|秘密)鍵(?!を握|とな)',
  '(?:歯医者|歯科|病院|医院|クリニック|美容[院室]|レストラン|カフェ|ホテル|駐車場)[をがは]?(?:探|さが|見つ)',
  '(?<!(?:税金?|予算|お金|補助金)の)使い(?:方|かた)', '操作(?:方法|の仕方)', '取扱説明',
].join('|'), 'u');
/** 公の資料を調べる言葉。場所や物の言葉があっても、これがあれば調べ物として扱う（「近くの保育園の統計」）。 */
const LOOKUP_WORDS = /根拠|統計|法律(?!事務所|相談)|法令|条文|制度|仕組み|論文|議事録|会議録|判決|判例|出典|公文書|元の資料/u;

/**
 * 困りごとが「調べれば済む」型か。わからない・見つからない負か、調べている所で、道に「集める」（調べる）の役割がある時。
 * text（本人の文）を渡すと、店・場所・なくした物を探す時と、物の使い方の時を除く。
 */
export function noahNeedDeepExit(frame: Pick<NoahNeedFrame, 'kind' | 'stage' | 'recurrence'>, text = ''): boolean {
  const said = text.normalize('NFKC');
  if (NOT_LOOKUP.test(said) && !LOOKUP_WORDS.test(said)) return false;
  const lookup = frame.kind.top === 'unknown' || frame.kind.top === 'find' || frame.stage.current === 'research';
  return lookup && noahRoleChain(frame.kind.top, frame.stage.current, frame.recurrence.period !== null).includes('gather');
}

export type NoahNeedRoute = {
  frameId: string;
  /** 1 位のカードの合い方の段。none なら、道の全部を Eve が作る。 */
  tier: NoahFitTier;
  steps: NoahNeedRouteStep[];
  /** 並べる点。 */
  score: number;
  /** 画面に出す理由（2〜3 文）。 */
  reason: string;
  sensitive: boolean;
  /** 地域で外したカードの数（説明に使う）。 */
  regionExcluded: number;
  /** 「調べる」の出口として、奥の入口も出すか。段（steps）・点・Eve に頼む役割は変えない。 */
  deep: boolean;
};

export type NoahNeedRouteOptions = {
  /** 本人の地域（設定。既定は日本）。 */
  homeRegions?: readonly string[];
  declined?: ReadonlySet<string>;
  hidden?: ReadonlySet<string>;
  /** 負の台帳でのカードの成績。 */
  proof?: (key: string) => { runs: number; accepted: number } | null;
};

/** 1 つの流れの道を作る。fits は合い方の高い順（noahEmbeddingFits か noahLexicalFits）。 */
export function noahNeedRoute(frame: NoahNeedFrame, fits: readonly NoahCardFit[], profiles: readonly NoahCardProfile[], events: readonly NoahNeedEvent[], options: NoahNeedRouteOptions = {}): NoahNeedRoute {
  const byKey = new Map(profiles.map((profile) => [profile.key, profile]));
  const frameText = frame.events.map((index) => events[index].text).join(' ');
  const allowedRegions = new Set([...(options.homeRegions ?? ['jp']), ...noahRegions(frameText)]);
  const tried = new Set([...frame.tried.notSolved, ...frame.tried.declined]);
  let regionExcluded = 0;
  const usable = fits.filter((fit) => {
    const profile = byKey.get(fit.key);
    if (!profile || tried.has(fit.key) || options.declined?.has(fit.key) || options.hidden?.has(fit.key) || options.hidden?.has(profile.card.server)) return false;
    if (profile.regions.length && !profile.regions.some((region) => allowedRegions.has(region))) { regionExcluded += 1; return false; }
    return true;
  });

  const chain = noahRoleChain(frame.kind.top, frame.stage.current, frame.recurrence.period !== null);
  const primary = usable[0] && usable[0].tier !== 'none' ? usable[0] : null;
  const usedServers = new Set<string>();
  const steps: NoahNeedRouteStep[] = [];
  const covered = new Set<NoahCardRole>();
  if (primary) {
    const profile = byKey.get(primary.key) as NoahCardProfile;
    usedServers.add(profile.card.server);
    const role = chain.find((item) => profile.roles.includes(item)) ?? profile.roles[0];
    steps.push({ role, key: primary.key, name: profile.card.name, fit: primary.fit, owner: false, build: false });
    for (const item of profile.roles) covered.add(item);
  }
  for (const role of chain) {
    if (covered.has(role)) continue;
    if (role === 'act') { steps.push({ role, key: null, name: null, fit: null, owner: true, build: false }); covered.add(role); continue; }
    const helper = primary ? usable.find((fit) => {
      const profile = byKey.get(fit.key) as NoahCardProfile;
      const sameDomain = !frame.domain.top || !profile.domains.length || profile.domains.includes(frame.domain.top);
      return fit.tier !== 'none' && profile.roles.includes(role) && !usedServers.has(profile.card.server) && sameDomain;
    }) : undefined;
    if (helper) {
      const profile = byKey.get(helper.key) as NoahCardProfile;
      usedServers.add(profile.card.server);
      steps.push({ role, key: helper.key, name: profile.card.name, fit: helper.fit, owner: false, build: false });
    } else steps.push({ role, key: null, name: null, fit: null, owner: false, build: true });
    covered.add(role);
  }
  const order = (step: NoahNeedRouteStep) => NOAH_CARD_ROLES.indexOf(step.role);
  steps.sort((a, b) => order(a) - order(b));

  const tier: NoahFitTier = primary?.tier ?? 'none';
  const proof = primary ? options.proof?.(primary.key) ?? null : null;
  const proven = proof ? 2 * (proof.accepted + 1) / (proof.runs + 2) : 1;
  const urgency = frame.due.overdue ? 1.5 : frame.due.inDays !== null && frame.due.inDays <= 3 ? 1.3 : 1;
  const tierFactor = tier === 'sure' ? 1 : tier === 'maybe' ? 0.7 : 0.5;
  const score = Math.round(frame.strength * (1 + 0.5 * frame.intensity) * urgency * tierFactor * proven * 1000) / 1000;
  return { frameId: frame.id, tier, steps, score, reason: noahNeedRouteReason(frame, steps, tier), sensitive: frame.sensitive, regionExcluded, deep: noahNeedDeepExit(frame, frameText) };
}

/** 理由の 2〜3 文。何を読んだか → どの道か → 確かでない時の一言。慎重な時は、言葉と分野を出さない。 */
export function noahNeedRouteReason(frame: NoahNeedFrame, steps: readonly NoahNeedRouteStep[], tier: NoahFitTier): string {
  const sentences: string[] = [];
  if (frame.sensitive) sentences.push('最近の様子に合いそうな道を出しました（あなたにだけ見えています）。');
  else {
    const words = frame.words.slice(0, 2).map((word) => `「${word}」`).join('');
    const sources = [...new Set(frame.evidence.map((item) => NOAH_NEED_SOURCE_INFO[item.source].label))].slice(0, 2).join('と');
    const when = frame.days >= 2 ? `${frame.days} 日に分けて` : '';
    const stage = frame.stage.current && frame.stage.confidence >= 0.5 ? `、今は${NOAH_PAIN_STAGE_LABEL[frame.stage.current]}に見えます` : '';
    sentences.push(`${words || '最近の言葉'}が${when}${sources}に出ていて${stage}。`);
  }
  const tools = steps.filter((step) => step.key).map((step) => `${NOAH_CARD_ROLE_LABEL[step.role]}「${step.name}」`);
  const owner = steps.filter((step) => step.owner).map((step) => NOAH_CARD_ROLE_LABEL[step.role]);
  const build = steps.filter((step) => step.build).map((step) => NOAH_CARD_ROLE_LABEL[step.role]);
  const route: string[] = [];
  if (tools.length) route.push(`${tools.join('、')}でつなぐ道です`);
  if (owner.length) route.push(`${owner.join('・')}はあなたが押します`);
  if (build.length) route.push(`${tools.length ? '足りない' : '合う道具がまだ無いので、'}「${build.join('」「')}」は Eve が作れます`);
  if (route.length) sentences.push(`${route.join('。')}。`);
  if (tier === 'maybe') sentences.push('合っているか確かではないので、違えば「これじゃない」を押してください。');
  return sentences.join('');
}

/** ホームに出す道（3 つまで）。出してよい流れだけ。同じ相手の道具を 1 位に持つ道は 1 つまで。合う物が無い流れは出さない（noahNeedRouteGaps へ）。 */
export function noahNeedFeedRoutes(routes: readonly { frame: NoahNeedFrame; route: NoahNeedRoute }[], profiles: readonly NoahCardProfile[], size = 3): NoahNeedRoute[] {
  const byKey = new Map(profiles.map((profile) => [profile.key, profile]));
  const servers = new Set<string>();
  const out: NoahNeedRoute[] = [];
  for (const { frame, route } of [...routes].sort((a, b) => b.route.score - a.route.score || a.route.frameId.localeCompare(b.route.frameId))) {
    if (out.length >= size) break;
    if (!noahNeedFrameEligible(frame) || route.tier === 'none') continue;
    const head = route.steps.find((step) => step.key);
    const server = head?.key ? byKey.get(head.key)?.card.server : undefined;
    if (server && servers.has(server)) continue;
    if (server) servers.add(server);
    out.push(route);
  }
  return out;
}

/** Eve に頼む候補（出してよい流れで、合う道具が無いか、道に Eve が作る段がある物）。強い順。 */
export function noahNeedRouteGaps(routes: readonly { frame: NoahNeedFrame; route: NoahNeedRoute }[]): { frame: NoahNeedFrame; route: NoahNeedRoute }[] {
  return routes
    .filter(({ frame, route }) => noahNeedFrameEligible(frame) && route.steps.some((step) => step.build))
    .sort((a, b) => b.frame.strength - a.frame.strength || a.frame.id.localeCompare(b.frame.id));
}
