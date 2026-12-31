/**
 * パッケージを動かす（task 126 の 3.3。2026-12-04）。この file は、決まった手順だけを持つ（通信も保存もしない。学習したモデルも乱数も使わない）。
 * 動かす所（相手への頼み・保存）は lib/noah-package-run-api.ts。仕様: docs/noah/spec-110-shelf.md の 21 章。
 *
 * - 「始める」1 回で、Noah の頼む流れ（lib/noah-ask.ts。道具を 1 回呼ぶ）を、役割の順に回す。1 回のパッケージの実行は、Work 1 件（`noah-package-run`）。
 * - 前の工程の成果は、次の工程の入力にする（受け渡し）。取り出し方は、次の道具の必須の入力の項目の名前だけで決める（lib/noah-shelf-assembly.ts の noahFieldKind）:
 *   URL の項目には成果の最初の https の URL、ドメインの項目にはその host、ID の項目には同じ名前の値の最初の 1 つ、文の項目には成果の文。
 *   取り出せない時は、本人に入れてもらう（推し量って入れない）。
 * - 人が押す工程では止まり、知らせる: 読み取りだけと宣言していない道具の最初の 1 回（確かめて押す）・つないでいない Agent・本人がやる工程・送る物を取り出せない時・
 *   読み取りだけでない道具で、相手へ送った後に失敗した時（動いたかが分からない・道具が「できなかった」と返した。もう一度頼むかを、本人が決める）。
 * - 途中で失敗した時は、そこまでの成果を残す（成果の正本は、工程ごとの依頼の Work）。同じ Agent を 2 回まで試し、だめなら次の候補（カードの alternates）に替えて再開する。
 *   自動でもう 1 回頼むのは、読み取りだけの道具か、相手へ送っていないと分かっている時だけ（支払い・送信・公開を、人が押さずに進めない。task 126 の 5 章）。
 */
import { noahFormArgs, type NoahFormField, type NoahToolForm } from './noah-form.ts';
import { noahFieldKind } from './noah-shelf-assembly.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import type { WorkJob } from './workflow.ts';

export const NOAH_PACKAGE_RUN_TEMPLATE = 'noah-package-run';
export const NOAH_PACKAGE_RUN_SCHEMA = 'noah-package-run/1';

/** 数値は候補。 */
export const NOAH_PACKAGE_RUN_LIMITS = {
  /** 同じ Agent（候補）を試す回数（task 126 の 3.3）。 */
  attemptsPerAgent: 2,
  /** 画面に出す、工程の成果の先頭。 */
  excerptChars: 600,
  /** 画面に出す、送った物の長さ。 */
  sentChars: 200,
  /** 前の工程の文を、次の工程へ渡す長さの上限（入力の全体は 12,000 bytes まで。日本語の 1 文字は 3 bytes）。 */
  textChars: 3_500,
  /** JSON の成果から ID を探す深さ。 */
  keyDepth: 12,
  /** 応答を返した後、続けて次の工程を始めてよい時間（Workers の waitUntil は、応答の後 30 秒まで）。過ぎたら、画面か次の呼び出しが続ける。 */
  chainMs: 10_000,
  /** 道具の一覧を同じ接続で続けて開けない間（lib/noah-connect.ts の toolsEveryMs は 5 秒）に、待つ時間。 */
  busyMs: 6_000,
  /** 混んでいる・上限に当たった時に、次に試すまで。 */
  crowdedMs: 30_000,
  /** 受け付けた依頼が、これだけ待っても始まらなければ、始まらなかった物として終える（lib/noah-sweep.ts の queuedMs と同じ）。 */
  queuedMs: 60_000,
  /** 1 回の呼び出しで進める回数の上限（同じ所を回り続けない）。 */
  rounds: 12,
};

