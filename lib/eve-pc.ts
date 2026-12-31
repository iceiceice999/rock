import { eveSkillHints } from './eve-skill-decision.ts';
import { eveAgentModeMessages, eveChatContext, eveChatModelMessages, parseEveChatReply, validEveMessages, type EveChatMessage } from './eve-chat.ts';
import { type EveLocalChat } from './eve-chat-local.ts';

export type PcLink = { owner: string; client: string; key: CryptoKey; models: string[]; canRemember?: boolean; registrationId?: string };
export type PcRegistration = { owner: string; id: string; key: CryptoKey; model?: string; autoModel?: string };
export const pcName = (id: string) => id === 'codex' ? 'Codex' : id === 'claude' ? 'Claude Code'
  : id.startsWith('ollama/') ? 'Ollama · ' + id.slice(7) : 'LM Studio · ' + id.slice(7);
const lost = 'PCに接続できません。接続プログラムの起動と、ブラウザのローカルネットワーク許可を確認してください。';
export class PcDisconnected extends Error {
  constructor() { super(lost); }
}
const changed = '利用者が変わりました。画面を読み直してください。';
export async function checkPcOwner(owner: string) {
  const status = await fetch('/api/noah/eve-chat', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!status.ok || (await status.json() as { ownerScope?: string })?.ownerScope !== owner) throw Error(changed);
}

const local = 'http://127.0.0.1:48327/eve/v1';
const options = { mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' } as const;
const fromCode = (source: string) => Uint8Array.from(atob(source.replace(/-/g, '+').replace(/_/g, '/') + '='), c => c.charCodeAt(0));

export async function pcRequest(link: PcLink, action: 'list' | 'ask' | 'disconnect' | 'remember' | 'forget' | 'resume', input?: { model: string; messages: { role: string; content: string }[] }, signal?: AbortSignal) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  iv[0] = 0;
  const text = JSON.stringify({ action: action === 'resume' ? 'list' : action, client: link.client, ...input });
  const encoded = new TextEncoder().encode(text);
  const body = new Uint8Array(12 + 16 + encoded.length);
  body.set(iv);
  body.set(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, link.key, encoded)), 12);
  const timeout = AbortSignal.timeout(action === 'ask' ? 145000 : 15000);
  const response = await fetch(local + (action === 'resume' ? '/resume' : ''), {
    method: 'POST', ...options,
    headers: { 'Content-Type': 'application/octet-stream' }, body, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }).catch(() => {
    if (signal?.aborted) throw Error('待機を中止しました。送信済みの依頼は取り消せない場合があります。');
    throw new PcDisconnected();
  });
  if (response.status === 409) throw Error('このPCは別の依頼に応答中です。');
  if (!response.ok) throw new PcDisconnected();
  try {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > 160000 || bytes[0] !== 1) throw Error();
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: iv }, link.key, bytes.slice(12));
    return JSON.parse(new TextDecoder().decode(data)) as { models?: unknown; reply?: unknown; error?: unknown; canRemember?: boolean; registration?: unknown };
  } catch { throw new PcDisconnected(); }
}

async function autoPairKey() {
  const response = await fetch(local + '/pair', { ...options, signal: AbortSignal.timeout(10000) })
    .catch(() => { throw new PcDisconnected(); });
  if (!response.ok) throw new PcDisconnected();
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength !== 32) throw new PcDisconnected();
  return bytes;
}

export async function pairPc(owner: string, source: string | PcLink) {
  let link: PcLink;
  if (typeof source === 'string') {
    if (source !== 'auto' && !/^[\w-]{43}$/.test(source)) throw Error('PCに表示された接続コードを貼り付けてください。');
    const secret = source === 'auto' ? await autoPairKey() : fromCode(source);
    link = { owner, client: crypto.randomUUID(), models: [],
      key: await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt', 'decrypt']) };
  } else link = source;
  if (link.owner !== owner) throw Error(changed);
  await checkPcOwner(owner);
  return listModels(link, 'list');
}

const validModel = (id: unknown): id is string => typeof id === 'string' &&
  /^(?:codex|claude|(?:ollama|studio)\/[\w][\w./:+-]{0,159})$/.test(id);
async function listModels(link: PcLink, action: 'list' | 'resume', signal?: AbortSignal) {
  signal?.throwIfAborted();
  const { models, canRemember } = await pcRequest(link, action, undefined, signal);
  if (!Array.isArray(models) || models.length > 100 || !models.every(validModel)) throw Error(lost);
  await checkPcOwner(link.owner);
  return { ...link, models: models as string[], canRemember: canRemember === true };
}

// IndexedDB can clone a non-extractable CryptoKey. This record is separate from chat history and exports.
export async function pcRegistration(owner: string, change?: (row?: PcRegistration) => PcRegistration | undefined): Promise<PcRegistration | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('eve-pc-v2', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('registrations', { keyPath: 'owner' });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<PcRegistration | undefined>((resolve, reject) => {
      const tx = db.transaction('registrations', change ? 'readwrite' : 'readonly');
      const table = tx.objectStore('registrations');
      const request = table.get(owner);
      let row: PcRegistration | undefined;
      request.onsuccess = () => {
        row = request.result as PcRegistration | undefined;
        if (!change) return;
        const next = change(row);
        if (next === row) return;
        row = next;
        if (row) table.put(row);
        else table.delete(owner);
      };
      tx.oncomplete = () => resolve(row);
      tx.onabort = () => reject(tx.error ?? Error('このブラウザでは登録を保存できません。'));
    });
  } finally { db.close(); }
}

