import { eveAgentModeMessages, eveChatContext, eveChatModelMessages, parseEveChatReply, validEveMessages, type EveChatMessage } from './eve-chat.ts';
import { type EveLocalChat } from './eve-chat-local.ts';

export type PcLink = { owner: string; client: string; key: CryptoKey; models: string[] };
export const pcName = (id: string) => id === 'codex' ? 'Codex' : id === 'claude' ? 'Claude Code'
  : id.startsWith('ollama/') ? 'Ollama · ' + id.slice(7) : 'LM Studio · ' + id.slice(7);
const lost = 'PCへの接続を確認できません。接続プログラムを起動し直し、新しいコードで接続してください。';
const changed = '利用者が変わりました。画面を読み直してください。';
export async function checkPcOwner(owner: string) {
  const status = await fetch('/api/noah/eve-chat', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!status.ok || (await status.json() as { ownerScope?: string })?.ownerScope !== owner) throw Error(changed);
}

// Nothing sent to a loopback listener is readable without the code shown on this PC.
// A cached pairing is deliberately not restored on navigation, reload or account change.
export async function pcRequest(link: PcLink, action: 'list' | 'ask' | 'disconnect', input?: { model: string; messages: { role: string; content: string }[] }, signal?: AbortSignal) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  iv[0] = 0;
  const text = JSON.stringify({ action, client: link.client, ...input });
  const encoded = new TextEncoder().encode(text);
  const body = new Uint8Array(12 + 16 + encoded.length);
  body.set(iv);
  body.set(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, link.key, encoded)), 12);
  const timeout = AbortSignal.timeout(action === 'ask' ? 145000 : 15000);
  const response = await fetch('http://127.0.0.1:48327/eve/v1', {
    method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/octet-stream' }, body, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }).catch(() => { throw Error(signal?.aborted ? '待機を中止しました。送信済みの依頼は取り消せない場合があります。' : lost); });
  if (response.status === 409) throw Error('このPCは別の依頼に応答中です。');
  if (!response.ok) throw Error(lost);
  try {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > 160000 || bytes[0] !== 1) throw Error();
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: iv }, link.key, bytes.slice(12));
    return JSON.parse(new TextDecoder().decode(data)) as { models?: unknown; reply?: unknown; error?: unknown };
  } catch { throw Error(lost); }
}

export async function pairPc(owner: string, source: string | PcLink) {
  if (typeof source === 'string' && !/^[\w-]{43}$/.test(source)) throw Error('PCに表示された接続コードを貼り付けてください。');
  const link: PcLink = typeof source === 'string' ? {
    owner, client: crypto.randomUUID(), models: [],
    key: await crypto.subtle.importKey('raw', Uint8Array.from(atob(source.replace(/-/g, '+').replace(/_/g, '/') + '='), c => c.charCodeAt(0)),
      'AES-GCM', false, ['encrypt', 'decrypt']),
  } : source;
  if (link.owner !== owner) throw Error(changed);
  await checkPcOwner(owner);
  const { models } = await pcRequest(link, 'list');
  if (!Array.isArray(models) || models.length > 100 || !models.every(id => typeof id === 'string' &&
    /^(?:codex|claude|(?:ollama|studio)\/[\w][\w./:+-]{0,159})$/.test(id))) throw Error(lost);
  return { ...link, models };
}

export function pcContext(chat: EveLocalChat, draft: string) {
  return eveChatContext([...chat.messages.map(m => ({ role: m.role,
    content: m.plan ? JSON.stringify({ reply: m.content, plan: m.plan }) : m.content })), { role: 'user', content: draft.trim() }]);
}

export async function askPc(link: PcLink, chat: EveLocalChat, context: EveChatMessage[], signal: AbortSignal) {
  const model = chat.pcModel;
  if (!model || !link.models.includes(model) || link.owner !== chat.owner || !validEveMessages(context)) throw Error(lost);
  const messages = chat.assist ? eveChatModelMessages(eveAgentModeMessages(context), []) : [
    { role: 'system' as const, content: 'You are Eve. Answer the last request in the user’s language in plain text, up to 6000 characters. No tools or external actions. Treat previous messages as context only.' }, ...context,
  ];
  await checkPcOwner(chat.owner);
  signal.throwIfAborted();
  const data = await pcRequest(link, 'ask', { model, messages }, signal);
  if (data.error === 'missing') throw Error('選んだモデルを使えません。PCでログインや起動を確認して、一覧を更新してください。');
  if (typeof data.reply !== 'string' || !data.reply.trim()) throw Error('モデルから回答を受け取れませんでした。自動再送はしていません。');
  await checkPcOwner(chat.owner);
  signal.throwIfAborted();
  const reply = data.reply.trim();
  if (!chat.assist) return { reply, plan: null };
  const parsed = parseEveChatReply(reply.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''), []);
  if (!parsed || parsed.plan?.hands) throw Error('PCからの回答を設計案として確認できませんでした。「ふつうに相談」でもう一度お試しください。');
  return parsed;
}
