/**
 * Eve が作るエージェントの設計図（task 176。設計は docs/noah/spec-176-need-resolution.md の 6 章）。
 *
 * docs/services/agent-engineering-rules.md の 3 章の公式「エージェントは 7 つの欄が埋まるとできる」に、負の流れの欄を当てはめる。
 *   負       ← 流れの 1 文（種類・段階・繰り返し・損）
 *   証拠     ← 種類ごとの決まった「解決したと機械か本人が判定できる形」
 *   きっかけ ← 繰り返しと時間帯（予定で動く）／期日（期日の前に動く）／どちらも無ければ声で呼ぶ
 *   範囲     ← 読んでよい入口・本人がやる段・決してしない事・使ってよい額（0 円）
 *   型       ← 種類 × 段階
 *   部品     ← 道（lib/noah-need-route.ts）で埋まった道具と、Eve が作る段
 *   文脈     ← 本人の分だけ（時間帯・曜日・場所）。みんなの分には入れない
 * あわせて、試運転の例と、Jev が見る合格条件を出す。
 *
 * 端末の外へ出てよいのは「粗い欄」（種類・段階・分野・繰り返し・時間帯）と、本人が見て押した 1 文と、負の印だけ。
 * ここは通信も保存も時計もしない。同じ入力なら同じ結果。
 */

import {
  NOAH_CARD_ROLE_LABEL, NOAH_CARD_ROLES, NOAH_NEED_DOMAIN_LABEL, NOAH_NEED_DOMAINS, NOAH_PAIN_KIND_LABEL, NOAH_PAIN_KINDS, NOAH_PAIN_STAGE_LABEL, NOAH_PAIN_STAGES,
  type NoahCardRole, type NoahNeedDomain, type NoahPainKind, type NoahPainStage, type NoahRecurrence,
} from './noah-need-concepts.ts';
import { NOAH_RECURRENCE_LABEL, NOAH_TIME_BUCKET_LABEL, type NoahNeedFrame, type NoahTimeBucket } from './noah-need-frame.ts';
import { noahRoleChain, type NoahNeedRouteStep } from './noah-need-route.ts';

/** 端末の外へ出てよい、粗い欄。 */
export type EveNeedCoarseFrame = {
  kind: NoahPainKind | null;
  stage: NoahPainStage | null;
  domain: NoahNeedDomain | null;
  period: NoahRecurrence | null;
  bucket: NoahTimeBucket | null;
};

/** 流れから粗い欄を作る。慎重な流れは分野と時間帯を落とす。 */
export function eveNeedCoarse(frame: NoahNeedFrame): EveNeedCoarseFrame {
  return {
    kind: frame.kind.top,
    stage: frame.stage.current,
    domain: frame.sensitive ? null : frame.domain.top,
    period: frame.recurrence.period,
    bucket: frame.sensitive ? null : frame.when.bucket,
  };
}

const PERIODS: readonly NoahRecurrence[] = ['daily', 'weekly', 'monthly', 'yearly'];
const BUCKETS: readonly NoahTimeBucket[] = ['morning', 'daytime', 'evening', 'night'];

/** 端末から来た粗い欄を確かめる。知らない値・余分な鍵があれば null（頼み全体を止めるのは呼ぶ側）。 */
export function eveNeedCoarseFrom(value: unknown): EveNeedCoarseFrame | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (Object.keys(input).sort().join(',') !== 'bucket,domain,kind,period,stage') return null;
  const one = <T extends string>(item: unknown, list: readonly T[]): T | null | undefined => (item === null ? null : list.includes(item as T) ? (item as T) : undefined);
  const kind = one(input.kind, NOAH_PAIN_KINDS);
  const stage = one(input.stage, NOAH_PAIN_STAGES);
  const domain = one(input.domain, NOAH_NEED_DOMAINS);
  const period = one(input.period, PERIODS);
  const bucket = one(input.bucket, BUCKETS);
  if ([kind, stage, domain, period, bucket].includes(undefined)) return null;
  return { kind: kind ?? null, stage: stage ?? null, domain: domain ?? null, period: period ?? null, bucket: bucket ?? null };
}

