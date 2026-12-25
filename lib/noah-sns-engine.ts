/**
 * SNS の拡張の本体（task 231 の手順 4）。SNS を知らない（違いは NoahSnsAdapter に閉じ込める）。
 * 受ける → 重複を捨てる → ルールに当てる → 文を作る → 守りを通す → 任せ方の段を読む → 送る → 記録する。
 * 上限に当たった返事は、消さずに待たせて、受けた順に返す（R-eve-sns-extension-18）。モデルの文は、1 つの出来事で 1 回だけ作り、待つ間も同じ文を使う。
 * deps は全部入れ替えられる（試験では偽物）。送る道は、必ず authorizeNoahSnsSend を通る。
 */
import {
  matchNoahSnsRule, noahSnsAiPrompt, noahSnsCleanModelText, noahSnsFinalText, noahSnsFold, noahSnsInboxTitle, noahSnsSafeName,
  noahSnsSelfEvent, noahSnsWithinLimits, renderNoahSnsFixed, requireNoahSnsRule, snsOutputGuard, NOAH_SNS_AGENT_UNUSABLE, NOAH_SNS_EVENT_KINDS, NOAH_SNS_LIMITS,
  NOAH_SNS_PROVIDERS, type NoahSnsAccount, type NoahSnsAccountWithToken, type NoahSnsAdapter, type NoahSnsConfig, type NoahSnsEvent, type NoahSnsEventKind,
  type NoahSnsFetch, type NoahSnsProvider, type NoahSnsRule, type NoahSnsRuleSpec, type NoahSnsSendAction,
} from './noah-sns-core.ts';
import { authorizeNoahSnsSend, type NoahSnsBudgetDecision } from './noah-sns-broker.ts';
import { noahSnsEventAad, noahSnsTokenAad, type NoahSnsCipher } from './noah-sns-accounts.ts';
import { noahSnsTokyoDay, type NoahSnsHoldReason, type NoahSnsStore } from './noah-sns-store.ts';
import { noahSnsRetryAt } from './noah-sns-provider-quota.ts';
import { noahSnsRefusalText, noahSnsRefused } from './noah-sns-model.ts';
import type { NoahSnsAgentGuideReader } from './noah-sns-agent-store.ts';
import { handoffStep } from './eve-handoff.ts';
import type { NoahTrustOutcome, NoahTrustRequestInput } from './noah-trust-api.ts';
import { ownerScopeFor } from './owner-intent.ts';
import { noahSnsProviderText, noahXRuleProblem } from './noah-sns-x-policy.ts';
import { xRequestsStop } from './noah-sns-x.ts';

export type NoahSnsGenerate = (prompt: { system: string; user: string }) => Promise<string>;
export type NoahSnsInbox = { receive(input: { ownerId: string; source: string; title: string; note: string; links: string[] }): Promise<{ ref: string }> };
export type NoahSnsNotify = (input: { ownerId: string; kind: 'event' | 'paused'; provider: NoahSnsProvider; ruleId: string; ruleName: string; reason?: string }) => Promise<void>;
export type NoahSnsEngineDeps = {
  store: NoahSnsStore;
  adapters: Partial<Record<NoahSnsProvider, NoahSnsAdapter>>;
  cipher: NoahSnsCipher | null;
  fetch: NoahSnsFetch;
  now: () => number;
  config?: NoahSnsConfig;
  /** 文を書くモデル（席の 1 番目）。無ければ「モデルが書く」形は、代わりの文で動く。 */
  generate?: NoahSnsGenerate;
  /** 1 番目から返事が無い時だけ、1 回引き継ぐ通常版のモデル（席の 2 番目）。 */
  generateNext?: NoahSnsGenerate;
  /** 文を書く役の Agent の設計と手順。本人がもう使えない時は null。無い時は、Agent つきのルールでは何も送らない。 */
  agentGuide?: NoahSnsAgentGuideReader;
  /** 1 つのモデルを待つ時間（候補は MODEL_WAIT_MS）。 */
  modelWaitMs?: number;
  /** モデルから返事が無い・モデルが断ったので送らなかった事を、本人に知らせる（ルールごとに 1 日 1 回にまとめるのは、渡す側）。 */
  tellSilent?: (input: { ownerId: string; provider: NoahSnsProvider; ruleId: string; day: string }) => Promise<unknown>;
  /** 任せ方（lib/noah-trust-server.ts の noahTrustService）。出す直前に send の段を読む。 */
  trust?: { request(ownerId: string, input: NoahTrustRequestInput): Promise<NoahTrustOutcome>; consume(ownerId: string, requestId: string): Promise<boolean> };
  inbox?: NoahSnsInbox;
  notify?: NoahSnsNotify;
  budget?: { check(input: { ownerId: string; provider: NoahSnsProvider; action: NoahSnsSendAction }): Promise<NoahSnsBudgetDecision> };
  xOptOut?: (input: { ownerId: string; accountId: string; actorId: string; suppress: boolean }) => Promise<boolean>;
  waitUntil?: (work: Promise<unknown>) => void;
  uuid?: () => string;
  log?: (line: Record<string, unknown>) => void;
};

