/**
 * Eve の精度の記録（作業票 295。設計: docs/noah/dove-and-registration-20261214.md の 8 章。説明: docs/services/eve-build-record.md）。
 *
 * 自分用 Agent を Eve で作った時の出来事（始めた・出来た・失敗した・最初の成果が出た）と、運営が書く「Eve の穴」を、中身なしで 1 行ずつ残す。
 * 残すのは、本人の digest・設計の ID・出来事の種類・モデル・理由の印・手の数・時刻だけ。設計の文・入力・成果・名前・メールは、型で受け取らない。
 *
 * 決まり:
 * - 設定 EVE_BUILD_RECORD が閉じている間は、書く口が無い（undefined）。表を読みも書きもしない。
 * - 記録は投げない。記録が失敗しても、ビルドと仕事は今のまま進む。
 * - ビルドの選び方・モデルの棚・例題の決まりは変えない。数えるだけ。
 * - started・built・first_result は、同じ設計で 1 行だけ（表の索引が 2 行目を入れない）。
 */
import { noahCloudDigest, noahCloudId, NOAH_PERSONAL_TEXT_PURPOSE } from './noah-cloud-contract.ts';
import type { WorkJob } from './workflow.ts';

type Db = Pick<D1Database, 'prepare'>;

export const EVE_BUILD_KINDS = ['started', 'built', 'failed', 'first_result', 'gap'] as const;
export type EveBuildKind = typeof EVE_BUILD_KINDS[number];
export const EVE_BUILD_BUILT_REASONS = ['measured', 'named', 'device', 'mcp'] as const;
export const EVE_BUILD_FAILED_REASONS = ['busy', 'no_model', 'quota', 'bad_result', 'unavailable', 'save'] as const;
export const EVE_BUILD_GAP_REASONS = ['no_hand', 'no_tool', 'example_fail', 'too_long', 'other'] as const;
export type EveBuildBuiltReason = typeof EVE_BUILD_BUILT_REASONS[number];
export type EveBuildFailedReason = typeof EVE_BUILD_FAILED_REASONS[number];
export type EveBuildGapReason = typeof EVE_BUILD_GAP_REASONS[number];
export const EVE_BUILD_GAP_NOTE_MAX = 200;
/** 手の数の上限（作業票 293 の前は、いつも 0）。 */
const HANDS_MAX = 1000;

/** 表に書く出来事。ここに無い項目（設計の文・入力・成果・名前・メール）は、受け取れない。 */
export type EveBuildEvent =
  | { kind: 'started'; ownerDigest: string; designId: string; hands: number }
  | { kind: 'built'; ownerDigest: string; designId: string; hands: number; reason: EveBuildBuiltReason; model: string | null }
  | { kind: 'failed'; ownerDigest: string; designId: string; hands: number; reason: EveBuildFailedReason }
  | { kind: 'first_result'; ownerDigest: string; designId: string }
  | { kind: 'gap'; ownerDigest: string; designId: string; reason: EveBuildGapReason; note: string };

const DIGEST = /^[a-f0-9]{64}$/;
const MODEL = /^[A-Za-z0-9@._:/+-]{1,120}$/;

/** モデルの名前は、モデルの名前の形の時だけ残す（MCP から来た変な文は残さない）。 */
export function eveBuildModelMark(value: unknown): string | null {
  return typeof value === 'string' && MODEL.test(value) ? value : null;
}

/** 設計が持つ手の数。設計に hands という配列があればその長さ、無ければ 0（lib/noah-hands.ts は読まない）。 */
export function eveBuildHands(plan: unknown): number {
  const hands = plan && typeof plan === 'object' ? (plan as { hands?: unknown }).hands : undefined;
  return Array.isArray(hands) ? Math.min(hands.length, HANDS_MAX) : 0;
}

/** 運営の 1 行に、人や連絡先に当たる物（メール・電話番号・URL）が無いか。有れば理由を返す。 */
export function eveBuildGapNoteProblem(note: unknown): string | null {
  if (typeof note !== 'string' || !note.trim()) return '1 行を書いてください。';
  if (note.length > EVE_BUILD_GAP_NOTE_MAX || /[\r\n]/.test(note)) return `1 行・${EVE_BUILD_GAP_NOTE_MAX} 文字までにしてください。`;
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(note)) return 'メールアドレスは書かないでください。';
  if (/(?:https?:\/\/|www\.)\S|\b[a-z0-9-]+\.(?:com|net|org|io|jp|si|ai|dev|app|co)\b/i.test(note)) return 'URL は書かないでください。';
  if (/(?:\+?\d[\d\s()-]{8,}\d)/.test(note)) return '電話番号は書かないでください。';
  return null;
}

