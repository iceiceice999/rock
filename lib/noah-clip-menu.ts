import { NOAH_CLIP_LATER, noahClipKind, noahClipRoute } from './noah-clip-kinds.ts';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/u;
const YOUTUBE = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
export const NOAH_CLIP_KEY = 'noah-clips-v1';
export const NOAH_CLIP_SHELVES = ['運動', '料理', '場所', '学ぶ', NOAH_CLIP_LATER] as const;
/** 前の版の棚の名前。読む時に「あとで見る」へ移す。 */
const OLD_LATER = 'そのほか';
/** 初めからある棚と、本人が足した棚の合計。前の版で足せた 8 個が、そのまま残る数。 */
export const NOAH_CLIP_SHELF_LIMIT = 13;
/** 長さで組まない棚（料理・場所・あとで見る）で、1 日に出す数。その日に入った物は、この数を超えても全部出す。数は候補。 */
export const NOAH_CLIP_PLAN_PER_DAY = 3;
export const NOAH_CLIP_MINUTES = [5, 10, 15, 20, 30] as const;
export const NOAH_CLIP_LIMIT = 200;
/** 受け取り箱から渡す時の、一時的な置き場所（sessionStorage）。読んだら消す。 */
export const NOAH_CLIP_HANDOFF_SLOT = 'noah-clips-handoff-v1';
/** 受け取り箱で一度に選べる数（10 件）と同じ。 */
export const NOAH_CLIP_HANDOFF_LIMIT = 10;
/** 回数の上限。数は候補である（変えるのは本人）。 */
export const NOAH_CLIP_REPS_MAX = 999;
/** 受け取り箱のメモの上限と同じ。途中で切ると、材料の一覧が欠けるため。 */
const NOTE_LIMIT = 2_000;
const TAKEN_LIMIT = 1_000;
const OWNER_LIMIT = 200;
export type NoahClipProvider = 'youtube' | 'link';
export type NoahClip = {
  id: string; provider: NoahClipProvider; videoId: string | null; url: string; title: string;
  startSec: number; endSec: number | null; shelf: string;
  /** 受け取り箱に付いていたメモと、写真から読んだ文。動画の中身を読んだ物ではない。 */
  note?: string; imageText?: string;
  /** 本人が決めた回数。決めていない時は持たない（こちらで推測しない）。 */
  reps?: number;
  /** 受け取り箱から入った日。その日の今日の分では、先に出す。 */
  addedDay?: string;
  /** 受け取り箱から入った物。持ち主を確かめるまで画面に出さない。 */
  inbox?: true;
};
export type NoahClipStep = Omit<NoahClip, 'id' | 'shelf' | 'endSec' | 'addedDay' | 'inbox'> & { clipId: string; endSec: number; seconds: number };
export type NoahClipLibrary = { version: 1; clips: NoahClip[]; shelves: string[]; minutes: number; done: { day: string; shelf: string }[];
  /** 一度入れた受け取り箱の物の id。本人が外した物を、次に開いた時に戻さないため。 */
  taken: string[];
  /** 受け取り箱から入れた時の持ち主の印。 */
  owner?: string;
};

const secs = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647;
const trim = (value: string, limit: number) => Array.from(value.replace(/\p{Cc}/gu, ' ').trim()).slice(0, limit).join('');

/** メモは行の区切りを残す（材料と手順の行を分けて読むため）。 */
const trimText = (value: string) => Array.from(value.replace(/\r\n?/gu, '\n').replace(/[^\P{Cc}\n]/gu, ' ').trim()).slice(0, NOTE_LIMIT).join('').trim();

