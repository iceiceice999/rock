/**
 * SNS の拡張の口（task 231 の手順 6）。本人の確かめ・origin の比較・OWNER_SCOPE_HEADER・JSON だけ・本文の上限は、今の Noah の口の型に合わせる。
 * 知らせの口だけは、相手の会社の署名で確かめる（本人の Cookie を使わない）。署名が合わなければ 401 で、何も保存しない。
 *
 * GET  /api/noah/sns/<provider>/webhook   知らせの確かめ（hub.challenge）
 * POST /api/noah/sns/<provider>/webhook   知らせ（256KB まで）→ 受ける → すぐ 200
 * GET  /api/noah/sns/<provider>/connect   同意の画面へ（state は本人と 10 分の期限の署名つき）
 * GET  /api/noah/sns/<provider>/callback  同意の後。トークンを暗号にして保存し、/noah/sns へ戻す
 * GET|POST /api/noah/sns/accounts          一覧・外す・全部を止める・また動かす・自分で試す
 * GET|POST /api/noah/sns/rules             一覧・下書きを作る。?agent=<upload|personal>:<id> は、その Agent と、開いている下書き
 * GET|PUT|POST /api/noah/sns/rules/<id>    1 つ・直す・命令（approve・pause・resume・stop・renew・delete）
 * POST /api/noah/sns/rules/preview         試す（何も送らない・何も保存しない）
 * GET|POST /api/noah/sns/posts            予約投稿の一覧・下書き・命令（create・edit・schedule・cancel）
 * GET  /api/noah/sns/events                記録（本人の物だけ。?id= で 1 件）
 */
import { NoahAgentError } from './noah-agent-upload.ts';
import { boundedNoahBody } from './noah-agent-api.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from './owner-intent.ts';
import {
  requireNoahSnsRule, ruleSnapshotSha256, NOAH_SNS_CONFIRMATION, NOAH_SNS_EVENT_KINDS, NOAH_SNS_LIMITS, NOAH_SNS_PROVIDERS,
  NOAH_SNS_AGENT_WAITING, type NoahSnsAdapter, type NoahSnsConfig, type NoahSnsEventKind, type NoahSnsFetch, type NoahSnsProvider, type NoahSnsRule,
} from './noah-sns-core.ts';
import { noahSnsConnectState, noahSnsTokenAad, readNoahSnsConnectStateDetails, type NoahSnsCipher } from './noah-sns-accounts.ts';
import { noahSnsTokyoDay, NoahSnsUnavailable, type NoahSnsStore } from './noah-sns-store.ts';
import type { NoahSnsEngine } from './noah-sns-engine.ts';
import { parseNoahSnsAgentKey } from './noah-sns-agent.ts';
import type { NoahSnsAgentReader } from './noah-sns-agent-store.ts';
import { sha256Hex } from './noah-connect-requirements.ts';
import { noahSnsProviderViews } from './noah-sns-adapters.ts';
import { noahXRuleProblem } from './noah-sns-x-policy.ts';
import { noahSnsPostReason } from './noah-sns-post-draft.ts';
import type { NoahSnsPost, NoahSnsPosts } from './noah-sns-posts.ts';
import { MAIL_GMAIL_SEND_SCOPE } from './noah-sns-mail.ts';

export const NOAH_SNS_CONSENT_VERSION = 'noah-sns-consent/1';
export const NOAH_SNS_WEBHOOK_LIMIT = 256 * 1024;
export type NoahSnsApiDeps = {
  authenticate: (request: Request) => Promise<string>;
  store: NoahSnsStore;
  engine: NoahSnsEngine;
  adapters: Partial<Record<NoahSnsProvider, NoahSnsAdapter>>;
  cipher: NoahSnsCipher | null;
  /** 同意の state の署名に使う鍵（NOAH_SNS_TOKEN_KEY）。 */
  stateKey: string | null;
  config: NoahSnsConfig;
  fetch: NoahSnsFetch;
  now: () => number;
  uuid?: () => string;
  waitUntil?: (work: Promise<unknown>) => void;
  /** モデル（Workers AI の結び付け）が使えるか。無い・偽の間は「モデルが書く」形を保存も動かしもしない。 */
  modelAvailable?: boolean;
  /** 本人が使える Agent だけを返す。無い時は、Agent つきのルールを作れない。 */
  agent?: NoahSnsAgentReader;
  /** Agent がルールの文を書く道（エンジン）がつながっているか。偽の間は、下書きだけ作れて、試しも動かしもしない。 */
  agentWriter?: boolean;
  /** 予約投稿（設定 NOAH_SNS_POSTS が on の時だけ渡す）。 */
  posts?: NoahSnsPosts;
};

