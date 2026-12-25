/**
 * 小さい端末から Wi-Fi で届く、声の文の受け口（W-eve-on-device-3、R-eve-on-device-03・09）。
 * 本人が端末の画面で確かめて Enter を押した文を 1 つ受け、自分用の Agent を 1 体作る。公開・接続・実行はしない。
 * 発話ごとの番号が、そのまま Agent の番号になる。2 回・同時に届いても 1 体。
 * 既定は閉じている（EVE_DEVICE_INTAKE）。文は、Agent の設計のほかに書かない。誤りの返事と記録にも入れない。
 */
import { createEveOneTapQuota } from './eve-one-tap-quota.ts';
import { evePersonalPlan, type PersonalPlan } from './eve-personal-build.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import type { AutomationDb } from './noah-automation-store.ts';
import { noahCloudId } from './noah-cloud-contract.ts';
import { personalAgents } from './noah-personal-agents.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';

/** 1 人が 1 日（UTC）に、端末から作れる数（候補）。 */
export const EVE_DEVICE_PER_DAY = 20;
/** 端末の画面に出して確かめられる長さ。 */
export const EVE_DEVICE_TEXT = 48;
const PATH = '/api/noah/personal-agents';
const LIMITS = { name: 'eve-device', perPerson: EVE_DEVICE_PER_DAY, everyone: null };

/** 「〜する係を作って」の文から、設計を決まった形で作る。Agent を作る文でない時は null。 */
export function eveDevicePlan(text: unknown): PersonalPlan | null {
  if (typeof text !== 'string' || Array.from(text).length > EVE_DEVICE_TEXT || /\p{Cc}/u.test(text)) return null;
  const subject = text.normalize('NFKC').trim().replace(/[。！!]+$/u, '');
  const match = /^(.*?)(?:agent|エージェント|係)\s*(?:を\s*)?(?:作って|つくって)/iu.exec(subject);
  if (!match) return null;
  return evePersonalPlan({
    name: Array.from(match[1].trim()).slice(0, 18).join('') || '自分用Agent',
    summary: subject,
    input: '本人が渡した作業材料と条件',
    outcome: '依頼に沿った確認用の成果',
    acceptance: '依頼と条件を満たし、不明な事実は明示する。外部操作は行わない。',
    steps: [{ role: '材料と依頼を確かめる', output: '本人が確認できる成果を作る' }],
  });
}

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: {
  'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff',
} });

/**
 * 返す state（端末の置き場 src/outbox.h が読む）: made = できた、missing = まだ無い（同じ番号で送ってよい）、
 * pending = できたか確かめ中（同じ番号で聞き直す）、full = 今日の上限、refused = 作れない文。
 */
export function createEveDeviceIntake(deps: {
  open: boolean;
  authenticate: (request: Request) => Promise<string>;
  db: AutomationDb;
  /** 今ある、自分用 Agent の入口（lib/noah-personal-agents.ts）。同じ人のまま呼ぶ。 */
  personal: (request: Request) => Promise<Response>;
  now?: () => number;
}) {
  return async (request: Request) => {
    // 閉じている時は、本人かどうかも、本文も見ない。
    if (!deps.open) return json({ error: 'closed' }, 404);
    try {
      const url = new URL(request.url), owner = await deps.authenticate(request), scope = await ownerScopeFor(owner);
      const find = async (id: string) => (await personalAgents(deps.db).get(owner, id))?.noahAutomation.value;
      if (request.method === 'GET') {
        const id = url.searchParams.get('id');
        if (!noahCloudId(id)) throw new NoahAgentError('依頼の番号を確認してください。');
        const made = await find(id);
        return made ? json({ state: 'made', id, name: made.name }) : json({ state: 'missing', id }, 404);
      }
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new NoahAgentError('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== scope) throw new NoahAgentError('利用者が変わりました。', 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで操作してください。', 415);
      const body = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 2000)));
      if (!body || !noahCloudId(body.id) || body.confirm !== true || Object.keys(body).some(key => !['id', 'text', 'confirm'].includes(key)))
        throw new NoahAgentError('本人が確かめた依頼だけを受けます。');
      const { id } = body, plan = eveDevicePlan(body.text);
      if (!plan) return json({ state: 'refused', id, error: 'Agentを作る依頼を、48文字以内で話してください。' }, 422);
      const same = (saved: { name: string; summary: string }) => saved.summary === plan.summary
        ? json({ state: 'made', id, name: saved.name }) : json({ state: 'refused', id, error: '同じ番号の、別の依頼があります。' }, 409);
      const earlier = await find(id);
      if (earlier) return same(earlier);
      const slot = await createEveOneTapQuota(deps.db, deps.now, LIMITS)(owner, id);
      if (slot.state === 'full') return json({ state: 'full', id, error: '今日、端末から作れる数に達しました。' }, 429);
      if (slot.state !== 'open') return json({ state: 'pending', id }, 409);
      let made = false;
      try {
        const headers = new Headers({ 'Content-Type': 'application/json', Origin: url.origin, [OWNER_SCOPE_HEADER]: scope });
        for (const name of ['cookie', 'authorization']) {
          const value = request.headers.get(name);
          if (value) headers.set(name, value);
        }
        const response = await deps.personal(new Request(url.origin + PATH, { method: 'POST', headers, body: JSON.stringify({ id, plan, confirm: true }) }));
        await response.body?.cancel();
        // 返事だけで決めず、保存した物を同じ番号で読み直す。
        const saved = await find(id);
        made = !!saved;
        if (saved) return same(saved);
        // はっきり断られた時は missing。端末は消さずに残し、本人が決める。
        return response.status >= 500 ? json({ state: 'pending', id }, 503) : json({ state: 'missing', id, error: '今は作れませんでした。' }, 409);
      } finally {
        await slot.close(made).catch(() => undefined);
      }
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: '本人の接続を確かめてください。' }, 401);
      return json({ state: 'pending', error: '確かめられませんでした。' }, 503);
    }
  };
}
