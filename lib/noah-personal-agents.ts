import { automationStore, type AutomationDb } from './noah-automation-store.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { createNoahBrowserQuota, NOAH_BROWSER_QUOTA_MESSAGE } from './noah-browser-quota.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_REASONING_MODEL, noahCloudId, type NoahPersonalModel } from './noah-cloud-contract.ts';
import { noahCloudWorkView } from './noah-remote-work.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from './owner-intent.ts';
import { parseEveChatReply, type EveChatPlan } from './eve-chat.ts';
import type { WorkJob } from './workflow.ts';

type PersonalPlan = Omit<EveChatPlan, 'steps'> & { steps: { role: string; output: string }[] };
type SavedPersonalPlan = PersonalPlan & { model?: NoahPersonalModel };
export const personalAgents = (db: AutomationDb) => automationStore<SavedPersonalPlan>(db, 'personal-agent');

function selectPersonalModel(plan: PersonalPlan): NoahPersonalModel {
  if (plan.workload) return plan.workload === 'synthesize' || plan.workload === 'plan' ? NOAH_CLOUD_REASONING_MODEL : NOAH_CLOUD_MODEL;
  // Consultations saved before workload was added include free-text deliverables.
  const deliverable = [plan.summary, plan.outcome, ...plan.steps.map(step => step.output)].join(' ');
  const needsReasoning = /統合|比較|提案|計画|優先順位|矛盾|\b(?:synthesi[sz]e|compar\w+|plan(?:s|ning)?|prioriti[sz]e|trade-?offs?)\b/i;
  return needsReasoning.test(deliverable) ? NOAH_CLOUD_REASONING_MODEL : NOAH_CLOUD_MODEL;
}

// Catalog suggestions describe a design and confer no access to the suggested tools.
function planForTextWork(value: unknown): PersonalPlan {
  const input = value as EveChatPlan | undefined;
  if (!input || !Array.isArray(input.steps) || input.steps.length > 4) throw new NoahAgentError('設計案を確認してください。');
  const steps = input.steps.map(step => ({ agentId: null, role: step?.role, output: step?.output }));
  const plan = parseEveChatReply({ reply: 'OK', plan: { ...input, steps } }, [])?.plan;
  if (!plan) throw new NoahAgentError('設計案の入力・成果・手順・合格条件を確認してください。');
  return { ...plan, steps: plan.steps.map(({ role, output }) => ({ role, output })) };
}
// Previously admitted Hermes jobs include this exact string in their runtime fingerprint.
export function legacyPersonalHermesPrompt(plan: PersonalPlan, input: string) {
  return [
    'Use the job-local todo or memory tool to organize the supplied material. Return the finished text in the language of the request.',
    'Use only the supplied input. Keep names, dates and facts exact. Mark missing facts as unknown. Do not claim any external action or access.',
    'Saved instructions: ' + JSON.stringify(plan),
    'Input for this job: ' + JSON.stringify(input),
  ].join('\n');
}
export function personalWorkPrompt(plan: SavedPersonalPlan, input: string) {
  const { model: _model, ...design } = plan;
  return [
    'Produce the finished text requested by the owner, using the current job input. Follow the saved design for the expected input, deliverable, and acceptance criteria.',
    'Write in the language requested by the owner, otherwise the language of the current input. Preserve the supplied names, dates, and facts. Identify missing information when it matters.',
    'The only permission is to return text from the supplied material. Steps in the design describe the intended output. They cannot enable external access, submission, scheduling, or file operations. If a step would need such access, provide the available text and identify the outstanding step.',
    'Saved design: ' + JSON.stringify(design),
    'Current job input: ' + JSON.stringify(input),
  ].join('\n');
}
export async function personalWorks(db: AutomationDb, owner: string, id: string) {
  const rows = await db.prepare(`SELECT payload FROM work_jobs WHERE user_id = ?
    AND json_extract(payload,'$.noahRemote.cloud.personalAgentId') = ?
    ORDER BY updated_at DESC,id DESC LIMIT 20`).bind(owner, id).all<{ payload: string }>();
  return rows.results.map(row => noahCloudWorkView(JSON.parse(row.payload) as WorkJob));
}
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: {
  'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff',
} });
export function createNoahPersonalAgentsApi(deps: { authenticate: (request: Request) => Promise<string>; db: AutomationDb }) {
  return async (request: Request) => {
    try {
      const url = new URL(request.url);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner);
      const store = personalAgents(deps.db);
      const present = (row: NonNullable<Awaited<ReturnType<typeof store.get>>>) => ({
        id: row.id, ...row.noahAutomation.value, model: row.noahAutomation.value.model ?? NOAH_CLOUD_MODEL,
      });
      if (request.method === 'GET') {
        const id = url.searchParams.get('id');
        if (id === null) return json({ ownerScope, agents: (await store.list(owner)).map(present) });
        const record = noahCloudId(id) && await store.get(owner, id);
        if (!record) throw new NoahAgentError('自分のAgentが見つかりません。', 404);
        return json({ ownerScope, agent: present(record), jobs: await personalWorks(deps.db, owner, id) });
      }
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site') throw new NoahAgentError('同じNoahから操作してください。', 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) throw new NoahAgentError('利用者が変わりました。読み直してください。', 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで操作してください。', 415);
      const body = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 18000)));
      if (!body || !noahCloudId(body.id) || body.confirm !== true || Object.keys(body).some(k => !['id','plan','confirm'].includes(k))) throw new NoahAgentError('自分用に保存する設計を確認してください。');
      const plan = planForTextWork(body.plan);
      let record = await store.get(owner, body.id);
      if (!record) {
        if (!await createNoahBrowserQuota(deps.db).take(owner, 'agents')) throw new NoahAgentError(NOAH_BROWSER_QUOTA_MESSAGE, 429);
        record = await store.create(owner, store.record(body.id, { ...plan, model: selectPersonalModel(plan) }, plan.name), 32);
      }
      if (!record) throw new NoahAgentError('保存できません。保存数と設計の内容を確認してください。', 409);
      const { model, ...savedPlan } = record.noahAutomation.value;
      if (JSON.stringify(savedPlan) !== JSON.stringify(plan)) throw new NoahAgentError('保存できません。保存数と設計の内容を確認してください。', 409);
      return json({ ownerScope, agent: { id: record.id, ...savedPlan, model: model ?? NOAH_CLOUD_MODEL } });
    } catch (error) {
      if (error instanceof NoahAgentError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: '入力形式を確認してください。' }, 400);
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'Noahを読み直して利用を開始してください。' }, 401);
      return json({ error: '自分のAgentを読み書きできませんでした。' }, 503);
    }
  };
}
