/**
 * Eye の段 2（本番へ出す）の決まり。ブラウザとサーバーの両方が読む。DOM・通信・環境変数を使わない（試験: tests/noah-eye-publish.test.mjs）。
 * docs/services/noah-eye.md の 5 章・作業票 304。
 *
 * - 出せるのは、2 章の操作の型だけ。運営者は全部の型（request は「頼み」として残すだけで、画面は変えない）。鍵を持つ人は、文字・並びの 6 つだけ（アイコンは運営者だけ。R-noah-eye-25）。
 * - 文字は eyeCleanText で 1 行にして上限で切る。当てる時は、いつも Text の data に入れる（HTML として読まない）。
 * - 公開の一覧を読む口は、誰が作ったか・どの鍵かを返さない（鍵そのものは、どの口も返さない）。
 */
import { eyeIconValid } from './icons.ts';
import { eyeKeyCut, eyeKeyLock, eyeTextLock } from './noah-parts.ts';
import { EYE_REQUEST_LIMIT, EYE_TEXT_LIMIT, EYE_ALL_DETAILS, eyeAgentIdValid, eyeAgentUnknown, eyeBasePage, eyeCleanText, eyeIsDetail, type EyeOp, type EyeOpType } from './ops.ts';

/** 1 回に出せる操作の数。 */
export const EYE_PUBLISH_BATCH = 50;
/** 書き込みの中身の大きさの上限（バイト）。 */
export const EYE_PUBLISH_BODY_BYTES = 64 * 1024;
/** 鍵 1 つの書き込みの上限: 10 分に 40 件、1 日に 300 件。 */
export const EYE_KEY_RATE = { windowMs: 10 * 60 * 1000, perWindow: 40, perDay: 300 } as const;
/** 鍵の期限（日）。既定 30 日、1〜90 日。 */
export const EYE_KEY_DAYS = { fallback: 30, min: 1, max: 90 } as const;
/** 鍵の名札の長さ。 */
export const EYE_KEY_LABEL_LIMIT = 80;
/** 公開の一覧を読む時に返す数の上限（1 頁あたり。部品と種類ごとに 1 つ。越えたら新しい物を残す）。 */
export const EYE_PUBLISHED_LIMIT = 400;

/** 鍵を持つ人が出せる型（文字・並び）。icon（姿）は運営者だけ（R-noah-eye-25）。request（AI への頼み）も出せない。 */
export const EYE_KEY_TYPES: readonly EyeOpType[] = ['rename', 'describe', 'hide', 'move', 'layout', 'appearance'];
export const EYE_OWNER_TYPES: readonly EyeOpType[] = [...EYE_KEY_TYPES, 'icon', 'request'];
/** 公開中の並びを読む側が受ける型（画面を変えない request のほか全部）。 */
const EYE_LIVE_TYPES: readonly EyeOpType[] = EYE_OWNER_TYPES.filter(type => type !== 'request');

export type EyeAudienceName = 'avokado' | 'salon' | 'guest';
export type EyeKeyMode = 'publish' | 'approval';
/** 段 2 の行の状態。published: 全員に出る。pending: 運営者の承認を待つ（ほかの人には出ない）。withdrawn: 取り下げた。rejected: 承認しなかった。request: 頼みとして残しただけ。 */
export type EyeRowState = 'published' | 'pending' | 'withdrawn' | 'rejected' | 'request';
/** この人の立場。none は今までと同じ（このブラウザだけ）。 */
export type EyeRole = 'none' | 'owner' | 'key-publish' | 'key-approval';
/** 鍵が使えない理由（立場が none の時だけ）。 */
export type EyeKeyProblem = 'missing' | 'invalid' | 'expired' | 'revoked';

