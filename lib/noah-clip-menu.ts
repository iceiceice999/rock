const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/u;
const YOUTUBE = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
export const NOAH_CLIP_KEY = 'noah-clips-v1';
export const NOAH_CLIP_SHELVES = ['運動', '料理', '学ぶ', 'そのほか'] as const;
export const NOAH_CLIP_MINUTES = [5, 10, 15, 20, 30] as const;
export const NOAH_CLIP_LIMIT = 200;
export type NoahClipProvider = 'youtube' | 'link';
export type NoahClip = {
  id: string; provider: NoahClipProvider; videoId: string | null; url: string; title: string;
  startSec: number; endSec: number | null; shelf: string;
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
    steps.push({ clipId: id, title, provider, videoId, url, startSec, endSec: startSec + used, seconds: used });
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
    videoId: url.provider === 'youtube' ? url.videoId : null, startSec: value.startSec, endSec: value.endSec };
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