/** 一つの時刻を秒に変換する。章と入力欄で同じ式を使う。 */
export function noahClipTime(input: string): number | null {
  const value = input.trim();
  if (/^\d+$/u.test(value)) return secs(Number(value)) ? Number(value) : null;
  const colon = /^(?:(\d+):)?(\d+):([0-5]\d)$/u.exec(value);
  if (colon) {
    if (colon[1] && !/^[0-5]\d$/u.test(colon[2])) return null;
    const seconds = Number(colon[1] ?? 0) * 3600 + Number(colon[2]) * 60 + Number(colon[3]);
    return secs(seconds) ? seconds : null;
  }
  const units = /^(?=\d)(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/u.exec(value);
  if (!units) return null;
  const seconds = Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60 + Number(units[3] ?? 0);
  return secs(seconds) ? seconds : null;
}

export function noahClipParse(raw: string): { provider: 'youtube'; videoId: string; startSec: number } | { provider: 'link' } | null {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (!YOUTUBE.has(url.hostname) || url.port) return { provider: 'link' };
  const pathMatch = url.hostname === 'youtu.be' ? /^\/([^/]+)\/?$/u : /^\/(?:shorts|embed)\/([^/]+)\/?$/u;
  const videoId = url.hostname !== 'youtu.be' && url.pathname === '/watch'
    ? url.searchParams.get('v') : pathMatch.exec(url.pathname)?.[1];
  if (!videoId || !VIDEO_ID.test(videoId)) return null;
  const time = url.searchParams.get('t') ?? url.searchParams.get('start') ?? '';
  return { provider: 'youtube', videoId, startSec: noahClipTime(time) ?? 0 };
}

export function noahClipChapters(text: string): { label: string; startSec: number }[] {
  const chapters = new Map<number, string>();
  for (const line of text.slice(0, 60_000).split(/\r?\n/u)) {
    const match = /^\s*((?:\d+:)?\d+:[0-5]\d)\s+(.+)$/u.exec(line);
    if (!match) continue;
    const startSec = noahClipTime(match[1]), label = trim(match[2], 120);
    if (startSec !== null && label && !chapters.has(startSec)) chapters.set(startSec, label);
    if (chapters.size === 100) break;
  }
  if (chapters.size < 3) return [];
  return [...chapters].sort(([left], [right]) => left - right).map(([startSec, label]) => ({ label, startSec }));
}

export function noahClipShelfGuess(title: string): string | null {
  const { kind } = noahClipKind({ title });
  return kind === NOAH_CLIP_LATER ? null : kind;
}

export function noahClipSeconds(clip: Pick<NoahClip, 'startSec' | 'endSec'>, perClipSec = 180): number {
  if (!secs(clip.startSec) || (clip.endSec !== null && !secs(clip.endSec))) return 0;
  const length = clip.endSec === null ? perClipSec : clip.endSec - clip.startSec;
  return secs(length) && length >= 5 && secs(clip.startSec + length) ? length : 0;
}

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) value = Math.imul(value ^ byte, 0x01000193);
  return value >>> 0;
}

const compareId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const rank = (clips: readonly NoahClip[], day: string) => clips.map((clip) => ({ clip, score: hash(day + '\0' + clip.id) }))
  .sort((a, b) => a.score - b.score || compareId(a.clip.id, b.clip.id)).map(({ clip }) => clip);
const epoch = (day: string): number | null => {
  if (!DATE.test(day)) return null;
  const at = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === day ? at : null;
};

/**
 * 昨日の実際の先頭を判定する。二日間の順位候補が重ならない所まで戻る。
 * 前日の先頭は、その日の素の先頭または二番目のどちらかになる。
 */
function previousStartedWith(clips: readonly NoahClip[], at: number, clipId: string): boolean {
  const asDay = (time: number) => new Date(time).toISOString().slice(0, 10);
  if (clips.length === 2) {
    const anchor = rank(clips, '1970-01-01');
    const index = Math.abs((at / DAY_MS) % 2);
    return anchor[index].id === clipId;
  }
  let target = clipId, inverted = false;
  for (let day = at; day >= 0; day -= DAY_MS) {
    const [first, second] = rank(clips, asDay(day));
    if (day === 0) return (first.id === target) !== inverted;
    if (first.id === target) inverted = !inverted;
    else if (second.id !== target) return inverted;
    target = first.id;
  }
  return inverted;
}

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
const isBefore = (a: string, b: string) => compareId(a, b) < 0;