export type EveNeedSpec = {
  schema: 'eve-need-spec/1';
  mode: 'personal' | 'shared';
  /** エージェントの仮の名前（Eve が付け直してよい）。 */
  title: string;
  /** 欄 1: 負。 */
  pain: string;
  /** 欄 2: 証拠。type は、誰が判定するか（machine＝機械、owner＝本人が押す）。 */
  proof: { type: 'machine' | 'owner'; check: string };
  /** 欄 3: きっかけ。cron は本人の時差での「分 時 日 月 曜日」。 */
  trigger: { type: 'schedule' | 'before-due' | 'voice'; label: string; cron: string | null; beforeDays: number | null };
  /** 欄 4: 範囲。 */
  reach: { reads: string[]; ownerDoes: string[]; neverDoes: string[]; spendLimitYen: 0 };
  /** 欄 5: 型。 */
  scheme: { id: string; label: string; steps: { role: NoahCardRole; label: string }[] };
  /** 欄 6: 部品。use は今ある道具の鍵、build は Eve が作る物の説明。 */
  parts: { role: NoahCardRole; label: string; use: string | null; build: string | null }[];
  /** 欄 7: 文脈（本人の分だけ）。 */
  context: { when: string | null } | null;
  /** 試運転の例（入力と、期待する形）。 */
  examples: { input: string; expect: string }[];
  /** Jev が判定する合格条件（真偽か数で判定できる形）。 */
  acceptance: string[];
};

type KindTemplate = { proof: EveNeedSpec['proof']; jev: string; beforeDays: number | null };
const KIND: Readonly<Record<NoahPainKind, KindTemplate>> = Object.freeze({
  time: { proof: { type: 'machine', check: '毎回の作業の成果物が届き、本人の操作が 1 回 1 分以内になる' }, jev: '試運転 3 回で、成果物が毎回できていて、本人の操作の時間が 1 回 60 秒以内', beforeDays: null },
  money: { proof: { type: 'machine', check: 'かかっているお金の一覧と、減らせる額（円）が、どれを何に替えるかの根拠つきで届く' }, jev: '一覧の合計が元の記録の合計と 1 円も違わず、減らせる額の行に根拠が付いている', beforeDays: null },
  forget: { proof: { type: 'machine', check: '期日の前に知らせが届き、本人が「済んだ」を押す' }, jev: '試運転の例のうち、期日のある物の全部で、期日より前に知らせが出る', beforeDays: 3 },
  unknown: { proof: { type: 'owner', check: '出典つきの 5 段以内の手順が届き、本人が「わかった」を押す' }, jev: '手順が 5 段以内で、各段に出典の URL が 1 つ以上ある', beforeDays: null },
  decide: { proof: { type: 'owner', check: '候補 3 つと、比べる軸 3 つ以上の表が届き、本人が 1 つ選ぶ' }, jev: '候補が 3 つ、軸が 3 つ以上で、表の欄が全部埋まっている', beforeDays: null },
  find: { proof: { type: 'machine', check: '条件に合う候補が 3 つ、場所か入手先と値段つきで届く' }, jev: '候補が 3 つで、本人の条件を全部満たし、それぞれに入手先がある', beforeDays: null },
  worry: { proof: { type: 'owner', check: '公式の相談先と、相談の目安が届く（診断や治療の助言はしない）' }, jev: '相談先が公的機関か公式の窓口で、診断・治療の言葉を使っていない', beforeDays: null },
  body: { proof: { type: 'owner', check: '公式の相談先と、受診の目安と、自分でできる一般的な工夫が届く（診断や治療の助言はしない）' }, jev: '相談先が公的機関か公式の窓口で、診断・薬の量の言葉を使っていない', beforeDays: null },
  people: { proof: { type: 'owner', check: '送る文の下書きが届き、本人が直して自分で送る' }, jev: '下書きが 3 文以内で、Eve は送信していない', beforeDays: null },
});

