/**
 * 続けて任せる Agent（作業票 290・仕様書 docs/noah/spec-290-standing-agent.md）の、通信しない決まり。
 * 決まりの数（1 章）・型・入力の組み立て（4.2）・返事の読み取り（4.3）・その土地の時刻の計算を、ここ 1 か所に置く。
 * 数は全部 NOAH_STANDING_LIMITS に置き、ほかのファイルに数を直接書かない。
 * ここで読んだモデルの返事は、データとして扱う。承認や権限にはならない。
 */

export const NOAH_STANDING_LIMITS = Object.freeze({
  agentsPerOwner: 5,
  dailyRunsDefault: 4,
  dailyRunsMax: 12,
  eventsPerRun: 20,
  eventPayloadChars: 2000,
  pendingTtlMs: 24 * 3_600_000,
  startRetries: 2,
  startRetryMs: 10 * 60_000,
  leaseStuckMs: 15 * 60_000,
  /** 仕事が見つからない（poll が null）時に待つ時間。始めてから実行器が受け付けるまでの間に、受ける役が実行を捨てないように。クラウドの入口が自分で unknown にする 240 秒より長くする。 */
  missingGraceMs: 5 * 60_000,
  timersPerTick: 100,
  startsPerTick: 3,
  settlesPerTick: 20,
  dispatchPerTick: 50,
  candidatesPerTick: 50,
  followUps: 3,
  /** 「稼ぐ」の Agent だけ: 本人の返事・一言・手の結果・新着が 1 つも無いまま、Agent が自分で置いた予定（next:）だけで続けて動く回数（候補）。 */
  earnFollowUps: 2,
  /** 「稼ぐ」の Agent だけ: クラウドが混んでいる時に、startRetryMs おきにやり直す回数（候補。およそ 1 時間）。これを過ぎたら、次の日へ回す。 */
  earnStartRetries: 6,
  followUpMinMinutes: 60,
  followUpMaxMinutes: 43_200,
  askTtlMs: 72 * 3_600_000,
  askChoices: 4,
  askQuestionChars: 200,
  askChoiceChars: 40,
  failuresToPause: 3,
  idleMs: 30 * 86_400_000,
  idleReports: 3,
  pushPerAgentDaily: 1,
  pushPerOwnerDaily: 5,
  quietFromMinute: 1320,
  quietToMinute: 420,
  requestChars: 2000,
  ownerNotesChars: 2000,
  noteChars: 600,
  titleChars: 60,
  titleFallbackChars: 40,
  answerChars: 500,
  nextReasonChars: 200,
  rememberPerRun: 5,
  memoryFiles: 64,
  memoryFileBytes: 8192,
  reportedKeep: 20,
  reportedInInput: 10,
  progressInInput: 3,
  notesInInput: 3,
  lastResultChars: 800,
  /** 知らせ（report）の中身の JSON の大きさ。暗号にした後で content_cipher の上限（32,768 文字）に入る大きさ。 */
  reportJsonBytes: 24_000,
  messagesInList: 30,
  pumpMinMs: 20_000,
  promptMarginBytes: 200,
  bodyBytes: 12_000,
  firstAtMinMs: 60_000,
  firstAtMaxMs: 30 * 86_400_000,
});

export const NOAH_STANDING_CONFIRM = 'noah-standing/1';
/** 仕事の記録（work_jobs）に残る、決まった文。記憶や出来事の中身は入れない。 */
export const NOAH_STANDING_LABEL = '続けて任せた回';
/** 続けて任せる分の暗号の info（lib/noah-sns-accounts.ts の noahSnsCipher の 2 つ目の引数）。 */
export const NOAH_STANDING_CIPHER_INFO = 'noah-standing-v1';
export const NOAH_STANDING_SOURCES = ['schedule', 'follow_up', 'owner_reply', 'owner_message', 'work_returned', 'sns', 'x_like', 'share'] as const;
export type NoahStandingSource = typeof NOAH_STANDING_SOURCES[number];
export const NOAH_STANDING_EVERY = [0, 3_600_000, 86_400_000, 604_800_000] as const;
export type NoahStandingState = 'on' | 'paused' | 'attention';
export type NoahStandingEventStatus = 'pending' | 'claimed' | 'done' | 'skipped' | 'failed' | 'unknown';
export type NoahStandingMessageKind = 'report' | 'ask' | 'notice';
export type NoahStandingMessageState = 'new' | 'read' | 'answered' | 'expired' | 'dropped';
export type NoahStandingPush = 'none' | 'pending' | 'sent' | 'skipped';