/** 受け取り箱から物が入った日は、その物から始める。次の日も同じ物から始めないように、入った日から順にたどる。 */
function dayOrder(clips: readonly NoahClip[], at: number): NoahClip[] {
  const base = (time: number) => {
    const order = rank(clips, dayOf(time));
    if (time > 0 && order.length > 1 && previousStartedWith(clips, time - DAY_MS, order[0].id)) order.push(...order.splice(0, 1));
    return order;
  };
  const fresh = (day: string) => rank(clips.filter((clip) => clip.addedDay === day), day);
  const today = dayOf(at), added = fresh(today);
  if (added.length > 0) return [...added, ...base(at).filter((clip) => clip.addedDay !== today)];
  const order = base(at);
  const last = clips.reduce((latest, clip) => clip.addedDay && isBefore(clip.addedDay, today) && isBefore(latest, clip.addedDay) ? clip.addedDay : latest, '');
  const from = epoch(last);
  if (from === null || order.length < 2) return order;
  let start = fresh(last)[0].id;
  for (let time = from + DAY_MS; time <= at; time += DAY_MS) {
    const next = base(time);
    if (next[0].id !== start) return order;
    start = next[1].id;
  }
  order.push(...order.splice(0, 1));
  return order;
}

/** 足した欄は、ある時だけ持つ（前からある保存の形を変えない）。 */
function extras(value: { note?: unknown; imageText?: unknown; reps?: unknown }): Pick<NoahClip, 'note' | 'imageText' | 'reps'> {
  const note = typeof value.note === 'string' ? trimText(value.note) : '';
  const imageText = typeof value.imageText === 'string' ? trimText(value.imageText) : '';
  const reps = secs(value.reps) && value.reps >= 1 && value.reps <= NOAH_CLIP_REPS_MAX ? value.reps : null;
  return { ...(note ? { note } : {}), ...(imageText ? { imageText } : {}), ...(reps === null ? {} : { reps }) };
}

const stepOf = (clip: NoahClip, seconds: number): NoahClipStep => {
  const { id, title, provider, videoId, url, startSec } = clip;
  return { clipId: id, title, provider, videoId, url, startSec, endSec: startSec + seconds, seconds, ...extras(clip) };
};

export const noahClipPlanShelf = (shelf: string): boolean => shelf === '料理' || shelf === '場所' || shelf === NOAH_CLIP_LATER;

/** 長さで組まない棚の今日の分。その日に入った物は全部出し、残りは日替わりで足す。並びは入れた順（場所だけ、同じ地名を続ける）。 */
export function noahClipPlan(clips: readonly NoahClip[], options: { day: string; shelf: string }) {
  const available = clips.filter((clip) => clip.shelf === options.shelf);
  const fresh = available.filter((clip) => clip.addedDay === options.day);
  const rest = rank(available.filter((clip) => clip.addedDay !== options.day), options.day).slice(0, Math.max(0, NOAH_CLIP_PLAN_PER_DAY - fresh.length));
  const chosen = new Set([...fresh, ...rest]);
  const today = available.filter((clip) => chosen.has(clip));
  const ordered = options.shelf === '場所' ? noahClipRoute(today) : today;
  const steps = ordered.filter((clip) => noahClipSeconds(clip) > 0).map((clip) => stepOf(clip, noahClipSeconds(clip)));
  return { clips: ordered, steps, available: available.length };
}

export function noahClipMenu(clips: readonly NoahClip[], options: { minutes: number; day: string; shelf: string; perClipSec?: number }) {
  const available = clips.filter((clip) => clip.shelf === options.shelf && noahClipSeconds(clip, options.perClipSec) > 0);
  const at = epoch(options.day);
  const order = at === null ? [] : dayOrder(available, at);
  const steps: NoahClipStep[] = [];
  const budget = Math.floor(options.minutes * 60);
  let totalSec = 0;
  for (const clip of order) {
    const seconds = noahClipSeconds(clip, options.perClipSec);
    const remaining = budget - totalSec;
    if (!secs(remaining) || remaining <= 0 || (seconds > remaining && remaining < 30)) break;
    const used = Math.min(seconds, remaining);
    steps.push(stepOf(clip, used));
    totalSec += used;
  }
  return { steps, totalSec, used: steps.length, available: available.length };
}