/** 全員に返す、公開中の操作（誰が作ったかは入れない。at はいつも 0 で、作った時刻を出さない。順番は並びの順）。 */
export type EyePublishedOp = Pick<EyeOp, 'id' | 'at' | 'type' | 'key' | 'page' | 'kind' | 'name' | 'src' | 'value'>;
/** 運営者と鍵を持つ人に返す、行の全部（鍵そのものは入れない。鍵の名札と番号だけ）。 */
export type EyeRowView = EyePublishedOp & { before?: string; state: EyeRowState; author: 'owner' | 'key'; keyId: string | null; keyLabel: string | null; clientId: string | null; decidedAt: number | null };
/** 鍵の一覧（運営者だけ）。 */
export type EyeKeyView = { id: string; label: string; audience: EyeAudienceName; mode: EyeKeyMode; createdAt: number; expiresAt: number; revokedAt: number | null; lastUsedAt: number | null; changes: number };
/** 公開中の数（運営者だけ）: 全部の数・いちばん多い頁に出る数・1 頁の上限。 */
export type EyeLiveCount = { total: number; fullest: number; limit: number };
/** Noah の全体で、今つながっている Agent（運営者だけ。だれがつないだかは入れない）。 */
export type EyeConnectedAgent = { id: string; name: string; people: number; lastRunAt: number | null };
export type EyeConnectedAgents = { total: number; agents: EyeConnectedAgent[] };
/** 帯の「ページ」に足す「運営」の頁 1 つ。運営者への答えにだけ入る（W-noah-eye-3・R-noah-eye-19）。open は、本番で開ける頁か。 */
export type EyeOperatorEntry = { href: string; ja: string; en: string; open: boolean };
/** 自分の立場を聞いた答え。 */
export type EyeStatus = { open: boolean; role: EyeRole; name?: string | null; ownerScope?: string; keyProblem?: EyeKeyProblem; key?: { label: string; mode: EyeKeyMode; audience: EyeAudienceName; expiresAt: number }; pages?: EyeOperatorEntry[] };

/** 出す時に送る 1 件（ブラウザの操作から、id と at を除き、ブラウザの番号 clientId を足した物）。 */
export type EyePublishInput = { clientId: string; type: EyeOpType; key: string; page: string; kind: string; name: string; src: string; value?: string; before?: string };