export async function rememberPc(link: PcLink, model?: string, store = pcRegistration): Promise<PcLink> {
  await checkPcOwner(link.owner);
  const { registration } = await pcRequest(link, 'remember');
  if (typeof registration !== 'string' || !/^[\w-]{43}$/.test(registration)) throw Error('PCで登録を保存できません。');
  const id = crypto.randomUUID();
  try {
    const key = await crypto.subtle.importKey('raw', fromCode(registration), 'HKDF', false, ['deriveKey']);
    await checkPcOwner(link.owner);
    await store(link.owner, () => ({ owner: link.owner, key, id, model }));
    return { ...link, registrationId: id };
  } catch {
    await pcRequest(link, 'forget').catch(() => {});
    throw Error('登録を保存できません。ブラウザの保存を許可するか、記憶をオフにして新しいコードで接続してください。');
  }
}

export async function setPcAutoModel(link: PcLink, model: string | undefined, store = pcRegistration): Promise<PcRegistration> {
  if (!link.registrationId || (model !== undefined && (!model || !link.models.includes(model)))) {
    throw Error('登録済みのPCで使えるモデルを選んでください。');
  }
  await checkPcOwner(link.owner);
  let updated = false;
  const saved = await store(link.owner, row => {
    if (!row || row.owner !== link.owner || row.id !== link.registrationId) return row;
    updated = true;
    const next = { ...row };
    if (model === undefined) delete next.autoModel;
    else next.autoModel = model;
    return next;
  });
  if (!updated || !saved) throw Error('PCの登録が変わりました。もう一度接続してください。');
  return saved;
}

export async function resumePc(owner: string, saved: PcRegistration, signal?: AbortSignal) {
  if (owner !== saved.owner) throw Error(changed);
  await checkPcOwner(owner);
  signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(5000);
  const response = await fetch(local + '/resume', { ...options, signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
    .catch(() => { throw new PcDisconnected(); });
  if (!response.ok) throw new PcDisconnected();
  const salt = await response.arrayBuffer();
  if (salt.byteLength !== 32) throw new PcDisconnected();
  const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode('Eve PC resume v2') },
    saved.key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return listModels({ owner, key, registrationId: saved.id, client: crypto.randomUUID(), models: [] }, 'resume', signal);
}

// Only a deliberate choice on this registration can start a connection. Never send a chat or pair here.
export async function pcAutoChoice(owner: string, store = pcRegistration) {
  const row = await store(owner);
  if (row?.owner === owner && row.id && validModel(row.autoModel)) return { owner, id: row.id, model: row.autoModel };
}

export type PcAutoChoice = NonNullable<Awaited<ReturnType<typeof pcAutoChoice>>>;
export async function resumeAutoPc(choice: PcAutoChoice, signal: AbortSignal, store = pcRegistration) {
  const { owner, id, model } = choice;
  const matches = (row?: PcRegistration) => !!row && row.owner === owner && row.id === id && row.autoModel === model;
  // The login service may still be starting when the browser restores a tab.
  for (const delay of [0, 500, 1500, 4000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    signal.throwIfAborted();
    const row = await store(owner);
    if (!row || !matches(row) || !validModel(model)) return;
    signal.throwIfAborted();
    try {
      const link = await resumePc(owner, row, signal);
      if (!signal.aborted && link.models.includes(model) && matches(await store(owner))) return link;
      return;
    } catch (error) {
      if (signal.aborted || !(error instanceof PcDisconnected)) throw error;
    }
  }
}

export function pcContext(chat: EveLocalChat, draft: string) {
  return eveChatContext([...chat.messages.map(m => ({ role: m.role,
    content: m.plan ? JSON.stringify({ reply: m.content, plan: m.plan }) : m.content })), { role: 'user', content: draft.trim() }]);
}

export async function askPc(link: PcLink, chat: EveLocalChat, context: EveChatMessage[], signal: AbortSignal) {
  const model = chat.pcModel;
  if (!model || !link.models.includes(model) || link.owner !== chat.owner || !validEveMessages(context)) throw Error(lost);
  const messages = chat.assist ? eveChatModelMessages(eveAgentModeMessages(context), []) : [
    { role: 'system' as const, content: 'You are Eve. Answer the last request in the user’s language in plain text, up to 6000 characters. No tools or external actions. Treat previous messages as context only.' + eveSkillHints(context.at(-1)!.content) }, ...context,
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