export function noahClipEmbedUrl(step: Pick<NoahClipStep, 'provider' | 'videoId' | 'startSec' | 'endSec'>): string | null {
  if (step.provider !== 'youtube' || !step.videoId || !VIDEO_ID.test(step.videoId)
    || !secs(step.startSec) || !secs(step.endSec) || step.endSec <= step.startSec) return null;
  const params = new URLSearchParams({ start: String(step.startSec), end: String(step.endSec), autoplay: '1', playsinline: '1', rel: '0' });
  return 'https://www.youtube-nocookie.com/embed/' + step.videoId + '?' + params.toString();
}

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const renamed = <T>(shelf: T): T | string => shelf === OLD_LATER ? NOAH_CLIP_LATER : shelf;
function readClip(value: unknown, shelves: readonly string[]): NoahClip | null {
  if (!record(value) || typeof value.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/u.test(value.id)
    || typeof value.url !== 'string' || typeof value.title !== 'string'
    || typeof value.shelf !== 'string' || !shelves.includes(value.shelf)
    || !secs(value.startSec) || (value.endSec !== null && !secs(value.endSec))) return null;
  const url = noahClipParse(value.url), title = trim(value.title, 180);
  const addedDay = typeof value.addedDay === 'string' && epoch(value.addedDay) !== null ? value.addedDay : null;
  if (!url || !title || value.provider !== url.provider) return null;
  if (url.provider === 'youtube' ? value.videoId !== url.videoId : value.videoId !== null) return null;
  return { id: value.id, url: value.url, title, shelf: value.shelf, provider: url.provider,
    videoId: url.provider === 'youtube' ? url.videoId : null, startSec: value.startSec, endSec: value.endSec, ...extras(value),
    ...(addedDay ? { addedDay } : {}), ...(value.inbox === true ? { inbox: true as const } : {}) };
}

function readStorage(raw: string | null, day: string): NoahClipLibrary {
  const fallback: NoahClipLibrary = { version: 1, clips: [], shelves: [...NOAH_CLIP_SHELVES], minutes: 15, done: [], taken: [] };
  let value: unknown;
  try { value = raw ? JSON.parse(raw) : null; } catch { return fallback; }
  if (!record(value) || value.version !== 1 || !Array.isArray(value.clips) || !Array.isArray(value.shelves) || !Array.isArray(value.done)) return fallback;
  const shelves = [...new Set([...NOAH_CLIP_SHELVES, ...value.shelves.filter((name): name is string => typeof name === 'string').map((name) => renamed(trim(name, 20))).filter(Boolean)])].slice(0, NOAH_CLIP_SHELF_LIMIT);
  const clips = new Map<string, NoahClip>();
  for (const rawClip of value.clips.slice(0, NOAH_CLIP_LIMIT)) {
    const clip = readClip(record(rawClip) ? { ...rawClip, shelf: renamed(rawClip.shelf) } : rawClip, shelves);
    if (clip && !clips.has(clip.id)) clips.set(clip.id, clip);
  }
  const today = epoch(day);
  const done: NoahClipLibrary['done'] = [];
  for (const item of value.done) {
    if (!record(item) || typeof item.day !== 'string' || typeof item.shelf !== 'string') continue;
    const at = epoch(item.day), shelf = renamed(item.shelf);
    if (!shelves.includes(shelf)) continue;
    if (today !== null && at !== null && today - at >= 0 && today - at <= 90 * DAY_MS) done.push({ day: item.day, shelf });
  }
  const minutes = NOAH_CLIP_MINUTES.find((minutes) => minutes === value.minutes) ?? 15;
  const taken = Array.isArray(value.taken) ? [...new Set(value.taken.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 100))].slice(-TAKEN_LIMIT) : [];
  const owner = typeof value.owner === 'string' && value.owner && value.owner.length <= OWNER_LIMIT ? value.owner : null;
  return { version: 1, clips: [...clips.values()], shelves, minutes, done, taken, ...(owner ? { owner } : {}) };
}

export const noahClipStore = {
  read: readStorage,
  write: (library: NoahClipLibrary, day: string) => JSON.stringify(readStorage(JSON.stringify(library), day)),
};

export function noahClipId(url: string, provider: NoahClipProvider, videoId: string | null, startSec: number, endSec: number | null): string {
  if (provider === 'youtube' && videoId) return `yt-${videoId}-${startSec}-${endSec ?? 'auto'}`;
  return `link-${hash(url).toString(16)}-${startSec}-${endSec ?? 'auto'}`;
}

/** YouTube のほかは、動画の中身も題も読めない。画面に「中身は未確認」と出す。 */
export const noahClipUnread = (clip: Pick<NoahClip, 'provider'>): boolean => clip.provider === 'link';