export type NoahRunCandidate = { familyId: string; tool: string; name: string };
export type NoahRunAttempt = {
  /** 依頼の ID（noah_asks.id）。相手へ頼む前に止まった時（握手で断られた等）は null。 */
  askId: string | null;
  candidate: number;
  state: 'running' | 'succeeded' | 'failed' | 'unknown' | 'stopped';
  /** その道具が、読み取りだけと宣言していたか（頼んだ時）。 */
  readOnly: boolean;
  /** 送った物（画面に出す 1 行）。 */
  sent: string;
  error: string | null;
  at: number;
  completedAt?: number;
  toolCalls?: number;
  confirmed?: boolean;
};
/** 人が押す所・待つ所。 */
export type NoahRunWait =
  /** 本人が、その Agent にまだつないでいない（つなぐと続く）。 */
  | { reason: 'connect'; candidate: number; message: string }
  /** 読み取りだけと宣言していない道具の最初の 1 回。中身を確かめて押す（その時の定義の hash と、送る物）。 */
  | { reason: 'confirm'; candidate: number; connectionId: string; toolSha256: string; input: Record<string, unknown>; sent: string; summary: string }
  /** 送る物を取り出せない・相手が入力を受け付けなかった。本人が入れる（入力欄は、その道具の今の定義から作る）。 */
  | { reason: 'input'; candidate: number; connectionId: string | null; message: string }
  /** 本人がやる工程。済んだら押す。 */
  | { reason: 'person' }
  /** 相手で動いたかが分からない（読み取りだけでない道具）・止まった。もう一度か、次の候補か、止めるかを、本人が決める。 */
  | { reason: 'retry'; candidate: number; message: string }
  /** 少し待って、自動で続ける（押さなくてよい）。 */
  | { reason: 'busy'; until: number; message: string };
export type NoahRunStep = {
  kind: 'agent' | 'person';
  role: string | null;
  /** 本人がやる工程の名前（kind が person の時）。 */
  label: string | null;
  /** 先頭がカードの工程の Agent、続きが次の候補。本人の工程は空。 */
  candidates: NoahRunCandidate[];
  candidate: number;
  /** 前の工程の成果から、何を取り出して送るか（カードの工程の sends。最初の工程は null）。 */
  pick: 'url' | 'key' | 'text' | null;
  state: 'pending' | 'running' | 'waiting' | 'succeeded' | 'failed';
  wait: NoahRunWait | null;
  attempts: NoahRunAttempt[];
  /** 本人が入れた送る物（その候補の入力欄の値）。成果が返るか、候補を替えるまで使う。 */
  given: Record<string, unknown> | null;
  /** 成果（正本は依頼の Work。ここは画面に出す先頭だけ）。 */
  output: { askId: string; excerpt: string; truncated: boolean; textSha256?: string } | null;
};
export type NoahPackageRun = {
  schema: typeof NOAH_PACKAGE_RUN_SCHEMA;
  memory?: import('./noah-package-memory.ts').NoahMemorySelection;
  requestDigest?: string;
  criteria?: string[];
  maxCalls?: number;
  deadline?: number;
  trace?: { at: number; revision: number; step: number; candidate: number; attempt: number; reason: string; state: string }[];
  inspection?: { passed: boolean; reasons: string[]; at: number };
  queue?: { due: number; lease?: string; expires?: number; claims: number };
  packageId: string;
  /** 始めた時のカードの版（同じ登録版で動かす。途中でカードが書き換わっても、この実行は始めた時の工程のまま）。 */
  packageRevision: number;
  title: string;
  state: 'running' | 'waiting' | 'succeeded' | 'failed' | 'stopped';
  current: number;
  steps: NoahRunStep[];
  /** 本人が最初の工程に入れた物（同じ Agent をもう 1 回試す時と、次の候補に替える時に使う）。 */
  input: Record<string, unknown>;
  stopRequested: boolean;
  error: string | null;
  startedAt: number;
  finishedAt: number | null;
};

