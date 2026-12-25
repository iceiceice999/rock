const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/u;
const YOUTUBE = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
export const NOAH_CLIP_KEY = 'noah-clips-v1';
export const NOAH_CLIP_SHELVES = ['運動', '料理', '学ぶ', 'そのほか'] as const;
export const NOAH_CLIP_MINUTES = [5, 10, 15, 20, 30] as const;
export const NOAH_CLIP_LIMIT = 200;
/** 受け取り箱から渡す時の、一時的な置き場所（sessionStorage）。読んだら消す。 */
export const NOAH_CLIP_HANDOFF_KEY = 'noah-clips-handoff-v1';
/** 受け取り箱で一度に選べる数（10 件）と同じ。 */
export const NOAH_CLIP_HANDOFF_LIMIT = 10;
/** 回数の上限。数は候補である（変えるのは本人）。 */
export const NOAH_CLIP_REPS_MAX = 999;
const NOTE_LIMIT = 500;
export type NoahClipProvider = 'youtube' | 'link';
export type NoahClip = {
  id: string; provider: NoahClipProvider; videoId: string | null; url: string; title: string;
  startSec: number; endSec: number | null; shelf: string;
  /** 受け取り箱に付いていたメモと、写真から読んだ文。動画の中身を読んだ物ではない。 */
  note?: string; imageText?: string;
  /** 本人が決めた回数。決めていない時は持たない（こちらで推測しない）。 */
  reps?: number;
};
export type NoahClipStep = Omit<NoahClip, 'id' | 'shelf' | 'endSec'> & { clipId: string; endSec: number; seconds: number };
export type NoahClipLibrary = { version: 1; clips: NoahClip[]; shelves: string[]; minutes: number; done: { day: string; shelf: string }[] };

const secs = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647;
const trim = (value: string, limit: number) => Array.from(value.replace(/\p{Cc}/gu, ' ').trim()).slice(0, limit).join('');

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
  if (/筋トレ|ストレッチ|ヨガ|腹筋|スクワット|workout/iu.test(title)) return '運動';
  if (/レシピ|作り方|料理|recipe/iu.test(title)) return '料理';
  if (/講座|解説|入門|tutorial/iu.test(title)) return '学ぶ';
  return null;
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

/** 足した欄は、ある時だけ持つ（前からある保存の形を変えない）。 */
function extras(value: { note?: unknown; imageText?: unknown; reps?: unknown }): Pick<NoahClip, 'note' | 'imageText' | 'reps'> {
  const note = typeof value.note === 'string' ? trim(value.note, NOTE_LIMIT) : '';
  const imageText = typeof value.imageText === 'string' ? trim(value.imageText, NOTE_LIMIT) : '';
  const reps = secs(value.reps) && value.reps >= 1 && value.reps <= NOAH_CLIP_REPS_MAX ? value.reps : null;
  return { ...(note ? { note } : {}), ...(imageText ? { imageText } : {}), ...(reps === null ? {} : { reps }) };
}

