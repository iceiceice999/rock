/**
 * Eye の段 2 の入口 /api/noah/eye（作業票 304・docs/services/noah-eye.md の 5 章）。
 *
 * 読む口（誰でも）: GET ?path=/eye（住所そのもの）か ?page=/noah … その頁に公開中の操作だけ。&agent=<画面の印から読んだ Agent の番号> がある時は、番号の付いた頁の物を、その Agent の分だけにする。誰が作ったか・どの鍵かは返さない。ブラウザが 30 秒まで持ってよい。
 * 立場を聞く口: GET ?who=1 … 運営者・鍵を持つ人・どちらでもない（理由つき）。運営者には全部の行と鍵の一覧と運営の頁の一覧、鍵を持つ人にはその鍵の行だけ。
 * つながっている Agent: GET ?agents=1 … 運営者だけ（鍵の人も、ほかの人も、確かめに失敗した時も 403。数も日付も返さない）。名前・つないだ人の数・最後に動いた時刻。だれがつないだかは返さない。
 * データの台帳: GET ?data=1 … 運営者だけ（R-noah-eye-14）。鍵を持つ人も、ほかの人も 404。
 * 書く口: POST … 運営者（今ある運営者の確かめ。lib/noah-operator.ts）か、使える鍵を見出し X-Noah-Eye-Key で送った人だけ。
 *   同じ Noah から（Origin が同じ・Sec-Fetch-Site が cross-site でない）・JSON だけ・64KiB まで。運営者は OWNER_SCOPE_HEADER も合う事。
 *   全員の画面へ出せない部品（値段・同意・つなぐボタンなど。R-noah-eye-18）は、運営者でも鍵の人でも 403。1 件でも入っていれば、1 行も足さない。
 *   鍵を持つ人は文字・並びの 6 つの型だけ（アイコンは運営者だけ。1 件でも入っていれば 403 で、1 行も足さない）、書き込みの上限つき、自分の鍵の行だけ取り下げられる。
 *   Agent の詳細の変更は、頁の名前に Agent の番号が要る。無い物は 400（field: agent）。全部の詳細に効く物は、運営者だけ（鍵の人は 403）。R-noah-eye-20。
 * 閉じている時（open: false）は、GET が { open: false, ops: [] }、POST が 404。D1 にも本人の確かめにも触らない。
 * 鍵そのものは、作った時の答えで 1 回だけ返す。ほかのどの答えにも入れない。記録（console）にも出さない。
 */
import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { EYE_KEY_HEADER, EYE_KEY_PATTERN, EYE_PATH, EYE_PREVIEW_PATH } from './eye/flag.ts';
import {
  EYE_KEY_RATE, EYE_KEY_TYPES, EYE_LOCKED, EYE_OWNER_TYPES, EYE_PUBLISH_BODY_BYTES, eyeKeyHash, eyeNewKey, eyeOpLock, eyePageValid, eyeWrite,
  type EyeKeyProblem, type EyeRowState, type EyeStatus,
} from './eye/publish.ts';
import type { EyeActor, EyeKeyRow, NoahEyeStore } from './noah-eye-store.ts';
import { eyePageOf } from './eye/noah-parts.ts';
import { EYE_ALL_DETAILS, eyeAgentUnknown } from './eye/ops.ts';
import { eyeOperatorEntries } from './eye/operator-pages.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { eyeAskInput, eyeAskKeyLock } from './eye/ask.ts';
import type { NoahEyeAsk } from './noah-eye-ask.ts';
import type { NoahDataView } from './noah-data-inventory.ts';