/** Parse one completion criterion: `|` requires every term on the same saved result row. */
export function noahRunCriterionTerms(value: unknown): string[] | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 160) return null;
  const terms = value.split('|').map((term) => term.trim());
  if (terms.some((term) => !term) || new Set(terms.map((term) => term.toLowerCase())).size !== terms.length) return null;
  return terms;
}

export function noahRunCriteriaValid(value: unknown): value is string[] | undefined {
  return value === undefined || (Array.isArray(value) && value.length <= 12 && value.every((item) => noahRunCriterionTerms(item) !== null));
}

const chars = (value: string) => Array.from(value);
const clip = (value: string, max: number) => { const list = chars(value); return list.length > max ? `${list.slice(0, max).join('')}…` : value; };
const iso = (at: number) => new Date(at).toISOString();

// ---------------------------------------------------------------------------
// 受け渡し（前の工程の成果 → 次の工程の入力）
// ---------------------------------------------------------------------------

/** 成果の文の、最初の https の URL（文の区切りの記号は含めない）。無ければ null。 */
export function noahFirstUrl(text: string): string | null {
  for (const match of text.matchAll(/https:\/\/[^\s<>"'`）)\]」』】、。，！？]+/gu)) {
    const candidate = match[0].replace(/[.,;:!?*_~]+$/u, '');
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:' && url.hostname.includes('.')) return candidate;
    } catch { /* URL として読めない物は飛ばす。 */ }
  }
  return null;
}

const keyName = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/gu, '');
const scalar = (value: unknown): string | number | null => (typeof value === 'string' && value.trim() ? value.trim()
  : typeof value === 'number' && Number.isFinite(value) ? value : null);
function findKey(value: unknown, match: (key: string) => boolean, depth: number): string | number | null {
  if (depth > NOAH_PACKAGE_RUN_LIMITS.keyDepth || !value || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const item of value) { const found = findKey(item, match, depth + 1); if (found !== null) return found; }
    return null;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  // その階の項目を先に見る（いちばん上の物）。無ければ、書いてある順に中へ。
  for (const [key, item] of entries) { const found = match(key) ? scalar(item) : null; if (found !== null) return found; }
  for (const [, item] of entries) { const found = findKey(item, match, depth + 1); if (found !== null) return found; }
  return null;
}
/**
 * 成果にある、同じ名前の値の最初の 1 つ（ID・slug）。成果の全体が JSON なら項目を、そうでなければ「名前: 値」の行を探す。
 * 名前は、そのままか、大文字小文字と記号を除いて同じ物（facility_id と facilityId）。無ければ null。
 */
export function noahHandoffKey(field: string, text: string): string | number | null {
  const trimmed = text.trim();
  if (/^[[{]/u.test(trimmed)) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const found = findKey(parsed, (key) => key === field, 0) ?? findKey(parsed, (key) => keyName(key) === keyName(field), 0);
      if (found !== null) return found;
    } catch { /* JSON として読めなければ、行で探す。 */ }
  }
  const escaped = field.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const line = new RegExp(`(?:^|[\\s{,|*>-])["'\`]?${escaped}["'\`]?\\s*[:：=]\\s*["'\`]?([^\\s"'\`（(、。，,）)\\]]+)`, 'iu');
  return line.exec(text)?.[1] ?? null;
}

export type NoahStepSource = { kind: 'person'; input: Record<string, unknown> } | { kind: 'previous'; text: string };
export type NoahStepInput = { ok: true; input: Record<string, unknown>; sent: string } | { ok: false; message: string };
type UsableForm = Extract<NoahToolForm, { usable: true }>;