function eventProblem(event: EveBuildEvent): boolean {
  if (!DIGEST.test(event.ownerDigest)) return true;
  if (!EVE_BUILD_KINDS.includes(event.kind)) return true;
  if (event.kind === 'gap') {
    return !(EVE_BUILD_GAP_REASONS as readonly string[]).includes(event.reason) || eveBuildGapNoteProblem(event.note) !== null || !noahCloudId(event.designId);
  }
  if (!noahCloudId(event.designId)) return true;
  if ('hands' in event && (!Number.isSafeInteger(event.hands) || event.hands < 0 || event.hands > HANDS_MAX)) return true;
  if (event.kind === 'built') return !(EVE_BUILD_BUILT_REASONS as readonly string[]).includes(event.reason);
  if (event.kind === 'failed') return !(EVE_BUILD_FAILED_REASONS as readonly string[]).includes(event.reason);
  return false;
}

/**
 * 出来事を 1 行書く。db が無い（設定が閉じている）時は、何もしない。投げない。書けた時だけ true。
 * first_result は、記録を始めた後に出来た（built の行がある）設計の時だけ書く。
 */
export async function eveBuildRecord(db: Db | undefined, event: EveBuildEvent, at = Date.now()): Promise<boolean> {
  if (!db) return false;
  try {
    if (eventProblem(event) || !Number.isSafeInteger(at) || at < 0) return false;
    const id = crypto.randomUUID();
    if (event.kind === 'first_result') {
      const result = await db.prepare(`INSERT OR IGNORE INTO eve_build_events (id,owner_digest,design_id,kind,model,reason,hands,note,at)
        SELECT ?,?,?,'first_result',NULL,NULL,0,NULL,? WHERE EXISTS (SELECT 1 FROM eve_build_events WHERE design_id=? AND kind='built')`)
        .bind(id, event.ownerDigest, event.designId, at, event.designId).run();
      return (result.meta?.changes ?? 0) > 0;
    }
    const model = event.kind === 'built' ? eveBuildModelMark(event.model) : null;
    const reason = event.kind === 'built' || event.kind === 'failed' || event.kind === 'gap' ? event.reason : null;
    const hands = event.kind === 'gap' ? 0 : event.hands;
    const note = event.kind === 'gap' ? event.note.trim() : null;
    const result = await db.prepare(`INSERT OR IGNORE INTO eve_build_events (id,owner_digest,design_id,kind,model,reason,hands,note,at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .bind(id, event.ownerDigest, event.designId, event.kind, model, reason, hands, note, at).run();
    return (result.meta?.changes ?? 0) > 0;
  } catch {
    return false;
  }
}

/** 書く口。設定が閉じている時は、口そのものを作らない（undefined）。 */
export type EveBuildRecorder = {
  db: Db;
  /** 応答の後に続ける仕事（Workers の waitUntil）。有れば、記録を待たずに応答する。 */
  waitUntil?: (work: Promise<unknown>) => void;
  now?: () => number;
};

/** 記録を 1 つ送る。waitUntil が有れば待たない。無ければ静かに待つ。どちらでも投げない。 */
async function send(recorder: EveBuildRecorder, owner: string, make: (ownerDigest: string) => EveBuildEvent, at: number) {
  const work = noahCloudDigest(owner).then(digest => eveBuildRecord(recorder.db, make(digest), at)).catch(() => false);
  if (recorder.waitUntil) {
    try { recorder.waitUntil(work); } catch { /* 預けられなくても、ビルドは止めない。 */ }
    return;
  }
  await work;
}

const FAILED_BY_STATUS: Record<number, EveBuildFailedReason> = { 409: 'busy', 422: 'no_model', 429: 'quota', 502: 'bad_result', 503: 'unavailable' };
/** ビルドが投げた物から、失敗の理由の印を決める。状態の番号が無い物は unavailable。 */
export function eveBuildFailedReason(error: unknown): EveBuildFailedReason {
  const status = error && typeof error === 'object' ? (error as { status?: unknown }).status : undefined;
  return typeof status === 'number' ? FAILED_BY_STATUS[status] ?? 'unavailable' : 'unavailable';
}

/**
 * 新しい設計のビルドを、記録しながら行う。recorder が無ければ、build と save をそのまま呼ぶだけ（今の動きと同じ）。
 * 始める前に started、出来て保存できたら built、build が投げたら failed（状態の番号から理由）、save が投げたか保存できなかったら failed（save）。
 * 投げられた物は、そのまま投げ直す（記録は、応答の中身を変えない）。
 */
export async function eveBuildTracked<B, T>(
  recorder: EveBuildRecorder | undefined,
  base: { owner: string; designId: string; hands: number },
  build: () => Promise<B>,
  save: (built: B) => Promise<T | null>,
  mark: (built: B) => { reason: EveBuildBuiltReason; model: unknown },
): Promise<T | null> {
  if (!recorder) return save(await build());
  const now = recorder.now ?? Date.now;
  const { owner, designId, hands } = base;
  await send(recorder, owner, ownerDigest => ({ kind: 'started', ownerDigest, designId, hands }), now());
  let built: B;
  try {
    built = await build();
  } catch (error) {
    const reason = eveBuildFailedReason(error);
    await send(recorder, owner, ownerDigest => ({ kind: 'failed', ownerDigest, designId, hands, reason }), now());
    throw error;
  }
  let saved: T | null;
  try {
    saved = await save(built);
  } catch (error) {
    await send(recorder, owner, ownerDigest => ({ kind: 'failed', ownerDigest, designId, hands, reason: 'save' }), now());
    throw error;
  }
  if (!saved) {
    await send(recorder, owner, ownerDigest => ({ kind: 'failed', ownerDigest, designId, hands, reason: 'save' }), now());
    return saved;
  }
  let reason: EveBuildBuiltReason = 'measured', model: unknown = null;
  try { ({ reason, model } = mark(built)); } catch { /* 印が読めなくても、保存した物は返す。 */ }
  await send(recorder, owner, ownerDigest => ({ kind: 'built', ownerDigest, designId, hands, reason, model: eveBuildModelMark(model) }), now());
  return saved;
}

/**
 * 仕事が終わった後に呼ぶ口（lib/noah-cloud-api.ts の、終わった時に 1 回だけ呼ぶ口に並べる）。
 * 自分用 Agent の仕事が、成果つきで終わった時だけ first_result を書く。その Agent の最初の 1 回だけ残る（表の索引）。
 */
export function eveBuildFirstResultHook(recorder: EveBuildRecorder | undefined) {
  if (!recorder) return undefined;
  const now = recorder.now ?? Date.now;
  return async (owner: string, work: WorkJob) => {
    try {
      const remote = work.noahRemote, cloud = remote?.cloud;
      if (remote?.state !== 'returned' || cloud?.runtimePurpose !== NOAH_PERSONAL_TEXT_PURPOSE || !noahCloudId(cloud.personalAgentId)) return;
      const designId = cloud.personalAgentId;
      await send(recorder, owner, ownerDigest => ({ kind: 'first_result', ownerDigest, designId }), now());
    } catch { /* 記録は、仕事の結果を止めない。 */ }
  };
}

// ---- 週の数（純粋な関数。通信も保存もしない） ----

export const EVE_BUILD_WEEK_MS = 7 * 86_400_000;
export const EVE_BUILD_WEEKS = 8;
export type EveBuildEventRow = { designId: string; kind: EveBuildKind; reason: string | null; at: number };
/** 自分用 Agent の仕事 1 件（設計の ID と、頼んだ時刻だけ）。 */
export type EveBuildWorkRow = { designId: string; at: number };
export type EveBuildRate = { count: number; of: number; rate: number | null };
export type EveBuildWeek = {
  weekStart: number;
  /** 1. 一発で通った割合（その週に始めた、Eve が選ぶビルドのうち、failed を挟まずに measured で出来た物）。 */
  oneShot: EveBuildRate;
  /** 2. 始めてから最初の成果までの、まん中の値（分）。成果が無い物は数えず、その数を別に出す。 */
  firstResult: { medianMinutes: number | null; counted: number; withoutResult: number };
  /** 3. 出来てから 7 日たった設計のうち、7 日目より後に仕事が 1 回以上ある物。 */
  retained: EveBuildRate;
  /** 4. 作れなかった数（最後まで出来なかった設計と、Eve の穴）と、理由の上位 3 つ。 */
  failed: { count: number; designs: number; gaps: number; topReasons: { reason: string; count: number }[] };
};

/** その時刻を含む週の始まり（月曜 0 時、UTC）。 */
export function eveBuildWeekStart(at: number): number {
  const day = Math.floor(at / 86_400_000);
  // 1970-01-01 は木曜。月曜を 0 にする。
  const sinceMonday = (day + 3) % 7;
  return (day - sinceMonday) * 86_400_000;
}

const rate = (count: number, of: number): EveBuildRate => ({ count, of, rate: of > 0 ? count / of : null });
function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.round(value * 10) / 10;
}

/** 1 週の 4 つの数。now は「7 日たったか」を決める今の時刻。分母が 0 の割合は null（まだ無い）。 */
export function eveBuildWeekly(events: readonly EveBuildEventRow[], works: readonly EveBuildWorkRow[], weekStartUtc: number, now: number): EveBuildWeek {
  const weekEnd = weekStartUtc + EVE_BUILD_WEEK_MS;
  const inWeek = (at: number) => at >= weekStartUtc && at < weekEnd;
  const byDesign = new Map<string, EveBuildEventRow[]>();
  for (const event of events) {
    const list = byDesign.get(event.designId) ?? [];
    list.push(event);
    byDesign.set(event.designId, list);
  }
  const lastWork = new Map<string, number>();
  for (const work of works) if (Number.isFinite(work.at) && work.at > (lastWork.get(work.designId) ?? -Infinity)) lastWork.set(work.designId, work.at);

  let oneShotCount = 0, oneShotOf = 0, retainedCount = 0, retainedOf = 0, withoutResult = 0, failedDesigns = 0, gaps = 0;
  const minutes: number[] = [];
  const reasons = new Map<string, number>();
  const addReason = (reason: string | null) => { if (reason) reasons.set(reason, (reasons.get(reason) ?? 0) + 1); };
  for (const list of byDesign.values()) {
    const first = (kind: EveBuildKind) => list.filter(event => event.kind === kind).sort((a, b) => a.at - b.at)[0];
    const started = first('started'), built = first('built'), result = first('first_result');
    const failures = list.filter(event => event.kind === 'failed').sort((a, b) => a.at - b.at);
    for (const gap of list.filter(event => event.kind === 'gap' && inWeek(event.at))) { gaps += 1; addReason(gap.reason); }
    if (started && inWeek(started.at)) {
      // 本人がモデルを選んだ・端末・MCP で出来た物は、Eve が選んだビルドではないので、分母に入れない。
      if (!built || built.reason === 'measured') {
        oneShotOf += 1;
        if (built && !failures.some(failure => failure.at >= started.at && failure.at <= built.at)) oneShotCount += 1;
      }
      if (result && result.at >= started.at) minutes.push((result.at - started.at) / 60_000);
      else withoutResult += 1;
    }
    if (built && inWeek(built.at) && built.at + EVE_BUILD_WEEK_MS <= now) {
      retainedOf += 1;
      if ((lastWork.get(built.designId) ?? -Infinity) > built.at + EVE_BUILD_WEEK_MS) retainedCount += 1;
    }
    const lastFailure = failures.at(-1);
    if (!built && lastFailure && inWeek(lastFailure.at)) { failedDesigns += 1; addReason(lastFailure.reason); }
  }
  const topReasons = [...reasons.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, 3).map(([reason, count]) => ({ reason, count }));
  return {
    weekStart: weekStartUtc,
    oneShot: rate(oneShotCount, oneShotOf),
    firstResult: { medianMinutes: median(minutes), counted: minutes.length, withoutResult },
    retained: rate(retainedCount, retainedOf),
    failed: { count: failedDesigns + gaps, designs: failedDesigns, gaps, topReasons },
  };
}

/** 最近 weeks 週の数。新しい週が先。 */
export function eveBuildWeeks(events: readonly EveBuildEventRow[], works: readonly EveBuildWorkRow[], now: number, weeks = EVE_BUILD_WEEKS): EveBuildWeek[] {
  const latest = eveBuildWeekStart(now);
  return Array.from({ length: weeks }, (_, index) => eveBuildWeekly(events, works, latest - index * EVE_BUILD_WEEK_MS, now));
}
