/**
 * 設計 1 回で使った計算の量を数える（W-eve-engine-router-6。R-eve-engine-router-05）。
 *
 * 計算だけ。通信も保存もしない。時刻も乱数も読まない。
 * 記録するのは、工程ごとの「使ったモデル・入れた字の数・出た字の数」だけ。文の中身は残さない（数だけ）。
 * 比べる相手は「全部の工程を、一番大きいモデルでやった時の見込み」。実際に動かした数ではないので、画面の文に必ず「見込み」と書く。
 * 量は、字の数にモデルごとの単価（lib/noah-cloud-contract.ts）を掛けた目安。請求にも、割当の計算にも使わない。
 */
import { eveAgentModeMessages, eveChatModelMessages, validEveMessages, type EveChatCandidate, type EveChatMessage } from './eve-chat.ts';
import { EVE_WEB_ROLES, type EveWebRole } from './eve-crew.ts';
import { orderEveBuildCandidates } from './eve-build-model-select.ts';
import { eveBuildMessages, evePersonalPlan } from './eve-personal-build.ts';
import { NOAH_CLOUD_MODEL, isNoahPersonalModel, noahCloudNeurons } from './noah-cloud-contract.ts';

/** 工程 1 つ（モデルを 1 回呼んだ分）の記録。stage は Web の 3 つの役（lib/eve-crew.ts）。 */
export type EveUsageRow = {
  id: string; stage: EveWebRole; model: string; inChars: number; outChars: number;
  /** 手順づくりで、本人がモデルを指定した時だけ true。無い時は自動で、クラウドが先にモデルごとに例題を試した分が、この行に入っていない。 */
  named?: true;
  /** 足し合わせた行だけが持つ、中に入っている呼び出しの番号。足し合わせた後に同じ番号が来ても、2 重に数えないため。 */
  ids?: string[];
};
/** 設計 1 つに残す記録の数の上限（候補）。超えたら、工程とモデルが同じ行を 1 行に足し合わせる（数を落とさない）。 */
export const EVE_USAGE_ROWS_MAX = 40;
/** 足し合わせた行 1 つが覚える番号の数の上限（候補）。超えたら、古い順に忘れる（保存の大きさを抑える）。 */
export const EVE_USAGE_IDS_MAX = 1000;
const SUM = 'sum:';

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const isName = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;
const isStage = (value: unknown): value is EveWebRole => EVE_WEB_ROLES.some(role => role === value);

/** 記録を 1 行作る。形の合わない物は null（おかしな数を、画面に出さない）。id は、同じ呼び出しを 2 回数えないための番号。 */
export function eveUsageRow(id: unknown, stage: unknown, model: unknown, inChars: unknown, outChars: unknown, named?: unknown): EveUsageRow | null {
  if (!isName(id, 300) || !isStage(stage) || !isName(model, 200) || !isCount(inChars) || !isCount(outChars)) return null;
  return { id, stage, model, inChars, outChars, ...(named === true ? { named } : {}) };
}
/** 保存した記録を読む。形の合う行だけを返す（壊れた保存で、画面を落とさない）。 */
export function eveUsageRows(value: unknown): EveUsageRow[] {
  if (!Array.isArray(value)) return [];
  const idsOf = (item: { id?: unknown; ids?: unknown }) => typeof item.id === 'string' && item.id.startsWith(SUM) && Array.isArray(item.ids)
    ? item.ids.filter((id): id is string => isName(id, 300)).slice(-EVE_USAGE_IDS_MAX) : [];
  const items = value.filter(item => item && typeof item === 'object');
  // 足し合わせた行の中にもう入っている番号の行は、数えない。
  const seen = new Set<string>(items.flatMap(idsOf));
  return items.flatMap(item => {
    const row = eveUsageRow(item.id, item.stage, item.model, item.inChars, item.outChars, item.named), ids = idsOf(item);
    if (!row || seen.has(row.id)) return [];
    seen.add(row.id);
    return [ids.length ? { ...row, ids } : row];
  });
}
/** その行に入っている呼び出しの番号。 */
const callsOf = (row: EveUsageRow) => row.id.startsWith(SUM) ? row.ids ?? [] : [row.id];
/** 工程とモデル（と、本人の指定の印）が同じ行を、1 行に足し合わせる。足した数が大きすぎる時は、その行を足さずに残す。 */
function compact(rows: EveUsageRow[]): EveUsageRow[] {
  const sums = new Map<string, EveUsageRow>(), kept: EveUsageRow[] = [];
  for (const row of rows) {
    const key = SUM + row.stage + ':' + row.model + (row.named ? ':named' : ''), old = sums.get(key);
    if (!old) { sums.set(key, { ...row, id: key, ids: callsOf(row) }); continue; }
    const inChars = old.inChars + row.inChars, outChars = old.outChars + row.outChars;
    if (isCount(inChars) && isCount(outChars)) sums.set(key, { ...old, inChars, outChars, ids: [...callsOf(old), ...callsOf(row)].slice(-EVE_USAGE_IDS_MAX) });
    else kept.push(row);
  }
  return [...sums.values(), ...kept];
}
/** 記録を 1 行足す。同じ id の行がもうあれば、足さない（同じ呼び出しを 2 回・同時に記録しても、1 回分）。 */
export function eveUsageAdd(rows: unknown, row: EveUsageRow | null): EveUsageRow[] {
  const list = eveUsageRows(rows);
  if (!row || row.id.startsWith(SUM) || list.some(old => old.id === row.id || callsOf(old).includes(row.id))) return list;
  const next = [...list, row];
  return next.length <= EVE_USAGE_ROWS_MAX ? next : compact(next);
}