const PAGE = /^(?:\*|\/noah(?:\/[A-Za-z0-9._~%:@!$&'()*+,;=\-[\]]+)*)$/;
/**
 * 頁の名前（操作の頁）として受けてよいか。`*` か、/noah で始まる 200 字までの住所（? は入れない）。
 * # を受けるのは、Agent の詳細の頁の、番号の前だけ（R-noah-eye-20）。番号の無い詳細の頁は、読む時は受け、公開（eyePublishInput）では断る。
 */
export function eyePageValid(page: unknown): page is string {
  if (typeof page !== 'string' || page.length > 200 || page === EYE_ALL_DETAILS) return page === EYE_ALL_DETAILS;
  const base = eyeBasePage(page);
  return PAGE.test(base) && (base === page || (eyeIsDetail(page) && eyeAgentIdValid(page.slice(base.length + 1))));
}
/** Agent の詳細の、名前と説明の鍵（題名と説明の部品）。文字の変更は、カードと同じ鍵に直す。 */
const AGENT_WORDS: Partial<Record<EyeOpType, RegExp>> = { rename: /^[^|]*\|title\|/, describe: /^[^|]*\|summary\|/ };
/**
 * 頁の文字を、モデルに渡す事（ask）と公開（publish）に使ってよいか。運営の頁（/noah/review とその下）は、どちらにも出さない。
 * サーバーとブラウザの両方が、この 1 つで決める。書き方を変えた住所（%72eview・大文字・後ろの ?…）も同じに扱う。
 */
export function eyePageShareable(page: string): boolean {
  let path: string;
  try { path = decodeURIComponent(page.split(/[?#]/)[0]); } catch { return false; }
  return !/^(?:\/eye)?\/noah\/review(?:\/|$)/i.test(path.replace(/\/+/g, '/'));
}
/** 制御文字（0〜31 と 127）を含むか。 */
export const eyeHasControl = (value: string) => Array.from(value).some(ch => { const code = ch.charCodeAt(0); return code < 32 || code === 127; });
const plain = (value: unknown, limit: number) => typeof value === 'string' && value.length <= limit && !eyeHasControl(value);

/** 全員の画面へ出せない部品を断る時の、理由の頭（後ろに種類が付く。例: `locked:price`）。入口は、これを 403 にする（R-noah-eye-18）。 */
export const EYE_LOCKED = 'locked:';
/** 言葉の頼み（lib/eye/ask.ts）が、返事の形を確かめる時だけ使う仮の鍵。公開（eyeWrite）では、断る。 */
const ASK_KEY = 'part';
/** 元の文字（before）を残す長さの上限。 */
const EYE_BEFORE_LIMIT = 2000;
/**
 * その操作を、全員の画面へ出せない理由（出せる時は null）。鍵の表（eyeKeyLock）で決める。
 * 名前と元の文字は、鍵に入り切らない長い文字のために見る。断る理由を足すだけで、これで通る事は無い。
 * whole は、公開と承認の時（公開中の行を読む時は、元の文字が無いので付けない）。長い文字を変えるには、元の全文（before）が要る。
 * 全文は、鍵の文字で始まり、上限で切れていない物だけを受ける。偽の続きはここでは分からないので、当てる側が本物の全文でもう一度見る（eyeTargetLock）。
 */
export function eyeOpLock(op: { type: EyeOpType; key: string; name?: string; before?: string }, whole = false): string | null {
  const lock = eyeKeyLock(op.key, op.type);
  if (lock || op.type === 'request' || !/^[^|]*\|(?:g:(?:heading|text|link|button)|link|button)\|/.test(op.key)) return lock;
  const press = /^[^|]*\|g:(?:link|button)\|/.test(op.key), before = eyeCleanText(op.before ?? '', EYE_BEFORE_LIMIT), cut = eyeKeyCut(op.key);
  const found = eyeTextLock(before, press) ?? eyeTextLock(op.name ?? '', press);
  if (found) return found;
  return whole && cut !== null && (op.type === 'rename' || op.type === 'describe') && (!before.startsWith(cut.trim()) || before.length >= EYE_BEFORE_LIMIT) ? 'unknown' : null;
}

/**
 * 送られた 1 件を確かめて、保存する形に整える。合わない時は、理由の短い言葉を返す。
 * allowed は、その人が出せる型（運営者は EYE_OWNER_TYPES、鍵を持つ人は EYE_KEY_TYPES）。
 */
export function eyePublishInput(value: unknown, allowed: readonly EyeOpType[]): EyePublishInput | string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'shape';
  const v = value as Record<string, unknown>;
  for (const name of Object.keys(v)) if (!['clientId', 'type', 'key', 'page', 'kind', 'name', 'src', 'value', 'before', 'id', 'at'].includes(name)) return 'field';
  if (!allowed.includes(v.type as EyeOpType)) return 'type';
  const type = v.type as EyeOpType;
  if (typeof v.clientId !== 'string' || !/^[A-Za-z0-9-]{1,80}$/.test(v.clientId)) return 'clientId';
  if (typeof v.key !== 'string' || !v.key || !plain(v.key, 400)) return 'key';
  if (!eyePageValid(v.page) || !eyePageShareable(v.page)) return 'page';
  if (!plain(v.kind, 40) || !/^[a-z]{1,40}$/.test(v.kind as string)) return 'kind';
  if (!plain(v.name, 400) || !plain(v.src, 300)) return 'name';
  if (v.before !== undefined && !(typeof v.before === 'string' && v.before.length <= 2000)) return 'before';
  if (v.value !== undefined && typeof v.value !== 'string') return 'value';
  const raw = typeof v.value === 'string' ? v.value : undefined;
  let clean: string | undefined;
  switch (type) {
    case 'rename': case 'describe': clean = eyeCleanText(raw ?? '', EYE_TEXT_LIMIT); if (!clean || (raw ?? '').length > EYE_TEXT_LIMIT * 4) return 'value'; break;
    case 'request': clean = eyeCleanText(raw ?? '', EYE_REQUEST_LIMIT); if (!clean || (raw ?? '').length > EYE_REQUEST_LIMIT * 4) return 'value'; break;
    case 'move': if (raw !== 'front' && raw !== 'end') return 'value'; clean = raw; break;
    case 'layout': if (!/^[0-6]$/.test(raw ?? '')) return 'value'; clean = raw; break;
    case 'appearance': if (raw !== 'light' && raw !== 'dark') return 'value'; clean = raw; if (v.page !== '*' || v.key !== 'page') return 'page'; break;
    case 'icon': if (!eyeIconValid(raw)) return 'value'; clean = raw; if (v.page !== '*' || !/^card:./.test(v.key as string)) return 'key'; break;
    case 'hide': clean = undefined; break;
  }
  if (type !== 'appearance' && v.key === 'page') return 'key';
  const lock = v.key === ASK_KEY ? null : eyeOpLock({ type, key: v.key as string, name: v.name as string, before: v.before as string | undefined });
  if (lock) return EYE_LOCKED + lock;
  // Agent の詳細（R-noah-eye-20）: 番号の無い頁の名前は断る。鍵の中の頁と、頁の名前が違う物も断る（1 つの Agent の変更を、ほかの頁の名前で出せないように）。
  let key = v.key as string, page = v.page as string;
  const scope = key.includes('|') ? key.split('|')[0] : '';
  if (eyeAgentUnknown(page) || eyeAgentUnknown(scope)) return 'agent';
  if ((eyeIsDetail(page) || eyeIsDetail(scope)) && scope !== page) return 'page';
  if (eyeIsDetail(page) && AGENT_WORDS[type]?.test(key)) {
    // 名前と説明は Agent ごとの物なので、「全部の詳細」では変えられない。
    if (page === EYE_ALL_DETAILS) return 'key';
    key = 'card:' + page.slice(eyeBasePage(page).length + 1); page = '*';
  }
  return {
    clientId: v.clientId, type, key, page, kind: v.kind as string,
    name: eyeCleanText(v.name as string, 400), src: eyeCleanText(v.src as string, 300),
    ...(clean !== undefined ? { value: clean } : {}),
    ...(typeof v.before === 'string' ? { before: eyeCleanText(v.before, 2000) } : {}),
  };
}

/** 書き込みの頼みの全体を確かめる。合わない時は理由を返す。 */
export type EyeWrite =
  | { action: 'publish'; ops: EyePublishInput[] }
  | { action: 'withdraw'; ids: string[] }
  | { action: 'withdrawKey'; keyId: string }
  | { action: 'approve' | 'reject'; ids: string[] }
  | { action: 'createKey'; label: string; audience: EyeAudienceName; mode: EyeKeyMode; days: number }
  | { action: 'revokeKey'; keyId: string };
const ROW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const eyeRowId = (value: unknown): value is string => typeof value === 'string' && ROW_ID.test(value);
const ids = (value: unknown) => Array.isArray(value) && value.length >= 1 && value.length <= EYE_PUBLISH_BATCH && value.every(eyeRowId) ? [...new Set(value as string[])] : null;
export function eyeWrite(body: unknown, allowed: readonly EyeOpType[]): EyeWrite | string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'shape';
  const b = body as Record<string, unknown>;
  switch (b.action) {
    case 'publish': {
      if (!Array.isArray(b.ops) || !b.ops.length || b.ops.length > EYE_PUBLISH_BATCH) return 'ops';
      const out: EyePublishInput[] = [];
      for (const item of b.ops) { const op = eyePublishInput(item, allowed); if (typeof op === 'string') return op; if (op.key === ASK_KEY && op.type !== 'request') return EYE_LOCKED + 'unknown'; const lock = eyeOpLock(op, true); if (lock) return EYE_LOCKED + lock; out.push(op); }
      return { action: 'publish', ops: out };
    }
    case 'withdraw': case 'approve': case 'reject': { const list = ids(b.ids); return list ? { action: b.action, ids: list } : 'ids'; }
    case 'withdrawKey': case 'revokeKey': return eyeRowId(b.keyId) ? { action: b.action, keyId: b.keyId } : 'keyId';
    case 'createKey': {
      const label = typeof b.label === 'string' ? eyeCleanText(b.label, EYE_KEY_LABEL_LIMIT) : '';
      if (!label) return 'label';
      if (b.audience !== 'avokado' && b.audience !== 'salon' && b.audience !== 'guest') return 'audience';
      if (b.mode !== 'publish' && b.mode !== 'approval') return 'mode';
      const days = b.days === undefined ? EYE_KEY_DAYS.fallback : Number(b.days);
      if (!Number.isInteger(days) || days < EYE_KEY_DAYS.min || days > EYE_KEY_DAYS.max) return 'days';
      return { action: 'createKey', label, audience: b.audience, mode: b.mode, days };
    }
    default: return 'action';
  }
}

/** 公開の一覧を読む口の答えを確かめる（ブラウザ側。壊れた行は捨てる）。 */
export function eyePublishedFrom(body: unknown): EyePublishedOp[] {
  const list = body && typeof body === 'object' && Array.isArray((body as { ops?: unknown }).ops) ? (body as { ops: unknown[] }).ops : [];
  const out: EyePublishedOp[] = [];
  for (const item of list.slice(0, EYE_PUBLISHED_LIMIT)) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Record<string, unknown>;
    if (!eyeRowId(v.id) || typeof v.at !== 'number') continue;
    const checked = eyePublishInput({ clientId: 'x', type: v.type, key: v.key, page: v.page, kind: v.kind, name: v.name, src: v.src, value: v.value }, EYE_LIVE_TYPES);
    if (typeof checked === 'string') continue;
    out.push({ id: v.id, at: v.at, type: checked.type, key: checked.key, page: checked.page, kind: checked.kind, name: checked.name, src: checked.src, ...(checked.value !== undefined ? { value: checked.value } : {}) });
  }
  return out;
}

/** 鍵の文字を作る（32 バイトの乱数。ek1. と base64url）。 */
export function eyeNewKey(random: (bytes: Uint8Array) => Uint8Array = bytes => crypto.getRandomValues(bytes)): string {
  const bytes = random(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return 'ek1.' + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** 鍵の指紋（SHA-256 の 16 進）。表に残すのはこれだけ。 */
export async function eyeKeyHash(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('noah-eye-key-v1\0' + key));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