/** 1 つのモデルを待つ時間（候補）。2 つ待っても、知らせの後の処理の時間に収まる長さ。 */
const MODEL_WAIT_MS = 10_000;
/** 1 回の知らせ・1 回の合図で、新しい出来事を始めてよい時間（候補）。残りは次の合図に回す。 */
const RECEIVE_RUN_MS = 5_000, TICK_RUN_MS = 25_000;
/** 任せ方の許可を待つ間、次に見に行くまでの時間（候補）。 */
const TRUST_RETRY_MS = 5 * 60_000;
/** 上限で待っている物を残す長さ（候補）。受けた文は外してある。 */
export const NOAH_SNS_HOLD_MS = 7 * 86_400_000;
/** 相手の会社が「多すぎる」と断った返事か。送られていない事がはっきりしているので、待って送り直してよい。 */
const LIMIT_CODES = new Set(['quota', 'rate-limited', 'slack-ratelimited', 'slack-rate_limited', 'ig-4', 'ig-17', 'ig-32', 'ig-613']);
const limited = (result: { status: number; code: string }) => result.status === 429 || LIMIT_CODES.has(result.code);

type Made = { text: string; source: 'fixed' | 'model' | 'fallback' };
type Unmade = { skip: 'guard' | 'model-silent' | 'model-refused' };
/** 待たせる時に、出来事と一緒に暗号にして置く物。 */
type Held = { trimmed: boolean; allowed: boolean; made: { ruleId: string; sha: string; texts: Partial<Record<NoahSnsSendAction, string>> } | null };
function heldOf(value: unknown): Held {
  const held = (value as { held?: Partial<Held> } | null)?.held;
  return { trimmed: held?.trimmed === true, allowed: held?.allowed === true, made: held?.made ?? null };
}

/** つなぎ役が作った出来事を、もう一度形で確かめる（つなぎ役の間違いで、変な値を保存しない）。 */
export function cleanNoahSnsEvent(value: unknown, provider: NoahSnsProvider): NoahSnsEvent | null {
  if (!value || typeof value !== 'object') return null;
  const e = value as Record<string, unknown>;
  const s = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null);
  const accountId = s(e.accountId, 120), eventKey = s(e.eventKey, 300), actorId = s(e.actorId, 200), targetRef = s(e.targetRef, 300);
  if (e.provider !== provider || !accountId || !eventKey || !eventKey.startsWith(`${provider}:`) || actorId === null || targetRef === null) return null;
  if (!NOAH_SNS_EVENT_KINDS.includes(e.kind as NoahSnsEventKind)) return null;
  const shares = Array.isArray(e.shares) ? e.shares.slice(0, 10).flatMap((item) => {
    const x = item as Record<string, unknown>;
    return x && typeof x.type === 'string' && typeof x.ref === 'string' ? [{ type: x.type.slice(0, 30), ref: x.ref.slice(0, 120), title: typeof x.title === 'string' ? x.title.slice(0, 2000) : '' }] : [];
  }) : [];
  const occurredAt = typeof e.occurredAt === 'number' && Number.isFinite(e.occurredAt) ? e.occurredAt : 0;
  return {
    provider, accountId, kind: e.kind as NoahSnsEventKind, eventKey, actorId, actorName: s(e.actorName, 200) ?? '', text: typeof e.text === 'string' ? e.text.slice(0, 20_000) : '',
    targetRef, postRef: s(e.postRef, 200) ?? '', parentRef: s(e.parentRef, 200) ?? '', shares, occurredAt, isSelf: e.isSelf === true, isEcho: e.isEcho === true,
    ...(s(e.replyToken, 2048) ? { replyToken: s(e.replyToken, 2048)! } : {}),
    ...(s(e.mailSubject, 500) ? { mailSubject: s(e.mailSubject, 500)! } : {}),
    ...(s(e.mailMessageId, 500) ? { mailMessageId: s(e.mailMessageId, 500)! } : {}),
    ...(typeof e.mailAutoReplyAllowed === 'boolean' ? { mailAutoReplyAllowed: e.mailAutoReplyAllowed } : {}),
  };
}

const actionsOf = (action: NoahSnsRuleSpec['action']): NoahSnsSendAction[] => (action === 'reply+dm' ? ['reply', 'dm'] : action === 'reply' ? ['reply'] : action === 'dm' ? ['dm'] : []);
/** 決めた文（代わりの文を含む）に、相手の名前を入れる。 */
function renderTemplate(text: string, actorName: string) {
  return renderNoahSnsFixed({ writing: { replyTexts: [text], dmTexts: [text] } } as unknown as NoahSnsRuleSpec, 'reply', 0, { actorName });
}