/** 送った物の 1 行（入力欄の値を、項目の名前つきで）。 */
export function noahSentLine(input: Record<string, unknown>): string {
  const text = Object.entries(input).map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`).join('、');
  return clip(text.replace(/\s+/gu, ' ').trim(), NOAH_PACKAGE_RUN_LIMITS.sentChars);
}
const valueFor = (field: NoahFormField, value: string | number): string | number | null => {
  if (field.kind === 'number') {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) && (!field.integer || Number.isInteger(n)) ? n : null;
  }
  return field.kind === 'text' ? String(value) : null;
};
const textFor = (field: NoahFormField, text: string) => {
  const max = Math.min(field.maxLength ?? NOAH_PACKAGE_RUN_LIMITS.textChars, NOAH_PACKAGE_RUN_LIMITS.textChars);
  return chars(text.trim()).slice(0, max).join('');
};

/**
 * その工程の入力を作る。前の工程の成果からは、必須の入力が 1 つの道具にだけ、項目の種類で決まった物を入れる。
 * 本人の入力を次の候補へ渡す時は、必須の入力が 1 つで、同じ種類の値（URL とドメインは互いに直す）がある時だけ。作れなければ、本人に入れてもらう文を返す。
 */
export function noahStepInput(form: UsableForm, source: NoahStepSource): NoahStepInput {
  const required = form.fields.filter((field) => field.required);
  const ask = (message: string): NoahStepInput => ({ ok: false, message });
  if (required.length !== 1) return ask('次の Agent は、入れる物が 1 つではありません。送る物を入れてください。');
  const [field] = required, kind = noahFieldKind(field.name);
  let value: string | number | null = null;
  if (source.kind === 'previous') {
    if (!source.text.trim()) return ask('前の工程の成果がありません。送る物を入れてください。');
    if (kind === 'url' || kind === 'domain') {
      const url = noahFirstUrl(source.text);
      value = url && kind === 'domain' ? new URL(url).hostname : url;
      if (value === null) return ask('前の工程の成果に、https の URL がありませんでした。送る URL を入れてください。');
    } else if (kind === 'key') {
      value = noahHandoffKey(field.name, source.text);
      if (value === null) return ask(`前の工程の成果に「${field.name}」がありませんでした。送る物を入れてください。`);
    } else if (kind === 'text' || kind === 'query') {
      value = textFor(field, source.text);
    } else return ask(`次の Agent の入力（${field.label}）に、何を送るかが決まっていません。送る物を入れてください。`);
  } else {
    // 本人が最初の工程に入れた物を、次の候補へ: 同じ種類の項目の値を使う（URL とドメインは互いに直す）。
    const entries = Object.entries(source.input).filter(([, item]) => scalar(item) !== null);
    const same = (other: ReturnType<typeof noahFieldKind>) => other === kind || (kind === 'url' && other === 'domain') || (kind === 'domain' && other === 'url')
      || ((kind === 'query' || kind === 'text') && (other === 'query' || other === 'text'));
    const found = entries.find(([name]) => same(noahFieldKind(name)));
    if (!found || kind === null) return ask('次の Agent は、入れる物の形が違います。送る物を入れてください。');
    const raw = String(scalar(found[1]));
    if (kind === 'domain') { try { value = /^https?:\/\//iu.test(raw) ? new URL(raw).hostname : raw; } catch { value = raw; } }
    else if (kind === 'url') value = /^https:\/\//iu.test(raw) ? raw : `https://${raw.replace(/^http:\/\//iu, '')}`;
    else value = kind === 'text' || kind === 'query' ? textFor(field, raw) : raw;
  }
  const typed = valueFor(field, value);
  if (typed === null) return ask(`前の工程の成果を、${field.label} の形にできませんでした。送る物を入れてください。`);
  const input = { [field.name]: typed };
  const args = noahFormArgs(form, input);
  if (!args.ok) return ask(`${args.message} 送る物を入れてください。`);
  return { ok: true, input, sent: noahSentLine(input) };
}

// ---------------------------------------------------------------------------
// 失敗の後（同じ Agent を 2 回まで・次の候補・本人に聞く）
// ---------------------------------------------------------------------------