const TRACKING = /^(?:utm_.*|igsh|igshid|fbclid|gclid|si)$/iu;
/** 同じ動画かを見る鍵。YouTube は動画の番号、ほかは追跡用の印を外したリンクで比べる。 */
export function noahClipLinkKey(raw: string): string | null {
  const parsed = noahClipParse(raw);
  if (!parsed) return null;
  if (parsed.provider === 'youtube') return 'yt:' + parsed.videoId;
  const url = new URL(raw);
  const host = url.host.replace(/^www\./u, '');
  const share = host === 'x.com' || host === 'twitter.com';
  const params = [...url.searchParams].filter(([name]) => !TRACKING.test(name) && !(share && (name === 's' || name === 't')))
    .map(([name, value]) => encodeURIComponent(name) + '=' + encodeURIComponent(value)).sort();
  return 'link:' + host + url.pathname.replace(/\/+$/u, '') + (params.length ? '?' + params.join('&') : '');
}

export type NoahClipHandoffItem = { url: string; title: string; note: string; imageText: string; id?: string };

/** 受け取り箱で選んだ物を、持ち主の印を付けて、渡す形にする。使えるリンクが 1 つも無ければ null。 */
export function noahClipHandoffWrite(items: readonly NoahClipHandoffItem[], owner: string): string | null {
  if (!items.some((item) => noahClipParse(item.url))) return null;
  return JSON.stringify({ version: 1, owner, items: items.slice(0, NOAH_CLIP_HANDOFF_LIMIT)
    .map(({ url, title, note, imageText, id }) => ({ url, title, note, imageText, id })) });
}

export function noahClipHandoffRead(raw: string | null): NoahClipHandoffItem[] {
  let value: unknown;
  try { value = raw ? JSON.parse(raw) : null; } catch { return []; }
  if (!record(value) || value.version !== 1 || !Array.isArray(value.items)) return [];
  const text = (input: unknown) => typeof input === 'string' ? input : '';
  return value.items.slice(0, NOAH_CLIP_HANDOFF_LIMIT).filter(record)
    .map((item) => ({ url: text(item.url), title: text(item.title), note: text(item.note), imageText: text(item.imageText), ...(text(item.id) ? { id: text(item.id) } : {}) }));
}

/** 渡した人の印。無い時は null（だれの物か分からないので、入れない）。 */
export function noahClipHandoffOwner(raw: string | null): string | null {
  let value: unknown;
  try { value = raw ? JSON.parse(raw) : null; } catch { return null; }
  return record(value) && typeof value.owner === 'string' && value.owner && value.owner.length <= OWNER_LIMIT ? value.owner : null;
}

const LISTED = /\n|材料|作り方|つくり方|手順|ingredients/iu;
/** 2 つの文をつなぐ。材料や手順のある文は、混ざらないように行を分ける。 */
const joinText = (left: string, right: string) => !right || left.includes(right) ? left
  : left ? left + (LISTED.test(left + right) ? '\n---\n' : ' / ') + right : right;
const hostOf = (url: string) => new URL(url).hostname;

/**
 * 受け取り箱の物を、保存した動画に足す。題と棚は、付いていた題・メモ・写真の文だけから決める。
 * 手がかりが無い物は、サイトの名前を題にして「あとで見る」に入れる（中身を作らない）。
 * もう入っている物は足さず、受け取り箱で後から書いたメモと題だけを写す。
 * owner は、物を渡した人の印。前の持ち主の物は、先に消す。
 */