const DAY = 24 * 60 * 60 * 1000;
export type NoahEyeOwner = { owner: string; name: string | null };
export type NoahEyeServiceDeps = {
  /** NOAH_EYE_PUBLISH === 'on' で、D1 がある時だけ真。偽なら D1 にも本人の確かめにも触らない。 */
  open: boolean;
  /** 運営者なら本人と表示名、そうでなければ null（今ある確かめ方。lib/noah-operator.ts）。例外を出さない事。 */
  owner: (request: Request) => Promise<NoahEyeOwner | null>;
  store: NoahEyeStore;
  /** 読めない頼みをモデルに読ませる口（W-noah-eye-4）。無い時は、ask は 503 で、画面は決まった読み方だけで動く。 */
  ask?: NoahEyeAsk;
  /** 「データ」の欄の行（lib/noah-data-inventory.ts）。運営者と確かめた後にだけ呼ぶ。 */
  data?: () => Promise<NoahDataView[]>;
  now?: () => number;
  uuid?: () => string;
  newKey?: () => string;
};

const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Authorization, X-Noah-Eye-Key' };
const PUBLIC = { 'Cache-Control': 'public, max-age=30', 'X-Content-Type-Options': 'nosniff' };
const json = (value: unknown, status = 200, headers: Record<string, string> = PRIVATE) => Response.json(value, { status, headers });
const fail = (message: string, status = 400): never => { throw new NoahAgentError(message, status); };

export function closedNoahEye() {
  return {
    open: false as const,
    handle: async (request: Request) => (request.method === 'GET' ? json({ open: false, ops: [] }, 200, PUBLIC) : json({ error: 'not_found' }, 404)),
  };
}

/** 鍵の文字から、使える鍵か・使えない理由を決める（期限・取り消し）。鍵の文字は外へ出さない。 */
async function keyOf(store: NoahEyeStore, raw: string | null, now: number): Promise<{ key: EyeKeyRow } | { problem: EyeKeyProblem } | null> {
  if (raw === null || raw === '') return null;
  if (!EYE_KEY_PATTERN.test(raw)) return { problem: 'invalid' };
  const key = await store.keyByHash(await eyeKeyHash(raw));
  if (!key) return { problem: 'invalid' };
  if (key.revokedAt !== null) return { problem: 'revoked' };
  if (key.expiresAt <= now) return { problem: 'expired' };
  return { key };
}

