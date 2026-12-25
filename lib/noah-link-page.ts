/**
 * リンクのページ（SNS のプロフィールに貼る 1 枚。`/u/<名前>`）の決まり。通信も保存もしない式だけ。
 * 設計: docs/services/noah-link-page.md。作業票: codex/tasks/233-noah-link-page.md の手順 1。
 */
import type { NoahProfileLink } from './noah-profile-links.ts';
import type { ProfileAgent } from './noah-profile-agent-view.ts';

/** 名前は 3〜30 字。英小文字・数字・`_`。最初の 1 字は英小文字（設計書 3 章）。 */
export const NOAH_LINK_HANDLE_MIN = 3;
export const NOAH_LINK_HANDLE_MAX = 30;
export const NOAH_LINK_BIO_LIMIT = 80;
/** 自分の Agent と足した Agent を合わせて、ページに出すのは 12 個まで。足せるのも 12 個まで。 */
export const NOAH_LINK_AGENT_LIMIT = 12;
export const NOAH_LINK_PINNED_LIMIT = 12;
/** 名前を変えた・手放した後、前の名前をだれも取れない日数（なりすましを防ぐ）。 */
export const NOAH_LINK_HANDLE_HOLD_MS = 30 * 24 * 60 * 60 * 1000;
const PACKAGE_KEY_LIMIT = 256;

/**
 * 使えない名前。Noah・運営・公式と紛らわしい名前（設計書 3 章）と、`app/` の直下のフォルダーの名前（URL の道と紛らわしい）。
 * `app/` にフォルダーを足したら、ここにも足す（試験が `app/` を読んで確かめる）。
 */
export const NOAH_LINK_HANDLE_RESERVED: ReadonlySet<string> = new Set([
  // 設計書 3 章
  'noah', 'eve', 'eye', 'avoado', 'avokado', 'admin', 'official', 'support', 'help', 'api', 'www', 'u', 'login', 'settings', 'terms', 'privacy',
  // 運営・公式と紛らわしい名前
  'administrator', 'root', 'system', 'staff', 'team', 'noah_official', 'noah_support', 'avokado_official', 'security', 'safety',
  'logout', 'signin', 'signup', 'register', 'account', 'accounts', 'billing', 'payment', 'payments', 'contact', 'about', 'legal',
  'mii', 'sky', 'rockstar', 'rockstaros', 'jev', 'amc', 'spider', 'broker', 'wallet',
  // app/ の直下のフォルダー（2026-12-11 の時点）
  'account', 'activity', 'add', 'amc', 'api', 'avocado_mini', 'campus', 'chat', 'coconala_team', 'connect', 'csv', 'fitness', 'fund',
  'income', 'install', 'market', 'noah', 'os', 'princeton', 'rockstaros', 'settings', 'sky', 'studio', 't', 'tools', 'wallet', 'work', 'zema',
]);

export type NoahLinkHandleError = 'short' | 'long' | 'chars' | 'first' | 'reserved';

/** 字の数（コードポイントで数える。「80 字まで」の数え方）。 */
export function noahLinkTextLength(text: string) {
  return Array.from(text).length;
}

/** 名前を確かめる。前後の空白を取り、小文字にする。合えば名前を、合わなければ理由を返す。 */
export function parseNoahLinkHandle(input: unknown): string | { error: NoahLinkHandleError } {
  if (typeof input !== 'string') return { error: 'chars' };
  const handle = input.trim().toLowerCase();
  const length = noahLinkTextLength(handle);
  if (length < NOAH_LINK_HANDLE_MIN) return { error: 'short' };
  if (length > NOAH_LINK_HANDLE_MAX) return { error: 'long' };
  if (!/^[a-z]/.test(handle)) return { error: 'first' };
  if (!/^[a-z][a-z0-9_]*$/.test(handle)) return { error: 'chars' };
  if (NOAH_LINK_HANDLE_RESERVED.has(handle)) return { error: 'reserved' };
  return handle;
}

export type NoahLinkPageOrder = 'agents-first' | 'links-first';
export type NoahLinkPageSettings = { bio: string; order: NoahLinkPageOrder; pinned: string[]; indexable: boolean };
export const NOAH_LINK_PAGE_DEFAULTS: NoahLinkPageSettings = Object.freeze({ bio: '', order: 'agents-first', pinned: [], indexable: false }) as NoahLinkPageSettings;

// 制御文字（改行を含む）と、文の向きを変える見えない字は断る（ひとことを 1 行に保ち、表示を偽れないようにする）。
const UNSAFE_TEXT = /[\p{Cc}‎‏‪-‮⁦-⁩]/u;

/** 保存した設定を確かめて返す。形が違う物は null。 */
export function noahLinkPageSettings(value: unknown): NoahLinkPageSettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some(key => !['bio', 'order', 'pinned', 'indexable'].includes(key))) return null;
  const { bio, order, pinned, indexable } = record;
  if (typeof bio !== 'string' || noahLinkTextLength(bio) > NOAH_LINK_BIO_LIMIT || UNSAFE_TEXT.test(bio)) return null;
  if (order !== 'agents-first' && order !== 'links-first') return null;
  if (typeof indexable !== 'boolean') return null;
  if (!Array.isArray(pinned) || pinned.length > NOAH_LINK_PINNED_LIMIT) return null;
  if (pinned.some(key => typeof key !== 'string' || !key || key.length > PACKAGE_KEY_LIMIT || key.trim() !== key || UNSAFE_TEXT.test(key))) return null;
  if (new Set(pinned).size !== pinned.length) return null;
  return { bio: bio.trim(), order, pinned: [...pinned] as string[], indexable };
}

