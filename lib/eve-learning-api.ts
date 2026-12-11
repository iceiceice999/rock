/**
 * 学習の入口の、本人用の API（task 248）。GET は自分の同意と、自分の記録の判定。POST は同意する・取り消す。
 *
 * - 設定 EVE_LEARNING_GATE が閉の時は、本人の確認も表の読み書きもせず、「無い物」（404）として答える。
 * - 守り方は成果データの API（lib/noah-result-data-api.ts）と同じ: 本人の確認、ownerScope の照合、書く時は同一 Origin と JSON。
 * - 表が無い時は「準備中」: GET は ready=false と空の一覧、POST は 503。ほかの機能は止めない。
 */
import { createEveLearningStore } from './eve-learning-store.ts';
import {
  EVE_LEARNING_AGREE_LABEL, EVE_LEARNING_NOTICE, EVE_LEARNING_NOTICE_VERSION, EVE_LEARNING_PERIODS, EVE_LEARNING_STEPS,
  EVE_LEARNING_THIRD_PARTY_LABEL, type EveLearningResponse,
} from './eve-learning-contract.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { boundedNoahBody } from './noah-bounded-body.ts';
import { NoahAgentError } from './noah-agent-upload.ts';

export type EveLearningApiDependencies = {
  /** EVE_LEARNING_GATE（lib/eve-learning-flags.ts で読んだ物）。 */
  gate: boolean;
  /** 表を読む口。gate が閉の時は呼ばない（作りもしない）。 */
  db: () => Pick<D1Database, 'prepare'>;
  authenticate: (request: Request) => Promise<string>;
  now?: () => number;
};

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' } });
const PREPARING = '専門家の学習の同意は、準備中です。まだ保存できません。';

function base(ownerScope: string, ready: boolean): EveLearningResponse {
  return {
    ownerScope, ready,
    notice: { version: EVE_LEARNING_NOTICE_VERSION, lines: EVE_LEARNING_NOTICE, thirdPartyLabel: EVE_LEARNING_THIRD_PARTY_LABEL, agreeLabel: EVE_LEARNING_AGREE_LABEL },
    steps: EVE_LEARNING_STEPS, periods: EVE_LEARNING_PERIODS, consents: [], records: [],
  };
}

export function createEveLearningApi(deps: EveLearningApiDependencies) {
  return async (request: Request) => {
    // 閉の時は、何も確かめず・何も読まない。「無い物」として答える。
    if (!deps.gate) return json({ error: '見つかりません。' }, 404);
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: '対応しない操作です。' }, 405);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner);
      if ((request.method === 'POST' || request.headers.has(OWNER_SCOPE_HEADER)) && request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) {
        return json({ error: 'アカウントが変わりました。再読込してください。' }, 409);
      }
      const store = createEveLearningStore({ db: deps.db(), now: deps.now ?? Date.now });
      if (request.method === 'GET') {
        const consents = await store.consents(ownerScope);
        if (consents === null) return json(base(ownerScope, false));
        const records = await store.records(ownerScope);
        if (records === null) return json(base(ownerScope, false));
        return json({ ...base(ownerScope, true), consents, records } satisfies EveLearningResponse);
      }
      const url = new URL(request.url);
      if (request.headers.get('origin') !== url.origin) return json({ error: '同じNoahから操作してください。' }, 403);
      if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return json({ error: 'JSONで操作してください。' }, 415);
      const bytes = await boundedNoahBody(request, 4096);
      let text: string;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return json({ error: '入力形式を確認してください。' }, 400); }
      const input: unknown = JSON.parse(text);
      const consent = await store.mutate(ownerScope, input);
      if (consent === 'missing') return json({ ...base(ownerScope, false), error: PREPARING }, 503);
      return json({ ...base(ownerScope, true), consent });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。' }, 401);
      return json({ error: '同意を確認できません。接続を確認して再試行してください。' }, 503);
    }
  };
}
