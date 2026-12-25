/**
 * エンジンの振り分け（engine router）。1 つの作りを工程に分け、工程ごとに一番合うエンジンを当てる。
 * 設計: docs/noah/engine-router-design-20261219.md の 2〜5 章。
 *
 * 通信も保存もしない計算だけ。時刻も乱数も読まない。候補の並びを入れ替えても、同じ物を選ぶ。
 * 選び方は作り直さない。既存の物をそのまま使う。
 * - 棚の選ぶ順: chooseShelfModel（lib/eve-model-shelf.ts）。
 * - 端末での大きさの上限: RockstarDeviceProfile の compute.maxModelBytes と、カタログの bytes
 *   （lib/eve-build-model-select.ts の byte の見方と同じ上限・同じ出所）。
 * - 無検閲の見分け: isNoahUnfilteredModelName（lib/noah-model-catalog.mjs）。
 *
 * 守る線（設計書「守る線」・4 章。動かさない）:
 * - このルーターは無検閲モデルを自動では選ばない。候補からは外す。
 *   本人が明示で選び、同意を見せた工程の候補だけ、残す。
 * - 中身を断られた工程は、無検閲へ回さず、必ず止めて管理者画面へ出す（hold:content-review）。
 */
import { chooseShelfModel, type ShelfCandidate } from './eve-model-shelf.ts';
import { isNoahUnfilteredModelName, noahModel } from './noah-model-catalog.mjs';
import type { RockstarDeviceProfile } from './rockstar-device-profile.ts';
import { NoahAgentError } from './noah-agent-upload.ts';

// ---- 2 章: 言葉と型 ----

export type StepKind =
  | 'research'   // 調べる
  | 'harvest'    // 集める（索引に出ない供給の取り込み）
  | 'classify'   // 分類する
  | 'extract'    // 取り出す
  | 'draft'      // 下書き
  | 'implement'  // 実装（コード）
  | 'review'     // 検証（read-only、別 process）
  | 'format';    // 整える

export type Place =
  | 'cloud' | 'device' | 'pool' | 'offline' | 'codex-local' | 'claude-search';

export type StepProfile = {
  kind: StepKind;
  minSmarts: 1 | 2 | 3;   // 必要な賢さの下限。1=軽い, 2=ふつう, 3=強い推論
  fitPlaces: Place[];     // 向く置き場（左ほど優先）
  typicalTokens: number;  // 典型の入出力トークン（節約会計の基準）
  stallRisk: 0 | 1 | 2;   // 止まりやすさ。0=低, 1=中, 2=高
  fallback: Place[];      // 詰まった時に回す置き場の順
};

/**
 * 棚の候補に、振り分けで使う印を足した物。
 * ShelfCandidate には賢さ（smarts）が無いので、ここで足す（設計書 2 章の minSmarts を当てるため）。
 * chosen / consented は、無検閲モデルを候補に残してよいかの印。
 * bytes は、カタログに大きさが無いモデルの時だけ使う（カタログにあれば、そちらが勝つ）。
 */
export type RouterCandidate = ShelfCandidate & {
  smarts: 1 | 2 | 3;      // そのモデルの賢さ
  chosen?: boolean;       // 本人が明示で選んだ工程の候補か
  consented?: boolean;    // 無検閲に同意を見せたか
  bytes?: number;         // 端末での大きさ（カタログに無い時だけ）
};

export type StallCause = 'timeout' | 'tool-missing' | 'rate-limit' | 'content-refusal' | 'unknown';

/** 止まった時の手がかり。すでに分かっている理由があれば、そのまま使う。 */
export type StallSignal = {
  cause?: StallCause;      // すでに分かっている理由
  refused?: boolean;       // 中身を断られた
  toolMissing?: boolean;   // 道具が足りない
  status?: number;         // HTTP の状態（429=混雑、408/504=時間切れ）
  errorName?: string;      // 例外の名前（TimeoutError など）
  code?: string;           // 例外コード（ETIMEDOUT など）
};

export type StepCost = { stepId: string; place: Place; model: string; tokens: number; milliYen: number };
export type SavingReport = {
  rows: StepCost[];
  baselineMilliYen: number;   // 全部を一番強い 1 本（基準モデル）に投げた時
  actualMilliYen: number;     // 実際に選んだエンジンの合計
  savedMilliYen: number;
  savedTokens: number;
};

const STEP_KINDS: readonly StepKind[] = ['research', 'harvest', 'classify', 'extract', 'draft', 'implement', 'review', 'format'];
const PLACES: readonly Place[] = ['cloud', 'device', 'pool', 'offline', 'codex-local', 'claude-search'];
const MIN_SMARTS = [1, 2, 3] as const;
const STALL_RISKS = [0, 1, 2] as const;
const STALL_CAUSES: readonly StallCause[] = ['timeout', 'tool-missing', 'rate-limit', 'content-refusal', 'unknown'];
// device / offline は端末で動くので、byte 上限で絞る。ほかの置き場は端末の外なので絞らない。
const BYTE_LIMITED: readonly Place[] = ['device', 'offline'];

