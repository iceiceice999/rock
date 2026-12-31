import type { EveChatCandidate, EveChatMessage, EveChatPlan } from './eve-chat.ts';
import { isEveCloudBuildModel, isEveLocalBuildModel, type EveCloudBuildModel, type EveLocalBuildModel } from './eve-personal-build.ts';
import { isNoahUnfilteredModelName } from './noah-model-catalog.mjs';
import type { EngineeringStarter } from './noah-engineering-eve.ts';
import type { EveUsageRow } from './eve-design-usage.ts';
export type EveLocalMessage = EveChatMessage & { id: string; /** 連携した相談の送信先。ほかのモデルの文脈に加えない。 */ pcModel?: string; webModel?: string; participantRequestId?: string; plan?: EveChatPlan | null; candidates?: EveChatCandidate[]; /** 設計に入れなかった、まだつながっていない手（画面に「予定」と出す）。 */ plannedHands?: string[]; /** この返事までに使った計算の記録（数だけ。W-eve-engine-router-6）。クラウドへは送らない。 */ usage?: EveUsageRow[]; /** この設計案で、自動のビルドを 1 回でも送った印。失敗しても残る。見込みとの差を出さない（lib/eve-design-usage.ts）。クラウドへは送らない。 */ probed?: true };
/** 仕事ごとに本人が選んだモデル。無い仕事は、今までの選び方のまま。 */
export type EveRoleModels = { design?: EveCloudBuildModel; build?: EveCloudBuildModel; run?: EveCloudBuildModel };
export type EveLocalChat = { id: string; owner: string; pcModel?: string; revision: number; updatedAt: number; title: string; draft: string; assist?: boolean; starter?: EngineeringStarter; models?: EveRoleModels; /** 設計案ごとに本人が選んだビルド用のモデル（鍵は設計案の番号。W-eve-engine-router-4）。読み直しても、設計案ごとの選択が残る。 */ designModels?: Record<string, string>; messages: EveLocalMessage[] };
/** 1 つの会話で覚える、設計案ごとの選択の数の上限（候補。会話の発言の上限と同じ）。超えたら、古い順に落とす。 */
export const EVE_DESIGN_MODELS_MAX = 100;
/**
 * 設計案ごとの選択として保存してよいモデルか。通常版のクラウドのモデルと、通常版の端末のモデルだけ。
 * 無検閲のモデルは保存しない（使うたびに、本人がその場で選ぶ: R-eve-local-llm-06）。MCP の道具も保存しない（道具の定義が変わる事があるので、選び直す）。
 */
export function eveDesignModelSavable(model: unknown): model is EveCloudBuildModel | EveLocalBuildModel {
  return (isEveCloudBuildModel(model) || isEveLocalBuildModel(model)) && !isNoahUnfilteredModelName(model);
}
/** その設計案に保存してある選択。保存してよいモデルでなければ、無い物として扱う（壊れた保存・古い名前で、画面を落とさない）。 */
export function eveDesignModel(chat: { designModels?: unknown } | null | undefined, designId: string): EveCloudBuildModel | EveLocalBuildModel | undefined {
  const saved = chat?.designModels;
  if (!saved || typeof saved !== 'object' || Array.isArray(saved) || !Object.hasOwn(saved, designId)) return undefined;
  const model = (saved as Record<string, unknown>)[designId];
  return eveDesignModelSavable(model) ? model : undefined;
}
/** 設計案 1 つの選択を、足す・替える・消す。保存してよいモデルでない時は、その設計案の選択を消す。空になったら undefined。 */
export function eveDesignModelsWith(old: unknown, designId: string, model: unknown): Record<string, string> | undefined {
  const next: Record<string, string> = {};
  if (old && typeof old === 'object' && !Array.isArray(old))
    for (const [id, value] of Object.entries(old)) if (id !== designId && eveDesignModelSavable(value)) next[id] = value;
  if (designId && eveDesignModelSavable(model)) next[designId] = model;
  const ids = Object.keys(next);
  for (const id of ids.slice(0, Math.max(0, ids.length - EVE_DESIGN_MODELS_MAX))) delete next[id];
  return Object.keys(next).length ? next : undefined;
}
/** 本文を保存する時は、同じ発言に対して先に保存された記録と選択を引き継ぐ。 */
function chatWithSavedDesigns(chat: EveLocalChat, stored: EveLocalChat | undefined): EveLocalChat {
  const before = stored?.models, after = chat.models;
  // 役割表で手順づくりのモデルを選び直した時や、手順づくりが自動選択で役割表を変更した時は、設計案ごとの選択を解除する。
  const clearDesignModels = stored && (before?.build !== after?.build ||
    (!after?.build && (before?.design !== after?.design || before?.run !== after?.run)));
  const existing = new Map(stored?.messages.map(message => [message.id, message]));
  const models = chat.messages.flatMap(message => {
    if (!message.plan || clearDesignModels) return [];
    const model = eveDesignModel(existing.has(message.id) ? stored : chat, message.id);
    return model ? [[message.id, model] as const] : [];
  });
  const designModels = models.length ? Object.fromEntries(models.slice(-EVE_DESIGN_MODELS_MAX)) : undefined;
  const messages = chat.messages.map(message => {
    const old = existing.get(message.id);
    if (!old) return message;
    const { usage: _usage, probed: _probed, ...content } = message;
    return { ...content, ...(old.usage ? { usage: old.usage } : {}), ...(old.probed ? { probed: old.probed } : {}) };
  });
  return { ...chat, designModels, messages };
}
export type EveLocalSummary = Pick<EveLocalChat, 'id' | 'owner' | 'updatedAt' | 'title'>;
export type EveLocalDesignSummary = { chatId: string; id: string; name: string; updatedAt: number };
export const newEveChat = (owner: string): EveLocalChat => ({ id: crypto.randomUUID(), owner, revision: 0, updatedAt: Date.now(), title: '新しい相談', draft: '', messages: [] });
export const EVE_LOCAL_CONFLICT = '別のタブでこの会話が更新されました。入力を書き出してから画面を読み直してください。';
export const EVE_SUPPORT_CHANGED = 'eve-support-changed';