/**
 * 失敗の種類。依頼の終わりの文（lib/noah-ask.ts の NOAH_ASK_MESSAGES・lib/noah-ask-store.ts・lib/noah-connect.ts の文）で決める。
 * - agent: その Agent では、もう一度頼んでも同じ（断られた・許可や支払いが要る・使えない道具・成果が大きすぎる・取り下げ）。次の候補へ。
 * - input: 相手が入力を受け付けなかった。最初の工程は本人が直す。2 つ目からは次の候補へ（無ければ本人が直す）。
 * - person: 本人が決める（読み取りだけと宣言していない道具で、相手へ送った後の失敗。動いたかが分からない時も、道具が「できなかった」と返した時も）。
 * - stopped: 止まった。
 * - transient: それ以外（読み取りだけの道具の失敗・相手へ送る前の失敗・混んでいる等）。同じ Agent を 2 回まで。
 * 送ったかどうか（sent）が分からない時は、送った物として扱う。
 */
export type NoahRunFailure = 'transient' | 'agent' | 'input' | 'person' | 'stopped';
const AGENT_MESSAGES = [
  '相手のサーバーが、この依頼を断りました。', 'この Agent は、相手の許可が要るようになりました。', 'この Agent は、呼ぶたびの支払いが要るようになりました。',
  'この接続先にはつなげません。', 'この道具は、入力欄では使えません。', '成果が大きすぎて、受け取れませんでした。', 'この Agent は、取り下げられました。',
  'この Agent は、今は使えません。', 'この Agent の接続先や条件が変わりました。', '道具が見つかりません。', 'この Agent には、今、使える道具がありません。',
];
const INPUT_MESSAGES = ['相手のサーバーが、この入力を受け付けませんでした。', '入力の形が、道具の定義と合いません。'];
export function noahRunFailure(state: 'failed' | 'unknown' | 'stopped', error: string | null, readOnly: boolean, sent = true): NoahRunFailure {
  if (state === 'stopped') return 'stopped';
  if (!readOnly && (state === 'unknown' || sent)) return 'person';
  const text = error ?? '';
  if (AGENT_MESSAGES.some((message) => text.startsWith(message))) return 'agent';
  if (INPUT_MESSAGES.some((message) => text.startsWith(message))) return 'input';
  // 自動でもう 1 回頼むのは、読み取りだけの道具か、相手へ送っていないと分かっている時だけ（支払い・送信・公開を、人が押さずに進めない）。
  return 'transient';
}

const settled = (run: NoahPackageRun, at: number, state: NoahPackageRun['state'], error: string | null = run.error): NoahPackageRun => ({
  ...run, state, error, finishedAt: state === 'succeeded' || state === 'failed' || state === 'stopped' ? at : null,
});
const replaceStep = (run: NoahPackageRun, step: NoahRunStep): NoahPackageRun => ({ ...run, steps: run.steps.map((item, index) => (index === run.current ? step : item)) });

/** 次の候補へ替える。無ければ、実行を終える（そこまでの成果は残す）。 */
export function noahRunSwitch(run: NoahPackageRun, at: number, error: string): NoahPackageRun {
  const step = run.steps[run.current];
  if (step.candidate + 1 < step.candidates.length) {
    return { ...replaceStep(run, { ...step, candidate: step.candidate + 1, state: 'pending', wait: null, given: null }), state: 'running' };
  }
  const failed = replaceStep(run, { ...step, state: 'failed', wait: null });
  return settled(failed, at, 'failed', `${error}（ここまでの成果は残してあります。）`);
}

/** 本人が押す所で止める。 */
export function noahRunWait(run: NoahPackageRun, wait: NoahRunWait): NoahPackageRun {
  const step = run.steps[run.current];
  const auto = wait.reason === 'busy';
  return { ...replaceStep(run, { ...step, state: auto ? 'pending' : 'waiting', wait }), state: auto ? 'running' : 'waiting' };
}