function isPlace(value: unknown): value is Place {
  return typeof value === 'string' && (PLACES as readonly string[]).includes(value);
}

function placeList(value: unknown, label: string): Place[] {
  if (!Array.isArray(value) || value.length === 0) throw new NoahAgentError(`${label}を 1 つ以上入れてください。`);
  for (const item of value) if (!isPlace(item)) throw new NoahAgentError(`${label}の名前を確かめてください。`);
  return [...(value as Place[])];
}

function modelName(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 200) throw new NoahAgentError(`${label}は 1〜200 文字にしてください。`);
  return value;
}

// ---- 2 章: 工程カルテの検査（validateStepProfile） ----

export function validateStepProfile(value: unknown): StepProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('工程カルテの形を確かめてください。');
  const v = value as Record<string, unknown>;
  if (!(STEP_KINDS as readonly unknown[]).includes(v.kind)) throw new NoahAgentError('工程の種類を確かめてください。');
  if (!(MIN_SMARTS as readonly unknown[]).includes(v.minSmarts)) throw new NoahAgentError('必要な賢さは 1・2・3 のどれかにしてください。');
  if (!(STALL_RISKS as readonly unknown[]).includes(v.stallRisk)) throw new NoahAgentError('止まりやすさは 0・1・2 のどれかにしてください。');
  if (typeof v.typicalTokens !== 'number' || !Number.isSafeInteger(v.typicalTokens) || v.typicalTokens < 1)
    throw new NoahAgentError('典型のトークン量は 1 以上の整数にしてください。');
  const fitPlaces = placeList(v.fitPlaces, '向く置き場');
  const fallback = placeList(v.fallback, '代替の置き場');
  return { kind: v.kind as StepKind, minSmarts: v.minSmarts as 1 | 2 | 3, fitPlaces, typicalTokens: v.typicalTokens, stallRisk: v.stallRisk as 0 | 1 | 2, fallback };
}

// ---- 3 章: エンジンの割り当て（assignEngine） ----

/**
 * 端末での大きさ（byte）。カタログにあればそれ、無ければ candidate.bytes、
 * どちらも無ければ一番大きい扱い（= 端末では外す）。eve-build-model-select の byte の見方と同じ。
 */
function modelBytes(candidate: RouterCandidate): number {
  const catalog = noahModel(candidate.modelRef)?.bytes;
  if (typeof catalog === 'number') return catalog;
  if (typeof candidate.bytes === 'number' && Number.isSafeInteger(candidate.bytes)) return candidate.bytes;
  return Number.MAX_SAFE_INTEGER;
}

/** 無検閲は候補から外す。本人が明示で選び（chosen）、同意を見せた（consented）時だけ残す。 */
function allowedByConsent(candidate: RouterCandidate): boolean {
  if (!isNoahUnfilteredModelName(candidate.modelRef)) return true;
  return candidate.chosen === true && candidate.consented === true;
}

export function assignEngine(
  profile: StepProfile,
  candidatesByPlace: Record<Place, RouterCandidate[]>,
  deviceProfile: RockstarDeviceProfile,
): { place: Place; model: string } | { held: 'no-engine' } {
  const limit = deviceProfile.compute.maxModelBytes;
  // 1. カルテの fitPlaces の順に、置き場を見る。
  for (const place of profile.fitPlaces) {
    const here = candidatesByPlace[place];
    if (!Array.isArray(here) || here.length === 0) continue;
    const eligible = here.filter((candidate) =>
      // 無検閲を自動で選ばない。
      allowedByConsent(candidate) &&
      // 必要な賢さの下限を満たす物だけ。
      candidate.smarts >= profile.minSmarts &&
      // device / offline は byte 上限で絞る。
      (!(BYTE_LIMITED as readonly string[]).includes(place) || modelBytes(candidate) <= limit),
    );
    if (eligible.length === 0) continue;
    // 2. 残った候補に、棚の選ぶ順をそのまま当てる。掲載の段は見ない（決め打ち・一番安い物）。
    const choice = chooseShelfModel(eligible, { sponsorOpen: false });
    // 3. 例題に通った候補がこの置き場に無ければ（chosen が null）、次の fitPlaces の置き場へ降りる。
    if (choice.chosen) return { place, model: choice.chosen.modelRef };
  }
  // 全部の置き場でだめなら held。勝手に一番強いエンジンへ上げない（上げると節約の訴求が崩れる）。
  return { held: 'no-engine' };
}

// ---- 4 章: 詰まりの扱い ----

function isStallCause(value: unknown): value is StallCause {
  return typeof value === 'string' && (STALL_CAUSES as readonly string[]).includes(value);
}

/**
 * 止まった理由を 4 つ＋不明に分ける。
 * 中身の拒否を先に見る（安全側。拒否を時間切れと取り違えて、別の置き場へ回さないため）。
 * はっきりした時間切れ・混雑だけを timeout・rate-limit にする。
 * つながらない等のあいまいな失敗は unknown にして、自動では回さず止める（安全側）。
 */
