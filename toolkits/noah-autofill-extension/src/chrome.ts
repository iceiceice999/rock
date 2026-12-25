/**
 * この拡張が使うブラウザの API だけを、型つきで受ける。
 * 全域の chrome の型は入れない（リポジトリのほかのコードに影響させないため）。
 */
type StorageArea = {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
};
/** ブラウザが付ける送り主。url と frameId はブラウザが決めるので、ページは偽れない。 */
export type MessageSender = { documentId?: string; tab?: { id?: number }; url?: string; id?: string; frameId?: number };
/** 右クリックの項目が押された時に、ブラウザが渡す物のうち、ここで使う所。 */
export type ContextMenuInfo = { menuItemId: string | number; selectionText?: string };
type ChromeApi = {
  storage: {
    local: StorageArea;
    session: StorageArea;
    onChanged: { addListener(listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void): void };
  };
  permissions: { request(details: { permissions: string[] }): Promise<boolean> };
  runtime: {
    id: string;
    onMessage: { addListener(listener: (message: unknown, sender: MessageSender, sendResponse: (response: unknown) => void) => boolean | void): void };
    sendMessage(message: unknown): Promise<unknown>;
    sendNativeMessage(application: string, message: unknown): Promise<unknown>;
    openOptionsPage(): Promise<void>;
    getManifest(): { version: string; optional_permissions?: string[] };
    reload(): void;
    /** 入れた時・更新した時。Safari や試験の作り物には無い事があるので、無くても動くように使う。 */
    onInstalled?: { addListener(listener: () => void): void };
    lastError?: { message?: string };
  };
  /** 右クリックの項目（manifest の permissions の contextMenus）。無い所（試験の作り物など）でも動くように使う。 */
  contextMenus?: {
    create(details: { id: string; title: string; contexts: string[] }, callback?: () => void): void;
    onClicked: { addListener(listener: (info: ContextMenuInfo, tab?: { id?: number }) => void): void };
  };
  tabs: {
    query(query: { active?: boolean; currentWindow?: boolean; url?: string }): Promise<{ id?: number; url?: string; title?: string }[]>;
    create(details: { url: string; active: boolean }): Promise<{ id?: number }>;
    update(tabId: number, details: { url: string; active: boolean }): Promise<unknown>;
    onUpdated?: { addListener(listener: (tabId: number, change: { url?: string }) => void): void };
    onRemoved?: { addListener(listener: (tabId: number) => void): void };
    remove(tabId: number): Promise<void>;
    get(tabId: number): Promise<{ id?: number; url?: string; title?: string }>;
    sendMessage(tabId: number, message: unknown): Promise<unknown>;
  };
  action: { setBadgeText(details: { text: string }): Promise<void>; setBadgeBackgroundColor(details: { color: string }): Promise<void> };
};
export const chrome = (globalThis as unknown as { chrome: ChromeApi }).chrome;