export function noahClipImport(stored: NoahClipLibrary, items: readonly NoahClipHandoffItem[], options: { day?: string; owner?: string } = {}) {
  const library = options.owner ? ownedBy(stored, options.owner) : stored;
  const known = new Set(library.clips.map((clip) => noahClipLinkKey(clip.url)));
  const groups = new Map<string, NoahClipHandoffItem>();
  let merged = 0, existing = 0, skipped = 0;
  for (const item of items) {
    const key = noahClipLinkKey(item.url);
    if (!key) { skipped += 1; continue; }
    if (known.has(key)) existing += 1;
    const host = hostOf(item.url);
    // 受け取り箱は、題が無い時にサイトの名前か決まった語を入れる。それは題として扱わない。
    const title = trim(item.title, 180), ownTitle = title === host || title === '受け取った物' ? '' : title;
    const next = { url: item.url, title: ownTitle, note: trimText(item.note), imageText: trimText(item.imageText) };
    const before = groups.get(key);
    if (!before) { groups.set(key, next); continue; }
    if (!known.has(key)) merged += 1;
    groups.set(key, { url: before.url, title: before.title || next.title, note: joinText(before.note, next.note), imageText: joinText(before.imageText, next.imageText) });
  }
  const untitled: string[] = [];
  const kept = library.clips.map((clip) => {
    const key = noahClipLinkKey(clip.url), item = key ? groups.get(key) : undefined;
    if (!item) return clip;
    const { note, imageText } = extras(item);
    const next = { ...clip, ...(note ? { note } : {}), ...(imageText ? { imageText } : {}), title: item.title && clip.title === hostOf(clip.url) ? item.title : clip.title };
    if (next.title === hostOf(clip.url)) untitled.push(clip.id);
    if (next.title === clip.title && next.note === clip.note && next.imageText === clip.imageText) return clip;
    return clip.shelf === NOAH_CLIP_LATER ? { ...next, shelf: noahClipKind(next).kind } : next;
  });
  const fresh = [...groups].filter(([key]) => !known.has(key)).map(([, item]) => item);
  const room = Math.max(0, NOAH_CLIP_LIMIT - library.clips.length);
  const added: NoahClip[] = [];
  for (const item of fresh.slice(0, room)) {
    const parsed = noahClipParse(item.url);
    if (!parsed) continue;
    const startSec = parsed.provider === 'youtube' ? parsed.startSec : 0;
    const videoId = parsed.provider === 'youtube' ? parsed.videoId : null;
    const id = noahClipId(item.url, parsed.provider, videoId, startSec, null);
    if (!item.title) untitled.push(id);
    added.push({
      id, provider: parsed.provider, videoId, url: item.url, startSec, endSec: null,
      title: item.title || trim(item.note, 60) || hostOf(item.url),
      shelf: noahClipKind(item).kind,
      ...extras(item), ...(options.day ? { addedDay: options.day } : {}), inbox: true,
    });
  }
  const changed = added.length > 0 || kept.some((clip, index) => clip !== library.clips[index]);
  const ids = items.flatMap((item) => item.id ? [item.id] : []);
  return { library: { ...library, clips: [...kept, ...added], taken: [...new Set([...library.taken, ...ids])].slice(-TAKEN_LIMIT) },
    added, untitled, merged, existing, skipped, changed, full: fresh.length - added.length };
}

const withoutInboxText = ({ note: _note, imageText: _imageText, ...clip }: NoahClip): NoahClip => clip;
/** 受け取り箱の持ち主を確かめるまでは、受け取り箱から入った物と、そのメモを画面に出さない。 */
export const noahClipVisible = (clips: readonly NoahClip[], confirmed: boolean): NoahClip[] =>
  confirmed ? [...clips] : clips.filter((clip) => !clip.inbox).map(withoutInboxText);

/** 持ち主の印が違う時も、印が無い時も、受け取り箱から来た物を本人の物と見なさず、消す。 */
const ownedBy = (library: NoahClipLibrary, owner: string): NoahClipLibrary =>
  library.owner === owner ? library : { ...library, owner, clips: noahClipVisible(library.clips, false), taken: [] };

/** 時間・回数・棚を変える。from は、直し始めた時の物。本人が変えていない欄は、library（今の保存）の値を残す。 */
export function noahClipEdit(library: NoahClipLibrary, from: NoahClip, to: Pick<NoahClip, 'shelf' | 'startSec' | 'endSec' | 'reps'>):
  { status: 'ok'; library: NoahClipLibrary } | { status: 'gone' } | { status: 'same' } {
  const clip = library.clips.find((row) => row.id === from.id);
  if (!clip) return { status: 'gone' };
  const id = noahClipId(clip.url, clip.provider, clip.videoId, to.startSec, to.endSec);
  if (id !== clip.id && library.clips.some((row) => row.id === id)) return { status: 'same' };
  const next = { ...clip, id, startSec: to.startSec, endSec: to.endSec,
    shelf: to.shelf !== from.shelf && library.shelves.includes(to.shelf) ? to.shelf : clip.shelf, reps: to.reps === from.reps ? clip.reps : to.reps };
  return { status: 'ok', library: { ...library, clips: library.clips.map((row) => row === clip ? next : row) } };
}