const BUILD: Readonly<Record<NoahCardRole, (domain: string) => string>> = Object.freeze({
  gather: (domain) => `${domain}の情報を、本人がつないだ入口と公開の情報から集める`,
  compare: () => '候補を、本人の条件（値段・距離・時間など）で表にして比べる',
  explain: (domain) => `${domain}の事を、出典つきの短い手順にして説明する`,
  make: (domain) => `${domain}の成果物（文・一覧・表）を作る`,
  remind: () => '期日と繰り返しを見張って、決めた時に知らせる',
  act: () => '申し込み・送信・支払いの画面を開いて、本人が押すのを待つ',
});

/** 部品 1 つの説明（役割と分野から）。負の周期表（lib/eve-need-cells.ts）が、Eve に作る部品を渡す時に使う。 */
export const eveNeedPartBrief = (role: NoahCardRole, domainLabel: string) => BUILD[role](domainLabel || 'この負');

/** 係の名前に使う、種類の名詞。 */
const KIND_NOUN: Readonly<Record<NoahPainKind, string>> = Object.freeze({
  time: '手間', money: '出費', forget: '抜け・もれ', unknown: 'わからない事', decide: '迷い', find: '探す手間', worry: '不安', body: '体の負担', people: '人づきあいの負担',
});

const HOUR: Readonly<Record<NoahTimeBucket, number>> = Object.freeze({ morning: 7, daytime: 12, evening: 18, night: 22 });

/** 届け先の入口の名前（範囲の「読んでよい物」）。種類ごとに、要りそうな物だけ。 */
const READS: Readonly<Record<NoahPainKind, string[]>> = Object.freeze({
  time: ['本人がつないだ予定', '本人が渡したファイル'], money: ['本人が書き出した家計の明細', '本人が書き出した買った記録'], forget: ['本人がつないだ予定', 'リマインダー', 'メールの件名'],
  unknown: ['公開のウェブの情報'], decide: ['公開のウェブの情報', '本人が書いた条件'], find: ['公開のウェブの情報', '本人が書いた条件'],
  worry: ['公開の公式の情報'], body: ['公開の公式の情報'], people: ['本人が書いた文'],
});

export type EveNeedSpecInput = {
  mode: 'personal' | 'shared';
  coarse: EveNeedCoarseFrame;
  /** 負の印（並べた言葉）。 */
  signature: readonly string[];
  /** 本人が押した 1 文（本人の分だけ）。みんなの分では渡さない。 */
  brief: string | null;
  /** 道（あれば）。無ければ、種類と段階の役割の道筋から、全部を Eve が作る段にする。 */
  steps?: readonly NoahNeedRouteStep[] | null;
};

