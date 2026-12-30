import { eveFreeModel, eveWebRoute, type EveWebProvider } from './eve-web-routing.ts';

const ORIGIN = 'https://avoado.si';
const PC = 'http://127.0.0.1:49732';
const ROUTER = 'https://openrouter.ai/api/v1';
const lifetime = 60 * 60 * 1000;
const request = { credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer' } as const;
const pairing = /^[\w-]{43}$/;
const validState = /^eve-or-[\w-]{43}$/;
const identity = (owner: string) => /^owner-v1:[a-f0-9]{64}$/.test(owner);
export const webModelName = { codex:'ChatGPT（Codex）', claude:'Claude Code', openrouter:'OpenRouter' };
function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
export async function routerAuthorization() {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
  const state = 'eve-or-' + encode(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const url = new URL('https://openrouter.ai/auth');
  url.search = new URLSearchParams({
    callback_url: ORIGIN + '/noah/engineering', code_challenge: encode(new Uint8Array(digest)),
    code_challenge_method: 'S256', state, key_label:'Eve', limit:'0.01', expiration:'1-hour',
  }).toString();
  return { verifier, state, url:url.href };
}

// An OAuth callback tab sends only a one-use code. The initiating tab owns the PKCE verifier.
// Consume the companion's fragment before the chat history changes the address.
export function takeWebInvite() {
  if (typeof window === 'undefined' || window.location.origin !== ORIGIN || window.location.pathname !== '/noah/engineering') return;
  const url = new URL(window.location.href);
  const pair = new URLSearchParams(url.hash.slice(1)).get('eve-pair');
  if (pair) {
    url.hash = '';
    window.history.replaceState(window.history.state, '', url.href);
    return pairing.test(pair) ? pair : undefined;
  }
  const state = url.searchParams.get('state');
  if (!state || !validState.test(state)) return;
  const code = url.searchParams.get('code');
  window.history.replaceState(window.history.state, '', url.pathname);
  if (!code || code.length > 1024 || typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(state);
  channel.onmessage = event => {
    if (event.origin === ORIGIN && event.data === 'received') { channel.close(); window.close(); }
  };
  channel.postMessage({ code, state });
  window.setTimeout(() => channel.close(), 5000);
}

async function pcRequest(path: '/status'|'/ask', secret: string, body: object, fetcher: typeof fetch, signal: AbortSignal) {
  const response = await fetcher(PC + path, { ...request, signal, method:'POST',
    headers:{ 'Content-Type':'application/json', 'X-Eve-Web':secret }, body:JSON.stringify(body) });
  if (!response.ok) throw Error('PC の連携を確認してください。');
  return await response.json() as { providers?: unknown; reply?: unknown };
}

async function ensureOwner(owner: string, fetcher: typeof fetch, signal: AbortSignal) {
  const check = await fetcher('/api/noah/eve-chat', { cache:'no-store', redirect:'error', signal });
  if (!check.ok || (await check.json() as {ownerScope?:unknown})?.ownerScope !== owner) throw Error('利用者が変わりました。エヴァを開き直してください。');
}

// Authorizations live only in this tab's closures. No keys, codes or prompts in browser storage.
export function browserModels(owner: string, fetcher: typeof fetch = fetch) {
  const closed = new AbortController();
  let pc: { secret: string; providers: EveWebProvider[] } | undefined;
  let router: { key: string; until: number } | undefined;
  let sending = false;
  function signal(timeout: number) {
    if (!identity(owner)) throw Error('本人を確認できません。');
    return AbortSignal.any([closed.signal, AbortSignal.timeout(timeout)]);
  }
  function providers(): EveWebProvider[] {
    if (router && router.until <= Date.now()) router = undefined;
    return [...(pc?.providers ?? []), ...(router ? ['openrouter' as const] : [])];
  }
  const select = (text: string) => eveWebRoute(text, providers());
  async function pair(secret: string) {
    if (!pairing.test(secret)) throw Error('PC を確認できません。');
    const guard = signal(30000);
    await ensureOwner(owner, fetcher, guard);
    const list = (await pcRequest('/status', secret, {owner}, fetcher, guard)).providers;
    const found = (['codex','claude'] as const).filter(item => Array.isArray(list) && list.includes(item));
    guard.throwIfAborted();
    if (!found.length) throw Error('この PC でログインを確認できませんでした。');
    pc = {secret, providers:found};
    return providers();
  }
  async function authorize(auth: Awaited<ReturnType<typeof routerAuthorization>>, event: Pick<MessageEvent,'origin'|'data'>) {
    const {code, state} = event.data ?? {};
    if (event.origin !== ORIGIN || !validState.test(auth.state) || state !== auth.state ||
      typeof code !== 'string' || !code || code.length > 1024) throw Error('連携を確認できません。');
    const guard = signal(20000);
    await ensureOwner(owner, fetcher, guard);
    const response = await fetcher(ROUTER + '/auth/keys', { ...request, method:'POST', signal:guard,
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ code, code_verifier:auth.verifier, code_challenge_method:'S256' }) });
    if (!response.ok) throw Error('認証できません。');
    const { key } = await response.json() as { key?:unknown };
    if (typeof key !== 'string' || !/^sk-or-[\w-]{12,512}$/.test(key)) throw Error('認証できません。');
    guard.throwIfAborted();
    router = { key, until:Date.now() + lifetime };
    return providers();
  }
  async function ask(text: string, choice: NonNullable<ReturnType<typeof select>>, isCurrent: () => boolean) {
    const expected = select(text);
    if (sending || !text.trim() || text.length > 3000 || !expected || expected.provider !== choice.provider || expected.task !== choice.task)
      throw Error('連携状態が変わりました。送信先を確認してください。');
    const guard = signal(140000);
    const active = () => { guard.throwIfAborted(); if (!isCurrent()) throw Error('会話が切り替わりました。'); };
    sending = true;
    try {
      let reply: unknown, model = webModelName[choice.provider];
      if (choice.provider === 'openrouter') {
        const list = await fetcher(ROUTER + '/models', { ...request, signal:guard });
        const id = list.ok && eveFreeModel(choice.task, await list.json());
        if (!id) throw Error('利用できる無料モデルがありません。');
        await ensureOwner(owner, fetcher, guard);
        active();
        if (!router || router.until <= Date.now()) throw Error('連携の期限が切れました。');
        const response = await fetcher(ROUTER + '/chat/completions', {
          ...request, method:'POST', signal:guard,
          headers:{'Content-Type':'application/json', Authorization:'Bearer ' + router.key},
          body:JSON.stringify({ model:id, max_tokens:1600, stream:false,
            provider:{ allow_fallbacks:false, data_collection:'deny', max_price:{ prompt:0, completion:0, request:0 } },
            messages:[{role:'system',content:'Reply concisely in the user’s language. Answer in plain text. No tools, web or external actions.'},{role:'user',content:text}] }),
        });
        if (!response.ok) throw Error('無料モデルを利用できません。');
        const result = await response.json() as {choices?: { finish_reason?:string; message?:{content?:unknown} }[]};
        if (result?.choices?.[0]?.finish_reason !== 'stop') throw Error('応答が完了しませんでした。');
        reply = result.choices[0].message?.content;
        model += ' · ' + id;
      } else {
        await ensureOwner(owner, fetcher, guard);
        active();
        if (!pc || !pc.providers.includes(choice.provider)) throw Error('PC の連携を確認してください。');
        reply = (await pcRequest('/ask', pc.secret, { owner, provider:choice.provider, text }, fetcher, guard)).reply;
      }
      if (typeof reply !== 'string' || !reply.trim() || reply.length > 6000) throw Error('返答を読み取れません。');
      await ensureOwner(owner, fetcher, guard);
      active();
      return { reply:reply.trim(), model };
    } finally { sending = false; }
  }
  return { owner, select, providers, pair, authorize, ask,
    close: () => { closed.abort(); pc = router = undefined; } };
}