const headers = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
function failure(error: unknown) {
  if (error instanceof NoahSnsUnavailable) return json({ error: error.message, code: 'setup-required' }, 503);
  if (error instanceof NoahAgentError) return json({ error: error.message, ...((error as { field?: string }).field ? { field: (error as { field?: string }).field } : {}) }, error.status);
  if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: '入力の形を確かめてください。' }, 400);
  if (error instanceof Error && error.message === 'UNAUTHORIZED') return json({ error: 'サインインしてください。', code: 'signin' }, 401);
  if (error instanceof Error && error.message === 'ORIGIN') return json({ error: '同じNoahから操作してください。' }, 403);
  return json({ error: '今は読めません。少し待ってから、もう一度お試しください。' }, 503);
}
const providerOf = (value: unknown): NoahSnsProvider => {
  if (!NOAH_SNS_PROVIDERS.includes(value as NoahSnsProvider)) throw new NoahAgentError('SNS を確かめてください。', 404);
  return value as NoahSnsProvider;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const ruleIdOf = (value: unknown) => { if (typeof value !== 'string' || !UUID.test(value)) throw new NoahAgentError('ルールを確かめてください。', 404); return value; };
const revisionOf = (value: unknown) => { if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw new NoahAgentError('版を確かめてください。'); return value; };
const accountIdOf = (value: unknown) => { if (typeof value !== 'string' || value.length > 120 || !/^[A-Za-z0-9_.:-]*$/u.test(value)) throw new NoahAgentError('アカウントを確かめてください。'); return value; };
const exactly = (value: Record<string, unknown>, keys: string[]) => {
  const got = Object.keys(value);
  if (got.length !== keys.length || !got.every((key) => keys.includes(key))) throw new NoahAgentError('操作の欄を確かめてください。');
};
const AGENT_UNUSABLE = 'この Agent は、SNS の返事に使えません。';
async function signedIn(deps: NoahSnsApiDeps, request: Request): Promise<string | null> {
  try {
    const owner = await deps.authenticate(request);
    // 名前の無いブラウザの席では、SNS のアカウントをつながない（本人のアカウントが要る）。
    return owner && !owner.startsWith('noah-browser:') ? owner : null;
  } catch (error) { if (error instanceof Error && error.message === 'UNAUTHORIZED') return null; throw error; }
}
/** 書く操作の前の確かめ（同じ Noah から・同じ本人・JSON・本文の上限）。 */
async function writeInput(deps: NoahSnsApiDeps, request: Request, limit: number): Promise<{ owner: string; ownerScope: string; value: Record<string, unknown> }> {
  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) throw new Error('ORIGIN');
  const owner = await signedIn(deps, request);
  if (!owner) throw new Error('UNAUTHORIZED');
  const ownerScope = await ownerScopeFor(owner);
  if (request.headers.get(OWNER_SCOPE_HEADER) !== ownerScope) throw new NoahAgentError('アカウントが変わりました。読み直してください。', 409);
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new NoahAgentError('JSONで操作してください。', 415);
  const input: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await boundedNoahBody(request, limit)));
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new NoahAgentError('入力の形を確かめてください。');
  return { owner, ownerScope, value: input as Record<string, unknown> };
}
const redirect = (location: string) => new Response(null, { status: 302, headers: { ...headers, Location: location } });

/** 画面に出すルール（承認の中の本人の印は出さない）。 */
function ruleView(rule: NoahSnsRule, sentToday: number, now: number) {
  const expiresAt = rule.approval?.expiresAt ?? null;
  return {
    id: rule.id, provider: rule.provider, accountId: rule.accountId, spec: rule.spec, state: rule.state, pauseReason: rule.pauseReason,
    snapshotSha256: rule.snapshotSha256, expiresAt, approvedAt: rule.approval?.approvedAt ?? null, sentCount: rule.sentCount, sentToday,
    renewable: !!expiresAt && (rule.state === 'approved' || rule.state === 'expired') && expiresAt - now <= NOAH_SNS_LIMITS.renewWindowDays * 86_400_000,
    createdAt: rule.createdAt, updatedAt: rule.updatedAt, revision: rule.revision,
  };
}
/** 画面に出す予約（本人の印は出さない）。 */
const postView = ({ ownerId: _ownerId, ...post }: NoahSnsPost) => ({ ...post, reason: noahSnsPostReason(post.state, post.errorCode) });
function accountView(account: Awaited<ReturnType<NoahSnsStore['listAccounts']>>[number], now: number) {
  const expired = account.provider === 'instagram' && account.status === 'active' &&
    account.tokenExpiresAt !== null && account.tokenExpiresAt <= now;
  return {
    provider: account.provider, accountId: account.accountId, username: account.username,
    status: expired ? 'error' : account.status, sending: account.sending, selfTest: account.selfTest,
    errorCode: expired ? 'token-expired' : account.errorCode, tokenExpiresAt: account.tokenExpiresAt,
    scopes: account.scopes, createdAt: account.createdAt, revision: account.revision,
  };
}

