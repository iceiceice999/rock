/**
 * こどもの Ark の入口 GET・POST /api/noah/ark（作業票 286。設計: docs/noah/pass-cabin-ark-20261213.md の 8 章）。
 *
 * - 開くのは NOAH_ARK_CHILDREN=on の時だけ。閉じている時、GET は { open: false }、POST は 404（DB に触らない）。
 * - GET: 本人の Ark（1 口）・こどもの一覧・年輪の数。開いた時に、卒業と、足りない年輪をまとめて足す。
 * - POST の action: child.add（呼び名・生まれた年と月・requestId）、child.remove（childId）。
 *   child.handover（18 歳になった子を本人へ渡す合言葉を作る。答えに 1 回だけ出す）、handover.receive（合言葉で受け取る。本人のアカウントで、eSIM は要らない）。
 * - 登録できるのは eSIM の人（親）だけ。こども本人のアカウントは作らない。こどもは何も操作しない。
 * - 書き込みの検査は、定期便の入口と同じ（同じ Origin・本人の印・JSON・本文 4 KiB まで）。
 * - 呼び名は、記録（ログ）に書かない。この入口は console に何も出さない。
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { NOAH_ARK_LIMITS, noahArkAge, noahArkBirthMonth, noahArkCanHandOver, noahArkLabel } from './noah-ark.ts';
import { createNoahArkStore, type NoahArkChildRow } from './noah-ark-store.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';

export type NoahArkDependencies = {
  /** 開いている時だけ渡す。閉じている時は null（DB に触らない）。 */
  db: D1Database | null;
  now: () => number;
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  /** eSIM の利用権があるか（lib/esim-cloud-access.ts の listActive）。読めない時は false として扱う。 */
  hasEsim: (owner: string) => Promise<boolean>;
  /** 合言葉のもと（16 バイト）。試験で差し替える。 */
  random?: () => Uint8Array;
};

const HEADERS = { 'Cache-Control': 'no-store, private', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });
const BODY_LIMIT = 4096;
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const CHILD_ID = /^[0-9a-f]{64}$/u;

/** 登録の ID。本人と、画面が 1 回の登録ごとに作る requestId から決める（同じ送り直しは同じ ID。requestId は残さない）。 */
async function childId(owner: string, requestId: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`noah-ark-child\u0000${owner}\u0000${requestId}`));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** 合言葉。128 ビットの乱数を、まぎらわしい字（I・L・O・U）の無い 26 字にする。当てずっぽうでは当たらない長さ。 */
const CODE_LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function handoverCode(bytes: Uint8Array) {
  let bits = 0, held = 0, text = '';
  for (const byte of bytes) {
    held = (held << 8) | byte; bits += 8;
    while (bits >= 5) { bits -= 5; text += CODE_LETTERS[(held >> bits) & 31]; }
    held &= (1 << bits) - 1;
  }
  return text + CODE_LETTERS[(held << (5 - bits)) & 31];
}
/** 打った合言葉をそろえる（小文字・空白・横棒・まぎらわしい字）。形が違えば null。 */
function readHandoverCode(value: unknown) {
  if (typeof value !== 'string' || value.length > 80) return null;
  const text = value.normalize('NFKC').toUpperCase().replace(/[\s\-‐‑–—ー]/gu, '').replace(/[IL]/gu, '1').replace(/O/gu, '0');
  return /^[0-9A-HJKMNP-TV-Z]{26}$/u.test(text) ? text : null;
}
async function handoverDigest(code: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`noah-ark-handover\u0000${code}`));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function childView(row: NoahArkChildRow, now: number) {
  return {
    id: row.id, label: row.label, birthMonth: row.birth_month, age: noahArkAge(row.birth_month, now),
    rings: Number(row.rings), graduated: row.state === 'graduated',
    canHandOver: row.state === 'graduated' && noahArkCanHandOver(row.birth_month, now),
  };
}