export function createNoahEyeService(deps: NoahEyeServiceDeps) {
  if (!deps.open) return closedNoahEye();
  const { store } = deps;
  const now = deps.now ?? Date.now;
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const newKey = deps.newKey ?? (() => eyeNewKey());

  async function get(request: Request, url: URL): Promise<Response> {
    if (url.searchParams.has('page') || url.searchParams.has('path')) {
      // path は、ブラウザの住所そのもの（/eye・/aries などの短い住所も）。操作の頁に直してから読む。
      const path = url.searchParams.get('path');
      const page = path !== null ? (/^\/[^?#]{0,300}$/.test(path) ? eyePageOf(path) : null) : url.searchParams.get('page');
      if (!eyePageValid(page) || page === '*') return json({ error: 'page' }, 400);
      return json({ open: true, ops: await store.published(page, url.searchParams.get('agent')) }, 200, PUBLIC);
    }
    if (url.searchParams.get('agents') === '1') return await deps.owner(request).catch(() => null) ? json(await store.connectedAgents()) : json({ error: 'forbidden' }, 403);
    if (url.searchParams.get('data') === '1') return deps.data && await deps.owner(request) ? json({ rows: await deps.data() }) : json({ error: 'not_found' }, 404);
    if (url.searchParams.get('who') !== '1') return json({ error: 'not_found' }, 404);
    const at = now();
    const owner = await deps.owner(request);
    if (owner) {
      const status: EyeStatus = { open: true, role: 'owner', name: owner.name, ownerScope: await ownerScopeFor(owner.owner), pages: eyeOperatorEntries() };
      return json({ ...status, ...(deps.ask ? { ask: true } : {}), rows: await store.rows(null), keys: await store.listKeys(), live: await store.liveCount() });
    }
    const found = await keyOf(store, request.headers.get(EYE_KEY_HEADER), at);
    if (found && 'key' in found) {
      const { key } = found;
      const status: EyeStatus = { open: true, role: key.mode === 'publish' ? 'key-publish' : 'key-approval', key: { label: key.label, mode: key.mode, audience: key.audience, expiresAt: key.expiresAt } };
      return json({ ...status, ...(deps.ask ? { ask: true } : {}), rows: await store.rows(key.id) });
    }
    const status: EyeStatus = { open: true, role: 'none', ...(found ? { keyProblem: found.problem } : {}) };
    return json(status);
  }

  async function post(request: Request, url: URL): Promise<Response> {
    if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') fail('同じNoahから操作してください。', 403);
    if (!request.headers.get('content-type')?.startsWith('application/json')) fail('JSONで操作してください。', 415);
    const at = now();
    // 誰か: 運営者（アカウントの確かめ＋OWNER_SCOPE_HEADER）。でなければ、使える鍵。どちらでもなければ断る。
    const owner = await deps.owner(request);
    let actor: EyeActor, key: EyeKeyRow | null = null;
    if (owner) {
      if (request.headers.get(OWNER_SCOPE_HEADER) !== await ownerScopeFor(owner.owner)) fail('アカウントが変わりました。', 409);
      actor = { author: 'owner', ownerId: owner.owner };
    } else {
      const found = await keyOf(store, request.headers.get(EYE_KEY_HEADER), at);
      if (!found || !('key' in found)) return json({ error: 'forbidden', ...(found ? { keyProblem: found.problem } : {}) }, 403);
      key = found.key;
      actor = { author: 'key', keyId: key.id };
    }
    let body: unknown;
    try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, EYE_PUBLISH_BODY_BYTES))); }
    catch (error) { if (error instanceof NoahAgentError) throw error; fail('JSONを確認してください。'); }
    // 言葉の頼みを読む（W-noah-eye-4）。返すのは変更の案だけ。ここでは、どの行も書かない・公開しない。
    if (body && typeof body === 'object' && (body as { action?: unknown }).action === 'ask') {
      const wanted = eyeAskInput(body as Record<string, unknown>);
      if (typeof wanted === 'string') return json({ error: 'invalid', field: wanted }, 400);
      // 出せない部品への頼み（R-noah-eye-18）は、数えず、モデルへも送らずに断る。
      const locked = eyeAskKeyLock(wanted.key);
      if (locked) return json({ error: 'locked', field: locked }, 403);
      if (!deps.ask) return json({ error: 'ask-unavailable' }, 503);
      const answer = await deps.ask(wanted, owner ? owner.owner : 'key:' + key!.id, at);
      if (!answer.ok) return answer.reason === 'down' ? json({ error: 'ask-unavailable' }, 503) : json({ error: 'ask-' + answer.reason }, 429);
      // 節を隠す案のように、頼みは読めても、その変更だけが出せない時。
      const lock = answer.change && eyeAskKeyLock(wanted.key, answer.change.type);
      return lock ? json({ error: 'locked', field: lock }, 403) : json({ ok: true, change: answer.change });
    }
    // アイコン（みんなに見える姿）を決められるのは、運営者だけ（R-noah-eye-25）。承認待ちとしても残さない。
    const sent = key ? (body as { action?: unknown; ops?: unknown } | null) : null;
    if (sent?.action === 'publish' && Array.isArray(sent.ops) && sent.ops.some(op => (op as { type?: unknown } | null)?.type === 'icon')) return json({ error: 'forbidden', field: 'icon' }, 403);
    const input = eyeWrite(body, key ? EYE_KEY_TYPES : EYE_OWNER_TYPES);
    if (typeof input === 'string') return input.startsWith(EYE_LOCKED) ? json({ error: 'locked', field: input.slice(EYE_LOCKED.length) }, 403) : json({ error: 'invalid', field: input }, 400);
    const by = owner ? owner.owner : 'key:' + key!.id;

    if (key) {
      if (input.action !== 'publish' && input.action !== 'withdraw') return json({ error: 'forbidden' }, 403);
      // 「全部の Agent の詳細」に効く変更は、運営者だけ（R-noah-eye-20）。1 件でも入っていれば、1 行も足さない。
      if (input.action === 'publish' && input.ops.some(op => op.page === EYE_ALL_DETAILS)) return json({ error: 'forbidden', field: 'all-details' }, 403);
      await store.touchKey(key.id, at);
    }
    switch (input.action) {
      case 'publish': {
        const state = (type: string): EyeRowState => type === 'request' ? 'request' : key?.mode === 'approval' ? 'pending' : 'published';
        const result = await store.insertOps(actor, input.ops.map(op => ({ ...op, id: uuid(), state: state(op.type) })), at, key ? EYE_KEY_RATE : null);
        // 上限は、足す文そのものが数えて守る（同時に送っても越えない）。越える時は、1 行も足していない。
        if (result.refused) return json({ error: 'rate', retryAfterMs: EYE_KEY_RATE.windowMs }, 429);
        return json({ ok: true, inserted: result.inserted, rows: result.rows, ...(result.iconsRefused ? { iconsRefused: result.iconsRefused } : {}) });
      }
      case 'withdraw': {
        const changed = await store.setState(input.ids, key ? ['published', 'pending'] : ['published', 'pending', 'request'], 'withdrawn', by, at, key ? key.id : null);
        return json({ ok: true, changed });
      }
      case 'approve': {
        // 承認も、全員の画面へ出す操作。前から待っていた行も、同じ表で見る。運営者の一覧に出ない行は、中身を見られないので承認しない（黙って終わらず、404 で知らせる。1 行も変えない）。
        const wanted = new Set(input.ids), found = (await store.rows(null)).filter(row => wanted.has(row.id));
        if (found.length < wanted.size) return json({ error: 'not-found' }, 404);
        for (const row of found) { const lock = eyeOpLock(row, true); if (lock) return json({ error: 'locked', field: lock }, 403); }
        // どの Agent か分からない、前の形の行は、承認しても出せない（R-noah-eye-20）。
        if (found.some(row => eyeAgentUnknown(row.page))) return json({ error: 'invalid', field: 'agent' }, 400);
        return json({ ok: true, changed: await store.setState(found.map(row => row.id), ['pending'], 'published', by, at) });
      }
      case 'reject': return json({ ok: true, changed: await store.setState(input.ids, ['pending'], 'rejected', by, at) });
      case 'withdrawKey': return json({ ok: true, changed: await store.withdrawKey(input.keyId, by, at) });
      case 'revokeKey': return json({ ok: true, changed: (await store.revokeKey(input.keyId, by, at)) ? 1 : 0 });
      case 'createKey': {
        const value = newKey(), id = uuid();
        const row: EyeKeyRow & { keyHash: string } = { id, keyHash: await eyeKeyHash(value), label: input.label, audience: input.audience, mode: input.mode, createdBy: owner!.owner, createdAt: at, expiresAt: at + input.days * DAY, revokedAt: null, lastUsedAt: null };
        await store.insertKey(row);
        // /eye?for=avokado|salon はメニューで、門（EyeGate）が無い。その 2 つは、門のある /eye/preview を渡す。
        const path = input.audience === 'guest' ? EYE_PATH : EYE_PREVIEW_PATH;
        // 鍵の文字を返すのは、この 1 回だけ。表には指紋だけが残る。
        return json({ ok: true, key: value, link: `${path}?for=${input.audience}&key=${value}`, view: { id, label: row.label, audience: row.audience, mode: row.mode, createdAt: at, expiresAt: row.expiresAt, revokedAt: null, lastUsedAt: null, changes: 0 } });
      }
    }
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (request.method === 'GET') return await get(request, url);
      if (request.method === 'POST') return await post(request, url);
      return json({ error: 'method' }, 405);
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message, ...('code' in error && typeof error.code === 'string' ? { code: error.code } : {}) }, error.status);
      return json({ error: 'unavailable' }, 503);
    }
  }
  return { open: true as const, handle };
}
export type NoahEyeService = ReturnType<typeof closedNoahEye> | ReturnType<typeof createNoahEyeService>;