/** 比べる相手の「一番大きいモデル」。Web の自動の候補の表（lib/eve-build-model-select.ts）の中で、一番大きい物。名前は、ここに書かない。 */
export function eveLargestModel(): string | null {
  return orderEveBuildCandidates({ workload: 'extract', place: 'cloud' }).at(-1) ?? null;
}

export type EveDesignUsage = {
  /** 使った計算（ニューロン。字の数からの目安）。 */
  used: number;
  /** 全部の工程を、一番大きいモデルでやった時の見込み（同じ字の数で数える）。 */
  estimate: number;
  /** 数えた工程の数と、数えられなかった工程の数（単価の表に無いモデル。端末のモデルや MCP）。 */
  counted: number;
  uncounted: number;
  /** 自動の手順づくりの行を数えた時と、自動のビルドを送った印がある時だけ true。例題を試した分が入っていないので、見込みより少ないとは言えない。 */
  probed?: true;
};
/** 記録から、使った計算と見込みを出す。数えられない工程は、両方から外す（片方だけに入れて、差を大きく見せない）。 */
export function eveDesignUsage(rows: unknown, largest: string | null = eveLargestModel(), probed = false): EveDesignUsage {
  const total: EveDesignUsage = { used: 0, estimate: 0, counted: 0, uncounted: 0, ...(probed ? { probed } : {}) };
  for (const row of eveUsageRows(rows)) {
    if (!isNoahPersonalModel(row.model) || !isNoahPersonalModel(largest)) { total.uncounted += 1; continue; }
    total.used += noahCloudNeurons(row.inChars, row.outChars, row.model);
    total.estimate += noahCloudNeurons(row.inChars, row.outChars, largest);
    total.counted += 1;
    if (row.stage === 'build' && !row.named) total.probed = true;
  }
  return total;
}

/** 設計の結果の下に出す文の元（訳は lib/noah-i18n-engineering-eve.ts）。使った計算の文には、どれにも「見込み」が入っている。 */
export const EVE_USAGE_TEXTS = Object.freeze({
  less: 'この設計で使った計算: 約 {used} ニューロン（字の数からの目安）。全部の工程を一番大きいモデルでやった時の見込み: 約 {estimate} ニューロン。見込みより約 {diff} ニューロン少ない。',
  notLess: 'この設計で使った計算: 約 {used} ニューロン（字の数からの目安）。全部の工程を一番大きいモデルでやった時の見込み: 約 {estimate} ニューロン。見込みより少なくなっていません。',
  /** 自動の手順づくりがある時。数えていない例題の分があるので、差は言わない（R-eve-engine-router-05: 減った量は、測ってから見せる）。 */
  probed: 'この設計で使った計算: 約 {used} ニューロン（字の数からの目安）。全部の工程を一番大きいモデルでやった時の見込み: 約 {estimate} ニューロン。手順づくりのモデルを選ぶために例題を試した分は、入っていないので、差は出していません。',
  /** いつも添える。画面から数えていない物。 */
  outside: '1回押しで作った後の試し・設計の文章の読み込み・失敗した呼び出しの分も、入っていません。',
  uncounted: 'ほかに、計算の量を数えられない工程が {n} 件あります。',
});
export type EveUsageLine = { text: string; values: { used: number; estimate: number; diff: number }; uncounted: number };
/** 1 行の文と、差し込む数。数えた工程が無い時は null（何も出さない。0 を「使った計算」として出さない）。 */
export function eveUsageLine(usage: EveDesignUsage): EveUsageLine | null {
  if (!usage || !isCount(usage.used) || !isCount(usage.estimate) || !isCount(usage.counted) || usage.counted < 1) return null;
  const diff = usage.estimate - usage.used;
  return {
    text: usage.probed ? EVE_USAGE_TEXTS.probed : diff > 0 ? EVE_USAGE_TEXTS.less : EVE_USAGE_TEXTS.notLess,
    values: { used: usage.used, estimate: usage.estimate, diff: Math.abs(diff) },
    uncounted: isCount(usage.uncounted) ? usage.uncounted : 0,
  };
}