export function createNoahArkApi(deps: NoahArkDependencies) {
  const store = createNoahArkStore(deps.db as D1Database);

  async function canRegister(owner: string) {
    try { return await deps.hasEsim(owner); } catch { return false; }
  }

  async function view(owner: string, ownerScope: string, now: number, rows?: NoahArkChildRow[]) {
    const [list, esim, received] = await Promise.all([rows ? Promise.resolve(rows) : store.sync(owner, now), canRegister(owner), 
      // 受け取った記録が読めなくても、こどもの一覧は止めない。
      store.received(owner).catch(() => [])]);
    const children = list.map((row) => childView(row, now));
    const active = children.filter((child) => !child.graduated).length;
    return {
      open: true, signedIn: true, ownerScope,
      // Ark は 1 人に 1 口。
      ark: 1,
      canRegister: esim && active < NOAH_ARK_LIMITS.children,
      esim,
      limit: NOAH_ARK_LIMITS.children,
      children,
      received: received.map((row) => ({ rings: Number(row.rings), receivedAt: Number(row.received_at) })),
    };
  }

  return async (request: Request) => {
    if (!deps.open) return request.method === 'GET' ? json({ open: false }) : json({ error: '見つかりません。' }, 404);
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      let owner: string | null = null;
      try { owner = await deps.authenticate(request); } catch (error) {
        if (!(error instanceof Error && error.message === 'UNAUTHORIZED')) throw error;
      }
      const at = deps.now();
      if (request.method === 'GET') {
        if (!owner) return json({ open: true, signedIn: false });
        return json(await view(owner, await ownerScopeFor(owner), at));
      }
      if (!owner) return json({ error: 'サインインしてください。' }, 401);
      const url = new URL(request.url);
      const ownerScope = await ownerScopeFor(owner);
      if (request.headers.get('origin') !== url.origin) return json({ error: '同じNoahから操作してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで操作してください。' }, 415);
      let bytes: Uint8Array;
      try { bytes = await boundedNoahBody(request, BODY_LIMIT); } catch (error) {
        if (error instanceof NoahAgentError && error.status === 413) return json({ error: '送信内容が大きすぎます（4 KiB まで）。' }, 413);
        throw error;
      }
      const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!input || typeof input !== 'object' || Array.isArray(input)) return json({ error: '入力形式を確認してください。' }, 400);
      const body = input as Record<string, unknown>;
      switch (body.action) {
        case 'child.add': {
          if (typeof body.requestId !== 'string' || !REQUEST_ID.test(body.requestId)) return json({ error: '入力形式を確認してください。' }, 400);
          const label = noahArkLabel(body.label);
          const birthMonth = noahArkBirthMonth(body.birthMonth, at);
          if (!(await canRegister(owner))) return json({ error: 'こどもの登録は、eSIM の人だけができます。' }, 403);
          const id = await childId(owner, body.requestId);
          const result = await store.add({ id, owner, label, birthMonth, now: at });
          if (result === 'full') return json({ error: `1 回線に登録できるこどもは ${NOAH_ARK_LIMITS.children} 人までです。` }, 409);
          return json({ ...(await view(owner, ownerScope, at)), added: result === 'added' });
        }
        case 'child.remove': {
          if (typeof body.childId !== 'string' || !CHILD_ID.test(body.childId)) return json({ error: '入力形式を確認してください。' }, 400);
          const removed = await store.remove(owner, body.childId, at);
          // 2 回目（もう消してある）と、本人のこどもでない時は、何も変えずに今の一覧を返す。
          return json({ ...(await view(owner, ownerScope, at, await store.children(owner))), removed });
        }
        case 'child.handover': {
          if (typeof body.childId !== 'string' || !CHILD_ID.test(body.childId)) return json({ error: '入力形式を確認してください。' }, 400);
          const rows = await store.sync(owner, at), row = rows.find((item) => item.id === body.childId);
          if (!row || row.state !== 'graduated' || !noahArkCanHandOver(row.birth_month, at)) return json({ error: '渡せるのは、18 歳の誕生月の次の月からです。' }, 409);
          const code = handoverCode(deps.random ? deps.random() : crypto.getRandomValues(new Uint8Array(16)));
          const until = at + NOAH_ARK_LIMITS.handoverDays * 24 * 60 * 60 * 1000;
          if (!(await store.offer(owner, row.id, await handoverDigest(code), until))) return json({ error: 'Ark を確認できません。少し待ってから再試行してください。' }, 409);
          return json({ ...(await view(owner, ownerScope, at, rows)), handover: { childId: row.id, code: code.match(/.{1,5}/gu)!.join('-'), until } });
        }
        case 'handover.receive': {
          const code = readHandoverCode(body.code);
          // 形が違う・期限切れ・使った後・自分のこどもは、どれも同じ答え（どれかを教えない）。
          const rings = code && await store.receive(owner, await handoverDigest(code), at);
          if (rings === null) return json({ error: 'この合言葉では受け取れません。合言葉と期限を、渡す人に確かめてください。' }, 409);
          return json({ ...(await view(owner, ownerScope, at)), receivedRings: rings });
        }
        default:
          return json({ error: '対応しない操作です。' }, 400);
      }
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      return json({ error: 'Ark を確認できません。少し待ってから再試行してください。' }, 503);
    }
  };
}