export type NoahClipInboxRow = NoahClipHandoffItem & { id: string; source: string; state: string };
/** 「済んだ」物と、「探してくる」の候補は、本人が選ぶまで今日の分に入れない。 */
const entersToday = (row: NoahClipInboxRow) => row.state !== 'done' && !row.source.startsWith('sns:find:');

/**
 * 受け取り箱に入っている物を、本人が何も押さなくても、保存した動画へ写す。
 * rows は新しい順。一度入れた後に本人が外した物は戻さない。持ち主が替わった時と、持ち主の印が無い時は、前からある受け取り箱の物を消してから入れる。
 */
export function noahClipInboxSync(library: NoahClipLibrary, rows: readonly NoahClipInboxRow[], options: { owner: string; day: string }) {
  const base = ownedBy(library, options.owner);
  const taken = new Set(base.taken), known = new Set(base.clips.map((clip) => noahClipLinkKey(clip.url)));
  const groups = new Map<string, NoahClipInboxRow[]>();
  let unlinked = 0;
  for (const row of rows.filter(entersToday)) {
    const key = noahClipLinkKey(row.url);
    if (key) groups.set(key, [...groups.get(key) ?? [], row]); else unlinked += 1;
  }
  const fresh = [...groups].filter(([key, group]) => !known.has(key) && group.some((row) => !taken.has(row.id)));
  // 空きが足りない時は、新しい物から入れる。
  const chosen = new Set(fresh.slice(0, Math.max(0, NOAH_CLIP_LIMIT - base.clips.length)).map(([key]) => key));
  const items = [...groups].filter(([key]) => known.has(key) || chosen.has(key)).flatMap(([, group]) => group);
  const at = new Map(rows.map((row, index) => [row.id, index]));
  items.sort((left, right) => (at.get(right.id) ?? 0) - (at.get(left.id) ?? 0));
  const result = noahClipImport({ ...base, taken: [] }, items, { day: options.day });
  // まだ受け取り箱にある物の id を後ろに置き、古い id から捨てる。
  const now = new Set(rows.map((row) => row.id)), entered = new Set(items.map((item) => item.id));
  const seen = rows.map((row) => row.id).filter((id) => taken.has(id) || entered.has(id));
  return { library: { ...result.library, taken: [...base.taken.filter((id) => !now.has(id)), ...seen].slice(-TAKEN_LIMIT) },
    added: result.added, unlinked, full: fresh.length - chosen.size };
}

export type NoahClipInboxRead = { status: 'ok'; owner: string; rows: NoahClipInboxRow[] } | { status: 'signin' | 'failed' };
/** 本人の受け取り箱を最後の頁まで読む。途中で失敗した時・持ち主が変わった時は、読めた分も使わない。 */
export async function noahClipInboxRead(load: (path: string) => Promise<Response>): Promise<NoahClipInboxRead> {
  const rows: NoahClipInboxRow[] = [];
  let owner = '', cursor = '';
  try {
    // 受け取り箱の上限（500 件）を、1 頁の最小の数で割った回数より多くは読まない。
    for (let page = 0; page < 20; page += 1) {
      const response = await load('/api/noah/inbox' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
      if (response.status === 401) return { status: 'signin' };
      const body: unknown = await response.json();
      if (!response.ok || !record(body) || !Array.isArray(body.items) || typeof body.ownerScope !== 'string' || !body.ownerScope) return { status: 'failed' };
      if (owner && owner !== body.ownerScope) return { status: 'failed' };
      owner = body.ownerScope;
      const text = (value: unknown) => typeof value === 'string' ? value : '';
      for (const item of body.items) if (record(item) && text(item.id)) rows.push({ id: text(item.id), url: text(item.url), title: text(item.title),
        note: text(item.note), imageText: text(item.imageText), source: text(item.source), state: text(item.state) });
      cursor = text(body.nextCursor);
      if (!cursor) break;
    }
  } catch { return { status: 'failed' }; }
  return { status: 'ok', owner, rows };
}
