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
export function eveChatCandidates(entries: DirectoryEntry[], query: string): EveChatCandidate[] {
  const matchers = noahSearchTerms(query).map(group => noahSearchMatcher([group]));
  const queryText = query.toLowerCase();
  const participantTerms: Record<string, string[]> = {
    'mr-citations': ['出典', '引用元', 'citations'],
    'mr-free-article': ['無料版', '無料記事', '紹介記事', 'free article'],
    'rockstar-csv-cleanup': ['csv'],
  };
  const eligible = entries.flatMap(({ card }) => {
    const id = card.feedbackId ?? card.id;
    const market = card.marketplace;
    const externalTool = card.external && card.provider === 'Mr.' && card.href === noahProjectHref(id) ? noahExternalToolId(id) : null;
    const marketplaceTool = market?.kind === 'tool' && card.provider === 'Noah' && id === 'market:tool:' + market.key ? market.key : null;
    const tool = isEveParticipantAgent(id) ? externalTool ?? marketplaceTool : null;
    if (!tool && !/^project-[a-f0-9]{64}$/.test(id)) return [];
    const searchable = (card.name + ' ' + card.summary).toLowerCase();
    return [{ tool, searchable, candidate: { id, name: card.name.slice(0, 100), summary: card.summary.slice(0, 300) } }];
  });
  const capability = eveCapabilityIntent(query);
  const exact = eligible.flatMap(({ tool, searchable, candidate }) => {
    const score = matchers.reduce((sum, match) => sum + Number(match(searchable)), 0)
      + (tool && participantTerms[tool]?.some(term => queryText.includes(term)) ? 8 : 0);
    // 無関係な名前の一致は保ち、依頼と明示的に食い違う機能を除く。
    return score > 0 && eveCapabilityCandidateMatches(capability, searchable.normalize('NFKC'), true) ? [{ score, candidate }] : [];
  });
  if (exact.length) return exact.sort((a, b) => b.score - a.score).slice(0, 6).map(match => match.candidate);
  return eveCapabilityFallback(eligible, capability);
}

// 通常の検索が空の時だけ、依頼と説明が同じ機能を示すかを照合する。
// 文字列の一部が似ているだけの担当や、複数の解釈が残る時は補わない。
const FORMULA = /数式|計算式|(?:表の|合計(?:する|の)?)式|(?:^|の|する|で)式を(?:作|書|入)|\bformulas?\b|求和公式|计算公式/iu;
const ATTACHED = /添付|資料|\b(?:attached|attachment|document|file)\b|附件|上传|文件/iu;
const EVIDENCE = /根拠|出典|引用|証拠|ページ|\b(?:source|citation|evidence|reference|page)\b|出处|来源|证据|页/iu;
const TRANSLATE = /翻訳|翻译|翻譯|翻成|译成|譯成|\btranslat(?:e|es|ion|ing)\b/iu;
const NEGATIVE = /不要|いらない|要らない|必要ない|でき(?:ない|なく|なかった|ません(?!か))|未対応|不可|作れな|書けな|探せな|示せな|扱えな|しない|作らな|書かな|示さな|探さな|訳さな|していません(?!か)|ません(?!か)|不(?:要|需|能|会|會|支持)|\b(?:no|not|without|cannot|can't|doesn't|unavailable|unable)\b/iu;
const FORMULA_ACTION = /作成|作る|作れる|作り|書く|書ける|書き|入力|記入|生成|create|write|make|build|generate|add|put|写|创建|编写|添加/iu;
const EVIDENCE_ACTION = /探|見つけ|特定|確認|調べ|引用|示|提示|抽出|抜き|find|show|provide|locate|where|which|查|找|显示|指出|页码/iu;
const TARGETS = [
  /日本語|日文|日语|日語|japanese/iu,
  /英語|英文|英语|english/iu,
  /中国語|中文|汉语|漢語|chinese/iu,
  /韓国語|韩语|韓語|korean/iu,
  /スペイン語|西班牙语|spanish/iu,
].map(language => new RegExp(
  `(?:成|为|為|到|→|\\b(?:in|into|to)\\s+)\\s*(?:${language.source})`
    + `|(?:${language.source})(?:に|へ)(?:の)?(?:翻訳|翻译|翻譯|訳|译|する|して|変換)`
    + `|(?:${language.source})(?:翻訳|翻译|翻譯|訳|译)`,
  'iu',
));

const positiveMention = (text: string, word: RegExp) => {
  const parts = text.split(/[。.!?;；\n]/u).filter(part => word.test(part));
  return parts.length > 0 && !parts.some(part => NEGATIVE.test(part));
};

type EveCapabilityIntent = {
  formula: boolean;
  evidence: boolean;
  translation: boolean;
  targets: RegExp[];
  blockedFormula: boolean;
  blockedEvidence: boolean;
  blockedTranslation: boolean;
};

const hasNegativeMention = (text: string, word: RegExp) => text.split(/[。.!?;；\n]/u).some(part => word.test(part) && NEGATIVE.test(part));