export function createNoahSnsApi(deps: NoahSnsApiDeps) {
  const uuid = deps.uuid ?? (() => crypto.randomUUID());
  const adapterFor = (provider: NoahSnsProvider) => { const adapter = deps.adapters[provider]; if (!adapter) throw new NoahAgentError('この SNS は、まだつなげません。札に理由があります。', 404); return adapter; };

  async function webhook(request: Request, providerName: string): Promise<Response> {
    try {
      const provider = providerOf(providerName), adapter = adapterFor(provider), url = new URL(request.url);
      const challengeDuringSetup = request.method === 'GET' && (
        provider === 'x' && !!deps.config.NOAH_X_SNS_CLIENT_SECRET ||
        provider === 'threads' && !!deps.config.NOAH_THREADS_VERIFY_TOKEN && !!deps.config.NOAH_THREADS_APP_SECRET
      );
      if (!challengeDuringSetup && !adapter.ready(deps.config).ok) return json({ error: 'setup-required' }, 503);
      if (request.method === 'GET') {
        if (adapter.verifyChallengeResponse) {
          const verified = await adapter.verifyChallengeResponse(request, deps.config);
          return verified ? new Response(verified.body, { status: verified.status, headers: { ...headers, 'Content-Type': 'application/json' } })
            : json({ error: 'Forbidden' }, 403);
        }
        const challenge = adapter.verifyChallenge?.(url, deps.config) ?? null;
        return challenge === null ? json({ error: 'Forbidden' }, 403) : new Response(challenge, { status: 200, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (request.method !== 'POST') return json({ error: '対応しない操作です。' }, 405);
      let raw: Uint8Array;
      try { raw = await boundedNoahBody(request, NOAH_SNS_WEBHOOK_LIMIT); } catch { return json({ error: 'Too large' }, 413); }
      // LINE signs with the owner's channel secret. The destination is read
      // only to select the sealed account; the raw bytes are still what gets
      // authenticated, before JSON is parsed or stored.
      let signatureAccount;
      const externalAccountId = adapter.webhookAccountId?.(raw) ?? null;
      if (externalAccountId) {
        const stored = await deps.store.accountByExternal(provider, externalAccountId);
        if (!stored || !deps.cipher || !stored.tokenCipher) return json({ error: 'Unauthorized' }, 401);
        try {
          const token = await deps.cipher.open(stored.ownerId, noahSnsTokenAad(provider, stored.accountId), stored.tokenCipher);
          signatureAccount = { ...stored, token };
        } catch { return json({ error: 'Unauthorized' }, 401); }
      }
      if (!await adapter.verifySignature(raw, request.headers, deps.config, signatureAccount).catch(() => false)) return json({ error: 'Unauthorized' }, 401);
      let body: unknown;
      try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { return json({ error: 'Bad Request' }, 400); }
      const challenge = adapter.challengeBody?.(body);
      if (challenge !== null && challenge !== undefined) return new Response(challenge, { status: 200, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
      const events = adapter.parseWebhook(body, signatureAccount);
      // 受けて保存するまでは、この中で済ませる（相手へ 200 を返す前に、重複を捨てて保存する）。送るのは返事の後（waitUntil）。
      const counts = await deps.engine.receive(provider, events);
      return json({ ok: true, received: counts.received });
    } catch (error) {
      // 中の失敗は相手の会社に見せない（同じ知らせが送り直されれば、重複は捨てる）。
      if (error instanceof NoahAgentError && error.status === 404) return json({ error: 'Not found' }, 404);
      console.info(JSON.stringify({ event: 'noah-sns-webhook', error: error instanceof Error ? error.message.slice(0, 60) : 'error' }));
      return json({ error: 'Unavailable' }, 503);
    }
  }

  async function connect(request: Request, providerName: string): Promise<Response> {
    try {
      const provider = providerOf(providerName), adapter = adapterFor(provider), url = new URL(request.url);
      if (request.method !== 'GET') return json({ error: '対応しない操作です。' }, 405);
      if (provider === 'tiktok' && !adapter.ready(deps.config).ok) return json({ error: 'review-pending' }, 503);
      const owner = await signedIn(deps, request);
      if (!owner) return redirect('/noah/sns?error=signin');
      if (!adapter.ready(deps.config).ok || !deps.cipher || !await deps.store.available()) return redirect('/noah/sns?error=setup-required');
      // Mail's inbound account is created first. Gmail consent is then bound
      // to that opaque account id; OAuth must never create a second address.
      const requestedAccountId = provider === 'mail' ? url.searchParams.get('accountId') : null;
      if (provider === 'mail' && !requestedAccountId) return redirect('/noah/sns?setup=mail');
      const accountId = requestedAccountId ? accountIdOf(requestedAccountId) : undefined;
      if (accountId && !(await deps.store.account(owner, provider, accountId))) return redirect('/noah/sns?error=setup-required');
      if (!adapter.connectUrl) return adapter.manualConnect ? redirect(`/noah/sns?setup=${provider}`) : redirect('/noah/sns?error=setup-required');
      if (!deps.stateKey) return redirect('/noah/sns?error=setup-required');
      const state = await noahSnsConnectState(deps.stateKey, { owner, provider, now: deps.now(), ...(accountId ? { accountId } : {}) });
      const connectUrl = await adapter.connectUrl(state, deps.config, `${url.origin}/api/noah/sns/${provider}/callback`);
      return redirect(connectUrl || '/noah/sns?error=setup-required');
    } catch (error) { return error instanceof NoahAgentError ? redirect('/noah/sns?error=unknown-provider') : redirect('/noah/sns?error=unavailable'); }
  }

  async function callback(request: Request, providerName: string): Promise<Response> {
    try {
      const provider = providerOf(providerName), adapter = adapterFor(provider), url = new URL(request.url);
      if (request.method !== 'GET') return json({ error: '対応しない操作です。' }, 405);
      const owner = await signedIn(deps, request);
      if (!owner) return redirect('/noah/sns?error=signin');
      if (url.searchParams.get('error')) return redirect('/noah/sns?error=denied');
      const code = url.searchParams.get('code') ?? '', state = url.searchParams.get('state') ?? '';
      if (!deps.cipher || !deps.stateKey || !adapter.finishConnect || !adapter.ready(deps.config).ok) return redirect('/noah/sns?error=setup-required');
      if (!code || code.length > 2048) return redirect('/noah/sns?error=state');
      const stateValue = await readNoahSnsConnectStateDetails(deps.stateKey, state, { owner, provider, now: deps.now() });
      if (!stateValue.ok) return redirect('/noah/sns?error=state');
      const redirectUri = `${url.origin}/api/noah/sns/${provider}/callback`;
      const existing = provider === 'mail' && stateValue.accountId ? await deps.store.account(owner, provider, stateValue.accountId) : null;
      if (provider === 'mail' && (!existing || !existing.tokenCipher || !stateValue.accountId)) return redirect('/noah/sns?error=setup-required');
      let existingToken: unknown = undefined;
      if (existing?.tokenCipher) {
        try { existingToken = await deps.cipher.open(existing.ownerId, noahSnsTokenAad(existing.provider, existing.accountId), existing.tokenCipher); } catch { return redirect('/noah/sns?error=connect-failed'); }
      }
      const done = await adapter.finishConnect(code.replace(/#_$/u, ''), deps.config, { fetch: deps.fetch, state }, redirectUri, {
        ...(stateValue.accountId ? { accountId: stateValue.accountId } : {}),
        ...(existingToken !== undefined ? { existingToken } : {}),
        ...(existing?.username ? { username: existing.username } : {}),
      });
      if (provider === 'mail' && existing) {
        const tokenCipher = await deps.cipher.seal(owner, noahSnsTokenAad(provider, existing.accountId), done.token);
        const mergedScopes = [...new Set([...existing.scopes, ...done.scopes])].slice(0, 20);
        const replaced = await deps.store.replaceToken(owner, provider, existing.accountId, tokenCipher, done.expiresAt, existing.tokenCipher ?? undefined, mergedScopes, existing.revision);
        if (!replaced) return redirect('/noah/sns?error=connect-failed');
        return redirect(`/noah/sns?connected=${provider}`);
      }
      const tokenCipher = await deps.cipher.seal(owner, noahSnsTokenAad(provider, done.accountId), done.token);
      const account = await deps.store.connectAccount({ ownerId: owner, provider, accountId: done.accountId, username: done.username, tokenCipher, tokenExpiresAt: done.expiresAt, scopes: done.scopes, consentVersion: NOAH_SNS_CONSENT_VERSION });
      if (adapter.afterConnect) {
        const errorCode = await adapter.afterConnect({ ...account, token: done.token }, deps.config, { fetch: deps.fetch }).catch(() => 'after-connect');
        if (errorCode) await deps.store.updateAccount(owner, provider, done.accountId, { errorCode, ...(provider === 'x' ? { status: 'error' as const } : {}) }).catch(() => false);
      }
      return redirect(`/noah/sns?connected=${provider}`);
    } catch (error) {
      if (error instanceof NoahAgentError && error.status === 409) return redirect('/noah/sns?error=taken');
      return redirect('/noah/sns?error=connect-failed');
    }
  }

  async function accounts(request: Request): Promise<Response> {
    try {
      if (request.method === 'GET') {
        const owner = await signedIn(deps, request);
        const providers = noahSnsProviderViews(deps.config, deps.adapters);
        const available = !!deps.cipher && await deps.store.available();
        const modelAvailable = !!deps.modelAvailable;
        if (!owner) return json({ signedIn: false, available, modelAvailable, providers, accounts: [], ownerScope: null });
        return json({ signedIn: true, available, modelAvailable, agentWriter: !!deps.agentWriter, providers, accounts: (await deps.store.listAccounts(owner)).map(account => accountView(account, deps.now())), ownerScope: await ownerScopeFor(owner) });
      }
      if (request.method !== 'POST') return json({ error: '対応しない操作です。' }, 405);
      const { owner, ownerScope, value } = await writeInput(deps, request, 8 * 1024);
      switch (value.action) {
        case 'stop-all': exactly(value, ['action']); return json({ changed: await deps.store.setSendingAll(owner, 'off'), ownerScope });
        case 'resume-all': exactly(value, ['action']); return json({ changed: await deps.store.setSendingAll(owner, 'on'), ownerScope });
        case 'disconnect': {
          exactly(value, ['action', 'provider', 'accountId']);
          const provider = providerOf(value.provider), accountId = accountIdOf(value.accountId);
          if (!await deps.store.disconnect(owner, provider, accountId)) throw new NoahAgentError('アカウントが見つかりません。', 404);
          // 設定が閉じている時は posts が無く、投稿の表に触らない。ここが失敗しても外す操作は済んでいて、古い承認は送る直前に断る。
          await deps.posts?.release(owner, provider, accountId).catch(() => 0);
          return json({ ok: true, ownerScope });
        }
        case 'connect': {
          exactly(value, ['action', 'provider', 'input']);
          const provider = providerOf(value.provider), adapter = adapterFor(provider);
          if (!adapter.manualConnect || !deps.cipher || !await deps.store.available()) throw new NoahAgentError('この SNS は、まだつなげません。札に理由があります。', 503);
          const done = await adapter.manualConnect(value.input, deps.config, { fetch: deps.fetch });
          const tokenCipher = await deps.cipher.seal(owner, noahSnsTokenAad(provider, done.accountId), done.token);
          const account = await deps.store.connectAccount({ ownerId: owner, provider, accountId: done.accountId, username: done.username, tokenCipher, tokenExpiresAt: done.expiresAt, scopes: done.scopes, consentVersion: NOAH_SNS_CONSENT_VERSION });
          return json({ account: accountView(account, deps.now()), ownerScope });
        }
        case 'sending': case 'self-test': {
          exactly(value, ['action', 'provider', 'accountId', 'value', 'revision']);
          const provider = providerOf(value.provider), accountId = accountIdOf(value.accountId), revision = revisionOf(value.revision);
          if (typeof value.value !== 'boolean') throw new NoahAgentError('オンかオフかを選んでください。');
          await deps.store.updateAccount(owner, provider, accountId, value.action === 'sending' ? { sending: value.value ? 'on' : 'off' } : { selfTest: value.value }, revision);
          return json({ ok: true, ownerScope });
        }
        default: throw new NoahAgentError('操作を確かめてください。');
      }
    } catch (error) { return failure(error); }
  }

  const requiresMailSendConsent = (provider: NoahSnsProvider, spec: NoahSnsRule['spec']) => provider === 'mail' && (spec.action === 'reply' || spec.action === 'reply+dm');
  /** ルールの中身を確かめ、本人のアカウントか（空なら下書き）を見る。 */
  /** モデルが使えない間は、「モデルが書く」形のルールを保存も動かしもしない（同じ文が毎回送られるのを防ぐ）。 */
  function requireModelFor(spec: { writing: { mode: string } }) {
    if (spec.writing.mode === 'ai' && !deps.modelAvailable) throw Object.assign(new NoahAgentError('今はモデルが使えません。「決めた文」を選んでください。', 409), { field: 'writing.mode' });
  }

  /** Agent つきのルールは、本人が使える Agent の時だけ。画面の印は信じない。 */
  async function requireAgent(owner: string, spec: NoahSnsRule['spec']) {
    const ref = spec.writing.agent;
    if (ref && (await deps.agent?.(owner, ref))?.name !== ref.name) throw Object.assign(new NoahAgentError(AGENT_UNUSABLE, 404), { field: 'writing.agent' });
  }
  /** 別のモデルの文を、Agent の文として出さない。文を書く道がつながるまで、試しも動かしもしない。 */
  function requireAgentWriter(spec: unknown) {
    const writing = (spec as { writing?: { agent?: unknown } } | null)?.writing;
    if (writing?.agent && !deps.agentWriter) throw Object.assign(new NoahAgentError(NOAH_SNS_AGENT_WAITING, 409), { field: 'writing.agent' });
  }
  const agentDraft = (rules: NoahSnsRule[], ref: { source: string; id: string }) => rules.find((item) => item.state === 'draft' && item.spec.writing.agent?.source === ref.source && item.spec.writing.agent.id === ref.id);
  /**
   * Agent つきの下書きを作る。1 つの Agent の下書きは 1 つだけ。番号を Agent から決めるので、同時に 2 回届いても 2 つにならない。
   * 同じ中身がもう一度届いたら、今ある下書きを返す。中身が違えば、黙って上書きせずに断る。
   */
  async function createAgentDraft(owner: string, ref: { source: string; id: string }, checked: Awaited<ReturnType<typeof checkedRule>>): Promise<NoahSnsRule> {
    const reuse = (found: NoahSnsRule) => { if (found.snapshotSha256 !== checked.snapshotSha256) throw new NoahAgentError('この Agent の下書きが、もうあります。一覧から開いてください。', 409); return found; };
    const list = await deps.store.listRules(owner), draft = agentDraft(list, ref);
    if (draft) return reuse(draft);
    let id = '';
    for (let n = 0; !id || list.some((item) => item.id === id); n += 1) {
      const h = await sha256Hex(`noah-sns-agent-draft/1:${owner}:${ref.source}:${ref.id}:${n}`);
      id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
    }
    try { return await deps.store.createRule({ id, ownerId: owner, ...checked }); }
    catch (error) {
      const found = error instanceof NoahAgentError ? null : await deps.store.rule(owner, id);
      if (!found) throw error;
      return reuse(found);
    }
  }

  async function checkedRule(owner: string, value: Record<string, unknown>) {
    const provider = providerOf(value.provider), adapter = adapterFor(provider), accountId = accountIdOf(value.accountId);
    const spec = requireNoahSnsRule(value.spec, adapter);
    requireModelFor(spec);
    await requireAgent(owner, spec);
    if (accountId) {
      const account = await deps.store.account(owner, provider, accountId);
      if (!account || account.status === 'revoked') throw new NoahAgentError('つないだアカウントを選んでください。', 409);
      if (requiresMailSendConsent(provider, spec) && !account.scopes.includes(MAIL_GMAIL_SEND_SCOPE)) throw new NoahAgentError('Gmail の送信同意を先に確かめてください。', 409);
    }
    return { provider, accountId, spec, snapshotSha256: await ruleSnapshotSha256({ provider, accountId, spec }) };
  }

  async function rules(request: Request): Promise<Response> {
    try {
      if (request.method === 'GET') {
        const owner = await signedIn(deps, request);
        if (!owner) return json({ error: 'サインインしてください。', code: 'signin' }, 401);
        const key = new URL(request.url).searchParams.get('agent');
        if (key !== null) {
          const ref = parseNoahSnsAgentKey(key), agent = ref && await deps.agent?.(owner, ref);
          if (!agent) return json({ error: AGENT_UNUSABLE }, 404);
          const draft = agentDraft(await deps.store.listRules(owner), agent);
          return json({ agent, draft: draft ? ruleView(draft, 0, deps.now()) : null, ownerScope: await ownerScopeFor(owner) });
        }
        const now = deps.now(), list = await deps.store.listRules(owner), today = await deps.store.sentTodayByRule(owner, noahSnsTokyoDay(now).start);
        return json({ rules: list.map((rule) => ruleView(rule, today[rule.id] ?? 0, now)), available: !!deps.cipher && await deps.store.available(), ownerScope: await ownerScopeFor(owner) });
      }
      if (request.method !== 'POST') return json({ error: '対応しない操作です。' }, 405);
      const { owner, ownerScope, value } = await writeInput(deps, request, 32 * 1024);
      exactly(value, ['provider', 'accountId', 'spec']);
      const checked = await checkedRule(owner, value), ref = checked.spec.writing.agent;
      const created = ref ? await createAgentDraft(owner, ref, checked) : await deps.store.createRule({ id: uuid(), ownerId: owner, ...checked });
      return json({ rule: ruleView(created, 0, deps.now()), ownerScope }, 201);
    } catch (error) { return failure(error); }
  }

  async function rule(request: Request, idValue: string): Promise<Response> {
    try {
      const id = ruleIdOf(idValue);
      if (request.method === 'GET') {
        const owner = await signedIn(deps, request);
        if (!owner) return json({ error: 'サインインしてください。', code: 'signin' }, 401);
        const found = await deps.store.rule(owner, id);
        if (!found) return json({ error: 'ルールが見つかりません。' }, 404);
        const today = await deps.store.sentTodayByRule(owner, noahSnsTokyoDay(deps.now()).start);
        return json({ rule: ruleView(found, today[id] ?? 0, deps.now()), ownerScope: await ownerScopeFor(owner) });
      }
      if (request.method !== 'POST' && request.method !== 'PUT') return json({ error: '対応しない操作です。' }, 405);
      const { owner, ownerScope, value } = await writeInput(deps, request, 32 * 1024);
      const current = await deps.store.rule(owner, id);
      if (!current) throw new NoahAgentError('ルールが見つかりません。', 404);
      const now = deps.now();
      if (request.method === 'PUT') {
        exactly(value, ['provider', 'accountId', 'spec', 'revision']);
        const revision = revisionOf(value.revision), checked = await checkedRule(owner, value);
        return json({ rule: ruleView(await deps.store.editRule(owner, id, revision, checked), 0, now), ownerScope });
      }
      const action = value.action, revision = revisionOf(value.revision);
      if (revision !== current.revision) throw new NoahAgentError('他の所で変わりました。読み直してから、もう一度してください。', 409);
      let next: NoahSnsRule;
      switch (action) {
        case 'approve': case 'renew': {
          exactly(value, ['action', 'revision', 'snapshotSha256', 'confirmation']);
          if (value.confirmation !== NOAH_SNS_CONFIRMATION) throw new NoahAgentError('確かめの印が違います。画面を読み直してください。', 409);
          const sha = await ruleSnapshotSha256(current);
          if (value.snapshotSha256 !== sha || current.snapshotSha256 !== sha) throw new NoahAgentError('ルールが変わりました。読み直して、中身を確かめてください。', 409);
          if (action === 'renew' && !['approved', 'expired'].includes(current.state)) throw new NoahAgentError('動いているルールだけを続けられます。', 409);
          if (action === 'approve' && !['draft', 'expired'].includes(current.state)) throw new NoahAgentError('下書きのルールを動かしてください。', 409);
          if (!current.accountId) throw new NoahAgentError('先にアカウントをつないで、ルールに選んでください。', 409);
          requireModelFor(current.spec);
          requireAgentWriter(current.spec);
          await requireAgent(owner, current.spec);
          const account = await deps.store.account(owner, current.provider, current.accountId);
          if (!account || account.status !== 'active') throw new NoahAgentError('アカウントをつなぎ直してください。', 409);
          if (requiresMailSendConsent(current.provider, current.spec) && !account.scopes.includes(MAIL_GMAIL_SEND_SCOPE)) throw new NoahAgentError('Gmail の送信同意を先に確かめてください。', 409);
          const adapter = adapterFor(current.provider);
          if (!adapter.ready(deps.config).ok) throw new NoahAgentError('この SNS は、まだつなげません。札に理由があります。', 503);
          const problem = current.provider === 'x' ? noahXRuleProblem(current.spec, deps.config) : null;
          if (problem) throw new NoahAgentError(problem, 422);
          requireNoahSnsRule(current.spec, adapter); // 能力の表が変わった時に、古いルールを動かさない
          next = await deps.store.setRuleState(owner, id, revision, { state: 'approved', pauseReason: null, approval: { ownerScope, snapshotSha256: sha, expiresAt: now + current.spec.expiresInDays * 86_400_000, confirmation: NOAH_SNS_CONFIRMATION, approvedAt: now } });
          break;
        }
        case 'pause': exactly(value, ['action', 'revision']);
          if (current.state !== 'approved') throw new NoahAgentError('動いているルールだけを止められます。', 409);
          next = await deps.store.setRuleState(owner, id, revision, { state: 'paused', pauseReason: 'owner' }); break;
        case 'resume': {
          exactly(value, ['action', 'revision']);
          requireModelFor(current.spec);
          requireAgentWriter(current.spec);
          await requireAgent(owner, current.spec);
          const problem = current.provider === 'x' ? noahXRuleProblem(current.spec, deps.config) : null;
          if (problem) throw new NoahAgentError(problem, 422);
          const sha = await ruleSnapshotSha256(current);
          if (current.state !== 'paused' || !current.approval || current.approval.expiresAt <= now || current.approval.snapshotSha256 !== sha || current.approval.ownerScope !== ownerScope) throw new NoahAgentError('もう一度中身を確かめて、動かしてください。', 409);
          next = await deps.store.setRuleState(owner, id, revision, { state: 'approved', pauseReason: null }); break;
        }
        case 'stop': exactly(value, ['action', 'revision']);
          next = await deps.store.setRuleState(owner, id, revision, { state: 'stopped', approval: null, pauseReason: 'owner' }); break;
        case 'draft': exactly(value, ['action', 'revision']);
          if (current.state !== 'stopped') throw new NoahAgentError('止めたルールだけを下書きに戻せます。', 409);
          next = await deps.store.setRuleState(owner, id, revision, { state: 'draft', approval: null, pauseReason: null }); break;
        case 'delete': exactly(value, ['action', 'revision']);
          await deps.store.deleteRule(owner, id, revision); return json({ deleted: true, ownerScope });
        default: throw new NoahAgentError('操作を確かめてください。');
      }
      return json({ rule: ruleView(next, 0, now), ownerScope });
    } catch (error) { return failure(error); }
  }

  async function preview(request: Request): Promise<Response> {
    try {
      if (request.method !== 'POST') return json({ error: '対応しない操作です。' }, 405);
      const { owner, ownerScope, value } = await writeInput(deps, request, 32 * 1024);
      exactly(value, ['provider', 'spec', 'sample']);
      const provider = providerOf(value.provider);
      const sample = value.sample as Record<string, unknown> | null;
      if (!sample || typeof sample !== 'object' || Array.isArray(sample)) throw new NoahAgentError('見本を入れてください。');
      exactly(sample, ['kind', 'text', 'name']);
      if (!NOAH_SNS_EVENT_KINDS.includes(sample.kind as NoahSnsEventKind) || typeof sample.text !== 'string' || sample.text.length > 1000 || typeof sample.name !== 'string' || sample.name.length > 60) throw new NoahAgentError('見本は 1000 字まで、名前は 60 字までで入れてください。');
      requireAgentWriter(value.spec);
      const result = await deps.engine.preview({ ownerId: owner, provider, spec: value.spec, sample: { kind: sample.kind as NoahSnsEventKind, text: sample.text, name: sample.name } });
      return json({ ...result, ownerScope }, result.ok ? 200 : 400);
    } catch (error) { return failure(error); }
  }

  async function events(request: Request): Promise<Response> {
    try {
      if (request.method !== 'GET') return json({ error: '対応しない操作です。' }, 405);
      const owner = await signedIn(deps, request);
      if (!owner) return json({ error: 'サインインしてください。', code: 'signin' }, 401);
      const url = new URL(request.url), id = url.searchParams.get('id'), ownerScope = await ownerScopeFor(owner);
      if (id !== null) {
        if (!UUID.test(id)) return json({ error: '記録が見つかりません。' }, 404);
        const found = await deps.store.event(owner, id);
        return found ? json({ event: found, ownerScope }) : json({ error: '記録が見つかりません。' }, 404);
      }
      const before = Number(url.searchParams.get('before') ?? '');
      // waiting は、上限に当たって、まだ返していない人の数（消さずに、順に返す）。
      return json({ events: await deps.store.listEvents(owner, 50, Number.isSafeInteger(before) && before > 0 ? before : undefined), waiting: await deps.store.waitingPeople(owner), ownerScope });
    } catch (error) { return failure(error); }
  }

  /** 予約投稿。返信のルールとは別の口（相手の出来事を待たず、本人が決めた時刻に 1 回だけ出す）。 */
  async function posts(request: Request): Promise<Response> {
    try {
      if (request.method === 'GET') {
        const owner = await signedIn(deps, request);
        if (!owner) return json({ error: 'サインインしてください。', code: 'signin' }, 401);
        const ownerScope = await ownerScopeFor(owner);
        if (!deps.posts) return json({ open: false, posts: [], ownerScope });
        try { return json({ open: true, posts: (await deps.posts.list(owner)).map(postView), ownerScope }); }
        catch (error) { if (error instanceof NoahSnsUnavailable) return json({ open: false, posts: [], ownerScope }); throw error; }
      }
      if (request.method !== 'POST') return json({ error: '対応しない操作です。' }, 405);
      const { owner, ownerScope, value } = await writeInput(deps, request, 64 * 1024);
      if (!deps.posts) throw new NoahSnsUnavailable();
      const id = value.id;
      if (typeof id !== 'string' || !UUID.test(id)) throw new NoahAgentError('予約を確かめてください。');
      const draft = () => { if (!value.post || typeof value.post !== 'object' || Array.isArray(value.post)) throw new NoahAgentError('入力の形を確かめてください。'); const post = value.post as Record<string, unknown>; exactly(post, ['provider', 'accountId', 'body', 'imageRefs', 'localTime', 'timeZone']); return post; };
      let post: NoahSnsPost;
      switch (value.action) {
        case 'create': exactly(value, ['action', 'id', 'post']); post = await deps.posts.create(owner, id, draft()); break;
        case 'edit': exactly(value, ['action', 'id', 'revision', 'post']); post = await deps.posts.edit(owner, id, revisionOf(value.revision), draft()); break;
        case 'schedule': exactly(value, ['action', 'id', 'revision', 'snapshotSha256', 'confirmation']); post = await deps.posts.schedule(owner, id, revisionOf(value.revision), value.snapshotSha256, value.confirmation); break;
        case 'cancel': exactly(value, ['action', 'id', 'revision']); post = await deps.posts.cancel(owner, id, revisionOf(value.revision)); break;
        default: throw new NoahAgentError('操作を確かめてください。');
      }
      return json({ post: postView(post), ownerScope });
    } catch (error) { return failure(error); }
  }

  return { webhook, connect, callback, accounts, rules, rule, preview, events, posts };
}