/** 頼む前（握手など）で、その候補が使えなかった。依頼の終わりと同じ決まりで、次を決める。 */
export function noahRunRefused(run: NoahPackageRun, at: number, error: string, kind: 'transient' | 'agent'): NoahPackageRun {
  const step = run.steps[run.current];
  const attempt: NoahRunAttempt = { completedAt: at, toolCalls: 0, askId: null, candidate: step.candidate, state: 'failed', readOnly: true, sent: '', error, at };
  const next = replaceStep(run, { ...step, attempts: [...step.attempts, attempt] });
  return afterFailure(next, at, kind, error);
}

function afterFailure(run: NoahPackageRun, at: number, kind: NoahRunFailure, error: string): NoahPackageRun {
  const step = run.steps[run.current];
  if (kind === 'stopped') {
    if (run.stopRequested) return settled(replaceStep(run, { ...step, state: 'failed', wait: null }), at, 'stopped', '止めました。ここまでの成果は残してあります。');
    return noahRunWait(run, { reason: 'retry', candidate: step.candidate, message: `${error} もう一度頼むか、止めるかを選んでください。` });
  }
  if (kind === 'person') return noahRunWait(run, { reason: 'retry', candidate: step.candidate, message: `${error} もう一度頼むか、次の候補に替えるか、止めるかを選んでください。` });
  if (kind === 'agent') return noahRunSwitch(run, at, error);
  if (kind === 'input') {
    if (run.current === 0 && step.candidate === 0) return noahRunWait(run, { reason: 'input', candidate: 0, connectionId: null, message: `${error} 入れる物を直してください。` });
    if (step.candidate + 1 < step.candidates.length) return noahRunSwitch(run, at, error);
    return noahRunWait(run, { reason: 'input', candidate: step.candidate, connectionId: null, message: `${error} 送る物を入れてください。` });
  }
  const tried = step.attempts.filter((item) => item.candidate === step.candidate && item.state !== 'running').length;
  if (tried < NOAH_PACKAGE_RUN_LIMITS.attemptsPerAgent) return { ...replaceStep(run, { ...step, state: 'pending', wait: null }), state: 'running' };
  return noahRunSwitch(run, at, error);
}

/**
 * 1 回の頼みが終わった後。成果が返れば、次の工程へ（最後なら、実行を終える）。返らなければ、上の決まりで次を決める。
 * 進んでいる頼み（最後の attempt が running）が無ければ、変えずに返す。
 */
export function noahRunAfterAttempt(run: NoahPackageRun, at: number, outcome:
  | { askId: string; state: 'succeeded'; excerpt: string; truncated: boolean; textSha256?: string }
  | { askId: string; state: 'failed' | 'unknown' | 'stopped'; error: string | null; /** 相手へ送ったか（依頼の tool_calls）。分からなければ送った物とする。 */ sent?: boolean }): NoahPackageRun {
  const step = run.steps[run.current], last = step?.attempts.at(-1);
  if (!step || !last || last.state !== 'running' || !last.askId || last.askId !== outcome.askId) return run;
  const attempts = [...step.attempts.slice(0, -1), { ...last, completedAt: at, state: outcome.state, error: outcome.state === 'succeeded' ? null : outcome.error }];
  if (outcome.state === 'succeeded') {
    const done: NoahRunStep = { ...step, attempts, state: 'succeeded', wait: null, given: null, output: { askId: last.askId, excerpt: outcome.excerpt, truncated: outcome.truncated, textSha256: outcome.textSha256 } };
    const next = { ...replaceStep(run, done), current: run.current + 1 };
    if (next.current >= next.steps.length) return settled(next, at, 'succeeded', null);
    // 止める事が頼まれていれば、次の工程を始めない（返った成果は残す）。
    return next.stopRequested ? settled(next, at, 'stopped', '止めました。ここまでの成果は残してあります。') : { ...next, state: 'running' };
  }
  const failed = replaceStep(run, { ...step, attempts, state: 'pending' });
  const message = outcome.error ?? '成果が返りませんでした。';
  return afterFailure(failed, at, noahRunFailure(outcome.state, outcome.error, last.readOnly, outcome.sent ?? true), message);
}