/** 記憶の `<名前>`（2.4）。 */
export const NOAH_STANDING_MEMORY_NAME = /^[\p{L}\p{N}_-]{1,40}$/u;
/** 記憶の path（2.4 の 5 種類）か。 */
export function standingMemoryPath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value === 'owner-notes' || value === 'reported' || value === 'last-result') return true;
  const match = /^(progress|notes)\/(.+)$/u.exec(value);
  return !!match && NOAH_STANDING_MEMORY_NAME.test(match[2]);
}
/** Agent が書ける path（progress/… と notes/…）か。 */
export function standingAgentPath(value: unknown): value is string {
  return typeof value === 'string' && /^(progress|notes)\//u.test(value) && standingMemoryPath(value);
}

/** 追加の認証データ（3 章）。本人は seal・open の 1 つ目の引数で入る。 */
export const standingEventAad = (agentId: string, eventKey: string) => `${agentId}\0event:${eventKey}`;
export const standingTimerAad = (agentId: string, timerId: string) => `${agentId}\0timer:${timerId}`;
export const standingMemoryAad = (agentId: string, path: string) => `${agentId}\0memory:${path}`;
export const standingMessageAad = (agentId: string, id: string) => `${agentId}\0message:${id}`;
export const standingAnswerAad = (agentId: string, id: string) => `${agentId}\0answer:${id}`;

// ---------------- 文字 ----------------
/** 文字の数（コードポイント）で数える・切る（サロゲートの途中で切らない）。 */
export const standingChars = (value: string) => Array.from(value).length;
export const standingHead = (value: string, chars: number) => Array.from(value).slice(0, Math.max(0, chars)).join('');
/** 制御文字を取る（改行とタブは残す）。 */
export const standingClean = (value: string) => Array.from(value).filter((c) => {
  const code = c.codePointAt(0) ?? 0;
  return code === 9 || code === 10 || !(code < 32 || (code >= 127 && code <= 159));
}).join('');
const bytes = (value: string) => new TextEncoder().encode(value).length;