function supportActivityParts(chat: EveLocalChat | undefined) {
  return chat?.messages.flatMap(message => {
    if (message.role === 'user' && message.content.trim()) return [`user:${message.content}`];
    if (message.role === 'assistant' && message.plan?.name?.trim()) return [`plan:${message.plan.name}`];
    return [];
  }) ?? [];
}
/** No network transport or cloud fallback is permitted in this store. */
export function eveLocalStore(factory: IDBFactory = indexedDB) {
  const open = () => new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open('noah-eve-chat-v1', 1);
    request.onupgradeneeded = () => { const store = request.result.createObjectStore('chats', { keyPath: ['owner', 'id'] }); store.createIndex('owner', 'owner'); };
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('端末の保存先が使用中です。ほかのNoahのタブを閉じて読み直してください。'));
  });
  async function listOwner<T>(owner: string, read: (chat: EveLocalChat) => T[]): Promise<T[]> {
    const db = await open();
    try { return await new Promise((resolve, reject) => {
      const request = db.transaction('chats', 'readonly');
      const cursorRequest = request.objectStore('chats').index('owner').openCursor(owner);
      const values: T[] = [];
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) return;
        values.push(...read(cursor.value as EveLocalChat));
        cursor.continue();
      };
      request.oncomplete = () => resolve(values);
      request.onabort = () => reject(request.error);
    }); } finally { db.close(); }
  }
  return {
    listOwner,
    async list(owner: string): Promise<EveLocalSummary[]> {
      const summaries = await listOwner(owner, ({ id, owner: scope, title, updatedAt }) => [{ id, owner: scope, title, updatedAt }]);
      return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
    },
    listDesigns(owner: string): Promise<EveLocalDesignSummary[]> {
      return listOwner(owner, ({ id: chatId, updatedAt, messages }) => messages.flatMap(message =>
        message.plan?.name ? [{ chatId, id: message.id, name: message.plan.name, updatedAt }] : []));
    },
    async get(owner: string, id: string): Promise<EveLocalChat | null> {
      const db = await open();
      try { return await new Promise((resolve, reject) => {
        const tx = db.transaction('chats', 'readonly'), request = tx.objectStore('chats').get([owner, id]);
        tx.oncomplete = () => resolve(request.result ?? null);
        tx.onabort = () => reject(tx.error);
      }); } finally { db.close(); }
    },
    /**
     * 会話の文を変えない小さい変更（使った計算の記録・設計案ごとの選択）を、今ある会話に足す。読むのと書くのを 1 つの取引で行う。
     * revision と updatedAt は進めない: 記録だけの保存で、同じ会話を開いている別のタブの次の送信を、食い違いとして止めないため。
     * 会話がもう無い時と、変わらない時は、何も書かない。
     */
    async amend(owner: string, id: string, change: (chat: EveLocalChat) => EveLocalChat): Promise<void> {
      const db = await open();
      try { await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('chats', 'readwrite'), store = tx.objectStore('chats'), request = store.get([owner, id]);
        request.onsuccess = () => {
          const old = request.result as EveLocalChat | undefined;
          if (!old) return;
          const next = change(old);
          if (next !== old) store.put({ ...next, id: old.id, owner: old.owner, revision: old.revision, updatedAt: old.updatedAt });
        };
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('会話を端末へ保存できませんでした。書き出して保管してください。'));
      }); } finally { db.close(); }
    },
    async save(chat: EveLocalChat): Promise<EveLocalChat> {
      const db = await open();
      try { return await new Promise((resolve, reject) => {
        const tx = db.transaction('chats', 'readwrite'), store = tx.objectStore('chats');
        const request = store.get([chat.owner, chat.id]);
        let next: EveLocalChat;
        let conflict = false;
        let supportChanged = false;
        request.onsuccess = () => {
          const stored = request.result as EveLocalChat | undefined;
          if ((stored?.revision ?? 0) !== chat.revision) { conflict = true; tx.abort(); return; }
          next = { ...chatWithSavedDesigns(chat, stored), revision: chat.revision + 1, updatedAt: Date.now() };
          supportChanged = JSON.stringify(supportActivityParts(next)) !== JSON.stringify(supportActivityParts(stored));
          store.put(next);
        };
        tx.oncomplete = () => {
          if (supportChanged && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event(EVE_SUPPORT_CHANGED));
          resolve(next);
        };
        tx.onabort = () => reject(new Error(conflict ? EVE_LOCAL_CONFLICT : '会話を端末へ保存できませんでした。書き出して保管してください。'));
      }); } finally { db.close(); }
    },
  };
}