/** 実行を終える（止めた・始められなかった）。そこまでの成果は残す。 */
export function noahRunSettle(run: NoahPackageRun, at: number, state: 'failed' | 'stopped', error: string): NoahPackageRun {
  const step = run.steps[run.current];
  return settled(step && step.state !== 'succeeded' ? replaceStep(run, { ...step, state: 'failed', wait: null }) : run, at, state, error);
}
/** 本人が「もう一度」を押した（同じ候補で、次の頼みを用意する）。 */
export function noahRunRetry(run: NoahPackageRun): NoahPackageRun {
  const step = run.steps[run.current];
  return { ...replaceStep(run, { ...step, state: 'pending', wait: null }), state: 'running' };
}
/** 本人がやる工程を、本人が「済んだ」にした（成果は持たない。次の工程の送る物は、本人に入れてもらう）。 */
export function noahRunPersonDone(run: NoahPackageRun, at: number): NoahPackageRun {
  const step = run.steps[run.current];
  const next = { ...replaceStep(run, { ...step, state: 'succeeded', wait: null }), current: run.current + 1 };
  return next.current >= next.steps.length ? settled(next, at, 'succeeded', null) : { ...next, state: 'running' };
}
/** 本人が送る物を入れた（その候補の入力欄の値）。最初の工程の、カードの工程の Agent への入力なら、次の候補へ渡す元の値も入れ替える。 */
export function noahRunGiven(run: NoahPackageRun, input: Record<string, unknown>): NoahPackageRun {
  const step = run.steps[run.current];
  const next = replaceStep(run, { ...step, given: input, state: 'pending', wait: null });
  return { ...next, state: 'running', ...(run.current === 0 && step.candidate === 0 ? { input } : {}) };
}

/** 頼みを始めた（依頼の ID を、この実行に書いた）。 */
export function noahRunAsked(run: NoahPackageRun, at: number, attempt: Omit<NoahRunAttempt, 'state' | 'error' | 'at' | 'candidate'>): NoahPackageRun {
  const step = run.steps[run.current];
  return { ...replaceStep(run, { ...step, state: 'running', wait: null, attempts: [...step.attempts, { ...attempt, candidate: step.candidate, state: 'running', error: null, at }] }), state: 'running' };
}
/** 頼みが受け付けられなかった（依頼の行が無い）。その頼みを取り消す（相手へは送っていない）。 */
export function noahRunUnasked(run: NoahPackageRun, askId: string): NoahPackageRun {
  const step = run.steps[run.current];
  if (step?.attempts.at(-1)?.askId !== askId) return run;
  return replaceStep(run, { ...step, state: 'pending', attempts: step.attempts.slice(0, -1) });
}