// ---------------- 時刻 ----------------
const DAY = 86_400_000;
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    formatters.set(timeZone, f);
  }
  return f;
}
/** 正しい IANA のタイムゾーンか（80 文字まで）。 */
export function standingTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 80) return false;
  try { formatter(value); return true; } catch { return false; }
}
const zone = (timeZone: string) => (standingTimeZone(timeZone) ? timeZone : 'UTC');
/** その土地の壁の時計の値（UTC として読んだミリ秒）。 */
function wall(ms: number, timeZone: string) {
  const parts = Object.fromEntries(formatter(zone(timeZone)).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)) + (((ms % 1000) + 1000) % 1000);
}
/** その時刻の、UTC からの差（ミリ秒）。 */
export const standingOffsetMs = (ms: number, timeZone: string) => wall(ms, timeZone) - ms;
/** その土地の日付（YYYY-MM-DD）と、その日の 0 時からの分。 */
export function standingLocal(ms: number, timeZone: string): { day: string; minute: number } {
  const w = wall(ms, timeZone);
  return { day: new Date(w).toISOString().slice(0, 10), minute: Math.floor((((w % DAY) + DAY) % DAY) / 60_000) };
}
/** その土地の日付と分を、UTC のミリ秒にする（夏時間の切り替えでは、近い方）。 */
export function standingLocalToUtc(day: string, minute: number, timeZone: string): number {
  const target = Date.parse(`${day}T00:00:00Z`) + minute * 60_000;
  let guess = target - standingOffsetMs(target, timeZone);
  guess = target - standingOffsetMs(guess, timeZone);
  return guess;
}
/** その土地の、今日の 0 時（UTC のミリ秒）。 */
export function standingLocalDayStart(ms: number, timeZone: string): number {
  return standingLocalToUtc(standingLocal(ms, timeZone).day, 0, timeZone);
}
/** `2026-12-13T20:05:00+09:00` の形。 */
export function standingIso(ms: number, timeZone: string): string {
  const offset = Math.round(standingOffsetMs(ms, timeZone) / 60_000);
  const sign = offset < 0 ? '-' : '+', abs = Math.abs(offset);
  return `${new Date(wall(ms, timeZone)).toISOString().slice(0, 19)}${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}
/** 夜（22:00〜7:00。日をまたぐ）か。 */
export function standingQuiet(ms: number, timeZone: string): boolean {
  const { minute } = standingLocal(ms, timeZone);
  const from = NOAH_STANDING_LIMITS.quietFromMinute, to = NOAH_STANDING_LIMITS.quietToMinute;
  return from > to ? minute >= from || minute < to : minute >= from && minute < to;
}
/** 鳴らしてよい最初の時刻（5.5）。夜なら次の朝 7:00、そうでなければ今。 */
export function standingPushAfter(ms: number, timeZone: string): number {
  if (!standingQuiet(ms, timeZone)) return ms;
  const { day, minute } = standingLocal(ms, timeZone);
  const to = NOAH_STANDING_LIMITS.quietToMinute;
  const targetDay = minute >= to ? new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10) : day;
  const at = standingLocalToUtc(targetDay, to, timeZone);
  return at > ms ? at : ms;
}
/** 次の 1 回（5.2 の 3）。今より後で、due_at から every_ms の倍数だけ進んだ、いちばん近い時刻。遅れを取り戻さない。 */
export function standingNextDue(dueAt: number, now: number, everyMs: number): number {
  if (everyMs <= 0) return dueAt;
  return dueAt + Math.ceil((now - dueAt + 1) / everyMs) * everyMs;
}
/** UTC の日付（YYYY-MM-DD）。1 日の実行の回数は、この日付で数える。 */
export const standingUtcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** 次の UTC 0 時。 */
export const standingNextUtcMidnight = (ms: number) => Math.floor(ms / DAY) * DAY + DAY;

/** 知らせ（report）の本文を、{ title, body } の JSON が reportJsonBytes 以下になるよう、後ろを切る。 */
export function standingFitReport(title: string, body: string): string {
  const fits = (value: string) => bytes(JSON.stringify({ title, body: value })) <= NOAH_STANDING_LIMITS.reportJsonBytes;
  if (fits(body)) return body;
  const chars = Array.from(body);
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(chars.slice(0, mid).join(''))) lo = mid; else hi = mid - 1;
  }
  return chars.slice(0, lo).join('');
}

// ---------------- 4.2 入力の組み立て ----------------
export type StandingContextInput = {
  now: number;
  timeZone: string;
  request: string;
  /** 取った出来事（古い順）。 */
  wokenBy: { source: string; at: number; text?: string }[];
  /** 答えのある ask（古い順）。 */
  answers: { question: string; answer: string }[];
  ownerNotes?: string;
  /** 進み具合（古い順）。 */
  progress: { name: string; text: string }[];
  /** もう伝えた事（新しい順。reported の items のまま）。 */
  alreadyTold: { title: string; at: number }[];
  lastResult?: string;
  /** 本人が「覚えてよい」を押した覚え書き。 */
  notes: { name: string; text: string }[];
};
type ContextShape = {
  now: string; timeZone: string; request?: string;
  wokenBy?: { source: string; at: string; text?: string }[];
  answers?: { question: string; answer: string }[];
  ownerNotes?: string;
  progress?: { name: string; text: string }[];
  alreadyTold?: { title: string; at: string }[];
  lastResult?: string;
  notes?: { name: string; text: string }[];
};
function shape(c: {
  now: string; timeZone: string; request: string; wokenBy: { source: string; at: string; text: string }[];
  answers: { question: string; answer: string }[]; ownerNotes: string; progress: { name: string; text: string }[];
  alreadyTold: { title: string; at: string }[]; lastResult: string; notes: { name: string; text: string }[];
}): string {
  const out: ContextShape = { now: c.now, timeZone: c.timeZone };
  if (c.request) out.request = c.request;
  if (c.wokenBy.length) out.wokenBy = c.wokenBy.map((w) => (w.text ? { source: w.source, at: w.at, text: w.text } : { source: w.source, at: w.at }));
  if (c.answers.length) out.answers = c.answers;
  if (c.ownerNotes) out.ownerNotes = c.ownerNotes;
  if (c.progress.length) out.progress = c.progress;
  if (c.alreadyTold.length) out.alreadyTold = c.alreadyTold;
  if (c.lastResult) out.lastResult = c.lastResult;
  if (c.notes.length) out.notes = c.notes;
  return JSON.stringify(out);
}
/** 長さの決まり（文字の数）で、いちばん長く入る所を探す。 */
function longest(text: string, fits: (value: string) => boolean): string {
  const chars = Array.from(text);
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(chars.slice(0, mid).join(''))) lo = mid; else hi = mid - 1;
  }
  return chars.slice(0, lo).join('');
}
/**
 * `Standing context` を 1 行の JSON で作る。`render(context)` の全体が promptBytes − 余裕 以下に入るよう、決めた順で削る。
 * どうしても入らない時は null（呼ぶ側は実行を始めない。出来事は skipped〔too-large〕）。
 */
export function standingContext(input: StandingContextInput, render: (context: string) => string, promptBytes: number): string | null {
  const max = promptBytes - NOAH_STANDING_LIMITS.promptMarginBytes;
  const tz = zone(input.timeZone);
  const c = {
    now: standingIso(input.now, tz), timeZone: tz, request: input.request,
    wokenBy: input.wokenBy.map((w) => ({ source: w.source, at: standingIso(w.at, tz), text: w.text ?? '' })),
    answers: [...input.answers], ownerNotes: input.ownerNotes ?? '', progress: [...input.progress],
    alreadyTold: input.alreadyTold.map((t) => ({ title: t.title, at: standingIso(t.at, tz) })),
    lastResult: input.lastResult ?? '', notes: [...input.notes],
  };
  const fits = () => bytes(render(shape(c))) <= max;
  if (fits()) return shape(c);
  // 1. notes（後ろから）
  while (c.notes.length) { c.notes.pop(); if (fits()) return shape(c); }
  // 2. lastResult
  if (c.lastResult) { c.lastResult = ''; if (fits()) return shape(c); }
  // 3. alreadyTold（古い物から。新しい順なので後ろから）
  while (c.alreadyTold.length) { c.alreadyTold.pop(); if (fits()) return shape(c); }
  // 4. progress（古い物から。古い順なので前から）
  while (c.progress.length) { c.progress.shift(); if (fits()) return shape(c); }
  // 5. ownerNotes（後ろを切る）
  if (c.ownerNotes) {
    const whole = c.ownerNotes;
    c.ownerNotes = '';
    if (fits()) {
      c.ownerNotes = longest(whole, (value) => { c.ownerNotes = value; return fits(); });
      return shape(c);
    }
  }
  // 6. answers（古い物から）
  while (c.answers.length) { c.answers.shift(); if (fits()) return shape(c); }
  // 7. wokenBy の text（後ろの出来事から、後ろを切る）
  for (let i = c.wokenBy.length - 1; i >= 0; i -= 1) {
    const whole = c.wokenBy[i].text;
    if (!whole) continue;
    c.wokenBy[i].text = '';
    if (fits()) {
      c.wokenBy[i].text = longest(whole, (value) => { c.wokenBy[i].text = value; return fits(); });
      return shape(c);
    }
  }
  return fits() ? shape(c) : null;
}

// ---------------- 4.3 返事の読み取り ----------------
export type StandingResult = {
  body: string;
  say: boolean;
  title: string;
  ask: { question: string; choices: string[] } | null;
  remember: { path: string; text: string }[];
  next: { minutes: number; reason: string } | null;
  /** 手を使う行（作業票 293。v2 の回だけ。3 つまで。v1 の回では、いつも空で、use: の行は ignored に数える）。 */
  uses: { hand: string; args: unknown }[];
  ignored: number;
};
/** 返事の読み方の版。v2 は手を持つ回（lib/noah-personal-agents.ts の personalStandingPromptV2）。 */
export type StandingResultVersion = 'v1' | 'v2';
/** 1 回の返事で読む use: の行の数（4 つ目からは ignored）。lib/noah-hands.ts の NOAH_HANDS_LIMITS.usesPerRun と同じ。 */
export const NOAH_STANDING_USES_PER_RUN = 3;
const splitOnce = (value: string): [string, string | null] => {
  const at = value.indexOf('||');
  return at < 0 ? [value, null] : [value.slice(0, at), value.slice(at + 2)];
};
export function parseStandingResult(raw: string, version: StandingResultVersion = 'v1'): StandingResult {
  const L = NOAH_STANDING_LIMITS;
  const text = typeof raw === 'string' ? raw : '';
  const lines = text.split(/\r\n|\r|\n/u);
  let mark = -1;
  for (let i = lines.length - 1; i >= 0; i -= 1) if (lines[i].trim() === '@@noah') { mark = i; break; }
  const titleFrom = (body: string) => standingHead((body.split('\n').map((l) => l.trim()).find(Boolean) ?? ''), L.titleFallbackChars);
  if (mark < 0) {
    const body = standingClean(lines.join('\n')).trim();
    return { body, say: true, title: titleFrom(body), ask: null, remember: [], next: null, uses: [], ignored: 0 };
  }
  const body = standingClean(lines.slice(0, mark).join('\n')).trim();
  let say = true, title = '', ask: StandingResult['ask'] = null, next: StandingResult['next'] = null, ignored = 0;
  const remember = new Map<string, string>();
  const uses: StandingResult['uses'] = [];
  for (const line of lines.slice(mark + 1)) {
    const clean = standingClean(line).trim();
    if (!clean) continue;
    const match = /^([A-Za-z]+)\s*:\s*(.*)$/u.exec(clean);
    if (!match) { ignored += 1; continue; }
    const key = match[1].toLowerCase(), value = match[2].trim();
    if (key === 'say') {
      if (value.toLowerCase() === 'no') say = false; else ignored += 1;
    } else if (key === 'title') {
      const t = standingHead(value.replace(/\t/gu, ' ').trim(), L.titleChars).trim();
      if (t) title = t; else ignored += 1;
    } else if (key === 'ask') {
      if (ask) { ignored += 1; continue; }
      const parts = value.split('||').map((p) => p.replace(/\t/gu, ' ').trim());
      const question = parts[0];
      if (!question || standingChars(question) > L.askQuestionChars) { ignored += 1; continue; }
      let choices = parts.slice(1).filter(Boolean).map((c) => standingHead(c, L.askChoiceChars).trim()).filter(Boolean).slice(0, L.askChoices);
      if (choices.length === 1) choices = [];
      ask = { question, choices };
    } else if (key === 'remember') {
      const [left, right] = splitOnce(value);
      const path = left.trim(), note = (right ?? '').replace(/[\t\n]/gu, ' ').trim();
      if (!standingAgentPath(path) || !note || standingChars(note) > L.noteChars) { ignored += 1; continue; }
      if (!remember.has(path) && remember.size >= L.rememberPerRun) { ignored += 1; continue; }
      remember.set(path, note);
    } else if (key === 'next') {
      if (next) { ignored += 1; continue; }
      const [left, right] = splitOnce(value);
      const minutesText = left.trim();
      const minutes = /^\d{1,6}$/u.test(minutesText) ? Number(minutesText) : NaN;
      if (!Number.isSafeInteger(minutes) || minutes < L.followUpMinMinutes || minutes > L.followUpMaxMinutes) { ignored += 1; continue; }
      next = { minutes, reason: standingHead((right ?? '').replace(/\t/gu, ' ').trim(), L.nextReasonChars) };
    } else if (key === 'use' && version === 'v2') {
      // 形だけ読む（手の名前と JSON）。台帳・引数・門は lib/noah-hands-runner.ts が確かめる。
      if (uses.length >= NOAH_STANDING_USES_PER_RUN) { ignored += 1; continue; }
      const [left, right] = splitOnce(value);
      const hand = left.trim();
      let args: unknown;
      try { args = JSON.parse((right ?? '').trim()); } catch { ignored += 1; continue; }
      if (!/^[a-z][a-z0-9._-]{0,59}$/u.test(hand) || !args || typeof args !== 'object' || Array.isArray(args)) { ignored += 1; continue; }
      uses.push({ hand, args });
    } else ignored += 1;
  }
  return { body, say, title: title || titleFrom(body), ask, remember: [...remember].map(([path, t]) => ({ path, text: t })), next, uses, ignored };
}