export function noahClipMenu(clips: readonly NoahClip[], options: { minutes: number; day: string; shelf: string; perClipSec?: number }) {
  const available = clips.filter((clip) => clip.shelf === options.shelf && noahClipSeconds(clip, options.perClipSec) > 0);
  const at = epoch(options.day);
  const order = at === null ? [] : rank(available, options.day);
  if (at !== null && at > 0 && order.length > 1 && previousStartedWith(available, at - DAY_MS, order[0].id)) {
    const first = order.shift();
    if (first) order.push(first);
  }
  const steps: NoahClipStep[] = [];
  const budget = Math.floor(options.minutes * 60);
  let totalSec = 0;
  for (const clip of order) {
    const seconds = noahClipSeconds(clip, options.perClipSec);
    const remaining = budget - totalSec;
    if (!secs(remaining) || remaining <= 0 || (seconds > remaining && remaining < 30)) break;
    const used = Math.min(seconds, remaining);
    const { id, title, provider, videoId, url, startSec } = clip;
    steps.push({ clipId: id, title, provider, videoId, url, startSec, endSec: startSec + used, seconds: used, ...extras(clip) });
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
function readClip(value: unknown, shelves: readonly string[]): NoahClip | null {
  if (!record(value) || typeof value.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/u.test(value.id)
    || typeof value.url !== 'string' || typeof value.title !== 'string'
    || typeof value.shelf !== 'string' || !shelves.includes(value.shelf)
    || !secs(value.startSec) || (value.endSec !== null && !secs(value.endSec))) return null;
  const url = noahClipParse(value.url), title = trim(value.title, 180);
  if (!url || !title || value.provider !== url.provider) return null;
  if (url.provider === 'youtube' ? value.videoId !== url.videoId : value.videoId !== null) return null;
  return { id: value.id, url: value.url, title, shelf: value.shelf, provider: url.provider,
    videoId: url.provider === 'youtube' ? url.videoId : null, startSec: value.startSec, endSec: value.endSec, ...extras(value) };
}

function readStorage(raw: string | null, day: string): NoahClipLibrary {
  const fallback: NoahClipLibrary = { version: 1, clips: [], shelves: [...NOAH_CLIP_SHELVES], minutes: 15, done: [] };
  let value: unknown;
  try { value = raw ? JSON.parse(raw) : null; } catch { return fallback; }
  if (!record(value) || value.version !== 1 || !Array.isArray(value.clips) || !Array.isArray(value.shelves) || !Array.isArray(value.done)) return fallback;
  const shelves = [...new Set([...NOAH_CLIP_SHELVES, ...value.shelves.filter((name): name is string => typeof name === 'string').map((name) => trim(name, 20)).filter(Boolean)])].slice(0, 12);
  const clips = new Map<string, NoahClip>();
  for (const rawClip of value.clips.slice(0, NOAH_CLIP_LIMIT)) {
    const clip = readClip(rawClip, shelves);
    if (clip && !clips.has(clip.id)) clips.set(clip.id, clip);
  }
  const today = epoch(day);
  const done: NoahClipLibrary['done'] = [];
  for (const item of value.done) {
    if (!record(item) || typeof item.day !== 'string' || typeof item.shelf !== 'string' || !shelves.includes(item.shelf)) continue;
    const at = epoch(item.day);
    if (today !== null && at !== null && today - at >= 0 && today - at <= 90 * DAY_MS) done.push({ day: item.day, shelf: item.shelf });
  }
  const minutes = NOAH_CLIP_MINUTES.find((minutes) => minutes === value.minutes) ?? 15;
  return { version: 1, clips: [...clips.values()], shelves, minutes, done };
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

export type NoahClipHandoffItem = { url: string; title: string; note: string; imageText: string };

/** 受け取り箱で選んだ物を、渡す形にする。使えるリンクが 1 つも無ければ null。 */
export function noahClipHandoffWrite(items: readonly NoahClipHandoffItem[]): string | null {
  if (!items.some((item) => noahClipParse(item.url))) return null;
  return JSON.stringify({ version: 1, items: items.slice(0, NOAH_CLIP_HANDOFF_LIMIT)
    .map(({ url, title, note, imageText }) => ({ url, title, note, imageText })) });
}

export function noahClipHandoffRead(raw: string | null): NoahClipHandoffItem[] {
  let value: unknown;
  try { value = raw ? JSON.parse(raw) : null; } catch { return []; }
  if (!record(value) || value.version !== 1 || !Array.isArray(value.items)) return [];
  const text = (input: unknown) => typeof input === 'string' ? input : '';
  return value.items.slice(0, NOAH_CLIP_HANDOFF_LIMIT).filter(record)
    .map((item) => ({ url: text(item.url), title: text(item.title), note: text(item.note), imageText: text(item.imageText) }));
}

const joinText = (left: string, right: string) => !right || left.includes(right) ? left : left ? left + ' / ' + right : right;

/**
 * 受け取り箱の物を、保存した動画に足す。題と棚は、付いていた題・メモ・写真の文だけから決める。
 * 手がかりが無い物は、サイトの名前を題にして「そのほか」に入れる（種目を作らない）。
 */
export function noahClipImport(library: NoahClipLibrary, items: readonly NoahClipHandoffItem[]) {
  const known = new Set(library.clips.map((clip) => noahClipLinkKey(clip.url)));
  const groups = new Map<string, NoahClipHandoffItem>();
  let merged = 0, existing = 0, skipped = 0;
  for (const item of items) {
    const key = noahClipLinkKey(item.url);
    if (!key) { skipped += 1; continue; }
    if (known.has(key)) { existing += 1; continue; }
    const host = new URL(item.url).hostname;
    // 受け取り箱は、題が無い時にサイトの名前か決まった語を入れる。それは題として扱わない。
    const title = trim(item.title, 180), ownTitle = title === host || title === '受け取った物' ? '' : title;
    const next = { url: item.url, title: ownTitle, note: trim(item.note, NOTE_LIMIT), imageText: trim(item.imageText, NOTE_LIMIT) };
    const before = groups.get(key);
    if (!before) { groups.set(key, next); continue; }
    merged += 1;
    groups.set(key, { url: before.url, title: before.title || next.title, note: joinText(before.note, next.note), imageText: joinText(before.imageText, next.imageText) });
  }
  const room = Math.max(0, NOAH_CLIP_LIMIT - library.clips.length);
  const added: NoahClip[] = [], untitled: string[] = [];
  for (const item of [...groups.values()].slice(0, room)) {
    const parsed = noahClipParse(item.url);
    if (!parsed) continue;
    const startSec = parsed.provider === 'youtube' ? parsed.startSec : 0;
    const videoId = parsed.provider === 'youtube' ? parsed.videoId : null;
    const id = noahClipId(item.url, parsed.provider, videoId, startSec, null);
    if (!item.title) untitled.push(id);
    added.push({
      id, provider: parsed.provider, videoId, url: item.url, startSec, endSec: null,
      title: item.title || trim(item.note, 60) || new URL(item.url).hostname,
      shelf: noahClipShelfGuess([item.title, item.note, item.imageText].join(' ')) ?? 'そのほか',
      ...extras(item),
    });
  }
  return { library: { ...library, clips: [...library.clips, ...added] }, added, untitled, merged, existing, skipped, full: groups.size - added.length };
}