export type NoahLinkPageItem =
  | { type: 'agent'; key: `agent:${string}`; agent: ProfileAgent }
  | { type: 'link'; key: `link:${number}`; index: number; link: NoahProfileLink };

/**
 * ページに出す順の一覧。Agent は自分の物が先、足した物が後で、合わせて 12 個まで。同じ id は 1 回だけ。
 * key（`agent:<id>`・`link:<順番>`）は、押された数を数える時の名前と同じ。
 */
export function noahLinkPageItems({ own, pinned, links, order }: {
  own: readonly ProfileAgent[]; pinned: readonly ProfileAgent[]; links: readonly NoahProfileLink[]; order: NoahLinkPageOrder;
}): NoahLinkPageItem[] {
  const seen = new Set<string>();
  const agents: NoahLinkPageItem[] = [];
  for (const agent of [...own, ...pinned]) {
    if (agents.length >= NOAH_LINK_AGENT_LIMIT) break;
    if (seen.has(agent.id)) continue;
    seen.add(agent.id);
    agents.push({ type: 'agent', key: `agent:${agent.id}`, agent });
  }
  const shown: NoahLinkPageItem[] = links.map((link, index) => ({ type: 'link', key: `link:${index}`, index, link }));
  return order === 'links-first' ? [...shown, ...agents] : [...agents, ...shown];
}

export type NoahLinkService = 'instagram' | 'x' | 'youtube' | 'tiktok' | 'threads' | 'line' | 'note' | 'shop' | 'other';
const SERVICE_HOSTS: ReadonlyArray<[NoahLinkService, readonly string[]]> = [
  ['instagram', ['instagram.com']],
  ['x', ['x.com', 'twitter.com']],
  ['youtube', ['youtube.com', 'youtu.be']],
  ['tiktok', ['tiktok.com']],
  ['threads', ['threads.net', 'threads.com']],
  ['line', ['line.me', 'lin.ee']],
  ['note', ['note.com']],
  ['shop', ['base.shop', 'thebase.in', 'stores.jp', 'booth.pm', 'myshopify.com']],
];

/** リンクの行き先の会社。ホスト名（`www.`・`m.` を取った後）が、その会社の名前か、その下の名前の時だけ。 */
export function noahLinkService(url: string): NoahLinkService {
  let host: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return 'other';
    host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  } catch { return 'other'; }
  host = host.replace(/^(?:www|m)\./, '');
  for (const [service, domains] of SERVICE_HOSTS)
    if (domains.some(domain => host === domain || host.endsWith(`.${domain}`))) return service;
  return 'other';
}

/**
 * ページから Agent の詳細へ行く時に付ける `via` の値。
 * `/noah?via=` は、もう「試行の札」（components/noah-trial-entry.tsx。英小文字・数字・`-` だけ）に使われている。
 * 名前をそのまま入れると、札と同じ形の名前で、見た人が試行の入口へ送られてしまう。`u_` を前に付けて、札の形に決して合わないようにする。
 */
export function noahLinkViaValue(handle: string) {
  return `u_${handle}`;
}

/**
 * `via` の値が、リンクのページの印（`u_<名前>`）なら、名前を返す。試行の札・形の違う物・使えない名前は null。
 * 作る側（noahLinkViaValue）が作る形だけを受ける（大文字・前後の空白は、作られないので受けない）。
 */
export function parseNoahLinkVia(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('u_')) return null;
  const handle = value.slice(2);
  return parseNoahLinkHandle(handle) === handle ? handle : null;
}

/** Noah の中の住所（`/` で始まり、`//` ではない）にだけ `via` を付ける。もうある時は置き換える。外の住所は、そのまま返す。 */
export function noahLinkVia(href: string, handle: string) {
  if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/\\')) return href;
  const base = 'https://noah.invalid';
  let url: URL;
  try { url = new URL(href, base); } catch { return href; }
  if (url.origin !== base) return href;
  url.searchParams.set('via', noahLinkViaValue(handle));
  return `${url.pathname}${url.search}${url.hash}`;
}

const BOT_MARKERS = ['bot', 'crawler', 'spider', 'preview', 'facebookexternalhit', 'slackbot', 'twitterbot', 'line-poker'];
/** 機械（クローラー・リンクの下見）らしい User-Agent。空も機械と見る。 */
export function isLikelyBot(userAgent: string | null | undefined) {
  const value = (userAgent ?? '').trim().toLowerCase();
  return !value || BOT_MARKERS.some(marker => value.includes(marker));
}

/** 数える日の名前（日本時間の YYYY-MM-DD）。 */
export function noahLinkStatsDay(now: number) {
  return new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 数える物の名前。`view`、`agent:<id>`、`link:<順番>`。 */
export function isNoahLinkStatsItem(item: unknown): item is string {
  return typeof item === 'string' && item.length <= 300 && (item === 'view' || /^agent:[^\s]{1,280}$/.test(item) || /^link:(?:[0-9]|1[01])$/.test(item));
}