function eveCapabilityIntent(query: string): EveCapabilityIntent {
  const text = query.normalize('NFKC');
  const formula = positiveMention(text, FORMULA) && /書|作|入|生成|create|write|make|build|generate|add|put|写|创建|编写|添加/iu.test(text);
  const evidence = positiveMention(text, ATTACHED) && positiveMention(text, EVIDENCE) && EVIDENCE_ACTION.test(text);
  const translation = positiveMention(text, TRANSLATE)
    && /通知|行|段|句|文|内容|text|sentence|paragraph|line|英語|日本語|日语|英语|翻訳(?:し|す)|翻译(?:成|为)|\b(?:in|into|to)\s/iu.test(text);
  const blockedFormula = !formula && hasNegativeMention(text, FORMULA);
  const blockedEvidence = !evidence && hasNegativeMention(text, ATTACHED) && hasNegativeMention(text, EVIDENCE);
  const blockedTranslation = !translation && hasNegativeMention(text, TRANSLATE);
  return {
    formula,
    evidence,
    translation,
    targets: translation ? TARGETS.filter(target => target.test(text)) : [],
    blockedFormula,
    blockedEvidence,
    blockedTranslation,
  };
}

function positiveCapabilityMention(text: string, word: RegExp, action: RegExp): boolean {
  return text.split(/[。.!?;；\n]/u).some(part => word.test(part) && action.test(part) && !NEGATIVE.test(part));
}

function eveCapabilityCandidateMatches(intent: EveCapabilityIntent, searchable: string, preserveUnrelated = false): boolean {
  if (intent.blockedFormula && (!preserveUnrelated || FORMULA.test(searchable))) return false;
  if (intent.blockedEvidence && (!preserveUnrelated || (ATTACHED.test(searchable) && EVIDENCE.test(searchable)))) return false;
  if (intent.blockedTranslation && (!preserveUnrelated || TRANSLATE.test(searchable))) return false;
  if (intent.formula && (!preserveUnrelated || FORMULA.test(searchable))
    && !positiveCapabilityMention(searchable, FORMULA, FORMULA_ACTION)) return false;
  if (intent.evidence && (!preserveUnrelated || (ATTACHED.test(searchable) && EVIDENCE.test(searchable)))
    && !(positiveMention(searchable, ATTACHED) && positiveMention(searchable, EVIDENCE)
      && positiveMention(searchable, EVIDENCE_ACTION))) return false;
  if (intent.translation && (!preserveUnrelated || TRANSLATE.test(searchable))
    && (!positiveMention(searchable, TRANSLATE)
      || (intent.targets.length && !intent.targets.some(target => target.test(searchable))))) return false;
  return true;
}

function eveCapabilityFallback(eligible: { searchable: string; candidate: EveChatCandidate }[], intent: EveCapabilityIntent): EveChatCandidate[] {
  const { formula, evidence, translation, targets } = intent;
  if ([formula, evidence, translation].filter(Boolean).length !== 1 || targets.length > 1) return [];
  const matches: EveChatCandidate[] = [];
  for (const { searchable, candidate } of eligible) {
    if (!eveCapabilityCandidateMatches(intent, searchable.normalize('NFKC'))) continue;
    matches.push(candidate);
    if (matches.length === 6) break;
  }
  return matches;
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
      if (!body || !noahCloudId(body.id) || !validEveMessages(body.messages) || (body.assist !== undefined && typeof body.assist !== 'boolean') || (body.consult !== undefined && typeof body.consult !== 'boolean') || (body.assist && body.consult) || Object.keys(body).some(key => !['id', 'messages', 'confirm', 'assist', 'consult', 'model'].includes(key)) || (body.model !== undefined && !isEveCloudBuildModel(body.model))) return json({ error: '相談は短く分けて送信してください。' }, 400);
      if (!deps.available) return json({ error: 'Eveのクラウドを準備中です。入力は端末に残ります。' }, 503);
      const messages = eveModeMessages(body.messages, body);
      if (!validEveMessages(messages)) return json({ error: '相談を短くして送信してください。' }, 400);
      try { await deps.authorize(owner, NOAH_EVE_HERMES_PROJECT, 'run', await noahCloudDigest(JSON.stringify(NOAH_CLOUD_PROFILES.hermes)), body.confirm === true); }
      catch (error) { if (error instanceof NoahAgentError && error.status === 409) return json({ error: error.message, confirmationRequired: true }, 409); throw error; }
      const candidates = eveChatCandidates(await deps.directory(), body.messages.filter((m: { role: string }) => m.role === 'user').map((m: { content: string }) => m.content).join(' ').slice(-6000));
      const response = await deps.runtime({ action: 'chat', owner: await noahCloudDigest(owner), id: body.id, messages, candidates, ...(body.model ? { model: body.model } : {}) });
      if (!response.ok) {
        // ニューロンの残りで断られた時は、本当の理由（戻る時刻つき）をそのまま渡す。ほかの理由（同時に動く数など）は、今までの文。
        const reason = response.status === 429 ? (await response.json().catch(() => null) as { error?: unknown } | null)?.error : null;
        if (noahNeuronsOut(reason)) return json({ error: reason }, 429);
        if (response.status !== 429) await response.body?.cancel();
        return json({ error: response.status === 429 ? 'クラウドの利用枠が埋まっています。時間をおいて再送できます。会話はこの端末に残っています。' : '返答を受け取れませんでした。時間をおいてもう一度送信してください。' }, response.status === 429 ? 429 : 503); }
      const result = parseEveChatReply(await response.json(), candidates);
      if (!result) return json({ error: '設計案を読み取れませんでした。もう一度送信してください。' }, 502);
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
