import { noahSkillFits, noahSkillCardMatches } from './noah-skill-fit.ts';
import { isHandName, type HandConnected, type HandName } from './noah-hands.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { NoahAgentError } from './noah-agent-upload.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import { NOAH_EVE_HERMES_PROJECT, NOAH_CLOUD_PROFILES, noahCloudDigest, noahCloudId, noahNeuronsOut } from './noah-cloud-contract.ts';
import { noahSearchTerms, noahSearchMatcher } from './noah-search-terms.ts';
import { eveModeMessages, eveChatHands, validEveMessages, parseEveChatReply, type EveChatCandidate } from './eve-chat.ts';
import { isEveCloudBuildModel } from './eve-personal-build.ts';
import { isEveParticipantAgent } from './noah-eve-participant.ts';
import { noahExternalToolId, noahProjectHref } from './noah-page-routes.ts';
import type { DirectoryEntry } from './noah-agent-directory.ts';
import type { EveShelfNotice } from './eve-shelf-notice.ts';
export function eveChatCandidates(entries: DirectoryEntry[], query: string, request = query): EveChatCandidate[] {
  const fits = noahSkillFits(request).slice(0, 3);
  const matchers = noahSearchTerms(query).map(group => noahSearchMatcher([group]));
  const queryText = query.toLowerCase();
  const participantTerms: Record<string, string[]> = {
    'mr-citations': ['出典', '引用元', 'citations'],
    'mr-free-article': ['無料版', '無料記事', '紹介記事', 'free article'],
    'rockstar-csv-cleanup': ['csv'],
  };
  const ranked = entries.flatMap(({ card, searchWords }) => {
    const id = card.feedbackId ?? card.id;
    const market = card.marketplace;
    const externalTool = card.external && card.provider === 'Mr.' && card.href === noahProjectHref(id) ? noahExternalToolId(id) : null;
    const marketplaceTool = market?.kind === 'tool' && card.provider === 'Noah' && id === 'market:tool:' + market.key ? market.key : null;
    const tool = isEveParticipantAgent(id) ? externalTool ?? marketplaceTool : null;
    if (!tool && !/^project-[a-f0-9]{64}$/.test(id)) return [];
    const searchable = (card.name + ' ' + card.summary).toLowerCase();
    const score = matchers.reduce((sum, match) => sum + Number(match(searchable)), 0)
      + Number(fits.some(fit => noahSkillCardMatches(fit, card, searchWords)))
      + (tool && participantTerms[tool]?.some(term => queryText.includes(term)) ? 8 : 0);
    return score > 0 ? [{ score, candidate: { id, name: card.name.slice(0, 100), summary: card.summary.slice(0, 300) } }] : [];
  }).sort((a, b) => b.score - a.score);
  const unique = new Map<string, EveChatCandidate>();
  for (const { candidate } of ranked) {
    if (!unique.has(candidate.id)) unique.set(candidate.id, candidate);
    if (unique.size === 6) break;
  }
  return [...unique.values()];
}
type Dependencies = { authenticate: (request: Request) => Promise<string>; directory: () => Promise<DirectoryEntry[]>; authorize: (owner: string, target: string, action: string, digest: string, confirmed: boolean) => Promise<void>; runtime: (body: Record<string, unknown>) => Promise<Response>; available: boolean; /** 手を持つ設計を出してよいか（作業票 350。NOAH_DOVE）。人ごとに答える（作業票 412）。省くと、手は全部捨てる。 */ hands?: (owner: string) => boolean | Promise<boolean>; /** その手が、今つながっているか（lib/noah-hands-server.ts の noahHandConnected）。つながっていない手は設計に入れず、「予定」（plannedHands）として返す。省くと、全部つながっている物として扱う。 */ handConnected?: HandConnected; /** 「2 つの Agent を合わせる」を出すか（NOAH_GENE_MERGE。W-noah-gene-3）。省くと閉。 */ gene?: boolean; /** 実行のモデルを棚から選ぶ設定が開いている時の知らせ（lib/eve-shelf-notice.ts）。閉じている時は null で、返事は今までと同じ。 */ shelf?: () => EveShelfNotice | null };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' } });
/** No database, Work, receipt or transcript persistence dependency. */
export function createEveChatApi(deps: Dependencies) {
  return async (request: Request) => {
    try {
      if (!['GET', 'POST'].includes(request.method)) return json({ error: 'method_not_allowed' }, 405);
      const owner = await deps.authenticate(request), ownerScope = await ownerScopeFor(owner);
      if (request.method === 'GET') {
        if (new URL(request.url).searchParams.get('view') !== 'models') {
          const shelf = deps.shelf?.();
          return json({ ownerScope, available: deps.available, ...(deps.gene ? { gene: true } : {}), ...(shelf ? { shelf } : {}) });
        }
        // The runtime is deployed separately. Offer only the models that the running version accepts.
        const response = deps.available ? await deps.runtime({ action: 'eve-models' }).catch(() => null) : null;
        const models = response?.ok ? (await response.json().catch(() => null) as { models?: unknown } | null)?.models : null;
        if (response && !response.ok) await response.body?.cancel();
        return json({ ownerScope, models: Array.isArray(models) ? models.filter(isEveCloudBuildModel) : [] });
      }
      if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site') return json({ error: '同じNoahから送信してください。' }, 403);
      if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) return json({ error: '利用者が変わりました。画面を読み直してください。' }, 409);
      if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'JSONで送信してください。' }, 415);
      const body = JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, 20000)));
      if (!body || !noahCloudId(body.id) || !validEveMessages(body.messages) || (body.assist !== undefined && typeof body.assist !== 'boolean') || (body.consult !== undefined && typeof body.consult !== 'boolean') || (body.assist && body.consult) || Object.keys(body).some(key => !['id', 'messages', 'confirm', 'assist', 'consult', 'model', 'game'].includes(key)) || (body.model !== undefined && !isEveCloudBuildModel(body.model))) return json({ error: '相談は短く分けて送信してください。' }, 400);
      if (body.game !== undefined && (body.game !== true || !isEveCloudBuildModel(body.model) || body.assist || body.consult)) return json({ error: 'ゲームの工程には有効なモデルを指定してください。' }, 400);
      if (!deps.available) return json({ error: 'Eveのクラウドを準備中です。入力は端末に残ります。' }, 503);
      const messages = eveModeMessages(body.messages, body);
      if (!validEveMessages(messages)) return json({ error: '相談を短くして送信してください。' }, 400);
      try { await deps.authorize(owner, NOAH_EVE_HERMES_PROJECT, 'run', await noahCloudDigest(JSON.stringify(NOAH_CLOUD_PROFILES.hermes)), body.confirm === true); }
      catch (error) { if (error instanceof NoahAgentError && error.status === 409) return json({ error: error.message, confirmationRequired: true }, 409); throw error; }
      const candidates = body.game === true ? [] : eveChatCandidates(await deps.directory(), body.messages.filter((m: { role: string }) => m.role === 'user').map((m: { content: string }) => m.content).join(' ').slice(-6000), body.messages.at(-1)!.content);
      const response = await deps.runtime({ action: 'chat', owner: await noahCloudDigest(owner), id: body.id, messages, candidates, ...(body.model ? { model: body.model } : {}) });
      if (!response.ok) {
        // ニューロンの残りで断られた時は、本当の理由（戻る時刻つき）をそのまま渡す。ほかの理由（同時に動く数など）は、今までの文。
        const reason = response.status === 429 ? (await response.json().catch(() => null) as { error?: unknown } | null)?.error : null;
        if (noahNeuronsOut(reason)) return json({ error: reason }, 429);
        if (response.status !== 429) await response.body?.cancel();
        return json({ error: response.status === 429 ? 'クラウドの利用枠が埋まっています。時間をおいて再送できます。会話はこの端末に残っています。' : '返答を受け取れませんでした。時間をおいてもう一度送信してください。' }, response.status === 429 ? 429 : 503); }
      const rawReply = await response.json() as { inference?: unknown } | null;
      const result = parseEveChatReply(rawReply, candidates);
      if (!result) return json({ error: '設計案を読み取れませんでした。もう一度送信してください。' }, 502);
      if (body.game === true) {
        const reported = rawReply?.inference;
        if (reported !== undefined && (!reported || typeof reported !== 'object' || !('requestId' in reported)
          || reported.requestId !== body.id || !('model' in reported) || reported.model !== body.model)) {
          return json({ error: 'ゲームのモデルを照合できませんでした。' }, 502);
        }
        // The deployed worker may predate inference metadata. In that case only dispatch and reply are known.
        const inference = { requestId: body.id, dispatchedModel: body.model, ...(reported !== undefined ? { workerModel: body.model } : {}) };
        return json({ reply: result.reply, plan: null, candidates, ownerScope, inference });
      }
      if (result.plan) {
        const { hands, ...plan } = result.plan;
        const chosen: readonly string[] | undefined = await deps.hands?.(owner) ? eveChatHands(body.messages, hands) : undefined;
        const usable = chosen?.filter((hand): hand is HandName => isHandName(hand) && (deps.handConnected?.(hand) ?? true));
        const planned = chosen?.filter((hand) => !usable?.some((name) => name === hand)) ?? [];
        result.plan = usable?.length ? { ...plan, hands: usable } : plan;
        if (planned.length) return json({ ...result, plannedHands: planned, candidates, ownerScope });
      }
      return json({ ...result, candidates, ownerScope });
    } catch (error) {
      if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'Noahを読み直して利用を開始してください。' }, 401);
      return json({ error: error instanceof NoahAgentError ? error.message : 'Eveに接続できませんでした。入力は端末に残ります。' }, error instanceof NoahAgentError ? error.status : error instanceof SyntaxError ? 400 : 503);
    }
  };
}