export function createNoahSnsEngine(deps: NoahSnsEngineDeps) {
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const log = deps.log ?? ((line: Record<string, unknown>) => console.info(JSON.stringify({ event: 'noah-sns', ...line })));

  /** Agent の無いルールは空の文。Agent つきのルールで、本人がその Agent をもう使えない時は null（送らない）。 */
  const guideFor = async (ownerId: string, spec: NoahSnsRuleSpec): Promise<string | null> =>
    (spec.writing.agent ? await deps.agentGuide?.(ownerId, spec.writing.agent) || null : '');
  /**
   * モデルで文を作る（1 日の枠の内だけ）。時間切れ・空・つながらない時だけ、次の席へ 1 回引き継ぐ（lib/eve-handoff.ts）。
   * 断られた時は引き継がない。理由の分からない失敗も回さず、返事が無かった物として扱う。null は、モデルか枠が無い。
   */
  async function generated(ownerId: string, spec: NoahSnsRuleSpec, event: NoahSnsEvent, which: NoahSnsSendAction, guide: string): Promise<{ text: string } | Unmade | null> {
    const { generate, generateNext } = deps;
    if (!generate) return null;
    const { day } = noahSnsTokyoDay(deps.now());
    const reserve = () => deps.store.reserveModel(day, ownerId, { mine: NOAH_SNS_LIMITS.modelPerOwnerDaily, total: NOAH_SNS_LIMITS.modelGlobalDaily });
    if (!await reserve()) return null;
    const prompt = noahSnsAiPrompt(spec, event, which, guide), timeoutMs = deps.modelWaitMs ?? MODEL_WAIT_MS;
    const seat = (engine: string, run: NoahSnsGenerate) => ({ engine, run: async () => {
      const text = noahSnsCleanModelText(await run(prompt));
      if (noahSnsRefusalText(text)) throw noahSnsRefused();
      return text;
    } });
    const all = new AbortController(), timer = setTimeout(() => all.abort(new DOMException('Timed out', 'TimeoutError')), timeoutMs * 2);
    try {
      const { reply } = await handoffStep<string>({
        stepId: event.eventKey, first: seat('seat-1', generate), signal: all.signal, timeoutMs,
        next: async () => (generateNext && await reserve() ? seat('seat-2', generateNext) : null),
        onSwitch: ({ cause }) => log({ provider: event.provider, model: 'handoff', reason: cause }),
      });
      return reply ? { text: reply } : { skip: 'model-silent' };
    } catch (error) {
      return { skip: (error as { refused?: unknown } | null)?.refused ? 'model-refused' : 'model-silent' };
    } finally { clearTimeout(timer); }
  }
  /** 送る文。守りに通った物だけ。モデルの文が守りに外れたら代わりの文。返事が無い・断られた時は、代わりの文も送らない。 */
  async function textFor(rule: Pick<NoahSnsRule, 'ownerId' | 'spec' | 'sentCount'>, event: NoahSnsEvent, which: NoahSnsSendAction, adapter: NoahSnsAdapter, guide: string): Promise<Made | Unmade> {
    const spec = rule.spec, guard = (text: string) => snsOutputGuard({ text, which, spec, event, adapter }).ok;
    const outgoing = (text: string) => noahSnsProviderText(adapter.provider, which, text);
    if (spec.writing.mode === 'fixed') {
      const texts = which === 'reply' ? spec.writing.replyTexts : spec.writing.dmTexts;
      const text = outgoing(renderNoahSnsFixed(spec, which, rule.sentCount % Math.max(texts.length, 1), event));
      return text && guard(text) ? { text, source: 'fixed' } : { skip: 'guard' };
    }
    const model = await generated(rule.ownerId, spec, event, which, guide);
    if (model && 'skip' in model) return model;
    if (model) {
      const text = outgoing(noahSnsFinalText(spec, which, model.text));
      if (guard(text)) return { text, source: 'model' };
    }
    const fallback = which === 'reply' ? spec.writing.ai?.fallbackReply : spec.writing.ai?.fallbackDm;
    if (!fallback) return { skip: 'guard' };
    const text = outgoing(noahSnsFinalText(spec, which, renderTemplate(fallback, event.actorName)));
    return guard(text) ? { text, source: 'fallback' } : { skip: 'guard' };
  }
  /**
   * 任せ方の send の段（予約投稿の publish と同じ読み方。lib/noah-sns-posts.ts）。閉じている時（screen-only）は、画面でルールを動かした事を許可として扱う。
   * go は出してよい。used は、本人の許可を 1 回使った（待ってから送り直す時に、もう一度聞かない）。読めない時は待つ。
   */
  async function trustGate(rule: NoahSnsRule, eventId: string, target: string): Promise<'go' | 'used' | 'wait' | 'stop'> {
    if (!deps.trust) return 'go';
    try {
      const outcome = await deps.trust.request(rule.ownerId, { category: 'send', source: 'sns-reply', sourceRef: rule.id, actionKey: `sns-reply:${eventId}`, target });
      if (outcome.decision === 'trust' || outcome.decision === 'tell') return 'go';
      if (outcome.decision !== 'ask') return 'stop';
      if (!('request' in outcome)) return 'go';
      if (outcome.request.state !== 'approved') return 'wait';
      return await deps.trust.consume(rule.ownerId, outcome.request.id) ? 'used' : 'stop';
    } catch { return 'wait'; }
  }
  async function withToken(account: NoahSnsAccount & { tokenCipher: string | null }): Promise<NoahSnsAccountWithToken | null> {
    if (!deps.cipher || !account.tokenCipher) return null;
    const { tokenCipher, ...rest } = account;
    const aad = noahSnsTokenAad(account.provider, account.accountId);
    try {
      const token = await deps.cipher.open(account.ownerId, aad, tokenCipher);
      const adapter = deps.adapters[account.provider];
      const now = deps.now();
      const expiresAt = account.tokenExpiresAt;
      const advance = adapter?.refreshInAdvanceMs;
      if (advance !== undefined && expiresAt !== null && expiresAt <= now) return null;
      if (!adapter?.refreshToken || !deps.config || expiresAt === null || expiresAt - now > (advance ?? 60_000)) {
        return { ...rest, token };
      }
      const renewed = await adapter.refreshToken(token, deps.config, deps.fetch, now);
      if (!renewed) return expiresAt > deps.now() ? { ...rest, token } : null;
      const sealed = await deps.cipher.seal(account.ownerId, aad, renewed.token);
      if (await deps.store.replaceToken(account.ownerId, account.provider, account.accountId, sealed, renewed.expiresAt, tokenCipher, undefined, account.revision)) {
        return { ...rest, token: renewed.token, tokenExpiresAt: renewed.expiresAt };
      }
      // A disconnect or a replacement grant takes precedence over the in-flight refresh.
      const current = await deps.store.account(account.ownerId, account.provider, account.accountId);
      if (!current?.tokenCipher || current.revision !== account.revision || current.status !== 'active' || current.sending !== 'on' ||
          (current.tokenExpiresAt !== null && current.tokenExpiresAt <= now)) return null;
      const { tokenCipher: currentCipher, ...active } = current;
      return { ...active, token: await deps.cipher.open(account.ownerId, aad, currentCipher) };
    } catch {
      return null;
    }
  }

  async function process(eventId: string): Promise<string> {
    const claimed = await deps.store.claimEvent(eventId);
    if (!claimed) return 'not-claimed';
    const { record } = claimed;
    // 前の回に公開の返事だけ送れて、DM が上限で待っていた行（送った事と文は、記録に残っている）。
    const already = record.replyExternalId;
    const finish = async (given: Parameters<NoahSnsStore['finishEvent']>[1]) => {
      // 1 通でも送った物は、残りを送れなくても「送った」。残りの理由は error_code に残す。
      const patch: typeof given = already && given.status !== 'sent'
        ? { status: 'sent' as const, ruleId: record.ruleId, sentReplyText: record.sentReplyText, replyExternalId: already, errorCode: given.errorCode ?? given.skipReason ?? given.status } : given;
      await deps.store.finishEvent(record.id, patch); log({ id: record.id, provider: record.provider, status: patch.status, reason: patch.skipReason ?? patch.errorCode ?? null });
      return patch.status;
    };
    const aad = noahSnsEventAad(record.provider, record.accountId, record.eventKey);
    let event: NoahSnsEvent | null = null, held = heldOf(null);
    try {
      const opened: unknown = claimed.pendingCipher && deps.cipher ? await deps.cipher.open(record.ownerId, aad, claimed.pendingCipher) : null;
      event = cleanNoahSnsEvent(opened, record.provider); held = heldOf(opened);
    } catch { event = null; }
    if (!event) return finish({ status: 'skipped', skipReason: 'unreadable' });
    const adapter = deps.adapters[record.provider];
    const account = await deps.store.account(record.ownerId, record.provider, record.accountId);
    if (!adapter || !account || account.status !== 'active' || account.sending !== 'on' ||
      (deps.config && !adapter.ready(deps.config).ok)) return finish({ status: 'skipped', skipReason: 'account-off' });
    // 外してつなぎ直す前に受けた物は、新しいルールで返さない（createdAt は、つなぎ直した時刻）。
    if (record.receivedAt < account.createdAt) return finish({ status: 'skipped', skipReason: 'account-off' });
    const now = deps.now();
    // 受けた文を外せない物（モデルがこれから読む物）は、待っていても 24 時間で終える。
    const textUntil = record.receivedAt + NOAH_SNS_LIMITS.pendingTtlMs;
    if (record.skipReason && !held.trimmed && now >= textUntil) return finish({ status: 'skipped', ruleId: record.ruleId, skipReason: 'expired' });
    let rule: NoahSnsRule | null = null;
    for (const candidate of await deps.store.approvedRules(record.ownerId, record.provider, record.accountId)) {
      if (!candidate.approval || candidate.approval.expiresAt <= now) { await deps.store.systemSetRule(candidate.id, 'expired', 'expired'); continue; }
      // ルールを動かす（また動かす）前に受けた物は、そのルールでは返さない。
      if ((candidate.approval.startedAt ?? 0) > record.receivedAt) continue;
      if (candidate.spec && matchNoahSnsRule(candidate.spec, event, now)) { rule = candidate; break; }
    }
    if (!rule) return finish({ status: 'no_rule' });
    if (noahSnsSelfEvent(event) && !(event.isSelf && account.selfTest)) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'self' });
    const action = rule.spec.action;
    if (action === 'inbox') {
      if (!deps.inbox) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'inbox-unavailable' });
      try {
        const note = event.shares.map((share) => `${share.type}:${share.ref}`).join(' ');
        const links = event.shares.map((share) => share.ref).filter((ref) => /^https?:\/\//iu.test(ref)).slice(0, 10);
        const { ref } = await deps.inbox.receive({ ownerId: record.ownerId, source: `sns:${record.provider}`, title: noahSnsInboxTitle(event), note, links });
        return finish({ status: 'inbox', ruleId: rule.id, inboxRef: ref });
      } catch { return finish({ status: 'failed', ruleId: rule.id, errorCode: 'inbox-failed' }); }
    }
    if (action === 'notify') {
      if (!deps.notify) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'notify-unavailable' });
      try { await deps.notify({ ownerId: record.ownerId, kind: 'event', provider: record.provider, ruleId: rule.id, ruleName: rule.spec.name }); return finish({ status: 'notified', ruleId: rule.id }); } catch { return finish({ status: 'failed', ruleId: rule.id, errorCode: 'notify-failed' }); }
    }
    if (already && record.ruleId !== rule.id) return finish({ status: 'skipped', skipReason: 'rule-changed' });
    const whichs = actionsOf(action).filter((which) => !(already && which === 'reply'));
    const live = rule, source = event;
    const texts: Partial<Record<NoahSnsSendAction, string>> = held.made?.ruleId === rule.id && held.made.sha === rule.snapshotSha256 ? { ...held.made.texts } : {};
    let allowed = held.allowed;
    /** 消さずに待たせる。もう読まない時は、受けた文を外し、ルールに当たった言葉だけを残す。 */
    const hold = async (reason: NoahSnsHoldReason, retryAt: number, sent?: { text: string; externalId: string }) => {
      const trimmed = held.trimmed || live.spec.writing.mode === 'fixed' || whichs.every((which) => texts[which]);
      const said = noahSnsFold(source.text), words = live.spec.condition.keywords.filter((word) => said.includes(noahSnsFold(word))).join(' ');
      const next: Held = { trimmed, allowed, made: Object.keys(texts).length ? { ruleId: live.id, sha: live.snapshotSha256, texts } : null };
      const pendingCipher = await deps.cipher!.seal(record.ownerId, aad, { ...source, ...(trimmed ? { text: words, shares: [] } : {}), held: next });
      const kept = await deps.store.holdEvent(record.id, { reason, ruleId: live.id, ruleRevision: live.revision, accountRevision: account.revision, retryAt: trimmed ? retryAt : Math.min(retryAt, textUntil), pendingCipher,
        sentReplyText: sent?.text ?? record.sentReplyText, replyExternalId: sent?.externalId ?? already });
      // 処理の間に本人が止めた。待たせずに終える（この回で返事を送れていれば、その記録は残す）。
      if (!kept) return finish(sent ? { status: 'sent', ruleId: live.id, sentReplyText: sent.text, replyExternalId: sent.externalId, errorCode: 'account-off' } : { status: 'skipped', ruleId: live.id, skipReason: 'account-off' });
      if (reason === 'quota' || reason === 'budget') await deps.store.deferLimited(record.provider, record.accountId, retryAt);
      log({ id: record.id, provider: record.provider, status: 'held', reason });
      return 'held';
    };
    if (record.provider === 'x') {
      const suppressed = await deps.xOptOut?.({ ownerId: record.ownerId, accountId: record.accountId, actorId: event.actorId, suppress: false }).catch(() => true);
      if (suppressed !== false) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'opt-out' });
      if (noahXRuleProblem(rule.spec, deps.config)) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'x-policy' });
    }
    if (whichs.some((which) => !adapter.canSend(which, event!, now).ok)) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'window' });
    const guide = await guideFor(rule.ownerId, rule.spec);
    if (guide === null) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'agent' });
    // 外の会社の上限に当たっている間は、相手の会社を呼ばずに、同じ列で待つ。
    const full = await deps.store.limitedUntil(record.provider, record.accountId);
    if (full) return hold(full.reason, full.at);
    // 送る所の印を先に書き、その後で「自分より先の印」を数える（ほぼ同時の 2 つの出来事が、両方とも上限を通らないように）。
    const marked = await deps.store.markSending(record.id, rule.id);
    if (!marked) return 'not-claimed';
    const { start } = noahSnsTokyoDay(now);
    const sameActor = await deps.store.earlierSends({ ruleId: rule.id, id: record.id, mark: marked.mark, since: now - rule.spec.limits.perActorHours * 3_600_000, actorId: event.actorId });
    const today = await deps.store.earlierSends({ ruleId: rule.id, id: record.id, mark: marked.mark, since: start });
    // 前の回に返事を送った残り（DM）は、その時に数えてある。
    const limits = already ? { ok: true as const } : noahSnsWithinLimits({ sentToday: today, lastSentToActorAt: sameActor > 0 ? now : null, spec: rule.spec, now });
    if (!limits.ok && limits.reason === 'daily') return sameActor > 0 ? finish({ status: 'skipped', ruleId: rule.id, skipReason: 'actor' }) : hold('daily', start + 86_400_000);
    if (!limits.ok) return finish({ status: 'skipped', ruleId: rule.id, skipReason: limits.reason });
    for (const which of whichs) {
      if (texts[which]) continue;
      const made = await textFor(rule, event, which, adapter, guide);
      if ('skip' in made) {
        if (made.skip !== 'guard') await deps.tellSilent?.({ ownerId: rule.ownerId, provider: rule.provider, ruleId: rule.id, day: noahSnsTokyoDay(now).day }).catch(() => undefined);
        return finish({ status: 'skipped', ruleId: rule.id, skipReason: made.skip });
      }
      texts[which] = made.text;
    }
    const opened = await withToken(account);
    if (!opened) return finish({ status: 'failed', ruleId: rule.id, errorCode: 'token-unavailable' });
    if (!allowed) {
      const gate = await trustGate(rule, record.id, adapter.label);
      if (gate === 'stop') return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'trust' });
      if (gate === 'wait') return hold('trust-wait', now + TRUST_RETRY_MS);
      allowed = gate === 'used';
    }
    const budgets: Partial<Record<NoahSnsSendAction, NoahSnsBudgetDecision>> = {};
    for (const which of whichs) {
      if (adapter.capabilities.pricing === 'metered') {
        const budget = await deps.budget?.check({ ownerId: rule.ownerId, provider: rule.provider, action: which })
          .catch(() => ({ ok: false as const, reason: 'budget' }));
        if (budget?.ok !== true) return hold('budget', noahSnsRetryAt(rule.provider, 'budget', now));
        budgets[which] = budget;
      }
    }
    const ownerScope = await ownerScopeFor(rule.ownerId);
    const sent: Partial<Record<NoahSnsSendAction, string>> = {};
    let failure: { status: number; code: string } | null = null, agentGone = false;
    for (const which of whichs) {
      const text = texts[which]!;
      try {
        // 文を作っている間・待っている間に、本人がその Agent を使えなくなった時は、送らない。
        if (await guideFor(rule.ownerId, rule.spec) === null) { agentGone = true; break; }
        const currentRule = await deps.store.rule(rule.ownerId, rule.id);
        const currentAccount = await deps.store.account(account.ownerId, account.provider, account.accountId);
        if (!currentRule || currentRule.revision !== rule.revision || !currentAccount ||
            currentAccount.revision !== opened.revision) throw Error('authorization-changed');
        if (record.provider === 'x' && await deps.xOptOut?.({
          ownerId: record.ownerId, accountId: record.accountId, actorId: event.actorId, suppress: false,
        }) !== false) throw Error('opt-out');
        await authorizeNoahSnsSend({ rule: currentRule, account: currentAccount, ownerScope, now: deps.now(), event, outgoing: { provider: rule.provider, accountId: rule.accountId, targetRef: event.targetRef, action: which, text }, adapter, budget: budgets[which] });
      } catch { failure = { status: 409, code: 'authorize' }; break; }
      let result: Awaited<ReturnType<NoahSnsAdapter['send']>>;
      try { result = await adapter.send({ action: which, account: opened, event, text }, { fetch: deps.fetch }); } catch { result = { ok: false, status: 0, code: 'network' }; }
      if (!result.ok) {
        if (limited(result)) {
          // 送られていない。消さずに待たせ、残りだけを後で送る（もう送れた公開の返事は、送り直さない）。
          if (sent.reply) await deps.store.bumpSent(rule.id);
          return hold('quota', noahSnsRetryAt(rule.provider, 'quota', deps.now()), sent.reply ? { text: texts.reply!, externalId: sent.reply } : undefined);
        }
        failure = { status: result.status, code: result.code || `http-${result.status}` }; break;
      }
      sent[which] = result.externalId;
    }
    const any = Object.keys(sent).length > 0;
    if (agentGone && !any) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'agent' });
    if (any && !already) await deps.store.bumpSent(rule.id);
    const status = await finish({
      status: any ? 'sent' : 'failed', ruleId: rule.id,
      sentReplyText: sent.reply ? texts.reply : record.sentReplyText, sentDmText: sent.dm ? texts.dm : null,
      replyExternalId: sent.reply ?? already, dmExternalId: sent.dm ?? null, errorCode: failure?.code ?? (agentGone ? 'agent' : null),
    });
    if (failure) {
      if (failure.status === 401 || failure.status === 403) await deps.store.updateAccount(account.ownerId, account.provider, account.accountId, { status: 'error', errorCode: failure.code }, opened.revision).catch(() => false);
      const recent = await deps.store.recentOutcomes(rule.id, NOAH_SNS_LIMITS.failuresToPause);
      if (recent.length === NOAH_SNS_LIMITS.failuresToPause && recent.every((item) => item.status === 'failed' && item.errorCode === failure!.code)) {
        const paused = await deps.store.systemSetRule(rule.id, 'paused', `failed:${failure.code}`.slice(0, 80));
        if (paused && deps.notify) await deps.notify({ ownerId: rule.ownerId, kind: 'paused', provider: rule.provider, ruleId: rule.id, ruleName: rule.spec.name, reason: failure.code }).catch(() => undefined);
      }
    }
    return status;
  }

  async function receive(provider: NoahSnsProvider, events: unknown[]): Promise<{ received: number; duplicates: number; ignored: number }> {
    const counts = { received: 0, duplicates: 0, ignored: 0 }, fresh: string[] = [];
    if (!NOAH_SNS_PROVIDERS.includes(provider) || !deps.cipher) return { ...counts, ignored: events.length };
    for (const raw of events) {
      const event = cleanNoahSnsEvent(raw, provider);
      // Noah が送った物の写しは捨てる。
      if (!event || event.isEcho) { counts.ignored += 1; continue; }
      // だれの物か分からない知らせは残さない。
      const account = await deps.store.accountByExternal(provider, event.accountId);
      if (!account) { counts.ignored += 1; continue; }
      if (event.isSelf && !account.selfTest) { counts.ignored += 1; continue; }
      if (provider === 'x' && xRequestsStop(event.text)) {
        if (!deps.xOptOut) throw Error('x-opt-out-unavailable');
        await deps.xOptOut({ ownerId: account.ownerId, accountId: account.accountId, actorId: event.actorId, suppress: true });
        counts.ignored += 1;
        continue;
      }
      const id = uuid();
      const pending = await deps.cipher.seal(account.ownerId, noahSnsEventAad(provider, account.accountId, event.eventKey), event);
      const inserted = await deps.store.insertEvent({ id, ownerId: account.ownerId, provider, accountId: account.accountId, eventKey: event.eventKey, kind: event.kind, actorId: event.actorId, targetRef: event.targetRef, occurredAt: event.occurredAt || deps.now(), pendingCipher: pending });
      if (!inserted) { counts.duplicates += 1; continue; }
      counts.received += 1;
      fresh.push(id);
    }
    // 1 回の知らせで 5 件を超えた分は、時刻の合図（tick）に任せる。
    const inline = fresh.slice(0, NOAH_SNS_LIMITS.receiveInline);
    if (inline.length) {
      const started = deps.now();
      const work = (async () => { for (const id of inline) if (deps.now() - started < RECEIVE_RUN_MS) await process(id).catch((error) => log({ id, status: 'error', reason: error instanceof Error ? error.message.slice(0, 60) : 'error' })); })();
      if (deps.waitUntil) deps.waitUntil(work); else await work;
    }
    return counts;
  }

  async function tick(): Promise<{ processed: number; polled: number; purged: number }> {
    const now = deps.now();
    let processed = 0, polled = 0;
    for (const id of await deps.store.dueEvents(now - NOAH_SNS_LIMITS.processDelayMs, NOAH_SNS_LIMITS.tickBatch)) {
      if (deps.now() - now >= TICK_RUN_MS) break;
      try { if (await process(id) !== 'not-claimed') processed += 1; } catch { /* 次の合図で取り直す。 */ }
    }
    for (const adapter of Object.values(deps.adapters)) {
      if (!adapter || (deps.config && !adapter.ready(deps.config).ok)) continue;
      if (deps.config && adapter.refreshInAdvanceMs && adapter.refreshToken) {
        const accounts = await deps.store.accountsToRenew(adapter.provider, now, now + adapter.refreshInAdvanceMs);
        await Promise.all(accounts.map(account => withToken(account)));
      }
      if (!adapter.poll || !adapter.capabilities.pollEveryMs) continue;
      const before = now - adapter.capabilities.pollEveryMs;
      for (const account of await deps.store.accountsToPoll(adapter.provider, before)) {
        if (!await deps.store.claimPoll(account, before, now).catch(() => false)) continue;
        const opened = await withToken(account);
        if (!opened) continue;
        const current = await deps.store.account(account.ownerId, account.provider, account.accountId);
        if (!current || current.revision !== opened.revision || current.status !== 'active' || current.sending !== 'on') continue;
        try {
          // 外していた間・止めていた間の、古いコメントには返さない（つなぎ直した時刻か、24 時間前の、新しい方から読む）。
          const oldest = now - NOAH_SNS_LIMITS.pendingTtlMs;
          const events = await adapter.poll(opened, { fetch: deps.fetch }, account.lastPollAt === null ? oldest : Math.max(oldest, account.lastPollAt, account.createdAt));
          polled += 1;
          await receive(adapter.provider, events);
        } catch { await deps.store.updateAccount(account.ownerId, account.provider, account.accountId, { errorCode: 'poll-failed' }, opened.revision).catch(() => false); }
      }
    }
    // 送る所の印のまま 10 分たった行（処理の途中で止まった）は failed（stuck）にする。送り直さない（相手へ 2 通にしない）。
    await deps.store.failStuck(now - 10 * 60_000);
    const purged = await deps.store.purgePending(now - NOAH_SNS_LIMITS.pendingTtlMs, now - NOAH_SNS_HOLD_MS);
    return { processed, polled, purged };
  }

  /**
   * 試す: 当たるかどうかと、送られる文を返す。何も送らない。ルールも出来事も保存しない
   * （モデルを呼んだ時だけ、1 日の枠の回数を数える）。
   */
  async function preview(input: { ownerId: string; provider: NoahSnsProvider; spec: unknown; sample: { kind: NoahSnsEventKind; text: string; name: string } }) {
    const adapter = deps.adapters[input.provider];
    if (!adapter) return { ok: false as const, field: 'provider', message: 'この SNS は、まだつなげません。札に理由があります。' };
    let spec: NoahSnsRuleSpec;
    try { spec = requireNoahSnsRule(input.spec, adapter); } catch (error) { return { ok: false as const, field: (error as { field?: string }).field ?? 'spec', message: (error as Error).message }; }
    if (input.provider === 'x') {
      const problem = noahXRuleProblem(spec, deps.config);
      if (problem) return { ok: false as const, field: 'action', message: problem };
    }
    const guide = await guideFor(input.ownerId, spec);
    if (guide === null) return { ok: false as const, field: 'writing.agent', message: NOAH_SNS_AGENT_UNUSABLE };
    const now = deps.now();
    const event: NoahSnsEvent = {
      provider: input.provider, accountId: 'preview-account', kind: input.sample.kind, eventKey: `${input.provider}:${input.sample.kind}:preview`, actorId: 'preview-actor',
      actorName: noahSnsSafeName(input.sample.name), text: input.sample.text, targetRef: 'preview-target', postRef: '', parentRef: '', shares: [], occurredAt: now, isSelf: false, isEcho: false,
    };
    const matched = matchNoahSnsRule({ ...spec, trigger: { ...spec.trigger, posts: 'all' } }, event, now)
      && (input.provider !== 'x' || !xRequestsStop(input.sample.text));
    const outputs: { which: NoahSnsSendAction; index: number | null; text: string; source: Made['source']; ok: boolean; reason: string | null }[] = [];
    if (matched) for (const which of actionsOf(spec.action)) {
      const outgoing = (text: string) => noahSnsProviderText(input.provider, which, text);
      if (spec.writing.mode === 'fixed') {
        const texts = which === 'reply' ? spec.writing.replyTexts : spec.writing.dmTexts;
        texts.forEach((_, index) => {
          const text = outgoing(renderNoahSnsFixed(spec, which, index, event)), guard = snsOutputGuard({ text, which, spec, event, adapter });
          outputs.push({ which, index, text, source: 'fixed', ok: guard.ok, reason: guard.ok ? null : guard.reason });
        });
      } else {
        const model = await generated(input.ownerId, spec, event, which, guide);
        if (model && 'skip' in model) { outputs.push({ which, index: null, text: '', source: 'model', ok: false, reason: model.skip }); continue; }
        const modelText = model ? outgoing(noahSnsFinalText(spec, which, model.text)) : '';
        const modelGuard = model ? snsOutputGuard({ text: modelText, which, spec, event, adapter }) : null;
        if (model) outputs.push({ which, index: null, text: modelText, source: 'model', ok: !!modelGuard?.ok, reason: modelGuard && !modelGuard.ok ? modelGuard.reason : null });
        if (!modelGuard?.ok) {
          const fallback = which === 'reply' ? spec.writing.ai?.fallbackReply : spec.writing.ai?.fallbackDm;
          const text = fallback ? outgoing(noahSnsFinalText(spec, which, renderTemplate(fallback, event.actorName))) : '';
          const guard = text ? snsOutputGuard({ text, which, spec, event, adapter }) : { ok: false as const, reason: 'empty' as const };
          outputs.push({ which, index: null, text, source: 'fallback', ok: guard.ok, reason: guard.ok ? null : guard.reason });
        }
      }
    }
    return { ok: true as const, matched, action: spec.action, outputs, modelAvailable: !!deps.generate };
  }

  /** openAccount は、予約投稿（lib/noah-sns-posts.ts）が同じトークンの更新を使うための口。 */
  return { receive, process, tick, preview, openAccount: withToken };
}
export type NoahSnsEngine = ReturnType<typeof createNoahSnsEngine>;
