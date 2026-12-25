/**
 * SNS の拡張の本体（task 231 の手順 4）。SNS を知らない（違いは NoahSnsAdapter に閉じ込める）。
 * 受ける → 重複を捨てる → ルールに当てる → 文を作る → 守りを通す → 送る → 記録する。
 * deps は全部入れ替えられる（試験では偽物）。送る道は、必ず authorizeNoahSnsSend を通る。
 */
import {
  matchNoahSnsRule, noahSnsAiPrompt, noahSnsCleanModelText, noahSnsFinalText, noahSnsInboxTitle, noahSnsSafeName,
  noahSnsSelfEvent, noahSnsWithinLimits, renderNoahSnsFixed, requireNoahSnsRule, snsOutputGuard, NOAH_SNS_EVENT_KINDS, NOAH_SNS_LIMITS,
  NOAH_SNS_PROVIDERS, type NoahSnsAccount, type NoahSnsAccountWithToken, type NoahSnsAdapter, type NoahSnsConfig, type NoahSnsEvent, type NoahSnsEventKind,
  type NoahSnsFetch, type NoahSnsProvider, type NoahSnsRule, type NoahSnsRuleSpec, type NoahSnsSendAction,
} from './noah-sns-core.ts';
import { authorizeNoahSnsSend, type NoahSnsBudgetDecision } from './noah-sns-broker.ts';
import { noahSnsEventAad, noahSnsTokenAad, type NoahSnsCipher } from './noah-sns-accounts.ts';
import { noahSnsTokyoDay, type NoahSnsStore } from './noah-sns-store.ts';
import { ownerScopeFor } from './owner-intent.ts';
import { noahSnsProviderText, noahXRuleProblem } from './noah-sns-x-policy.ts';
import { xRequestsStop } from './noah-sns-x.ts';
import { NOAH_SNS_TRUST_SOURCE, noahSnsOutboundPath, noahSnsSendDeps, type SnsTrust } from './noah-sns-trust.ts';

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
  generate?: NoahSnsGenerate;
  inbox?: NoahSnsInbox;
  notify?: NoahSnsNotify;
  budget?: { check(input: { ownerId: string; provider: NoahSnsProvider; action: NoahSnsSendAction }): Promise<NoahSnsBudgetDecision>;
    /** 取った枠を返す（本人の任せ方で送らなかった時）。 */
    release?(input: { ownerId: string; provider: NoahSnsProvider; action: NoahSnsSendAction }): Promise<void> };
  /** 本人の任せ方（lib/noah-sns-trust.ts）。NOAH_TRUST が閉じている間は渡さない（渡さない時の動きは、今のまま）。 */
  trust?: SnsTrust;
  xOptOut?: (input: { ownerId: string; accountId: string; actorId: string; suppress: boolean }) => Promise<boolean>;
  waitUntil?: (work: Promise<unknown>) => void;
  uuid?: () => string;
  log?: (line: Record<string, unknown>) => void;
};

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

  /** モデルで文を作る（1 日の枠の内だけ）。作れない時は null。 */
  async function generated(ownerId: string, spec: NoahSnsRuleSpec, event: NoahSnsEvent, which: NoahSnsSendAction): Promise<string | null> {
    if (!deps.generate) return null;
    const { day } = noahSnsTokyoDay(deps.now());
    const used = await deps.store.modelCalls(day, ownerId);
    if (used.mine >= NOAH_SNS_LIMITS.modelPerOwnerDaily || used.total >= NOAH_SNS_LIMITS.modelGlobalDaily) return null;
    await deps.store.bumpModel(day, ownerId);
    try { return noahSnsCleanModelText(await deps.generate(noahSnsAiPrompt(spec, event, which))); } catch { return null; }
  }
  /** 送る文。守りに通った物だけ。モデルの文が外れたら代わりの文。代わりの文も外れたら null。 */
  async function textFor(rule: Pick<NoahSnsRule, 'ownerId' | 'spec' | 'sentCount'>, event: NoahSnsEvent, which: NoahSnsSendAction, adapter: NoahSnsAdapter): Promise<{ text: string; source: 'fixed' | 'model' | 'fallback' } | null> {
    const spec = rule.spec, guard = (text: string) => snsOutputGuard({ text, which, spec, event, adapter }).ok;
    const outgoing = (text: string) => noahSnsProviderText(adapter.provider, which, text);
    if (spec.writing.mode === 'fixed') {
      const texts = which === 'reply' ? spec.writing.replyTexts : spec.writing.dmTexts;
      const text = outgoing(renderNoahSnsFixed(spec, which, rule.sentCount % Math.max(texts.length, 1), event));
      return text && guard(text) ? { text, source: 'fixed' } : null;
    }
    const model = await generated(rule.ownerId, spec, event, which);
    if (model) {
      const text = outgoing(noahSnsFinalText(spec, which, model));
      if (guard(text)) return { text, source: 'model' };
    }
    const fallback = which === 'reply' ? spec.writing.ai?.fallbackReply : spec.writing.ai?.fallbackDm;
    if (!fallback) return null;
    const text = outgoing(noahSnsFinalText(spec, which, renderTemplate(fallback, event.actorName)));
    return guard(text) ? { text, source: 'fallback' } : null;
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
    const finish = async (patch: Parameters<NoahSnsStore['finishEvent']>[1]) => { await deps.store.finishEvent(record.id, patch); log({ id: record.id, provider: record.provider, status: patch.status, reason: patch.skipReason ?? patch.errorCode ?? null }); return patch.status; };
    let event: NoahSnsEvent | null = null;
    try { event = claimed.pendingCipher && deps.cipher ? cleanNoahSnsEvent(await deps.cipher.open(record.ownerId, noahSnsEventAad(record.provider, record.accountId, record.eventKey), claimed.pendingCipher), record.provider) : null; } catch { event = null; }
    if (!event) return finish({ status: 'skipped', skipReason: 'unreadable' });
    const adapter = deps.adapters[record.provider];
    const account = await deps.store.account(record.ownerId, record.provider, record.accountId);
    if (!adapter || !account || account.status !== 'active' || account.sending !== 'on' ||
      (deps.config && !adapter.ready(deps.config).ok)) return finish({ status: 'skipped', skipReason: 'account-off' });
    const now = deps.now();
    let rule: NoahSnsRule | null = null;
    for (const candidate of await deps.store.approvedRules(record.ownerId, record.provider, record.accountId)) {
      if (!candidate.approval || candidate.approval.expiresAt <= now) { await deps.store.systemSetRule(candidate.id, 'expired', 'expired'); continue; }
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
    const whichs = actionsOf(action);
    if (record.provider === 'x') {
      const suppressed = await deps.xOptOut?.({ ownerId: record.ownerId, accountId: record.accountId, actorId: event.actorId, suppress: false }).catch(() => true);
      if (suppressed !== false) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'opt-out' });
      if (noahXRuleProblem(rule.spec, deps.config)) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'x-policy' });
    }
    if (whichs.some((which) => !adapter.canSend(which, event!, now).ok)) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'window' });
    // 送る所の印を先に書き、その後で「自分より先の印」を数える（ほぼ同時の 2 つの出来事が、両方とも上限を通らないように）。
    const marked = await deps.store.markSending(record.id, rule.id);
    if (!marked) return 'not-claimed';
    const { start } = noahSnsTokyoDay(now);
    const sameActor = await deps.store.earlierSends({ ruleId: rule.id, id: record.id, mark: marked.mark, since: now - rule.spec.limits.perActorHours * 3_600_000, actorId: event.actorId });
    const today = await deps.store.earlierSends({ ruleId: rule.id, id: record.id, mark: marked.mark, since: start });
    const limits = noahSnsWithinLimits({ sentToday: today, lastSentToActorAt: sameActor > 0 ? now : null, spec: rule.spec, now });
    if (!limits.ok) return finish({ status: 'skipped', ruleId: rule.id, skipReason: limits.reason });
    const texts: Partial<Record<NoahSnsSendAction, string>> = {};
    const budgets: Partial<Record<NoahSnsSendAction, NoahSnsBudgetDecision>> = {};
    for (const which of whichs) {
      if (adapter.capabilities.pricing === 'metered') {
        const budget = await deps.budget?.check({ ownerId: rule.ownerId, provider: rule.provider, action: which })
          .catch(() => ({ ok: false as const, reason: 'budget' }));
        if (budget?.ok !== true) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'budget' });
        budgets[which] = budget;
      }
      const made = await textFor(rule, event, which, adapter);
      if (!made) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'guard' });
      texts[which] = made.text;
    }
    const opened = await withToken(account);
    if (!opened) return finish({ status: 'failed', ruleId: rule.id, errorCode: 'token-unavailable' });
    const ownerScope = await ownerScopeFor(rule.ownerId);
    const sent: Partial<Record<NoahSnsSendAction, string>> = {};
    let failure: { status: number; code: string } | null = null;
    // 本人の任せ方は、つなぎ役が最初に外へ書く、その直前に 1 回だけ読む。予算・文・トークン・SNS の枠・送る直前の確かめで落ちた返事では、
    // 本人に聞かず、「知らせた」の行も書かず、許可も使わない。
    let verdict: 'run' | 'wait' | 'stop' | null = deps.trust ? null : 'run';
    const asked = { ownerId: rule.ownerId, eventId: record.id, ruleSha256: rule.snapshotSha256, actions: whichs, label: adapter.label };
    const gate = async () => {
      verdict ??= await deps.trust!(asked);
      return verdict === 'run';
    };
    const sendDeps = noahSnsSendDeps(deps.fetch, whichs.map(noahSnsOutboundPath), gate);
    for (const which of whichs) {
      const text = texts[which]!;
      try {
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
      try { result = await adapter.send({ action: which, account: opened, event, text }, sendDeps); } catch { result = { ok: false, status: 0, code: 'network' }; }
      // 任せ方が止めた時は、まだ何も外へ出ていない（つなぎ役の答えは見ない）。
      const held = verdict as 'run' | 'wait' | 'stop' | null;
      if (held === 'wait' || held === 'stop') {
        for (const action of whichs) if (budgets[action]) await deps.budget?.release?.({ ownerId: rule.ownerId, provider: rule.provider, action }).catch(() => undefined);
        if (held === 'stop') return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'trust' });
        // 送る所の印を外し、出来事を「処理を待っている」に戻す。答えが出たら、次の合図（tick）が取る。
        await deps.store.waitEvent(record.id, claimed.pendingCipher!);
        log({ id: record.id, provider: record.provider, status: 'waiting', reason: 'trust' });
        return 'waiting';
      }
      if (!result.ok) {
        if (result.code === 'quota' && Object.keys(sent).length === 0) return finish({ status: 'skipped', ruleId: rule.id, skipReason: 'quota' });
        failure = { status: result.status, code: result.code || `http-${result.status}` }; break;
      }
      sent[which] = result.externalId;
    }
    const any = Object.keys(sent).length > 0;
    if (any) await deps.store.bumpSent(rule.id);
    const status = await finish({
      status: any ? 'sent' : 'failed', ruleId: rule.id,
      sentReplyText: sent.reply ? texts.reply : null, sentDmText: sent.dm ? texts.dm : null,
      replyExternalId: sent.reply ?? null, dmExternalId: sent.dm ?? null, errorCode: failure?.code ?? null,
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
    for (const raw of events.slice(0, 100)) {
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
      const work = (async () => { for (const id of inline) await process(id).catch((error) => log({ id, status: 'error', reason: error instanceof Error ? error.message.slice(0, 60) : 'error' })); })();
      if (deps.waitUntil) deps.waitUntil(work); else await work;
    }
    return counts;
  }

  async function tick(): Promise<{ processed: number; polled: number; purged: number }> {
    const now = deps.now();
    let processed = 0, polled = 0;
    for (const id of await deps.store.dueEvents(now - NOAH_SNS_LIMITS.processDelayMs, NOAH_SNS_LIMITS.tickBatch, deps.trust ? NOAH_SNS_TRUST_SOURCE : undefined)) {
      try { if (!['not-claimed', 'waiting'].includes(await process(id))) processed += 1; } catch { /* 次の合図で取り直す。 */ }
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
          const events = await adapter.poll(opened, { fetch: deps.fetch }, account.lastPollAt ?? now - NOAH_SNS_LIMITS.pendingTtlMs);
          polled += 1;
          await receive(adapter.provider, events);
        } catch { await deps.store.updateAccount(account.ownerId, account.provider, account.accountId, { errorCode: 'poll-failed' }, opened.revision).catch(() => false); }
      }
    }
    // 送る所の印のまま 10 分たった行（処理の途中で止まった）は failed（stuck）にする。送り直さない（相手へ 2 通にしない）。
    await deps.store.failStuck(now - 10 * 60_000);
    const purged = await deps.store.purgePending(now - NOAH_SNS_LIMITS.pendingTtlMs);
    return { processed, polled, purged };
  }

  /**
   * 試す: 当たるかどうかと、送られる文を返す。何も送らない。ルールも出来事も保存しない
   * （モデルを呼んだ時だけ、1 日の枠の回数を数える）。
   */
  async function preview(input: { ownerId: string; provider: NoahSnsProvider; spec: unknown; sample: { kind: NoahSnsEventKind; text: string; name: string } }) {
    const adapter = deps.adapters[input.provider];
    if (!adapter) return { ok: false as const, field: 'provider', message: 'このSNSは準備中です。' };
    let spec: NoahSnsRuleSpec;
    try { spec = requireNoahSnsRule(input.spec, adapter); } catch (error) { return { ok: false as const, field: (error as { field?: string }).field ?? 'spec', message: (error as Error).message }; }
    if (input.provider === 'x') {
      const problem = noahXRuleProblem(spec, deps.config);
      if (problem) return { ok: false as const, field: 'action', message: problem };
    }
    const now = deps.now();
    const event: NoahSnsEvent = {
      provider: input.provider, accountId: 'preview-account', kind: input.sample.kind, eventKey: `${input.provider}:${input.sample.kind}:preview`, actorId: 'preview-actor',
      actorName: noahSnsSafeName(input.sample.name), text: input.sample.text, targetRef: 'preview-target', postRef: '', parentRef: '', shares: [], occurredAt: now, isSelf: false, isEcho: false,
    };
    const matched = matchNoahSnsRule({ ...spec, trigger: { ...spec.trigger, posts: 'all' } }, event, now)
      && (input.provider !== 'x' || !xRequestsStop(input.sample.text));
    const outputs: { which: NoahSnsSendAction; index: number | null; text: string; source: 'fixed' | 'model' | 'fallback'; ok: boolean; reason: string | null }[] = [];
    if (matched) for (const which of actionsOf(spec.action)) {
      const outgoing = (text: string) => noahSnsProviderText(input.provider, which, text);
      if (spec.writing.mode === 'fixed') {
        const texts = which === 'reply' ? spec.writing.replyTexts : spec.writing.dmTexts;
        texts.forEach((_, index) => {
          const text = outgoing(renderNoahSnsFixed(spec, which, index, event)), guard = snsOutputGuard({ text, which, spec, event, adapter });
          outputs.push({ which, index, text, source: 'fixed', ok: guard.ok, reason: guard.ok ? null : guard.reason });
        });
      } else {
        const model = await generated(input.ownerId, spec, event, which);
        const modelText = model ? outgoing(noahSnsFinalText(spec, which, model)) : '';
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

  return { receive, process, tick, preview };
}
export type NoahSnsEngine = ReturnType<typeof createNoahSnsEngine>;