/** その設計案に使った記録。前の設計案より後の、Eve の返事の記録を全部足す（設計案の前の聞き返しも、その設計の計算）。 */
export function eveDesignUsageRows(messages: unknown, designId: string): EveUsageRow[] {
  if (!Array.isArray(messages)) return [];
  const list = messages as { id?: unknown; role?: unknown; plan?: unknown; usage?: unknown }[];
  const at = list.findIndex(message => message?.id === designId && message.plan);
  if (at < 0) return [];
  const rows: EveUsageRow[] = [];
  for (let index = at; index >= 0; index--) {
    const message = list[index];
    if (index < at && message?.plan) break;
    if (message?.role !== 'assistant') continue;
    // 足し合わせた行の番号は、返事が違っても同じになる。返事の位置を頭に付けて、別の行として数える。
    for (const { ids: _calls, ...row } of eveUsageRows(message.usage)) rows.push({ ...row, id: String(index) + '/' + row.id });
  }
  return rows;
}

/** その設計案で、自動のビルドを送った印があるか。例題に全部落ちた時は記録の行ができないので、印で覚える。 */
export function eveDesignProbed(messages: unknown, designId: string): boolean {
  return Array.isArray(messages) && messages.some(message => message?.id === designId && !!message.plan && message.probed === true);
}

const chars = (messages: readonly { content: string }[]) => messages.reduce((sum, message) => sum + message.content.length, 0);
/** 設計（Eve との相談）の 1 回分。入れた字は、クラウドがモデルへ渡すのと同じ組み立て（lib/eve-chat.ts）で数える。 */
export function eveDesignTurnUsage(input: {
  id: string; model?: string; assist?: boolean; messages: EveChatMessage[]; candidates: EveChatCandidate[]; reply: string; plan: unknown;
}): EveUsageRow | null {
  try {
    if (!validEveMessages(input.messages) || typeof input.reply !== 'string') return null;
    const sent = input.assist ? eveAgentModeMessages(input.messages) : input.messages;
    const candidates = Array.isArray(input.candidates) ? input.candidates : [];
    return eveUsageRow('design:' + input.id, 'design', input.model ?? NOAH_CLOUD_MODEL, chars(eveChatModelMessages(sent, candidates)),
      JSON.stringify({ reply: input.reply, plan: input.plan ?? null }).length);
  } catch { return null; }
}
/** 手順づくり（ビルド）の 1 回分。例題を試した呼び出しの分は、画面から数えられないので入らない。named は、本人がモデルを指定したか（指定した時は、例題を試さない）。 */
export function eveBuildUsage(input: { named?: boolean; id: string; model: unknown; plan: unknown; instructions: unknown }): EveUsageRow | null {
  try {
    const plan = evePersonalPlan(input.plan);
    if (!plan || typeof input.instructions !== 'string') return null;
    return eveUsageRow('build:' + input.id, 'build', input.model, chars(eveBuildMessages(plan)), input.instructions.length, input.named);
  } catch { return null; }
}
/** 実行（試運転）の 1 回分。入れた字は、設計と入力例の字の数。 */
export function eveRunUsage(input: { id: string; model: unknown; plan: unknown; prompt: unknown; text: unknown }): EveUsageRow | null {
  try {
    if (typeof input.prompt !== 'string' || typeof input.text !== 'string' || !input.plan) return null;
    return eveUsageRow('run:' + input.id, 'run', input.model, JSON.stringify(input.plan).length + input.prompt.length, input.text.length);
  } catch { return null; }
}