export function classifyStall(signal: unknown): StallCause {
  if (isStallCause(signal)) return signal;
  if (!signal || typeof signal !== 'object') return 'unknown';
  const s = signal as StallSignal;
  if (isStallCause(s.cause)) return s.cause;
  if (s.refused === true) return 'content-refusal';
  if (s.toolMissing === true) return 'tool-missing';
  if (s.status === 429) return 'rate-limit';
  if (s.status === 408 || s.status === 504) return 'timeout';
  if (s.errorName === 'TimeoutError' || s.code === 'ETIMEDOUT') return 'timeout';
  return 'unknown';
}

/**
 * 詰まった時にどうするかを決める。入力は、止まった理由と、工程のカルテだけ。
 * content-refusal は必ず hold:content-review を返す。無検閲を返す枝も、ほかのモデルを返す枝も無い。
 * timeout / rate-limit は、カルテの fallback の先頭（同じ賢さ以上の別の置き場）へ 1 回だけ回す。
 * tool-missing は、Eve が道具を付けてから同じエンジンで再試行する（道具が無い時の hold:tool-needed は後の段で判定する）。
 * unknown は、予約と intent を残して止める。自動再送しない。
 */
export function decideFallback(cause: StallCause, profile: StepProfile):
  | { action: 'retry-other-place'; place: Place }
  | { action: 'add-tool' }
  | { action: 'hold'; holdKind: 'content-review' | 'tool-needed' | 'no-engine' }
  | { action: 'stop' } {
  switch (cause) {
    case 'content-refusal':
      return { action: 'hold', holdKind: 'content-review' };
    case 'timeout':
    case 'rate-limit': {
      const place = profile.fallback[0];
      return place ? { action: 'retry-other-place', place } : { action: 'hold', holdKind: 'no-engine' };
    }
    case 'tool-missing':
      return { action: 'add-tool' };
    case 'unknown':
    default:
      return { action: 'stop' };
  }
}

// ---- 5 章: 節約の会計（tallySavings） ----

function stepCost(value: unknown): StepCost {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NoahAgentError('工程の費用の形を確かめてください。');
  const r = value as Record<string, unknown>;
  const stepId = modelName(r.stepId, '工程の番号');
  if (!isPlace(r.place)) throw new NoahAgentError('工程の置き場の名前を確かめてください。');
  const model = modelName(r.model, 'モデルの名前');
  if (typeof r.tokens !== 'number' || !Number.isSafeInteger(r.tokens) || r.tokens < 0) throw new NoahAgentError('トークン量は 0 以上の整数にしてください。');
  if (typeof r.milliYen !== 'number' || !Number.isSafeInteger(r.milliYen) || r.milliYen < 0) throw new NoahAgentError('実費は 0 以上の整数にしてください。');
  return { stepId, place: r.place, model, tokens: r.tokens, milliYen: r.milliYen };
}

/**
 * 工程別の記録（task 309 がためたトークンと実費）を読み、「全部を一番強い 1 本（基準モデル）に投げた場合」と比べる。
 * トークンの記録自体は作らない。純粋な計算だけ。
 *
 * 基準モデルの単価は、記録の中の基準モデルの行から出す。task 309 は候補ごとに測るので、基準モデルの行も記録にある。
 * 記録に基準モデルの行が無ければ、節約額を作り話にしないため止める（安全側）。
 * savedTokens は、「一番強い 1 本に行かずに済んだトークン量」= 基準モデル以外で済んだトークンの合計。
 */
export function tallySavings(rows: StepCost[], baselineModel: string): SavingReport {
  if (!Array.isArray(rows)) throw new NoahAgentError('工程の費用の一覧を確かめてください。');
  const baseline = modelName(baselineModel, '基準モデルの名前');
  const checked = rows.map(stepCost);

  // 基準モデルの単価（トークン 1 つあたりの実費）を、記録の中の基準モデルの行から出す。
  let baseMilliYen = 0, baseTokens = 0;
  for (const row of checked) if (row.model === baseline) { baseMilliYen += row.milliYen; baseTokens += row.tokens; }
  if (baseTokens <= 0) throw new NoahAgentError('基準モデルの単価が分かりません。基準モデルで測った記録を入れてください。');

  // actual = 選んだエンジンの実費の合計。
  const actualMilliYen = checked.reduce((sum, row) => sum + row.milliYen, 0);
  // baseline = 各工程のトークンを、基準モデルの単価で引き直した合計（1 工程ごとに切り上げ。実費は milliYen の整数）。
  const baselineMilliYen = checked.reduce((sum, row) => sum + Math.ceil((row.tokens * baseMilliYen) / baseTokens), 0);
  // savedTokens = 基準モデル以外で済んだトークンの合計。
  const savedTokens = checked.reduce((sum, row) => sum + (row.model === baseline ? 0 : row.tokens), 0);

  return {
    rows: checked,
    baselineMilliYen,
    actualMilliYen,
    savedMilliYen: baselineMilliYen - actualMilliYen,
    savedTokens,
  };
}