/** 依頼の ID（同じ実行・同じ工程・同じ回の頼みは、いつも同じ ID。二重に進めても、相手へは 1 回だけ）。 */
export async function noahRunAskId(runId: string, step: number, attempt: number): Promise<string> {
  const hex = await sha256Hex(`${NOAH_PACKAGE_RUN_SCHEMA}:${runId}:${step}:${attempt}`);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${'89ab'[Number.parseInt(hex[16], 16) % 4]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** 成果の文の、画面に出す先頭。 */
export function noahRunExcerpt(text: string): { excerpt: string; truncated: boolean } {
  const list = chars(text.trim());
  return { excerpt: list.slice(0, NOAH_PACKAGE_RUN_LIMITS.excerptChars).join(''), truncated: list.length > NOAH_PACKAGE_RUN_LIMITS.excerptChars };
}

// ---------------------------------------------------------------------------
// Work（1 回のパッケージの実行 = Work 1 件）
// ---------------------------------------------------------------------------

/** 始める時の実行の形。steps は、カードの工程と、画面の工程（役割・送る物の取り出し方）と、次の候補の名前から作る。 */
export function noahPackageRun(input: {
  packageId: string; packageRevision: number; title: string; input: Record<string, unknown>;
  steps: { kind: 'agent' | 'person'; role: string | null; label: string | null; pick: NoahRunStep['pick']; candidates: NoahRunCandidate[] }[];
}, at: number): NoahPackageRun {
  return {
    schema: NOAH_PACKAGE_RUN_SCHEMA, packageId: input.packageId, packageRevision: input.packageRevision, title: input.title, state: 'running', current: 0,
    steps: input.steps.map((step) => ({ ...step, candidate: 0, state: 'pending', wait: null, attempts: [], given: null, output: null })),
    queue: { due: at + NOAH_PACKAGE_RUN_LIMITS.queuedMs, claims: 0 }, input: input.input, stopRequested: false, error: null, startedAt: at, finishedAt: null,
  };
}
const status = (run: NoahPackageRun): WorkJob['status'] => (run.state === 'stopped' ? 'cancelled' : run.state === 'succeeded' || run.state === 'failed' ? 'review' : 'active');
export function noahPackageRunWork(id: string, run: NoahPackageRun, at: number): WorkJob {
  const title = chars(run.title).slice(0, 120).join('');
  return {
    id, title, templateId: NOAH_PACKAGE_RUN_TEMPLATE, plan: { schemaVersion: 1, objective: title, approvalGates: [] },
    revision: 1, status: status(run), steps: [], events: [], createdAt: iso(at), updatedAt: iso(at), noahPackageRun: run,
  };
}
/** 実行を書き換えた Work（版を 1 つ進める）。 */
export function noahPackageRunNext(job: WorkJob, run: NoahPackageRun, at: number): WorkJob {
  const step = run.steps[run.current];
  const index = job.noahPackageRun?.current ?? run.current;
  const observed = run.steps[index];
  if (observed) {
    const attempt = observed.attempts.at(-1);
    const reason = run.inspection ? (run.inspection.passed ? 'verified' : 'rejected')
      : run.stopRequested ? 'stop' : observed.wait?.reason ?? (observed.state === 'succeeded' ? 'completed'
        : observed.candidate !== job.noahPackageRun?.steps[index]?.candidate ? 'fallback'
        : attempt?.state === 'running' ? (attempt.confirmed ? 'confirmed' : 'dispatch')
        : attempt?.state ?? observed.state);
    const event = { at, revision: job.revision + 1, step: index, candidate: observed.candidate,
      attempt: observed.attempts.length, reason, state: run.state };
    run = { ...run, trace: [...(run.trace ?? []), event].slice(-256) };
  }
  if (run.queue) {
    const due = step?.wait?.reason === 'busy' ? step.wait.until : at + (step?.state === 'running' ? NOAH_PACKAGE_RUN_LIMITS.queuedMs : NOAH_PACKAGE_RUN_LIMITS.chainMs);
    run = { ...run, queue: run.state === 'running' ? { ...run.queue, due } : { due: 0, claims: run.queue.claims } };
  }
  return { ...job, noahPackageRun: run, status: status(run), revision: job.revision + 1, updatedAt: iso(at) };
}
export const isNoahPackageRun = (job: WorkJob | null | undefined): job is WorkJob & { noahPackageRun: NoahPackageRun } =>
  !!job && job.templateId === NOAH_PACKAGE_RUN_TEMPLATE && job.noahPackageRun?.schema === NOAH_PACKAGE_RUN_SCHEMA;
export const noahRunFinished = (run: NoahPackageRun) => run.state === 'succeeded' || run.state === 'failed' || run.state === 'stopped';