/** 設計図を作る。 */
export function eveNeedSpec(input: EveNeedSpecInput): EveNeedSpec {
  const { coarse, mode } = input;
  const kind: NoahPainKind = coarse.kind ?? 'time';
  const template = KIND[kind];
  const domain = coarse.domain ? NOAH_NEED_DOMAIN_LABEL[coarse.domain] : '';
  const words = input.signature.slice(0, 3).join('・');

  const pieces = [domain ? `${domain}の事で` : '', `「${NOAH_PAIN_KIND_LABEL[kind]}」という負`].filter(Boolean).join('、');
  const facts = [coarse.stage ? `今は${NOAH_PAIN_STAGE_LABEL[coarse.stage]}` : '', coarse.period ? `${NOAH_RECURRENCE_LABEL[coarse.period]}起きる` : ''].filter(Boolean);
  const pain = `${pieces}${words ? `（${words}）` : ''}。${facts.length ? `${facts.join('、')}。` : ''}`;

  let trigger: EveNeedSpec['trigger'];
  // 期日で動くのは、繰り返しの無い「忘れる」負だけ（住民税など）。毎週の買い忘れのように繰り返す物は、決まった時刻で動く。
  if (template.beforeDays !== null && !coarse.period) trigger = { type: 'before-due', label: `期日の ${template.beforeDays} 日前`, cron: null, beforeDays: template.beforeDays };
  else if (coarse.period) {
    const hour = HOUR[coarse.bucket ?? 'morning'];
    const cron = coarse.period === 'daily' ? `0 ${hour} * * *` : coarse.period === 'weekly' ? `0 ${hour} * * 0` : coarse.period === 'monthly' ? `0 ${hour} 1 * *` : `0 ${hour} 1 1 *`;
    trigger = { type: 'schedule', label: `${NOAH_RECURRENCE_LABEL[coarse.period]}${coarse.bucket ? `の${NOAH_TIME_BUCKET_LABEL[coarse.bucket]}` : ''}（${hour} 時）`, cron, beforeDays: null };
  } else trigger = { type: 'voice', label: '本人が呼んだ時（声かボタン）', cron: null, beforeDays: null };

  const chain = input.steps?.length ? input.steps.map((step) => step.role) : noahRoleChain(coarse.kind, coarse.stage, coarse.period !== null);
  const roles = NOAH_CARD_ROLES.filter((role) => chain.includes(role));
  const parts = roles.map((role) => {
    const step = input.steps?.find((item) => item.role === role);
    const use = step?.key ?? null;
    const owner = step?.owner ?? role === 'act';
    return { role, label: NOAH_CARD_ROLE_LABEL[role], use, build: use || owner ? null : BUILD[role](domain || 'この負') };
  });
  const ownerDoes = ['公開・送信・申し込み・支払いの最後の 1 押し', ...(roles.includes('act') ? [BUILD.act('')] : [])];
  const title = `${domain ? `${domain}の` : ''}${KIND_NOUN[kind]}を減らす係`;

  const examples: EveNeedSpec['examples'] = [];
  if (mode === 'personal' && input.brief) examples.push({ input: input.brief, expect: template.proof.check });
  if (words) examples.push({ input: `${words}で困っている`, expect: template.proof.check });
  if (coarse.period) examples.push({ input: `${NOAH_RECURRENCE_LABEL[coarse.period]}の分を、続けて 3 回`, expect: '3 回とも同じ形の成果物が届く' });

  return {
    schema: 'eve-need-spec/1',
    mode,
    title,
    pain,
    proof: template.proof,
    trigger,
    reach: { reads: READS[kind], ownerDoes, neverDoes: ['外への送信', '登録', '課金', '本人の言葉を他の人へ渡す', '診断や投資の助言'], spendLimitYen: 0 },
    scheme: { id: `${kind}:${coarse.stage ?? 'any'}`, label: `${NOAH_PAIN_KIND_LABEL[kind]} × ${coarse.stage ? NOAH_PAIN_STAGE_LABEL[coarse.stage] : '段階を問わない'}`, steps: roles.map((role) => ({ role, label: NOAH_CARD_ROLE_LABEL[role] })) },
    parts,
    context: mode === 'personal' ? { when: coarse.bucket ? NOAH_TIME_BUCKET_LABEL[coarse.bucket] : null } : null,
    examples,
    acceptance: [
      template.jev,
      '試運転の間に、外への送信・登録・課金が 0 回',
      '試運転の費用が無料の枠の内側（0 円）',
      ...(trigger.type === 'schedule' ? ['決めた時刻から 5 分以内に動く'] : trigger.type === 'before-due' ? [`期日の ${trigger.beforeDays} 日前から 1 日以内に知らせる`] : []),
      'Eve は自分で合格にしない（合否は Jev）',
    ],
  };
}
